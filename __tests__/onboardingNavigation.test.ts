import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { mock } from 'node:test';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';
import { appButtonBoundary } from './helpers/appButtonBoundary';
import { UI_TOKENS } from '../constants/uiTokens';

const mocks = {
  params: {} as { guest?: string },
  routes: [] as string[],
  events: [] as string[],
  animationFrames: [] as FrameRequestCallback[],
  progressAnimations: [] as Array<{ value: number; duration: number }>,
  sharedValues: [] as Array<{ value: number }>,
  layouts: [] as Array<{ testID?: string; height: number }>,
  reduceMotion: false,
  freshArrival: false,
  arrivalSeen: false,
  deferredArrival: null as string | null,
  deferredPush: null as ((path: string) => void) | null,
  arrivalRequestFails: false,
  backCalls: 0,
  app: {
    isAuthenticated: false,
    authenticatedUserId: null as string | null,
    profile: {
      name: '',
      bodyType: null,
      faceShape: null,
      eyeColor: null,
      skinTone: null,
      undertone: null,
      styleGoalPrimary: null,
      styleGoalSecondary: null,
      hairColor: null,
      heightBand: null,
      contrastLevel: null,
      defaultMood: null,
      industry: 'unspecified',
      lifePhase: null,
      metalPreference: null,
      constraints: { colorAversions: [] },
      lifestyleWork: 40,
      lifestyleCasual: 40,
      lifestyleEvents: 20,
      lifestyleActive: 0,
      lifestyleBrunch: 0,
      isGuest: false,
    },
    updateProfile: (_updates: Record<string, unknown>) => {},
  },
  savedProfile: null as Record<string, unknown> | null,
};

Object.assign(globalThis, {
  __onboardingNavigationMocks: mocks,
  IS_REACT_ACT_ENVIRONMENT: true,
});
globalThis.requestAnimationFrame = callback => {
  mocks.animationFrames.push(callback);
  return mocks.animationFrames.length;
};

