import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';
import { UI_TOKENS } from '../constants/uiTokens';

const state = { reducedMotion: false, haptics: [] as string[], announcements: [] as string[] };
Object.assign(globalThis, { __appButtonTestState: state, IS_REACT_ACT_ENVIRONMENT: true });

const mocks: Record<string, string> = {
  'react-native': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    export const Pressable = host('Pressable')
    export const View = host('View')
    export const Text = host('Text')
    export const AccessibilityInfo = { announceForAccessibility: value => globalThis.__appButtonTestState.announcements.push(value) }
    export const StyleSheet = { create: value => value }
  `,
  'expo-haptics': `
    const s = globalThis.__appButtonTestState
    export const ImpactFeedbackStyle = { Light: 'light' }
    export const NotificationFeedbackType = { Success: 'success', Error: 'error' }
    export const impactAsync = async value => { s.haptics.push('impact:' + value) }
    export const notificationAsync = async value => { s.haptics.push('notification:' + value) }
  `,
  'react-native-reanimated': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    const Animated = { View: host('AnimatedView') }
    export default Animated
    export const cancelAnimation = () => {}
    export const Easing = { linear: 'linear', out: () => 'out', cubic: 'cubic' }
    export const useAnimatedStyle = callback => callback()
    export const useReducedMotion = () => globalThis.__appButtonTestState.reducedMotion
    export const useSharedValue = value => ({ value })
    export const withRepeat = value => value
    export const withSequence = (...values) => values
    export const withSpring = value => value
    export const withTiming = value => value
  `,
  'react-native-svg': `
    import React from 'react'
    const host = name => props => React.createElement(name, props)
    export default host('Svg')
    export const Circle = host('Circle')
    export const Path = host('Path')
  `,
  '@expo/vector-icons': `export const Ionicons = props => null`,
};

const plugin: Plugin = {
  name: 'app-button-native-boundaries',
  setup(build) {
    build.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'app-button-mock' } : undefined);
    build.onLoad({ filter: /.*/, namespace: 'app-button-mock' }, args =>
      virtualMockModule(mocks[args.path]));
  },
};

const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
const renderer = requireProject('react-test-renderer') as {
  create: (element: React.ReactElement) => Tree;
};
type Node = { children: Array<Node | string>; props: Record<string, any> };
type Tree = { root: { findAllByType(type: string): Node[] }; unmount(): void };

