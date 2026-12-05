import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';
import { UI_TOKENS, getUiTypeStyles } from '../constants/uiTokens';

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
    export const StyleSheet = { create: value => value, flatten: value => Array.isArray(value) ? Object.assign({}, ...value) : value }
    export const Platform = { OS: 'ios' }
  `,
  'expo-font': `export const isLoaded = () => true`,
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
    export const useSharedValue = value => React.useRef({ value, set(next) { this.value = next } }).current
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
  }) as unknown as typeof setTimeout;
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
    assert(state.haptics.includes('notification:success'), 'successful async actions notify even without success copy');
    unmount(instant);

    let instantDone = false;
    const noCopySuccess = await mount({
      label: 'Save',
      onPress: () => Promise.resolve(),
      onDone: () => { instantDone = true; },
    });
    await act(async () => { await button(noCopySuccess).props.onPress(); });
    await advance(649);
    assert.equal(instantDone, false, 'onDone respects the success hold without a success label');
    await advance(1);
    assert.equal(instantDone, true);
    unmount(noCopySuccess);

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
    assert.equal(stitchCount(slow), 1, 'the needle appears with the stitch at 250 ms');
    assert.equal(button(slow).props.accessibilityState.busy, true, 'loading is exposed to assistive technology');
    await act(async () => { button(slow).props.onPress(); });
    assert.equal(slowCalls, 1, 'a second press is ignored while loading');
    await act(async () => { resolveSlow(); await flush(); });
    await advance(599);
    assert.equal(text(button(slow)), 'Saving…', 'a settled action keeps a shown stitch for at least 600 ms');
    await advance(1);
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
    assert.equal(state.announcements.includes('Saved'), true, 'success copy is announced');

    let signInDone = false;
    const signIn = await mount({
      label: 'Sign in',
      successLabel: 'Welcome back',
      successHoldMs: 400,
      holdSuccessUntilUnmount: true,
      onPress: () => Promise.resolve(),
      onDone: () => { signInDone = true; },
    });
    await act(async () => { await button(signIn).props.onPress(); });
    assert.equal(text(button(signIn)), 'Welcome back');
    await advance(399);
    assert.equal(signInDone, false);
    assert.equal(text(button(signIn)), 'Welcome back');
    await advance(1);
    assert.equal(signInDone, true);
    assert.equal(text(button(signIn)), 'Welcome back', 'the success check stays until the screen unmounts');
    assert.equal(button(signIn).props.accessibilityState.disabled, true);
    unmount(signIn);
    unmount(slow);

    const quietBusy = await mount({
      label: 'Upgrade',
      stitch: false,
      busy: true,
    });
    await advance(300);
    assert.equal(button(quietBusy).props.accessibilityState.busy, true);
    assert.equal(stitchCount(quietBusy), 0,
      'a busy upgrade action can suppress the primary-button stitch');
    unmount(quietBusy);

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
    await act(async () => { rejectAction(reason); await flush(); });
    assert.equal(received, reason);
    assert.equal(state.announcements.at(-1), 'Could not save');
    assert.equal(state.haptics.includes('notification:error'), true);
    await advance(300);
    await act(async () => { await failedAction; });
    unmount(failed);

    state.reducedMotion = true;
    let resolveReduced!: () => void;
    const reducedPromise = new Promise<void>(resolve => { resolveReduced = resolve; });
    const reduced = await mount({
      label: 'Continue',
      onPress: () => reducedPromise,
      successLabel: 'Done',
      successHoldMs: 0,
    });
    await act(async () => { button(reduced).props.onPress(); await flush(); });
    await advance(250);
    assert.equal(reduced.root.findAllByType('Svg').length, 0, 'reduced motion hides the needle');
    assert.equal(reduced.root.findAllByType('AnimatedView')
      .some(node => node.props.style?.some?.((style: any) => style?.transform?.some?.((part: any) => part.translateY === -5))), false,
    'reduced motion does not shift the label');
    await act(async () => { resolveReduced(); await flush(); });
    await advance(600);
    unmount(reduced);
    state.reducedMotion = false;

    let resolveUnmount!: () => void;
    const unmountPromise = new Promise<void>(resolve => { resolveUnmount = resolve; });
    const unmounted = await mount({ label: 'Unmount', onPress: () => unmountPromise });
    let unmountAction!: Promise<void>;
    await act(async () => { unmountAction = button(unmounted).props.onPress(); });
    const timersBeforeResolve = clock.pendingCount();
    unmount(unmounted);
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

    let deleteResolved!: () => void;
    const deletion = new Promise<void>(resolve => { deleteResolved = resolve; });
    const destructive = await mount({
      label: 'Delete', variant: 'destructive', loadingLabel: 'Removing…', onPress: () => deletion,
    });
    await act(async () => { button(destructive).props.onPress(); });
    await advance(250);
    assert.equal(text(button(destructive)), 'Deleting…', 'destructive work uses the fixed plain loading label');
    assert.equal(destructive.root.findAllByType('Svg').length, 0, 'destructive work never uses a stitch');
    await act(async () => { deleteResolved(); await flush(); });
    await advance(600);
    unmount(destructive);

    let disabledCalls = 0;
    const disabled = await mount({ label: 'Disabled', disabled: true, size: 'compact', onPress: () => { disabledCalls++; } });
    await act(async () => { button(disabled).props.onPress(); });
    assert.equal(disabledCalls, 0);
    assert.equal(button(disabled).props.accessibilityRole, 'button');
    assert.equal(button(disabled).props.accessibilityState.disabled, true);
    assert.ok(button(disabled).props.style.some((style: any) => style?.height === 48));
    assert.ok(button(disabled).props.style.some((style: any) => style?.backgroundColor === UI_TOKENS.color.sand));
    unmount(disabled);
    assert.equal(getUiTypeStyles(false, 'android').display.fontFamily, 'serif');
    assert.equal(getUiTypeStyles(false, 'ios').label.fontFamily, 'System');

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
    assert.ok(contrast(UI_TOKENS.color.muted, UI_TOKENS.color.sand) >= 4.5,
      'disabled muted text on sand meets 4.5:1');
    console.log('AppButton fake-timer state, timing, accessibility, reduced motion and token contrast tests passed.');
  } finally {
    clock.restore();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