const modules: Record<string, string> = {
  '@/lib/arrivalCeremony': `
    const m=globalThis.__onboardingNavigationMocks;
    export const logArrival=()=>{};
    export const hasPendingFreshSignIn=()=>m.freshArrival;
    export const consumeFreshSignIn=()=>{m.freshArrival=false};
    export const arrivalSeenKey=id=>'arrival-ceremony-seen:'+id;
    export const isArrivalCeremonyDue=({userId,isGuest,freshSignIn,alreadySeen})=>Boolean(userId&&!isGuest&&freshSignIn&&!alreadySeen);
    export const freshSignInTimestamp=()=>1234;
    export const deferArrivalDestination=(path,owner,push)=>{m.deferredArrival=path;m.deferredPush=push};
    export const requestArrivalCover=async()=>{
      if(m.arrivalRequestFails){
        setTimeout(()=>m.deferredPush?.(m.deferredArrival),0);
        throw new Error('simulated arrival cover failure');
      }
    };
  `,
  '@react-native-async-storage/async-storage': `
    export default {
      getItem:async()=>globalThis.__onboardingNavigationMocks.arrivalSeen?'1':null,
      setItem:async()=>{},
    };
  `,
  'react-native': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, {
      ...props,
      onLayout: props.onLayout || (event => {
        if (props.testID) globalThis.__onboardingNavigationMocks.layouts.push({
          testID: props.testID, height: event.nativeEvent.layout.height
        })
      })
    }, children)
    export const View = host('View')
    export const Text = host('Text')
    export const Pressable = host('Pressable')
    export const TextInput = host('TextInput')
    export const ScrollView = host('ScrollView')
    export const Dimensions = { get: () => ({ width: 390, height: 844 }) }
    export const Platform = { OS: 'ios' }
    export const AccessibilityInfo = { announceForAccessibility: () => {} }
    export const StyleSheet = { create: styles => styles, absoluteFill: {} }
  `,
  'expo-router': `
    const m = globalThis.__onboardingNavigationMocks
    export const router = {
      replace: route => { m.routes.push(route); m.events.push('replace:' + route) },
      push: route => { m.routes.push(route); m.events.push('push:' + route) },
      back: () => { m.backCalls++ },
    }
    export const useLocalSearchParams = () => m.params
  `,
  'react-native-keyboard-controller': `
    import React from 'react'
    export const KeyboardAvoidingView = ({ children, ...props }) =>
      React.createElement('KeyboardAvoidingView', {
        ...props,
        onLayout: event => globalThis.__onboardingNavigationMocks.layouts.push({
          testID: 'keyboard-avoiding-view', height: event.nativeEvent.layout.height
        })
      }, children)
  `,
  'expo-status-bar': `export const StatusBar = () => null`,
  'react-native-svg': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    export default host('Svg')
    export const Circle = host('Circle')
    export const Path = host('Path')
    export const Line = host('Line')
    export const Ellipse = host('Ellipse')
    export const Rect = host('Rect')
  `,
  'react-native-safe-area-context': `export const useSafeAreaInsets = () => ({ top: 10, bottom: 10, left: 0, right: 0 })`,
  '@/components/AppButton': appButtonBoundary,
  '@/constants/uiTokens': `
    export const UI_TOKENS={color:{ink:'#0E1116',navy:'#101A2B',ivory:'#F6F2EA',sand:'#EDE6D9',champagne:'#CDB48E',bronze:'#7A5C2E',muted:'#5E5A52'},type:{display:{fontFamily:'CormorantGaramond_500Medium'},ui:{regular:'Inter_400Regular',medium:'Inter_500Medium',semibold:'Inter_600SemiBold'}},radius:{button:16}}
    export const getUiTypeStyles=()=>({display:{fontFamily:'Georgia'}})
  `,
  'expo-font': `export const isLoaded = () => false`,
  '@expo/vector-icons': `
    import React from 'react'
    export const Ionicons = props => React.createElement('Ionicons', props)
  `,
  '@/contexts/AppContext': `
    const m = globalThis.__onboardingNavigationMocks
    export const useApp = () => m.app
  `,
  'expo-haptics': `
    export const impactAsync = async () => {}
    export const selectionAsync = async () => {}
    export const ImpactFeedbackStyle = { Light: 'light', Medium: 'medium' }
  `,
  'react-native-reanimated': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    const chain = { delay: () => chain, duration: () => chain }
    const Animated = { View: host('AnimatedView') }
    export default Animated
    export const FadeInDown = chain
    export const FadeInRight = chain
    export const FadeInUp = chain
    export const useReducedMotion = () => globalThis.__onboardingNavigationMocks.reduceMotion
    export const useSharedValue = value => {
      const ref = React.useRef(null)
      if (ref.current === null) {
        ref.current = { value }
        globalThis.__onboardingNavigationMocks.sharedValues.push(ref.current)
      }
      return ref.current
    }
    export const useAnimatedStyle = create => create()
    export const withRepeat = value => value
    export const withTiming = (value, config = {}) => {
      globalThis.__onboardingNavigationMocks.progressAnimations.push({ value, duration: config.duration ?? 0 })
      return value
    }
    export const withSpring = value => value
    export const Easing = { in: value => value, out: value => value, inOut: value => value, ease: 'ease', quad: 'quad' }
  `,
  '@/constants/lifestyle': `
    export const LIFESTYLE_OPTIONS = [
      { value: 0, label: 'None' }, { value: 20, label: 'Some' },
      { value: 40, label: 'Often' }, { value: 60, label: 'Mostly' }
    ]
    export const LIFESTYLE_SCENARIOS = [{ key: 'work', label: 'Work', desc: '' }]
  `,
  '../lib/responsive': `export const rs = value => value`,
  '@/constants/colors': `export default new Proxy({}, { get: (_, key) => String(key) })`,
  'expo-image': `
    import React from 'react'
    export const Image = ({ children, ...props }) => React.createElement('Image', props, children)
  `,
  'expo-linear-gradient': `
    import React from 'react'
    export const LinearGradient = ({ children, ...props }) => React.createElement('LinearGradient', props, children)
  `,
  'expo-blur': `
    import React from 'react'
    export const BlurView = ({ children, ...props }) => React.createElement('BlurView', props, children)
  `,
};

const boundaryMocks: Plugin = {
  name: 'onboarding-navigation-boundaries',
  setup(build) {
    build.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(modules, args.path)
        ? { path: args.path, namespace: 'onboarding-mock' }
        : undefined);
    build.onLoad({ filter: /.*/, namespace: 'onboarding-mock' }, args =>
      virtualMockModule(modules[args.path]));
    build.onResolve({ filter: /\.(jpg|png)$/ }, args => ({
      path: args.path,
      namespace: 'onboarding-asset',
    }));
    build.onLoad({ filter: /.*/, namespace: 'onboarding-asset' }, () => ({
      contents: 'export default "mock-image"',
      loader: 'js',
    }));
  },
};

const requireFromProject = createRequire(path.join(process.cwd(), 'package.json'));
const renderer = requireFromProject('react-test-renderer') as {
  create: (element: React.ReactElement) => MountedTree;
};
type Node = {
  type?: unknown;
  children: Array<Node | string>;
  props: Record<string, any>;
  findAllByType: (type: string) => Node[];
};
type MountedTree = { root: Node; unmount: () => void };

async function screen(filename: 'welcome.tsx' | 'onboarding.tsx') {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'app', filename)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  });
  const mod: { exports: { default?: React.ComponentType } } = { exports: {} };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports);
  assert.ok(mod.exports.default, `loaded ${filename}`);
  return mod.exports.default;
}

function reset(params: typeof mocks.params = {}) {
  mocks.params = params;
  mocks.routes = [];
  mocks.events = [];
  mocks.animationFrames = [];
  mocks.progressAnimations = [];
  mocks.sharedValues = [];
  mocks.layouts = [];
  mocks.reduceMotion = false;
  mocks.freshArrival = false;
  mocks.arrivalSeen = false;
  mocks.deferredArrival = null;
  mocks.deferredPush = null;
  mocks.arrivalRequestFails = false;
  mocks.app.authenticatedUserId = null;
  mocks.backCalls = 0;
  mocks.savedProfile = null;
  mocks.app.updateProfile = updates => {
    mocks.savedProfile = updates;
    mocks.events.push('save');
  };
  mocks.app.profile = {
    name: '',
    bodyType: null,
    faceShape: null,
    eyeColor: null,
    skinTone: null,
    undertone: null,
    styleGoalPrimary: null,
    styleGoalSecondary: null,
    hairColor: null,
    heightBand: null,
    contrastLevel: null,
    defaultMood: null,
    industry: 'unspecified',
    lifePhase: null,
    metalPreference: null,
    constraints: { colorAversions: [] },
    lifestyleWork: 40,
    lifestyleCasual: 40,
    lifestyleEvents: 20,
    lifestyleActive: 0,
    lifestyleBrunch: 0,
    isGuest: false,
  };
}

async function mount(Component: React.ComponentType): Promise<MountedTree> {
  let tree!: MountedTree;
  await React.act(async () => { tree = renderer.create(React.createElement(Component)); });
  return tree;
}

async function unmount(tree: MountedTree) {
  await React.act(async () => tree.unmount());
}

async function flushAnimationFrames() {
  const frames = mocks.animationFrames.splice(0);
  await React.act(async () => { frames.forEach(frame => frame(0)); });
}

function words(node: Node | string): string {
  return typeof node === 'string' ? node : node.children.map(words).join('');
}

function styleValues(node: Node): Record<string, unknown> {
  const style = node.props.style;
  return Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style ?? {};
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground: string, background: string): number {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function assertSelectedCard(tree: MountedTree, testID: string) {
  const card = tree.root.findAllByType('Pressable').find(node => node.props.testID === testID);
  assert.ok(card, `${testID} is mounted`);
  assert.equal(card.props.accessibilityState.selected, true);
  assert.equal(styleValues(card).backgroundColor, UI_TOKENS.color.sand);
  assert.equal(styleValues(card).borderColor, UI_TOKENS.color.navy);
  assert.equal(styleValues(card).borderWidth, 2);
  const mark = card.findAllByType('View').find(node => node.props.testID === 'onboarding-selected-card-mark');
  assert.ok(mark, `${testID} shows its check marker`);
  assert.equal(styleValues(mark).width, 20);
  assert.equal(styleValues(mark).height, 20);
  assert.equal(styleValues(mark).borderRadius, 10);
  assert.equal(styleValues(mark).backgroundColor, UI_TOKENS.color.navy);
  assert.equal(styleValues(mark).top, 8);
  assert.equal(styleValues(mark).right, 8);
  const check = mark.findAllByType('Ionicons')[0];
  assert.equal(check?.props.color, UI_TOKENS.color.ivory);
  assert.equal(check?.props.name, 'checkmark');
}

function assertCardTextColor(card: Node, label: string, color: string) {
  const text = card.findAllByType('Text').find(node => words(node).trim() === label);
  assert.ok(text, `${label} is rendered inside the selected card`);
  assert.equal(styleValues(text).color, color, `${label} uses the accessible selected text colour`);
}

function assertSelectedChip(tree: MountedTree, label: string) {
  const chip = pressableWithText(tree, label);
  assert.equal(chip.props.accessibilityState.selected, true, `${label} is selected`);
  assert.equal(chip.props.hitSlop, 5, `${label} has a 44dp minimum tap target`);
  assert.equal(styleValues(chip).backgroundColor, UI_TOKENS.color.navy);
  assert.equal(styleValues(chip).borderColor, UI_TOKENS.color.navy);
  const content = chip.findAllByType('View').find(node => node.props.testID === 'onboarding-chip-content');
  assert.ok(content);
  const leading = content.children.find(child => typeof child !== 'string') as Node | undefined;
  assert.ok(leading?.findAllByType('Ionicons').some(node =>
    node.props.testID === 'onboarding-selected-chip-mark'), `${label} shows a leading check`);
  assert.equal(content.findAllByType('Ionicons')[0]?.props.color, UI_TOKENS.color.ivory);
  const text = chip.findAllByType('Text').find(node => words(node).trim() === label);
  assert.equal(styleValues(text!).color, UI_TOKENS.color.ivory);
  assert.equal(styleValues(chip).paddingVertical, 8);
  assert.equal(styleValues(chip).borderRadius, 20);
}

function pressableWithText(tree: MountedTree, text: string): Node {
  const pressables = tree.root.findAllByType('Pressable');
  const found = pressables.find(node => words(node).trim() === text) ??
    pressables.find(node => words(node).includes(text));
  assert.ok(found, `button "${text}" is rendered`);
  return found;
}

function continueButton(tree: MountedTree): Node {
  const button = tree.root.findAllByType('Pressable').find(node => node.props.testID === 'onboarding-continue');
  assert.ok(button, 'the onboarding Continue button is mounted');
  return button;
}

function visibleHelper(tree: MountedTree): Node | undefined {
  return tree.root.findAllByType('Text').find(node => node.props.testID === 'onboarding-continue-helper');
}

function progressFillWidth(tree: MountedTree): string | undefined {
  const fill = tree.root.findAllByType('AnimatedView').find(node => {
    const style = Array.isArray(node.props.style) ? Object.assign({}, ...node.props.style) : node.props.style;
    return typeof style?.width === 'string' && style.width.endsWith('%');
  });
  if (!fill) return undefined;
  const style = Array.isArray(fill.props.style) ? Object.assign({}, ...fill.props.style) : fill.props.style;
  return style.width;
}

async function testOnboardingPhaseA(Onboarding: React.ComponentType) {
  reset({ guest: 'true' });
  const tree = await mount(Onboarding);
  const keyboard = tree.root.findAllByType('KeyboardAvoidingView')[0];
  assert.equal(keyboard.props.behavior, 'padding');
  assert.equal(keyboard.props.keyboardVerticalOffset, 0);
  keyboard.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 720 } } });
  assert.deepEqual(mocks.layouts.at(-1), { testID: 'keyboard-avoiding-view', height: 720 });

  const firstFraction = 0.15 + 0.85 * 1 / 9;
  assert.equal(mocks.sharedValues[0]?.value, firstFraction, 'progress starts at the current step value');
  assert.equal(progressFillWidth(tree), `${firstFraction * 100}%`, 'the first rendered bar is not empty');
  assert.deepEqual(mocks.progressAnimations.at(-1), { value: firstFraction, duration: 280 });
  const initialProgress = tree.root.findAllByType('View').find(node => node.props.testID === 'onboarding-progress');
  assert.equal(initialProgress?.props.accessibilityRole, 'progressbar');
  assert.equal(initialProgress?.props.accessibilityValue.text, 'Step 1 of 9');
  assert.equal(initialProgress?.props.style.height, 6);
  const title = tree.root.findAllByType('Text').find(node => node.props.testID === 'onboarding-step-title');
  assert.equal(styleValues(title!).fontFamily, 'CormorantGaramond_500Medium');
  assert.equal(styleValues(title!).fontSize, 30);
  assert.equal(styleValues(title!).lineHeight, 36);
  assert.equal(styleValues(title!).color, UI_TOKENS.color.ink);
  const subtitle = tree.root.findAllByType('Text').find(node => words(node).startsWith('To begin your personal calibration'));
  assert.equal(subtitle?.props.style.fontFamily, 'Inter_400Regular');
  assert.equal(subtitle?.props.style.fontSize, 15);
  assert.equal(subtitle?.props.style.lineHeight, 22);
  const tracker = tree.root.findAllByType('Text').find(node => node.props.testID === 'onboarding-tracker');
  assert.equal(words(tracker!), 'STEP 1 OF 9');
  assert.equal(tracker?.props.numberOfLines, 1);
  assert.equal(styleValues(tracker!).fontSize, 12);
  assert.equal(styleValues(tracker!).color, UI_TOKENS.color.muted);
  const selectedTextPairs: Array<[string, string]> = [
    [UI_TOKENS.color.navy, UI_TOKENS.color.sand],
    [UI_TOKENS.color.bronze, UI_TOKENS.color.sand],
    [UI_TOKENS.color.ivory, UI_TOKENS.color.navy],
    [UI_TOKENS.color.muted, UI_TOKENS.color.ivory],
  ];
  for (const [foreground, background] of selectedTextPairs) {
    assert.ok(contrastRatio(foreground, background) >= 4.5,
      `${foreground} on ${background} meets the 4.5:1 contrast minimum`);
  }
  assert.equal(tree.root.findAllByType('Pressable').find(node => node.props.hitSlop === 12)?.props.style.width, 44);
  assert.equal(tree.root.findAllByType('TextInput')[0].props.placeholderTextColor, '#5E5A52');

  const expectedHints = [
    'Add your name to continue',
    'Choose one to continue',
    'Choose one to continue',
    'Choose a skin tone and an undertone to continue',
    'Choose a primary style to continue',
  ];
  const helperSlot = () => tree.root.findAllByType('View').find(node => node.props.testID === 'onboarding-helper-slot');
  const assertHelper = (text: string) => {
    const helper = visibleHelper(tree);
    assert.equal(helper && words(helper), text);
    assert.equal(helper?.props.accessibilityLiveRegion, 'polite');
    assert.equal(helper?.props.style.fontSize, 14);
    assert.equal(helper?.props.style.lineHeight, 18);
    assert.equal(helper?.props.style.color, '#5E5A52');
    assert.equal(helper?.props.style.textAlign, 'center');
    assert.equal(continueButton(tree).props.accessibilityState.disabled, true);
    assert.equal(continueButton(tree).props.accessibilityHint, text);
  };

  assertHelper(expectedHints[0]);
  const reservedSlot = helperSlot();
  assert.equal(reservedSlot?.props.style.height, 36);
  reservedSlot?.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 36 } } });
  await React.act(async () => tree.root.findAllByType('TextInput')[0].props.onChangeText('Ava'));
  assert.equal(visibleHelper(tree), undefined, 'helper disappears when name enables Continue');
  assert.equal(continueButton(tree).props.disabled, false);
  assert.equal(continueButton(tree).props.accessibilityHint, undefined);
  const enabledSlot = helperSlot();
  assert.equal(enabledSlot?.props.style.height, 36, 'the reserved footer space stays the same');
  enabledSlot?.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 36 } } });
  assert.deepEqual(mocks.layouts.filter(event => event.testID === 'onboarding-helper-slot').map(event => event.height), [36, 36]);

  for (let step = 0; step < 9; step++) {
    const currentTracker = tree.root.findAllByType('Text').find(node => node.props.testID === 'onboarding-tracker');
    assert.equal(words(currentTracker!), `STEP ${step + 1} OF 9`, `step ${step + 1} tracker stays on one line with no suffix`);
    assert.equal(currentTracker?.props.numberOfLines, 1);
    const topBar = tree.root.findAllByType('View').find(node => node.props.testID === 'onboarding-top-bar');
    assert.deepEqual(styleValues(topBar!), {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    });
    const currentTitle = tree.root.findAllByType('Text').find(node => node.props.testID === 'onboarding-step-title');
    assert.equal(styleValues(currentTitle!).fontFamily, 'CormorantGaramond_500Medium');
    assert.equal(styleValues(currentTitle!).fontSize, 30);
    assert.equal(styleValues(currentTitle!).lineHeight, 36);
    const fraction = 0.15 + 0.85 * (step + 1) / 9;
    if (step === 0) {
      assert.equal(progressFillWidth(tree), `${fraction * 100}%`, 'initial progress renders before animation');
    } else {
      assert.equal(mocks.progressAnimations.at(-1)?.value, fraction, `step ${step + 1} animation uses the progress formula`);
    }
    const progress = tree.root.findAllByType('View').find(node => node.props.testID === 'onboarding-progress');
    assert.equal(progress?.props.accessibilityValue.text, `Step ${step + 1} of 9`);
    assert.equal(styleValues(progress!).height, 6);
    assert.equal(styleValues(progress!).width, '100%');
    assert.ok(fraction >= 0.24 - Number.EPSILON, `step ${step + 1} starts at or above 24%`);
    assert.equal(step === 8 ? fraction === 1 : fraction < 1, true);

    if (step === 0) {
      await React.act(async () => continueButton(tree).props.onPress());
    } else if (step === 1) {
      assertHelper(expectedHints[1]);
      await React.act(async () => pressableWithText(tree, 'Hourglass').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-body-hourglass');
      assertCardTextColor(pressableWithText(tree, 'Hourglass'), 'Hourglass', UI_TOKENS.color.navy);
      assertCardTextColor(pressableWithText(tree, 'Hourglass'), 'Balanced shoulders & hips, defined waist', UI_TOKENS.color.navy);
      assert.equal(visibleHelper(tree), undefined);
      assert.equal(continueButton(tree).props.disabled, false);
      await React.act(async () => continueButton(tree).props.onPress());
    } else if (step === 2) {
      assert.equal(visibleHelper(tree), undefined, 'optional face-shape step has no helper');
      await React.act(async () => pressableWithText(tree, 'Round').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-face-round');
      assertCardTextColor(pressableWithText(tree, 'Round'), 'Round', UI_TOKENS.color.navy);
      assertCardTextColor(pressableWithText(tree, 'Round'), 'Equal width and length, soft angles', UI_TOKENS.color.navy);
      const skip = pressableWithText(tree, "Skip — I'll decide later");
      assert.equal(skip.props.testID, 'onboarding-skip-face');
      assert.equal(skip.props.buttonStyle.minHeight, 48);
      assert.equal(skip.props.labelStyle.color, UI_TOKENS.color.muted);
      assert.equal(skip.props.labelStyle.textDecorationLine, 'underline');
      await React.act(async () => skip.props.onPress());
    } else if (step === 3) {
      assertHelper(expectedHints[2]);
      await React.act(async () => pressableWithText(tree, 'Blue').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-eye-blue');
      assertCardTextColor(pressableWithText(tree, 'Blue'), 'Blue', UI_TOKENS.color.navy);
      assert.equal(visibleHelper(tree), undefined);
      assert.equal(continueButton(tree).props.disabled, false);
      await React.act(async () => continueButton(tree).props.onPress());
    } else if (step === 4) {
      assertHelper(expectedHints[3]);
      await React.act(async () => pressableWithText(tree, 'Light').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-skin-light');
      assertCardTextColor(pressableWithText(tree, 'Light'), 'Light', UI_TOKENS.color.navy);
      assertHelper('Now choose an undertone to continue');
      await React.act(async () => pressableWithText(tree, 'Neutral').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-undertone-neutral');
      assertCardTextColor(pressableWithText(tree, 'Neutral'), 'Neutral', UI_TOKENS.color.navy);
      assertCardTextColor(pressableWithText(tree, 'Neutral'), 'Mix of blue & green veins', UI_TOKENS.color.navy);
      assert.equal(visibleHelper(tree), undefined);
      assert.equal(continueButton(tree).props.disabled, false);
      await React.act(async () => continueButton(tree).props.onPress());
    } else if (step === 5) {
      assertHelper(expectedHints[4]);
      await React.act(async () => pressableWithText(tree, 'Youthful').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-style-youthful');
      const youthfulCard = pressableWithText(tree, 'Youthful');
      assertCardTextColor(youthfulCard, 'Youthful', UI_TOKENS.color.navy);
      assertCardTextColor(youthfulCard, 'Fresh, trendy, energetic looks', UI_TOKENS.color.navy);
      const primaryText = youthfulCard.findAllByType('Text').find(node => words(node).trim() === 'Primary');
      assert.equal(styleValues(primaryText!).color, UI_TOKENS.color.bronze);
      const primaryBadge = youthfulCard.findAllByType('View').find(node =>
        styleValues(node).backgroundColor === UI_TOKENS.color.sand);
      assert.ok(primaryBadge, 'Primary badge sits on the sand selected-card fill');
      await React.act(async () => pressableWithText(tree, 'Romantic').props.onPress());
      assertSelectedCard(tree, 'onboarding-card-style-romantic');
      assertCardTextColor(pressableWithText(tree, 'Romantic'), 'Romantic', UI_TOKENS.color.navy);
      const romanticCard = pressableWithText(tree, 'Romantic');
      const secondaryText = romanticCard.findAllByType('Text').find(node => words(node).trim() === 'Secondary');
      assert.equal(styleValues(secondaryText!).color, UI_TOKENS.color.navy);
      assert.equal(visibleHelper(tree), undefined);
      assert.equal(continueButton(tree).props.disabled, false);
      await React.act(async () => continueButton(tree).props.onPress());
    } else if (step === 6) {
      assert.equal(visibleHelper(tree), undefined, 'lifestyle step has no helper');
      for (const label of ['None', 'Some', 'Often', 'Mostly']) {
        await React.act(async () => pressableWithText(tree, label).props.onPress());
        assertSelectedChip(tree, label);
      }
      const skip = pressableWithText(tree, 'Skip — use defaults');
      assert.equal(skip.props.testID, 'onboarding-skip-lifestyle');
      assert.equal(skip.props.buttonStyle.minHeight, 48);
      assert.equal(skip.props.labelStyle.color, UI_TOKENS.color.muted);
      assert.equal(skip.props.labelStyle.textDecorationLine, 'underline');
      await React.act(async () => pressableWithText(tree, 'Skip — use defaults').props.onPress());
    } else if (step === 7) {
      assert.equal(visibleHelper(tree), undefined, 'finishing-touches step has no helper');
      for (const label of ['Average', 'Medium', 'Rose gold', 'Other', 'None']) {
        await React.act(async () => pressableWithText(tree, label).props.onPress());
        assertSelectedChip(tree, label);
      }
      const skip = pressableWithText(tree, "Skip for now — I'll add these later");
      assert.equal(skip.props.testID, 'onboarding-skip-finishing');
      assert.equal(skip.props.buttonStyle.minHeight, 48);
      assert.equal(skip.props.labelStyle.color, UI_TOKENS.color.muted);
      assert.equal(skip.props.labelStyle.textDecorationLine, 'underline');
      await React.act(async () => pressableWithText(tree, "Skip for now — I'll add these later").props.onPress());
    } else {
      assert.equal(visibleHelper(tree), undefined, 'final step has no helper');
      assert.equal(continueButton(tree).props.disabled, false);
      assert.ok(tree.root.findAllByType('Text').some(node => words(node).includes('Add a dress, or a top and a bottom, to see your first verdict.')));
    }

    if (step < 8) {
      assert.equal(mocks.progressAnimations.at(-1)?.duration, 280, 'step transitions animate for 280ms');
    }
  }
  assert.equal(mocks.progressAnimations.at(-1)?.value, 1, 'last step animation reaches exactly 100%');
  await unmount(tree);

  reset();
  mocks.reduceMotion = true;
  const reducedMotionTree = await mount(Onboarding);
  await React.act(async () => reducedMotionTree.root.findAllByType('TextInput')[0].props.onChangeText('Ava'));
  await React.act(async () => continueButton(reducedMotionTree).props.onPress());
  assert.equal(mocks.progressAnimations.at(-1)?.duration, 0, 'reduced motion jumps between steps');
  await unmount(reducedMotionTree);

  reset();
  Object.assign(mocks.app.profile, {
    name: 'Ava', bodyType: 'pear', eyeColor: 'blue', skinTone: null,
    undertone: 'cool', styleGoalPrimary: 'romantic', onboardingProgressStep: 4,
  });
  const missingSkinTree = await mount(Onboarding);
  assert.ok(missingSkinTree.root.findAllByType('Text').some(node => words(node).includes('STEP 5 OF 9')));
  assertHelperOnTree(missingSkinTree, 'Now choose a skin tone to continue');
  await React.act(async () => pressableWithText(missingSkinTree, 'Light').props.onPress());
  assert.equal(visibleHelper(missingSkinTree), undefined, 'selecting the missing skin tone enables Continue');
  assert.equal(continueButton(missingSkinTree).props.disabled, false);
  await unmount(missingSkinTree);
}

function assertHelperOnTree(tree: MountedTree, text: string) {
  const helper = visibleHelper(tree);
  assert.equal(helper && words(helper), text);
  assert.equal(helper?.props.accessibilityLiveRegion, 'polite');
  assert.equal(continueButton(tree).props.accessibilityState.disabled, true);
  assert.equal(continueButton(tree).props.accessibilityHint, text);
}

async function testFirstPieceRouting(Onboarding: React.ComponentType) {
  for (const guest of [undefined, 'true'] as const) {
    reset(guest ? { guest } : {});
    Object.assign(mocks.app.profile, {
      name: 'Ava',
      bodyType: 'pear',
      eyeColor: 'blue',
      skinTone: 'light',
      undertone: 'cool',
      styleGoalPrimary: 'romantic',
      onboardingProgressStep: 8,
    });
    const tree = await mount(Onboarding);
    assert.ok(tree.root.findAllByType('Text').some(node => words(node).includes("You're all set.")));
    assert.ok(tree.root.findAllByType('Text').some(node => words(node).includes('Add a dress, or a top and a bottom, to see your first verdict.')));
    assert.equal(continueButton(tree).props.accessibilityState.disabled, false);
    assert.ok(tree.root.findAllByType('Pressable').some(node => node.props.testID === 'onboarding-continue' &&
      words(node).includes('Add your first piece')));

    await React.act(async () => continueButton(tree).props.onPress());
    assert.deepEqual(mocks.events, ['save', 'replace:/(tabs)'], 'save happens before replacing into Home tabs');
    assert.deepEqual(mocks.routes, ['/(tabs)']);
    assert.equal(mocks.savedProfile?.onboardingComplete, true);
    assert.equal(mocks.savedProfile?.onboardingProgressStep, null);
    assert.equal(mocks.savedProfile?.isGuest, guest ? true : undefined);
    await flushAnimationFrames();
    assert.deepEqual(mocks.events, ['save', 'replace:/(tabs)', 'push:/add-item']);
    assert.deepEqual(mocks.routes, ['/(tabs)', '/add-item']);
    await unmount(tree);
  }
  for (const seen of [false, true]) {
    reset();
    mocks.app.authenticatedUserId = 'new-account';
    mocks.freshArrival = true;
    mocks.arrivalSeen = seen;
    Object.assign(mocks.app.profile, {
      name: 'Ava', bodyType: 'pear', eyeColor: 'blue', skinTone: 'light',
      undertone: 'cool', styleGoalPrimary: 'romantic', onboardingProgressStep: 8,
    });
    const tree = await mount(Onboarding);
    await React.act(async () => continueButton(tree).props.onPress());
    assert.deepEqual(mocks.events, ['save', 'replace:/(tabs)']);
    await flushAnimationFrames();
    if (seen) {
      assert.deepEqual(mocks.events, ['save', 'replace:/(tabs)', 'push:/add-item']);
      assert.equal(mocks.deferredArrival, null, 'already seen retains the U-4 hand-off');
    } else {
      assert.deepEqual(mocks.events, ['save', 'replace:/(tabs)'], 'no premature push during the ceremony');
      assert.equal(mocks.deferredArrival, '/add-item', 'the root onDone owns the deferred push');
    }
    await unmount(tree);
  }

  reset();
  mocks.app.authenticatedUserId = 'new-account';
  mocks.freshArrival = true;
  mocks.arrivalRequestFails = true;
  Object.assign(mocks.app.profile, {
    name: 'Ava', bodyType: 'pear', eyeColor: 'blue', skinTone: 'light',
    undertone: 'cool', styleGoalPrimary: 'romantic', onboardingProgressStep: 8,
  });
  const failedCeremony = await mount(Onboarding);
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await React.act(async () => continueButton(failedCeremony).props.onPress());
    assert.deepEqual(mocks.routes, ['/(tabs)'], 'a ceremony error does not block Home navigation');
    await React.act(async () => { mock.timers.tick(0); });
    assert.deepEqual(mocks.routes, ['/(tabs)', '/add-item'], 'the fallback still pushes the first-item screen');
  } finally {
    mock.timers.reset();
  }
  await unmount(failedCeremony);
}

async function main() {
  const [Welcome, Onboarding] = await Promise.all([
    screen('welcome.tsx'),
    screen('onboarding.tsx'),
  ]);

  reset();
  const welcome = await mount(Welcome);
  assert.ok(welcome.root.findAllByType('Text').some(node => words(node).includes('Your wardrobe,')));
  assert.ok(welcome.root.findAllByType('Text').some(node => words(node).includes('considered.')));
  assert.ok(!welcome.root.findAllByType('Text').some(node => words(node).includes('Takes about 2 minutes')));
  await React.act(async () => pressableWithText(welcome, 'Start your style profile').props.onPress());
  assert.deepEqual(mocks.routes, ['/onboarding?guest=true'], 'Get started replaces Welcome with onboarding');
  await unmount(welcome);

  mocks.params = { guest: 'true' };
  const onboarding = await mount(Onboarding);
  const backButton = onboarding.root.findAllByType('Pressable').find(node => node.props.hitSlop === 12);
  assert.ok(backButton, 'guest onboarding displays its back button');
  await React.act(async () => backButton.props.onPress());
  assert.deepEqual(mocks.routes, ['/onboarding?guest=true', '/welcome'], 'first-step back replaces to Welcome');
  assert.equal(mocks.backCalls, 0, 'first-step back does not require navigation history');
  await unmount(onboarding);

  reset();
  const signInWelcome = await mount(Welcome);
  const signInLink = signInWelcome.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'welcome-sign-in');
  assert.equal(signInLink?.props.accessibilityLabel, 'Already have an account? Sign in');
  await React.act(async () => signInLink?.props.onPress());
  assert.deepEqual(mocks.routes, ['/sign-in'], 'Welcome still routes existing users to sign-in');
  await unmount(signInWelcome);

  reset({ guest: 'true' });
  const laterStep = await mount(Onboarding);
  const nameInput = laterStep.root.findAllByType('TextInput')[0];
  await React.act(async () => nameInput.props.onChangeText('Ava'));
  await React.act(async () => pressableWithText(laterStep, 'Continue').props.onPress());
  assert.ok(laterStep.root.findAllByType('Text').some(node => words(node).includes('STEP 2 OF 9')));
  const laterBackButton = laterStep.root.findAllByType('Pressable').find(node => node.props.hitSlop === 12);
  assert.ok(laterBackButton);
  await React.act(async () => laterBackButton.props.onPress());
  assert.ok(laterStep.root.findAllByType('Text').some(node => words(node).includes('STEP 1 OF 9')));
  assert.deepEqual(mocks.routes, [], 'later-step back remains inside onboarding');
  assert.equal(mocks.backCalls, 0);
  await unmount(laterStep);

  reset();
  Object.assign(mocks.app.profile, {
    name: 'Ava',
    bodyType: 'pear',
  });
  const returningUser = await mount(Onboarding);
  assert.ok(returningUser.root.findAllByType('Text').some(node => words(node).includes('STEP 4 OF 9')));
  assert.ok(returningUser.root.findAllByType('Text').some(node => words(node).includes('Eye Colour')));
  for (let i = 0; i < 3; i++) {
    const backButton = returningUser.root.findAllByType('Pressable').find(node => node.props.hitSlop === 12);
    assert.ok(backButton);
    await React.act(async () => backButton.props.onPress());
  }
  assert.equal(returningUser.root.findAllByType('TextInput')[0].props.value, 'Ava', 'saved answers remain prefilled when navigating back');
  await unmount(returningUser);

  const requiredFieldGaps = [
    { field: 'name', missing: '', step: 0, title: 'May we have your name?' },
    { field: 'bodyType', missing: null, step: 1, title: 'Body Shape' },
    { field: 'eyeColor', missing: null, step: 3, title: 'Eye Colour' },
    { field: 'skinTone', missing: null, step: 4, title: 'Skin Tone & Undertone' },
    { field: 'undertone', missing: null, step: 4, title: 'Skin Tone & Undertone' },
    { field: 'styleGoalPrimary', missing: null, step: 5, title: 'Style Goals' },
  ] as const;
  const savedAnswers = {
    name: 'Ava',
    bodyType: 'pear',
    faceShape: 'round',
    eyeColor: 'blue',
    skinTone: 'light',
    undertone: 'cool',
    styleGoalPrimary: 'romantic',
    styleGoalSecondary: 'bold',
    lifestyleWork: 20,
    lifestyleCasual: 40,
    lifestyleEvents: 20,
    lifestyleActive: 0,
    lifestyleBrunch: 0,
    hairColor: 'blonde',
    heightBand: 'tall',
    contrastLevel: 'high',
    defaultMood: 'joyful',
    industry: 'tech',
    lifePhase: 'pregnancy',
    metalPreference: 'silver',
    constraints: { colorAversions: ['orange'] },
  };
  for (const { field, missing, step, title } of requiredFieldGaps) {
    reset();
    Object.assign(mocks.app.profile, savedAnswers, { [field]: missing });

    const resumed = await mount(Onboarding);
    assert.ok(
      resumed.root.findAllByType('Text').some(node => words(node).includes(`STEP ${step + 1} OF 9`)),
      `missing ${field} resumes at step ${step + 1}`,
    );
    assert.ok(
      resumed.root.findAllByType('Text').some(node => words(node).includes(title)),
      `missing ${field} displays its required question`,
    );

    if (field === 'name') {
      const nameInput = resumed.root.findAllByType('TextInput')[0];
      assert.equal(nameInput.props.value, '');
      await React.act(async () => nameInput.props.onChangeText(savedAnswers.name));
    } else if (field === 'bodyType') {
      await React.act(async () => pressableWithText(resumed, 'Pear').props.onPress());
    } else if (field === 'eyeColor') {
      await React.act(async () => pressableWithText(resumed, 'Blue').props.onPress());
    } else if (field === 'skinTone') {
      await React.act(async () => pressableWithText(resumed, 'Light').props.onPress());
    } else if (field === 'undertone') {
      await React.act(async () => pressableWithText(resumed, 'Cool').props.onPress());
    } else {
      await React.act(async () => pressableWithText(resumed, 'Romantic').props.onPress());
    }

    while (!resumed.root.findAllByType('Text').some(node => words(node).trim() === 'Add your first piece')) {
      await React.act(async () => pressableWithText(resumed, 'Continue').props.onPress());
    }
    await React.act(async () => pressableWithText(resumed, 'Add your first piece').props.onPress());
    await flushAnimationFrames();
    assert.deepEqual(
      mocks.savedProfile && Object.fromEntries(
        Object.keys(savedAnswers).map(key => [key, mocks.savedProfile?.[key]]),
      ),
      savedAnswers,
      `resuming for missing ${field} preserves every previously saved answer`,
    );
    await unmount(resumed);
  }

  reset();
  Object.assign(mocks.app.profile, {
    name: 'Ava',
    bodyType: 'pear',
    eyeColor: 'blue',
    skinTone: 'light',
    undertone: 'cool',
    styleGoalPrimary: 'romantic',
  });
  const fullyAnswered = await mount(Onboarding);
  assert.ok(fullyAnswered.root.findAllByType('Text').some(node => words(node).includes('STEP 1 OF 9')));
  await unmount(fullyAnswered);

  await testOnboardingPhaseA(Onboarding);
  await testFirstPieceRouting(Onboarding);
  console.log('Onboarding navigation and Phase A helper, progress, keyboard, and first-item route passed');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
