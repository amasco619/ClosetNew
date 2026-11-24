import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { createRequire } from "node:module";

const globalForTesting = globalThis as any;
globalForTesting.IS_REACT_ACT_ENVIRONMENT = true;
const component = readFileSync("components/AppButton.tsx", "utf8");
const tokens = readFileSync("constants/uiTokens.ts", "utf8");

assert.match(component, /STITCH_DELAY_MS = 250/);
assert.match(component, /STITCH_MINIMUM_MS = 600/);
assert.match(component, /SUCCESS_HOLD_MS = 650/);
assert.match(component, /await wait\(Math\.max\(Math\.max\(0, successHoldMs\), minimumRemaining\)\)/);
assert.match(component, /status === "loading" && stitchVisible && !reducedMotion/);
assert.match(component, /if \(STITCHED_VARIANTS\.has\(variant\)\)/);
assert.match(component, /onDone\?\.\(\)/);
assert.match(component, /onError\?\.\(error\)/);
assert.doesNotMatch(component, /throw error/);
assert.match(component, /leadingIcon\?: ReactNode/);
assert.match(component, /trailingIcon\?: ReactNode/);
assert.match(component, /subLabel\?: string/);
assert.match(component, /onDark\?: boolean/);
assert.match(component, /static\?: boolean/);
assert.match(component, /if \(result === false\)/);
assert.match(component, /setStatus\("idle"\)/);
assert.match(component, /locked\.current/);
assert.match(component, /useReducedMotion\(\)/);
assert.match(component, /reducedMotion \|\| status !== "loading"/);
assert.match(component, /timers\.current\.forEach\(clearTimeout\)/);
assert.match(component, /strokeDasharray=\{status === "success" \|\| reducedMotion \? undefined : "6 5"\}/);
assert.match(component, /withTiming\(0\.98/);
assert.match(component, /accessibilityState=\{\{ busy: status === "loading", disabled: pressDisabled \}\}/);
assert.match(component, /AccessibilityInfo\.announceForAccessibility\(successLabel \?\? label\)/);
assert.match(component, /pendingWaits\.current\.forEach\(resolve => resolve\(\)\)/);
assert.match(tokens, /champagne: "#CDB48E"/);
assert.match(tokens, /gold: "#B8935A"/);
assert.match(tokens, /fontFamily: "CormorantGaramond_500Medium"/);
assert.match(tokens, /fontFamily: "Inter_600SemiBold"/);

const requireFromProject = createRequire(`${process.cwd()}/package.json`);
const renderer = requireFromProject("react-test-renderer") as any;
const originalLoad = (requireFromProject("node:module") as any)._load;
let reducedMotion = false;
const host = (type: string) => (props: any) => React.createElement(type, props, props.children);
const nativeMock = {
  AccessibilityInfo: { announceForAccessibility: () => undefined },
  Pressable: host("Pressable"),
  StyleSheet: { create: (styles: unknown) => styles },
  Text: host("Text"),
  View: host("View"),
};
const animatedMock = {
  __esModule: true,
  default: { View: host("AnimatedView"), Text: host("AnimatedText") },
  cancelAnimation: () => undefined,
  Easing: { linear: "linear", cubic: "cubic", out: (value: unknown) => value },
  runOnJS: (fn: (...args: any[]) => void) => fn,
  useAnimatedStyle: (style: () => unknown) => style(),
  useReducedMotion: () => reducedMotion,
  useSharedValue: (value: unknown) => React.useRef({ value }).current,
  withRepeat: (value: unknown) => value,
  withSequence: (...values: unknown[]) => values[values.length - 1],
  withTiming: (value: unknown, _options?: unknown, callback?: (finished: boolean) => void) => {
    callback?.(true);
    return value;
  },
};
const svgMock = {
  __esModule: true,
  default: host("Svg"),
  Circle: host("Circle"),
  Path: host("Path"),
};

(requireFromProject("node:module") as any)._load = function (request: string, ...args: any[]) {
  if (request === "react-native") return nativeMock;
  if (request === "react-native-reanimated") return animatedMock;
  if (request === "react-native-svg") return svgMock;
  if (request === "expo-haptics") {
    return { ImpactFeedbackStyle: { Light: "light" }, impactAsync: async () => undefined };
  }
  return originalLoad.call(this, request, ...args);
};
const { AppButton } = requireFromProject("./components/AppButton");
(requireFromProject("node:module") as any)._load = originalLoad;

let clock = 1000;
let nextTimerId = 0;
const timers = new Map<number, { at: number; callback: () => void }>();
const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;
const originalNow = Date.now;
globalThis.setTimeout = ((callback: (...args: unknown[]) => void, delay = 0) => {
  const id = ++nextTimerId;
  timers.set(id, { at: clock + Number(delay), callback: () => callback() });
  return id as unknown as ReturnType<typeof setTimeout>;
}) as typeof globalThis.setTimeout;
globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
  timers.delete(id as unknown as number);
}) as typeof globalThis.clearTimeout;
Date.now = () => clock;

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

