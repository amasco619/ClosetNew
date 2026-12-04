import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';

const state = {
  reduced: false,
  animations: [] as Array<{ value: number; duration: number }>,
  repeats: 0,
  haptics: 0,
  routes: [] as string[],
  storage: new Map<string, string>(),
  segments: ['(tabs)'],
  app: {
    appReady: true, isLoading: false, isAuthenticated: true,
    authenticatedUserId: 'account-a' as string | null, profile: { isGuest: false },
  },
};
Object.assign(globalThis, { __arrivalTest: state, __DEV__: false, IS_REACT_ACT_ENVIRONMENT: true });

const modules: Record<string, string> = {
  'react-native': `
    import React from 'react';
    const host = name => ({children, ...props}) => React.createElement(name, props, children);
    export const View=host('View'), Text=host('Text'), Pressable=host('Pressable');
    export const useWindowDimensions=()=>({width:390,height:844});
    export const StyleSheet={create:s=>s,absoluteFill:{position:'absolute',top:0,bottom:0,left:0,right:0}};
  `,
  'react-native-reanimated': `
    import React from 'react';
    const m=globalThis.__arrivalTest;
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    export default {View:host('AnimatedView'),Text:host('AnimatedText')};
    const chain={delay:()=>chain,duration:duration=>({duration})};
    export const FadeIn=chain;
    export const useReducedMotion=()=>m.reduced;
    export const useSharedValue=value=>React.useRef({value}).current;
    export const useAnimatedStyle=fn=>fn();
    export const cancelAnimation=()=>{};
    export const withTiming=(value,config={},done)=>{
      m.animations.push({value,duration:config.duration||0});
      if(done) setTimeout(()=>done(true),config.duration||0);
      return value;
    };
    export const withRepeat=value=>{m.repeats++;return value};
    export const interpolate=(value,input,output)=>output[0]+value*(output[1]-output[0]);
    export const runOnJS=fn=>fn;
    export const Easing={out:x=>x,quad:1};
  `,
  'expo-linear-gradient': `import React from 'react'; export const LinearGradient=p=>React.createElement('Gradient',p);`,
  'expo-haptics': `export const impactAsync=async()=>{globalThis.__arrivalTest.haptics++};export const ImpactFeedbackStyle={Light:'light'};`,
  'expo-router': `
    const m=globalThis.__arrivalTest;
    export const useSegments=()=>m.segments;
    export const router={push:path=>m.routes.push(path)};
  `,
  '@react-native-async-storage/async-storage': `
    const m=globalThis.__arrivalTest;
    export default {getItem:async key=>m.storage.get(key)??null,setItem:async(key,value)=>{m.storage.set(key,value)}};
  `,
  '@/contexts/AppContext': `export const useApp=()=>globalThis.__arrivalTest.app;`,
  'expo-splash-screen': `export const hideAsync=async()=>{};`,
  '@/shared/observability': `export const reportError=()=>{};`,
  '@/lib/responsive': `export const rs=n=>n;`,
};
const mocks: Plugin = {
  name: 'arrival-native-boundaries',
  setup(builder) {
    builder.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(modules, args.path) ? { path: args.path, namespace: 'arrival-mock' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'arrival-mock' }, args => virtualMockModule(modules[args.path]));
  },
};
const requireProject = createRequire(`${process.cwd()}/package.json`);
const renderer = requireProject('react-test-renderer');

