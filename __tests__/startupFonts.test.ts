import assert from "node:assert/strict";
import { createRequire } from "node:module";
import React, { useRef } from "react";
import { reportError } from "../shared/observability";
import { useStartupFontDeadline } from "../shared/startup-fonts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const renderer = createRequire(`${process.cwd()}/package.json`)("react-test-renderer");
const events: string[] = [];
const errors: string[] = [];
const originalInfo = console.info;
const originalError = console.error;

function captureLogs(): void {
  events.length = 0;
  errors.length = 0;
  console.info = (...parts: unknown[]) => events.push(parts.join(" "));
  console.error = (...parts: unknown[]) => errors.push(parts.join(" "));
}

function restoreLogs(): void {
  console.info = originalInfo;
  console.error = originalError;
}

function structuredErrorEvents(): string[] {
  return errors.filter(line => line.includes('"type":"error"'));
}

function makeClock() {
  let now = 1000;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void; cancelled: boolean }>();
  const originalNow = Date.now;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;

  Date.now = () => now;
  globalThis.setTimeout = ((callback: TimerHandler, delay = 0) => {
    const id = nextId++;
    timers.set(id, { at: now + Number(delay), callback: callback as () => void, cancelled: false });
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((timer: ReturnType<typeof setTimeout>) => {
    const entry = timers.get(Number(timer));
    if (entry) entry.cancelled = true;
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
    restore() {
      Date.now = originalNow;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    },
  };
}

let consumerRenders = 0;
let consumerMounts = 0;

function FontConsumers({ fontsLoaded }: { fontsLoaded: boolean }) {
  const mounted = useRef(false);
  if (!mounted.current) {
    mounted.current = true;
    consumerMounts++;
  }
  consumerRenders++;
  return React.createElement("View", { fontsLoaded },
    React.createElement("Text", { testID: "app-button", fontFamily: "Inter_600SemiBold", fontsLoaded }),
    React.createElement("Text", { testID: "serif-screen", fontFamily: "CormorantGaramond_500Medium", fontsLoaded }),
  );
}

function StartupHarness({ fontsLoaded, fontError }: { fontsLoaded: boolean; fontError: Error | null }) {
  const deadlineReached = useStartupFontDeadline(fontsLoaded, fontError);
  if (!fontsLoaded && !fontError && !deadlineReached) return null;
  return React.createElement(FontConsumers, { fontsLoaded });
}

async function mount(props: { fontsLoaded: boolean; fontError: Error | null }) {
  let tree!: ReturnType<typeof renderer.create>;
  await React.act(async () => {
    tree = renderer.create(React.createElement(StartupHarness, props));
  });
  return tree;
}

async function update(tree: ReturnType<typeof renderer.create>, props: { fontsLoaded: boolean; fontError: Error | null }) {
  await React.act(async () => tree.update(React.createElement(StartupHarness, props)));
}

async function main() {
  const clock = makeClock();
  captureLogs();
  try {
    let tree = await mount({ fontsLoaded: false, fontError: null });
    clock.advance(2999);
    assert.equal(events.length, 0, "fonts loading before the deadline produces no event");
    await update(tree, { fontsLoaded: true, fontError: null });
    clock.advance(1);
    assert.equal(events.length, 0, "fonts loaded before 3 seconds cancels the deadline event");
    await React.act(async () => tree.unmount());

    tree = await mount({ fontsLoaded: false, fontError: null });
    await React.act(async () => clock.advance(3000));
    assert.equal(tree.root.findByProps({ testID: "app-button" }).props.fontsLoaded, false,
      "the app renders with system-font fallback after the deadline");
    assert.equal(events.length, 1, "deadline produces exactly one informational event");
    assert.equal(structuredErrorEvents().length, 0, "deadline does not produce an error event");
    const deadline = JSON.parse(events[0]);
    assert.equal(deadline.operation, "startup_fonts");
    assert.equal(deadline.reason, "deadline");
    assert.equal(deadline.elapsedMs, 3000);
    assert.equal(deadline.fontsLoaded, false);
    assert.equal(deadline.severity, "warning");

    const rendersBeforeLateLoad = consumerRenders;
    const mountsBeforeLateLoad = consumerMounts;
    await update(tree, { fontsLoaded: true, fontError: null });
    assert.equal(events.length, 2, "late completion produces one late_load event");
    const lateLoad = JSON.parse(events[1]);
    assert.equal(lateLoad.reason, "late_load");
    assert.equal(lateLoad.elapsedMs, 3000);
    assert.equal(lateLoad.fontsLoaded, true);
    assert.equal(consumerRenders, rendersBeforeLateLoad + 1, "font consumers re-render when loaded faces become available");
    assert.equal(consumerMounts, mountsBeforeLateLoad, "late font completion does not remount the visible screen");
    assert.equal(tree.root.findByProps({ testID: "app-button" }).props.fontFamily, "Inter_600SemiBold");
    assert.equal(tree.root.findByProps({ testID: "serif-screen" }).props.fontFamily, "CormorantGaramond_500Medium");
    await React.act(async () => tree.unmount());

    tree = await mount({ fontsLoaded: false, fontError: null });
    const rejection = new Error("Font registration failed");
    await update(tree, { fontsLoaded: false, fontError: rejection });
    clock.advance(3000);
    assert.equal(events.length, 2, "a rejected load emits no deadline or late-load info event");
    assert.equal(structuredErrorEvents().length, 1, "a rejected load emits exactly one error event");
    const errorEvent = JSON.parse(structuredErrorEvents()[0]);
    assert.equal(errorEvent.errorType, "Error");
    assert.equal(errorEvent.errorMessage, "Font registration failed");
    assert.equal(errorEvent.operation, "startup_fonts");
    assert.ok(tree.root.findByProps({ testID: "app-button" }), "the app still renders after a rejected font load");
    await React.act(async () => tree.unmount());

    let safeOutput = "";
    const previousError = console.error;
    console.error = (...parts: unknown[]) => { safeOutput += parts.join(" "); };
    reportError(new Error("access_token=private-value"), "startup_fonts", {
      dependency: "expo_fonts",
      errorMessage: "access_token=private-value",
    });
    console.error = previousError;
    assert.ok(!safeOutput.includes("private-value"), "font error messages redact token-like values");

    console.log("Startup font lifecycle checks passed.");
  } finally {
    restoreLogs();
    clock.restore();
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