async function advance(ms: number) {
  const target = clock + ms;
  await React.act(async () => {
    while (true) {
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, timer] = due;
      timers.delete(id);
      clock = timer.at;
      timer.callback();
      await flush();
    }
    clock = target;
    await flush();
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function mount(props: Record<string, unknown>) {
  let tree: any;
  await React.act(async () => {
    tree = renderer.create(React.createElement(AppButton, { label: "Continue", testID: "btn", ...props }));
  });
  return tree;
}

async function press(tree: any) {
  let result!: Promise<void>;
  await React.act(async () => {
    result = tree.root.findByProps({ testID: "btn" }).props.onPress();
    void result.catch(() => undefined);
    await flush();
  });
  return result;
}

function labelTranslateY(tree: any, label: string): number {
  const node = tree.root.findAll((candidate: any) => candidate.type === "AnimatedText")
    .find((candidate: any) => candidate.children.join("") === label);
  const style = node?.props.style as any[];
  return style?.[2]?.transform?.[0]?.translateY ?? 0;
}

async function runComponentChecks() {
  // Fast work skips stitching, but an explicit success label still honours its
  // shorter success hold without the stitch minimum.
  const fastWork = deferred<void>();
  let fastDone = false;
  let tree = await mount({
    onPress: () => fastWork.promise,
    loadingLabel: "Working",
    successLabel: "Finished quickly",
    successHoldMs: 350,
    onDone: () => { fastDone = true; },
  });
  const fastTask = await press(tree);
  assert.equal(labelTranslateY(tree, "Working"), 0);
  await advance(249);
  assert.equal(labelTranslateY(tree, "Working"), 0);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 0);
  await React.act(async () => {
    fastWork.resolve();
    await flush();
  });
  assert.equal(tree.root.findAll((node: any) => node.type === "AnimatedText")
    .some((node: any) => node.children.join("") === "Finished quickly"), true);
  assert.equal(fastDone, false);
  await advance(349);
  assert.equal(fastDone, false);
  await advance(1);
  await fastTask;
  assert.equal(fastDone, true);
  assert.equal(timers.size, 0);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 0);
  assert.equal(tree.root.findAll((node: any) => node.type === "AnimatedText")
    .some((node: any) => node.children.join("") === "Finished quickly"), false);
  await React.act(async () => tree.unmount());

  // Secondary async controls retain loading, but never schedule a stitch or its hold.
  const secondaryWork = deferred<void>();
  let secondaryDone = false;
  tree = await mount({
    variant: "secondary",
    onPress: () => secondaryWork.promise,
    loadingLabel: "Working",
    onDone: () => { secondaryDone = true; },
  });
  const secondaryTask = await press(tree);
  assert.equal(timers.size, 0);
  await advance(400);
  assert.equal(tree.root.findByProps({ testID: "btn" }).props.accessibilityState.busy, true);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 0);
  const settleTime = clock;
  secondaryWork.resolve();
  await React.act(async () => { await secondaryTask; });
  assert.equal(secondaryDone, true);
  assert.equal(clock, settleTime);
  assert.equal(timers.size, 0);
  assert.equal(tree.root.findAll((node: any) => node.type === "AnimatedText")
    .some((node: any) => node.children.join("") === "Completed"), false);
  await React.act(async () => tree.unmount());

  // The stitch appears only at 250ms and remains for a full 600ms; success
  // then holds for 650ms before onDone.
  const work = deferred<void>();
  let done = false;
  tree = await mount({
    onPress: () => work.promise,
    loadingLabel: "Saving",
    successLabel: "Saved",
    successHoldMs: 0,
    trailingIcon: React.createElement("ForwardArrow"),
    onDone: () => { done = true; },
  });
  const task = await press(tree);
  await advance(249);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 0);
  await advance(1);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 1);
  work.resolve();
  await React.act(async () => { await flush(); });
  assert.ok(tree.root.findAll((node: any) => node.type === "AnimatedText")
    .some((node: any) => node.children.join("") === "Saved"));
  const successCheck = tree.root.findByType("Svg");
  const trailingArrow = tree.root.findByType("ForwardArrow");
  assert.equal(successCheck.parent, trailingArrow.parent.parent);
  assert.ok(
    successCheck.parent.children.indexOf(successCheck) <
    successCheck.parent.children.indexOf(trailingArrow.parent),
    "trailing icon follows the success check in the shared label row",
  );
  await advance(599);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 1);
  assert.equal(done, false);
  await advance(1);
  assert.equal(done, true);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 0);
  await task;
  await React.act(async () => tree.unmount());

  const noSuccessWork = deferred<void>();
  tree = await mount({
    onPress: () => noSuccessWork.promise,
    loadingLabel: "Checking…",
    showSuccess: false,
    successHoldMs: 0,
  });
  const noSuccessTask = await press(tree);
  await advance(250);
  noSuccessWork.resolve();
  await React.act(async () => { await flush(); });
  assert.equal(tree.root.findByProps({ testID: "btn" }).props.accessibilityState.busy, true);
  assert.equal(tree.root.findAllByType("Svg").length, 1, "no-success mode has only the stitch SVG, not a success mark");
  await advance(599);
  assert.equal(tree.root.findByProps({ testID: "btn" }).props.accessibilityState.busy, true);
  await advance(1);
  await noSuccessTask;
  assert.equal(tree.root.findByProps({ testID: "btn" }).props.accessibilityState.busy, false);
  await React.act(async () => tree.unmount());

  // The default 650ms success hold begins as soon as work resolves.
  const defaultHoldWork = deferred<void>();
  let defaultHoldDone = false;
  tree = await mount({
    onPress: () => defaultHoldWork.promise,
    onDone: () => { defaultHoldDone = true; },
  });
  const defaultHoldTask = await press(tree);
  await advance(250);
  defaultHoldWork.resolve();
  await React.act(async () => { await flush(); });
  assert.equal(defaultHoldDone, false);
  await advance(649);
  assert.equal(defaultHoldDone, false);
  await advance(1);
  assert.equal(defaultHoldDone, true);
  await defaultHoldTask;
  await React.act(async () => tree.unmount());

  // A cancelled async operation returns to idle without success.
  let cancelDone = false;
  tree = await mount({
    onPress: async () => false,
    successLabel: "Finished",
    successHoldMs: 0,
    onDone: () => { cancelDone = true; },
  });
  await press(tree);
  assert.equal(cancelDone, false);
  assert.equal(tree.root.findAll((node: any) => node.type === "AnimatedText")
    .some((node: any) => node.children.join("") === "Finished"), false);
  await React.act(async () => tree.unmount());

  // Locking is immediate, including before React has committed the busy state.
  const lockedWork = deferred<void>();
  let calls = 0;
  tree = await mount({ onPress: () => { calls += 1; return lockedWork.promise; } });
  const firstPress = tree.root.findByProps({ testID: "btn" }).props.onPress();
  const secondPress = tree.root.findByProps({ testID: "btn" }).props.onPress();
  await secondPress;
  assert.equal(calls, 1);
  await React.act(async () => tree.unmount());
  lockedWork.resolve();
  await firstPress;

  // Rejections reach onError without escaping the native press event.
  const rejection = new Error("cancelled by provider");
  let captured: unknown;
  tree = await mount({
    onPress: async () => { throw rejection; },
    onError: (error: unknown) => { captured = error; },
  });
  const rejectedTask = await press(tree);
  await rejectedTask;
  assert.equal(captured, rejection);
  await React.act(async () => tree.unmount());

  // An unmount during minimum stitch visibility clears its timer and suppresses onDone.
  const unmountWork = deferred<void>();
  let unmountDone = false;
  tree = await mount({
    onPress: () => unmountWork.promise,
    onDone: () => { unmountDone = true; },
  });
  const unmountTask = await press(tree);
  await advance(250);
  unmountWork.resolve();
  await React.act(async () => { await flush(); });
  await React.act(async () => tree.unmount());
  await unmountTask;
  assert.equal(unmountDone, false);
  assert.equal(timers.size, 0);

  // Static onboarding buttons await work and lock duplicate submissions without motion.
  const staticWork = deferred<void>();
  let staticCalls = 0;
  tree = await mount({
    static: true,
    onPress: () => { staticCalls += 1; return staticWork.promise; },
  });
  const staticButton = tree.root.findByProps({ testID: "btn" });
  const staticFirst = staticButton.props.onPress();
  await staticButton.props.onPress();
  assert.equal(staticCalls, 1);
  assert.equal(staticButton.props.accessibilityState.busy, false);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 0);
  staticWork.resolve();
  await staticFirst;
  await React.act(async () => tree.unmount());

  // Reduced motion keeps the progress line but omits the moving needle.
  reducedMotion = true;
  const reducedWork = deferred<void>();
  tree = await mount({ onPress: () => reducedWork.promise });
  const reducedTask = await press(tree);
  await advance(250);
  assert.equal(tree.root.findAllByProps({ testID: "btn-stitch" }).length, 1);
  assert.equal(tree.root.findAllByProps({ testID: "btn-needle" }).length, 0);
  await React.act(async () => tree.unmount());
  reducedWork.resolve();
  await reducedTask;
  reducedMotion = false;
}

runComponentChecks().finally(() => {
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
  Date.now = originalNow;
});