function makeClock() {
  let now = 1000;
  let nextId = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const oldNow = Date.now, oldSet = globalThis.setTimeout, oldClear = globalThis.clearTimeout;
  Date.now = () => now;
  globalThis.setTimeout = ((fn: () => void, delay = 0) => {
    const id = ++nextId;
    timers.set(id, { at: now + Number(delay), fn });
    return id;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => { timers.delete(Number(id)); }) as unknown as typeof clearTimeout;
  return {
    async advance(ms: number) {
      const end = now + ms;
      while (true) {
        const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        await React.act(async () => next[1].fn());
      }
      now = end;
    },
    restore() { Date.now = oldNow; globalThis.setTimeout = oldSet; globalThis.clearTimeout = oldClear; },
  };
}

async function main() {
  const built = await build({
    stdin: {
      contents: `
        export * from './lib/arrivalCeremony';
        export * from './components/Skeleton';
        export * from './components/HomeStats';
        export * from './components/ArrivalDoors';
        export * from './components/ArrivalCeremonyHost';
      `,
      resolveDir: process.cwd(), loader: 'tsx',
    },
    bundle: true, write: false, platform: 'node', format: 'cjs',
    packages: 'external', jsx: 'automatic', plugins: [mocks],
  });
  const mod = { exports: {} as any };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(requireProject, mod, mod.exports);
  const api = mod.exports;
  const clock = makeClock();
  let tree: any;
  const mount = async (Component: any, props = {}) => {
    await React.act(async () => { tree = renderer.create(React.createElement(Component, props)); });
  };
  const unmount = async () => { await React.act(async () => tree.unmount()); };
  try {
    const due = { userId: 'a', isGuest: false, freshSignIn: true, alreadySeen: false };
    assert.equal(api.isArrivalCeremonyDue(due), true);
    assert.equal(api.isArrivalCeremonyDue({ ...due, alreadySeen: true }), false);
    assert.equal(api.isArrivalCeremonyDue({ ...due, isGuest: true }), false);
    assert.equal(api.isArrivalCeremonyDue({ ...due, freshSignIn: false }), false, 'session restore is never a fresh sign-in');
    assert.equal(api.isArrivalCeremonyDue({ ...due, userId: null }), false);
    api.markFreshSignIn('a');
    assert.equal(api.consumeFreshSignIn('b'), false, 'another account cannot consume the event');
    assert.equal(api.consumeFreshSignIn('a'), true);
    assert.equal(api.consumeFreshSignIn('a'), false);
    assert.notEqual(api.arrivalSeenKey('a'), api.arrivalSeenKey('b'));

    let visible = false;
    function LoadingProbe({ loading }: { loading: boolean }) {
      visible = api.useDelayedSkeleton(loading);
      return React.createElement(api.Skeleton, { visible, width: 60, height: 30 });
    }
    await mount(LoadingProbe, { loading: true });
    assert.equal(visible, false);
    await clock.advance(149); assert.equal(visible, false);
    await React.act(async () => tree.update(React.createElement(LoadingProbe, { loading: false })));
    await clock.advance(1); assert.equal(visible, false, 'a fast load never flashes');
    await React.act(async () => tree.update(React.createElement(LoadingProbe, { loading: true })));
    await clock.advance(150); assert.equal(visible, true);
    assert.ok(state.repeats > 0);
    await React.act(async () => tree.update(React.createElement(LoadingProbe, { loading: false })));
    await clock.advance(299); assert.equal(visible, true);
    await clock.advance(1); assert.equal(visible, false, 'minimum visible hold is 300 ms');
    await unmount();

    state.reduced = true;
    const repeatsBefore = state.repeats;
    await mount(api.Skeleton, { visible: true, width: 60, height: 30 });
    assert.equal(tree.root.findAllByType('Gradient').length, 0, 'reduced motion has no shimmer');
    assert.equal(state.repeats, repeatsBefore);
    const block = tree.root.findAllByType('AnimatedView')[0];
    assert.equal(block.props.accessibilityElementsHidden, true);
    assert.equal(block.props.importantForAccessibility, 'no-hide-descendants');
    await unmount();

    const heights: number[] = [], selected: string[] = [];
    const stats = {
      wardrobeDataComplete: false, showSkeletons: false, itemCount: 0, totalCount: 0,
      readyOutfits: 0, outfitIdeas: 0, onSelect: (s: string) => selected.push(s),
      onCardLayout: (_stat: string, height: number) => heights.push(height),
    };
    await mount(api.HomeStats, stats);
    let cards = tree.root.findAllByType('Pressable');
    for (const card of cards) {
      const style = card.props.style({ pressed: false }).filter(Boolean).reduce((a: any, b: any) => ({ ...a, ...b }), {});
      assert.equal(style.height, 118);
      card.props.onLayout({ nativeEvent: { layout: { height: style.height } } });
    }
    assert.equal(tree.root.findAllByType('AnimatedText').length, 0, 'unknown is neither zero nor an em dash');
    await React.act(async () => tree.update(React.createElement(api.HomeStats, { ...stats, wardrobeDataComplete: true })));
    const values = tree.root.findAllByType('AnimatedText');
    assert.deepEqual(values.map((n: any) => n.children.join('')), ['0', '0', '0'], 'a real zero is preserved');
    cards = tree.root.findAllByType('Pressable');
    for (const card of cards) {
      const style = card.props.style({ pressed: false }).filter(Boolean).reduce((a: any, b: any) => ({ ...a, ...b }), {});
      card.props.onLayout({ nativeEvent: { layout: { height: style.height } } });
    }
    assert.deepEqual(heights, Array(6).fill(118), 'onLayout geometry is stable before and after data');
    cards[0].props.onPress();
    assert.deepEqual(selected, ['items']);
    await unmount();

    for (const reduced of [false, true]) {
      state.reduced = reduced;
      state.animations = [];
      let completions = 0;
      await mount(api.ArrivalDoors, { onDone: () => { completions++; } });
      if (!reduced) {
        assert.equal(state.haptics, 0, 'no haptic during the hold');
        await clock.advance(250);
        assert.equal(state.haptics, 1, 'haptic starts with the doors opening');
        assert.ok(state.animations.some(a => a.value === 1 && a.duration === 650));
        await clock.advance(650);
      } else {
        assert.equal(tree.root.findAllByType('AnimatedView').length, 1, 'reduced motion is one cross-fade, not sliding panels');
        assert.ok(state.animations.some(a => a.value === 0 && a.duration === 200));
        await clock.advance(200);
      }
      assert.equal(completions, 1, 'onDone arrives within 1.2 seconds');
      tree.root.findByProps({ testID: 'arrival-doors' }).props.onPress();
      await clock.advance(1200);
      assert.equal(completions, 1, 'late callback/tap cannot complete twice');
      await unmount();
    }
    let skips = 0;
    await mount(api.ArrivalDoors, { onDone: () => { skips++; } });
    tree.root.findByProps({ testID: 'arrival-doors' }).props.onPress();
    assert.equal(skips, 1);
    await unmount();

    state.reduced = false;
    state.routes = [];
    api.markFreshSignIn('account-a');
    api.deferArrivalDestination('/add-item', 'account-a', Date.now());
    await mount(api.ArrivalCeremonyHost);
    assert.equal(tree.root.findAllByProps({ testID: 'arrival-doors' }).length, 0, 'Home must paint first');
    await React.act(async () => api.notifyHomeFirstPaint('account:account-a'));
    assert.equal(state.storage.get(api.arrivalSeenKey('account-a')), '1', 'seen flag is written at start');
    assert.ok(tree.root.findAllByProps({ testID: 'arrival-doors' }).length > 0);
    assert.deepEqual(state.routes, [], 'onboarding destination waits for onDone');
    await clock.advance(900);
    assert.deepEqual(state.routes, ['/add-item']);
    await unmount();
    state.routes = [];
    api.markFreshSignIn('account-a');
    await mount(api.ArrivalCeremonyHost);
    await React.act(async () => api.notifyHomeFirstPaint('account:account-a'));
    assert.equal(tree.root.findAllByProps({ testID: 'arrival-doors' }).length, 0, 'same account is seen on this device');
    await unmount();
    state.app.authenticatedUserId = 'account-b';
    api.markFreshSignIn('account-b');
    await mount(api.ArrivalCeremonyHost);
    await React.act(async () => api.notifyHomeFirstPaint('account:account-b'));
    assert.ok(tree.root.findAllByProps({ testID: 'arrival-doors' }).length > 0, 'another account has its own first arrival');
    await clock.advance(1100);
    await unmount();
    state.storage.delete(api.arrivalSeenKey('account-b'));
    await mount(api.ArrivalCeremonyHost);
    await React.act(async () => api.notifyHomeFirstPaint('account:account-b'));
    assert.equal(tree.root.findAllByProps({ testID: 'arrival-doors' }).length, 0, 'cold/session-restore arrival never plays');
    await unmount();
    console.log('Arrival UI: delayed/minimum skeletons, fixed zero cards, reduced motion, bounded doors, account isolation and deferred hand-off passed');
  } finally {
    clock.restore();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