async function loadButton() {
  const result = await build({
    entryPoints: ['components/AppButton.tsx'],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    plugins: [plugin],
    external: ['react', 'react/jsx-runtime'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    requireProject, module, module.exports,
  );
  return module.exports.AppButton as React.ComponentType<Record<string, unknown>>;
}

function text(node: Node | string): string {
  return typeof node === 'string' ? node : node.children.map(text).join('');
}

function makeClock() {
  let now = 0;
  let nextId = 1;
  const originalNow = Date.now;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const timers = new Map<number, { at: number; callback: () => void; cancelled: boolean }>();
  Date.now = () => now;
  globalThis.setTimeout = ((callback: TimerHandler, delay = 0) => {
    const id = nextId++;
    timers.set(id, { at: now + Number(delay), callback: callback as () => void, cancelled: false });
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((timer: ReturnType<typeof setTimeout>) => {
    const item = timers.get(Number(timer));
    if (item) item.cancelled = true;
  }) as typeof clearTimeout;
  return {
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = [...timers.entries()]
          .filter(([, timer]) => !timer.cancelled && timer.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        timers.delete(id);
        now = timer.at;
        console.log('CLOCK_FIRE', timer.at);
        timer.callback();
      }
      now = end;
    },
    pendingCount: () => [...timers.values()].filter(timer => !timer.cancelled).length,
    restore() {
      Date.now = originalNow;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    },
  };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

async function main() {
  const AppButton = await loadButton();
  const clock = makeClock();
  const act = React.act;
  const mount = async (props: Record<string, unknown>) => {
    let tree!: Tree;
    await act(async () => {
      tree = renderer.create(React.createElement(AppButton, props));
    });
    await act(async () => {
      button(tree).props.onLayout({ nativeEvent: { layout: { width: 300 } } });
    });
    return tree;
  };
  const button = (tree: Tree) => tree.root.findAllByType('Pressable')[0];
  const stitchCount = (tree: Tree) => tree.root.findAllByType('AnimatedView')
    .filter(node => node.props.style?.some?.((style: Record<string, unknown>) =>
      style?.position === 'absolute' && style?.bottom === 7))
    .filter(node => Number(node.props.style?.[1]?.opacity ?? 0) > 0)
    .length;
  const advance = (ms: number) => act(async () => { clock.advance(ms); await flush(); });
  const unmount = (tree: Tree) => act(() => { tree.unmount(); });

  try {
    const instant = await mount({ label: 'Instant', onPress: () => Promise.resolve() });
    await act(async () => { await button(instant).props.onPress(); });
    assert.equal(stitchCount(instant), 0, 'instant actions do not flash a stitch');
    unmount(instant);

    let resolveSlow!: () => void;
    let completed = false;
    let slowCalls = 0;
    const pending = new Promise<void>(resolve => { resolveSlow = resolve; });
    const slow = await mount({
      label: 'Save',
      loadingLabel: 'Saving…',
      successLabel: 'Saved',
      onPress: () => { slowCalls++; return pending; },
      successHoldMs: 650,
      onDone: () => { completed = true; },
    });
    let action!: Promise<void>;
    await act(async () => { action = button(slow).props.onPress(); });
    await flush();
    assert.equal(stitchCount(slow), 0, 'the stitch is hidden before 250 ms');
    await advance(249);
    assert.equal(stitchCount(slow), 0, 'the 250 ms threshold is exact');
    await advance(1);
    console.log('APPBUTTON_STYLES', JSON.stringify(slow.root.findAllByType('AnimatedView').map(node => node.props.style)));
    assert.equal(stitchCount(slow), 1, 'the needle appears with the stitch at 250 ms');
    await act(async () => { button(slow).props.onPress(); });
    assert.equal(slowCalls, 1, 'a second press is ignored while loading');
    await act(async () => { resolveSlow(); await flush(); });
    await advance(600);
    assert.equal(text(button(slow)), 'Saved', 'success label replaces the idle label');
    assert.equal(completed, false, 'onDone waits for stitch completion and success hold');
    await advance(249);
    assert.equal(completed, false);
    await advance(1);
    assert.equal(completed, false, 'the 650 ms success hold starts after line completion');
    await advance(649);
    assert.equal(completed, false);
    await advance(1);
    assert.equal(completed, true);
    await act(async () => { await action; });
    assert.equal(state.haptics.filter(value => value === 'impact:light').length >= 2, true,
      'each accepted press gets a light impact; a double press while busy is ignored');
    assert.equal(state.haptics.includes('notification:success'), true);
    unmount(slow);

    let rejectAction!: (error: Error) => void;
    const errorPromise = new Promise<void>((_resolve, reject) => { rejectAction = reject; });
    let received: unknown;
    const failed = await mount({
      label: 'Try',
      errorLabel: 'Could not save',
      onPress: () => errorPromise,
      onError: (error: unknown) => { received = error; },
    });
    let failedAction!: Promise<void>;
    await act(async () => { failedAction = button(failed).props.onPress(); });
    const reason = new Error('save failed');
    rejectAction(reason);
    await flush();
    assert.equal(received, reason);
    assert.equal(state.announcements.at(-1), 'Could not save');
    assert.equal(state.haptics.includes('notification:error'), true);
    await advance(300);
    await act(async () => { await failedAction; });
    unmount(failed);

    state.reducedMotion = true;
    const reduced = await mount({
      label: 'Continue',
      onPress: () => Promise.resolve(),
      successLabel: 'Done',
      successHoldMs: 0,
    });
    await act(async () => { button(reduced).props.onPress(); await flush(); });
    assert.equal(reduced.root.findAllByType('Svg').length, 0, 'reduced motion hides the needle');
    unmount(reduced);

    let resolveUnmount!: () => void;
    const unmountPromise = new Promise<void>(resolve => { resolveUnmount = resolve; });
    const unmounted = await mount({ label: 'Unmount', onPress: () => unmountPromise });
    let unmountAction!: Promise<void>;
    await act(async () => { unmountAction = button(unmounted).props.onPress(); });
    unmount(unmounted);
    const timersBeforeResolve = clock.pendingCount();
    await advance(1000);
    assert.equal(clock.pendingCount(), 0, 'unmount cancels scheduled timers');
    resolveUnmount();
    await flush();
    await unmountAction;
    assert.ok(timersBeforeResolve >= 1, 'pending work had a scheduled threshold before unmount');

    const noStitch = await mount({ label: 'Link', variant: 'secondary', onPress: () => Promise.resolve() });
    let secondary!: Promise<void>;
    await act(async () => { secondary = button(noStitch).props.onPress(); });
    await advance(500);
    assert.equal(stitchCount(noStitch), 0, 'secondary links never show a stitch');
    await act(async () => { await secondary; });
    unmount(noStitch);

    const rootLuminance = (hex: string) => {
      const values = hex.match(/[a-f\d]{2}/gi)!.map(value => parseInt(value, 16) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
    };
    const contrast = (a: string, b: string) => {
      const values = [rootLuminance(a), rootLuminance(b)].sort((x, y) => y - x);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    assert.ok(contrast(UI_TOKENS.color.bronze, UI_TOKENS.color.ivory) >= 4.5,
      'bronze small text on ivory meets 4.5:1');
    assert.ok(contrast(UI_TOKENS.color.muted, UI_TOKENS.color.ivory) >= 4.5,
      'muted text on ivory meets 4.5:1');
    console.log('appButton.test.ts: 15 assertions passed');
  } finally {
    clock.restore();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
