import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { build, type Plugin } from 'esbuild';
import React from 'react';
import type { WardrobeItem } from '../constants/types';
import type { CheckLookDisplayResult } from '../lib/checkLookClient';
import { CHECK_LOOK_DAILY_LIMIT_MESSAGE } from '../constants/checkLookConfig';
import { UI_TOKENS } from '../constants/uiTokens';
import { CHECK_LOOK_UNAVAILABLE_COPY } from '../lib/checkLook';
import { appButtonBoundary } from './helpers/appButtonBoundary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks: Record<string, string> = {
  '@react-native-async-storage/async-storage': `export default {getItem:async()=>null,setItem:async()=>{}};`,
  '@/components/AppButton': appButtonBoundary,
  '@expo/vector-icons': `import React from 'react'; export const Feather=props=>React.createElement('Icon',props);
    export const Ionicons=props=>React.createElement('Icon',props);`,
  '@/components/GarmentTile': `import React from 'react'; export const GarmentTile=props=>React.createElement('GarmentTile',props);`,
  'react-native-keyboard-controller': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const scrollHost=name=>React.forwardRef((props,ref)=>{
      React.useImperativeHandle(ref,()=>({
        scrollTo:options=>globalThis.__CHECK_LOOK_SCROLL_CALLS__?.push({id:props.testID,...options}),
        flashScrollIndicators:()=>globalThis.__CHECK_LOOK_FLASH_CALLS__?.push(props.testID),
      }),[props.testID]);
      return React.createElement(name,props,props.children);
    });
    const KeyboardAvoidingView=({children,...props})=>{
      const [keyboardHeight,setKeyboardHeight]=React.useState(0);
      React.useEffect(()=>{
        globalThis.__CHECK_LOOK_KEYBOARD_HEIGHT__=keyboardHeight;
        globalThis.__CHECK_LOOK_SET_KEYBOARD_HEIGHT__=setKeyboardHeight;
        return ()=>{globalThis.__CHECK_LOOK_SET_KEYBOARD_HEIGHT__=undefined};
      },[keyboardHeight]);
      return React.createElement('KeyboardAvoidingView',{...props,testKeyboardPadding:keyboardHeight},children);
    };
    export {KeyboardAvoidingView};
    export const KeyboardAwareScrollView=scrollHost('KeyboardAwareScrollView');`,
  'react-native-reanimated': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const transition=name=>({duration:ms=>({name,durationMs:ms})});
    const Animated={View:host('AnimatedView')};
    export default Animated;
    export const FadeIn=transition('FadeIn'),FadeOut=transition('FadeOut'),
      SlideInDown=transition('SlideInDown'),SlideOutDown=transition('SlideOutDown');
    export const useReducedMotion=()=>globalThis.__CHECK_LOOK_REDUCED_MOTION__===true;`,
  './query-client': `export class ApiRequestError extends Error {}
    export const authenticatedApiRequest=()=>{
      globalThis.__CHECK_LOOK_FEEDBACK_POSTS__=(globalThis.__CHECK_LOOK_FEEDBACK_POSTS__||0)+1;
      throw Error('Unexpected feedback request');
    };`,
  'react-native': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const scrollHost=React.forwardRef((props,ref)=>{
      React.useImperativeHandle(ref,()=>({
        scrollTo:options=>globalThis.__CHECK_LOOK_SCROLL_CALLS__?.push({id:props.testID,...options}),
        flashScrollIndicators:()=>globalThis.__CHECK_LOOK_FLASH_CALLS__?.push(props.testID),
      }),[props.testID]);
      return React.createElement('ScrollView',props,props.children);
    });
    const FlatList=({data=[],renderItem,keyExtractor,initialNumToRender=10,numColumns=1,...props})=>
      React.createElement('FlatList',{...props,data,initialNumToRender,numColumns},
        data.slice(0,initialNumToRender*numColumns).map((item,index)=>
          React.cloneElement(renderItem({item,index}),{key:keyExtractor?.(item,index)??String(index)})));
    export const View=host('View'),Text=host('Text'),Pressable=host('Pressable'),
      ScrollView=scrollHost,Modal=host('Modal'),TextInput=host('TextInput');
    export const AccessibilityInfo={setAccessibilityFocus:node=>globalThis.__CHECK_LOOK_FOCUS_CALLS__?.push(node)};
    export const findNodeHandle=()=>1;
    export const Dimensions={get:()=>({width:400,height:800})};
    export {FlatList};
    export const Keyboard={dismiss(){}};
    export const Platform={get OS(){return globalThis.__CHECK_LOOK_TEST_PLATFORM__||'web'},select:options=>options.default};
    export const LayoutAnimation={configureNext(config){globalThis.__CHECK_LOOK_LAYOUT_ANIMATIONS__?.push(config.duration)}};
    export const StyleSheet={create:value=>value,absoluteFill:{position:'absolute',top:0,right:0,bottom:0,left:0}};`,
  'expo-font': `export const isLoaded=()=>true;`,
  'react-native-safe-area-context': `import React from 'react';
    const SafeAreaProvider=({children,...props})=>React.createElement('SafeAreaProvider',props,children);
    export {SafeAreaProvider};
    export const useSafeAreaInsets=()=>globalThis.__CHECK_LOOK_SAFE_AREA_INSETS__||{top:0,bottom:0,left:0,right:0};`,
  '@/constants/colors': `const Colors={primary:'#101826',secondary:'#D0B892',sage:'#8AA39B',background:'#F5F3F0',cardBackground:'#FFFFFF',textSecondary:'#626A73',textLight:'#9CA3AF',textOnDark:'#F5F3F0',border:'#E8E5E0',garmentStudioTop:'#F3F0EB',overlay:'rgba(16,24,38,.5)',success:'#6AAF7B',warning:'#E0A84D',error:'#D4605A'};export default Colors;`,
  '@/constants/wardrobeLabels': `export const wardrobeItemDisplayName=(colour,subtype)=>colour+' '+subtype;export const wardrobeValueLabel=value=>value;`,
  '@/lib/lookCardPresentation': `export const isHeadwearSubtype=value=>['gele','headwrap','head-scarf','headscarf','stole','hat','sunhat','cap'].includes(value);`,
  'react-native-svg': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const Svg=host('Svg');export default Svg;export const Path=host('Path');`,
};
let previewBuildEnabled = false;
const plugin: Plugin = {
  name: 'check-look-native-fixtures',
  setup(bundle) {
    bundle.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'fixture' } : undefined,
    );
    bundle.onLoad({ filter: /CheckMyLookSheet\.tsx$/ }, args => ({
      contents: readFileSync(args.path, 'utf8').replace(
        'const CHECK_LOOK_PREVIEW_ENABLED = false;',
        `const CHECK_LOOK_PREVIEW_ENABLED = ${previewBuildEnabled};`,
      ),
      loader: 'tsx',
      resolveDir: path.dirname(args.path),
    }));
    bundle.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
      contents: mocks[args.path], loader: 'js', resolveDir: process.cwd(),
    }));
  },
};

async function main() {
  const layoutDurations: number[] = [];
  const focusCalls: number[] = [];
  const scrollCalls: Array<Record<string, unknown>> = [];
  const flashCalls: string[] = [];
  Object.assign(globalThis, {
    __CHECK_LOOK_TEST_PLATFORM__: 'ios',
    __CHECK_LOOK_REDUCED_MOTION__: false,
    __CHECK_LOOK_SAFE_AREA_INSETS__: { top: 0, bottom: 24, left: 0, right: 0 },
    __CHECK_LOOK_LAYOUT_ANIMATIONS__: layoutDurations,
    __CHECK_LOOK_FOCUS_CALLS__: focusCalls,
    __CHECK_LOOK_SCROLL_CALLS__: scrollCalls,
    __CHECK_LOOK_FLASH_CALLS__: flashCalls,
    __CHECK_LOOK_FEEDBACK_POSTS__: 0,
    requestAnimationFrame: (callback: (time: number) => void) => { callback(0); return 1; },
    cancelAnimationFrame: () => {},
  });
  const outfitsSource = readFileSync('app/(tabs)/outfits.tsx', 'utf8');
  const parentUpgradeStart = outfitsSource.indexOf('const requestCheckLookUpgrade = useCallback');
  const parentUpgradeEnd = outfitsSource.indexOf('const runCheckMyLook', parentUpgradeStart);
  const parentUpgrade = outfitsSource.slice(parentUpgradeStart, parentUpgradeEnd);
  assert.ok(parentUpgradeStart >= 0 && parentUpgradeEnd > parentUpgradeStart);
  assert.ok(parentUpgrade.indexOf('closeCheckMyLook();') < parentUpgrade.indexOf("router.push('/premium')"),
    'the real Looks screen closes the sheet before navigating to Premium');
  assert.match(outfitsSource, /onUpgrade=\{requestCheckLookUpgrade\}/,
    'the mounted sheet remains connected to the real Looks screen upgrade hand-off');
  assert.match(outfitsSource, /conciergeControls:\s*\{\s*gap:\s*20/);
  assert.match(outfitsSource, /conciergeControlsEmpty:\s*\{\s*marginTop:\s*20/);
  assert.match(outfitsSource, /CHECK_LOOK_DAILY_LIMIT_MESSAGE/,
    'local Free quota uses the shared copy constant');
  assert.match(outfitsSource, /setCheckLookFreeRemaining\(CHECK_LOOK_FREE_VERDICTS_PER_DAY\)/,
    'opening the sheet keeps the existing optimistic allowance default');
  assert.equal(
    CHECK_LOOK_DAILY_LIMIT_MESSAGE,
    'Your Free plan includes 5 look checks a day. Please try again tomorrow.',
  );
  const bundled = await build({
    stdin: {
      contents: `
        export {CheckMyLookSheet, VERDICT_EYEBROW} from './components/CheckMyLookSheet';
      `,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    define: { __DEV__: 'true' },
    plugins: [plugin], external: ['react', 'react/jsx-runtime'],
  });
  const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(
    requireProject, module, module.exports,
  );
  const VERDICT_EYEBROW = module.exports.VERDICT_EYEBROW as string;
  assert.equal(VERDICT_EYEBROW, "THE ATELIER'S VERDICT");
  const Component = module.exports.CheckMyLookSheet as React.ComponentType<{
    visible: boolean;
    items: WardrobeItem[];
    isPremium: boolean;
    freeRemaining: number;
    allowanceLoading: boolean;
    membershipLoading: boolean;
    membershipUnavailable: boolean;
    groups: Array<Record<string, unknown>>;
    constraints?: Record<string, unknown>;
    checking: boolean;
    weatherTemperatureC?: number | null;
    result: CheckLookDisplayResult | null;
    error?: string | null;
    onOpen(): void;
    onClose(): void;
    onCheck(request?: unknown): void;
    onSavePrintColours(itemId: string, colours: string[]): Promise<void>;
    onRetryMembership(): void;
    onUpgrade(): void;
    onClearResult(): void;
    coOrdOwnerId?: string;
    onLinkCoOrd?(top: WardrobeItem, bottom: WardrobeItem): Promise<void>;
  }>;
  const renderer = requireProject('react-test-renderer');
  let upgradeCalls = 0;
  let checkCalls = 0;
  let lastCheckRequest: unknown;
  let membershipRetries = 0;
  let sheetCloseCalls = 0;
  let screen!: {
    root: { findAllByType(type: string): Array<{ props: Record<string, unknown>; children: unknown[] }> };
    update(element: React.ReactElement): void;
    unmount(): void;
  };
  const props: React.ComponentProps<typeof Component> = {
      visible: true, items: [], isPremium: false, freeRemaining: 5,
      allowanceLoading: false, membershipLoading: false, membershipUnavailable: false,
      groups: [{
        id: 'marked-set', relationshipType: 'coordinated_set',
        confirmationStatus: 'user_confirmed', members: [{ garmentId: 'test-top' }],
      }],
      checking: false, weatherTemperatureC: null as number | null, result: null,
       onOpen() {}, onClose() { sheetCloseCalls++; }, onCheck(request) { checkCalls++; lastCheckRequest = request; },
      onRetryMembership() { membershipRetries++; },
      onUpgrade() { upgradeCalls++; }, onClearResult() {},
      onSavePrintColours: async () => {},
  };
  await React.act(async () => { screen = renderer.create(React.createElement(Component, props)); });
  assert.equal(screen.root.findAllByType('View')
    .some(node => node.props.testID === 'check-my-look-preview-strip'), false,
  'the developer preview strip is absent when its committed flag is off');
  const pressable = (id: string) => screen.root.findAllByType('Pressable')
    .find(node => node.props.testID === id);
  assert.equal(pressable('check-my-look-paywall'), undefined,
    'old device allowance must not block a server-owned check');
  assert.equal(pressable('check-my-look-submit')?.props.disabled, true,
    'an incomplete selection remains disabled');
  assert.equal((pressable('check-my-look-add-details')?.props.accessibilityState as { expanded?: boolean })?.expanded, false,
    'optional details start collapsed');
  const detailStyle = (pressable('check-my-look-add-details')?.props.style as
    (state: { pressed: boolean }) => unknown)({ pressed: false }) as Array<Record<string, unknown>>;
  assert.equal(detailStyle.some(style => style?.minHeight === 56), true);
  const moreStyle = (pressable('check-my-look-more-occasions')?.props.style as
    (state: { pressed: boolean }) => unknown)({ pressed: false }) as Array<Record<string, unknown>>;
  assert.equal(moreStyle.some(style => style?.minHeight === 48), true,
    'More occasions has a 48 dp target');
  const closeButton = pressable('check-my-look-modal-close');
  assert.equal((closeButton?.props.style as Record<string, unknown>).minHeight, 48);
  const sheetTitle = screen.root.findAllByType('Text')
    .find(node => node.props.accessibilityRole === 'header');
  const titleStyles = sheetTitle?.props.style as Array<Record<string, unknown>>;
  assert.equal(titleStyles.some(style => style?.fontSize === 28), true);
  assert.equal(titleStyles.some(style => String(style?.fontFamily).startsWith('CormorantGaramond')), true,
    'the sheet keeps its 28 pt Cormorant heading');
  assert.equal(pressable('check-my-look-brief-venue'), undefined,
    'venue stays inside the collapsed optional-details section');
  assert.equal(screen.root.findAllByType('KeyboardAvoidingView')
    .some(node => node.props.behavior === 'padding'), true,
  'keyboard-controller padding keeps the action bar above the keyboard');
  const keyboardHeightSetter = (globalThis as typeof globalThis & {
    __CHECK_LOOK_SET_KEYBOARD_HEIGHT__?: (height: number) => void;
  }).__CHECK_LOOK_SET_KEYBOARD_HEIGHT__;
  assert.equal(typeof keyboardHeightSetter, 'function');
  await React.act(async () => { keyboardHeightSetter?.(260); });
  assert.equal(screen.root.findAllByType('KeyboardAvoidingView')
    .find(node => node.props.testID === 'check-my-look-sheet')?.props.testKeyboardPadding, 260,
  'the sticky-sheet wrapper responds to a mocked keyboard-height event');
  assert.equal(screen.root.findAllByType('View')
    .some(node => node.props.testID === 'check-my-look-sticky-bar'), true,
  'the action area is rendered as a separate sticky footer');
  const initialModal = screen.root.findAllByType('Modal')[0];
  assert.equal(initialModal?.props.navigationBarTranslucent, true,
    'the modal allows the safe-area provider to measure behind Android navigation');
  const stickyBar = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-sticky-bar');
  assert.equal((stickyBar?.props.style as Array<Record<string, unknown>>)
    .some(style => style?.paddingBottom === 36), true,
  'the sticky bar uses max(real bottom inset, 16) plus 12 dp');
  const stickyTestIdOrder: string[] = [];
  const collectTestIds = (node: { props: Record<string, unknown>; children: unknown[] }) => {
    if (typeof node.props.testID === 'string') stickyTestIdOrder.push(node.props.testID);
    for (const child of node.children) {
      if (child && typeof child === 'object' && 'props' in child && 'children' in child) {
        collectTestIds(child as { props: Record<string, unknown>; children: unknown[] });
      }
    }
  };
  if (stickyBar) collectTestIds(stickyBar);
  assert.ok(stickyTestIdOrder.indexOf('check-my-look-remaining-count') >= 0 &&
    stickyTestIdOrder.indexOf('check-my-look-remaining-count') < stickyTestIdOrder.indexOf('check-my-look-submit'),
    'the daily allowance appears above the Check this look button');
  const keyboardScroll = screen.root.findAllByType('KeyboardAwareScrollView')[0];
  assert.equal(keyboardScroll.children.some(child =>
    !!child && typeof child === 'object' &&
    (child as { props?: Record<string, unknown> }).props?.testID === 'check-my-look-sticky-bar'), false,
  'the sticky action bar sits outside the scroll container');
  assert.equal(upgradeCalls, 0);
  assert.equal(checkCalls, 0);
  const textContent = () => screen.root.findAllByType('Text').map(node =>
    node.children.map(child => typeof child === 'string' ? child : '').join(''),
  ).join(' ');
  const verdictView = () => screen.root.findAllByType('AnimatedView')
    .find(node => node.props.testID === 'check-my-look-verdict-view');
  const feedbackView = () => screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-look-feedback');
  type EditCheckNode = { props: Record<string, unknown>; children: unknown[] };
  const isEditCheckNode = (value: unknown): value is EditCheckNode =>
    typeof value === 'object' && value !== null && 'props' in value && 'children' in value;
  const editCheckText = (node: EditCheckNode): string => node.children.map(child =>
    typeof child === 'string' ? child : isEditCheckNode(child) ? editCheckText(child) : '',
  ).join('');
  const editCheckTree = (node: EditCheckNode): EditCheckNode[] => [
    node,
    ...node.children.filter(isEditCheckNode).flatMap(editCheckTree),
  ];
  const assertEditPlacement = (branch: string, verdictExpected = true) => {
    const verdictContent = screen.root.findAllByType('View')
      .find(node => node.props.testID === 'check-my-look-verdict-content');
    const bodyEditActions = verdictContent
      ? editCheckTree(verdictContent).filter(node =>
        node.props.accessibilityRole === 'button' && editCheckText(node).trim() === 'Edit this look')
      : [];
    assert.equal(bodyEditActions.length, 0, `${branch} has no body-level Edit this look action`);
    assert.equal(screen.root.findAllByType('Pressable')
      .filter(node => node.props.testID === 'check-my-look-edit-action').length, 0,
    `${branch} has no footer Edit this look action`);
    assert.equal(screen.root.findAllByType('View')
      .some(node => node.props.testID === 'check-my-look-edit-container'), false,
    `${branch} has no empty footer Edit container`);
    assert.equal(screen.root.findAllByType('Text')
      .filter(node => node.props.testID === 'check-my-look-edit-label').length, 0);
    assert.equal(screen.root.findAllByType('Pressable')
      .filter(node => node.props.testID === 'check-my-look-edit-header').length, verdictExpected ? 1 : 0,
    `${branch} ${verdictExpected ? 'keeps the header Edit action' : 'is not a verdict view'}`);
    if (verdictExpected) {
      const stickyBar = screen.root.findAllByType('View')
        .find(node => node.props.testID === 'check-my-look-sticky-bar');
      assert.equal(stickyBar?.children.filter(isEditCheckNode).length, 1,
        `${branch} leaves only the primary action or daily-limit card in the footer`);
    }
    const headerEditLabels = screen.root.findAllByType('Text')
      .filter(node => editCheckText(node).trim() === 'Edit this look');
    assert.equal(headerEditLabels.length, verdictExpected ? 1 : 0,
      `${branch} only shows Edit this look in the header`);
    const eyebrows = screen.root.findAllByType('Text')
      .filter(node => node.props.testID === 'check-my-look-verdict-eyebrow');
    assert.equal(eyebrows.length, verdictExpected ? 1 : 0,
      `${branch} keeps its existing eyebrow visibility`);
    if (verdictExpected) {
      const eyebrow = eyebrows[0];
      assert.equal(editCheckText(eyebrow), VERDICT_EYEBROW,
        `${branch} uses the shared verdict eyebrow`);
      const eyebrowStyles = Array.isArray(eyebrow.props.style)
        ? eyebrow.props.style as Array<Record<string, unknown>>
        : [eyebrow.props.style as Record<string, unknown>];
      assert.ok(eyebrowStyles.some(style => style?.fontSize === 12 &&
        style?.letterSpacing === 1.2 && style?.color === UI_TOKENS.color.bronze &&
        style?.flexShrink === 1),
      `${branch} keeps the tracked 12 pt bronze style and may wrap at large text sizes`);
      assert.equal(eyebrow.props.numberOfLines, undefined,
        `${branch} does not clip the eyebrow at large text sizes`);
      assert.doesNotMatch(textContent(), /YOUR VERDICT|AMODKA’S REVIEW|AMODKA'S REVIEW/);
    }
  };
  const luminance = (hex: string) => {
    const [red, green, blue] = hex.slice(1).match(/../g)!.map(value => parseInt(value, 16) / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return red * 0.2126 + green * 0.7152 + blue * 0.0722;
  };
  for (const color of [
    UI_TOKENS.color.ink, UI_TOKENS.color.verdictWorks, UI_TOKENS.color.bronze, UI_TOKENS.color.bordeaux,
    UI_TOKENS.color.navy, UI_TOKENS.color.muted,
  ]) {
    const foreground = luminance(color), background = luminance(UI_TOKENS.color.ivory);
    const contrast = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    assert.ok(contrast >= 4.5, `${color} has at least 4.5:1 contrast on ivory (${contrast.toFixed(2)}:1)`);
  }
  const text = textContent();
  const entry = pressable('check-my-look-entry');
  assert.ok(entry, 'Check my look entry is rendered');
  assert.equal(screen.root.findAllByType('Icon').some(node => node.props.name === 'eye-outline'), true,
    'entry uses an icon instead of a letter badge');
  const entryStyle = (entry.props.style as (state: { pressed: boolean }) => unknown)({ pressed: false }) as Array<Record<string, unknown>>;
  assert.equal(entryStyle.some(style => style?.borderRadius === 24 && style?.paddingHorizontal === 20), true,
    'entry uses the larger card radius and padding');
  assert.doesNotMatch(text, /Your verdict/);
  assert.match(text, /Free includes 5 look checks a day/);
  assert.doesNotMatch(text, /What works|Worth reconsidering|Possible swaps/);
  assert.ok(text.indexOf('Where are you wearing it?') < text.indexOf('Build your look'),
    'occasion selection comes before the outfit builder');
  const initialOccasionIds = screen.root.findAllByType('Pressable')
    .filter(node => String(node.props.testID ?? '').startsWith('check-my-look-occasion-'))
    .map(node => node.props.testID);
  assert.deepEqual(initialOccasionIds, [
    'check-my-look-occasion-work', 'check-my-look-occasion-interview',
    'check-my-look-occasion-date-select', 'check-my-look-occasion-casual',
    'check-my-look-occasion-wedding', 'check-my-look-occasion-church',
    'check-my-look-occasion-owambe', 'check-my-look-occasion-event',
  ],
  'the collapsed row contains the curated eight occasions');
  assert.ok(pressable('check-my-look-more-occasions'));

  const press = async (id: string) => {
    const node = pressable(id);
    assert.ok(node, `expected ${id}`);
    await React.act(async () => { (node.props.onPress as () => void)(); });
  };
  const pressLabel = async (label: string) => {
    const node = screen.root.findAllByType('Pressable')
      .find(value => value.props.accessibilityLabel === label);
    assert.ok(node, `expected button labelled ${label}`);
    await React.act(async () => { (node.props.onPress as () => void)(); });
  };
  await press('check-my-look-more-occasions');
  assert.equal(screen.root.findAllByType('Pressable')
    .filter(node => String(node.props.testID ?? '').startsWith('check-my-look-occasion-')).length, 17,
  'More occasions reveals the remaining options');
  await press('check-my-look-occasion-travel');
  assert.equal((pressable('check-my-look-more-occasions')?.props.accessibilityState as { expanded?: boolean })?.expanded, true,
    'More occasions remains available after selecting a hidden option');
  assert.equal(screen.root.findAllByType('Pressable')
    .filter(node => node.props.testID === 'check-my-look-occasion-travel').length, 1,
  'the selected hidden occasion is pinned into the visible row, not duplicated');
  await press('check-my-look-occasion-date-select');
  const dateTimeStyle = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-date-time')?.props.style as Record<string, unknown>;
  assert.equal(dateTimeStyle.borderStyle, undefined,
    'Date and time has no stray dashed border');
  assert.equal(screen.root.findAllByType('Pressable')
    .filter(node => node.props.testID === 'check-my-look-occasion-date')
    .every(node => (node.props.accessibilityState as { selected?: boolean }).selected === false), true,
  'Date has no default time selected');
  assert.match(textContent(), /Choose daytime or evening/);
  assert.equal(pressable('check-my-look-submit')?.props.disabled, true,
    'Date cannot be checked before choosing daytime or evening');
  await pressLabel('Date daytime');
  const daytimeSegment = screen.root.findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === 'Date daytime');
  assert.equal((daytimeSegment?.props.accessibilityState as { selected?: boolean } | undefined)?.selected, true);
  assert.equal(pressable('check-my-look-brief-occasion-role'), undefined,
    'role chips stay hidden before an occasion is chosen');
  assert.equal(pressable('check-my-look-brief-time-of-day'), undefined,
    'time-of-day chips stay hidden before an occasion is chosen');
  assert.equal(screen.root.findAllByType('View')
    .some(node => String(node.props.testID ?? '').startsWith('check-my-look-fact-question-')), false,
  'church garment questions stay hidden before an occasion is chosen');
  await press('check-my-look-occasion-church');
  assert.match(textContent(), /Denomination/);
  const denominationField = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-brief-field-denomination');
  assert.ok(denominationField, 'Denomination keeps its compact field');
  assert.equal((denominationField.props.style as Record<string, unknown>).borderStyle, undefined);
  assert.equal((denominationField.props.style as Record<string, unknown>).height, undefined);
  assert.doesNotMatch(textContent(), /Announced colours|Your role|Assigned aso-ebi/);
  const churchChip = pressable('check-my-look-occasion-church');
  assert.equal((churchChip?.props.accessibilityState as { selected?: boolean })?.selected, true);
  const churchChipStyles = (churchChip?.props.style as (state: { pressed: boolean }) => unknown)({
    pressed: false,
  }) as Array<Record<string, unknown>>;
  assert.equal(churchChipStyles.some(style => style?.minHeight === 48 && style?.borderRadius === 16), true,
    'occasion chips use 48 dp height and 16 dp radius');
  assert.equal(churchChipStyles.some(style => style?.backgroundColor === '#101A2B'), true,
    'selected occasion chips use the navy fill');
  const churchLabel = screen.root.findAllByType('Text').find(node => node.children.includes('Church'));
  assert.equal((churchLabel?.props.style as Array<Record<string, unknown>>)
    .some(style => style?.fontSize === 15), true,
  'occasion labels use 15 dp medium text');
  assert.equal(screen.root.findAllByType('Icon').some(node => node.props.name === 'checkmark'), true,
    'selected occasion is not conveyed by colour alone');
  await press('check-my-look-brief-denomination');
  assert.ok(pressable('check-my-look-brief-denomination-not-sure'));
  assert.ok(pressable('check-my-look-brief-denomination-catholic'));
  await press('check-my-look-brief-denomination-not-sure');
  assert.match(textContent(), /Denomination Not sure/);

  await press('check-my-look-occasion-traditional-wedding');
  assert.match(textContent(), /Your role/);
  assert.match(textContent(), /Assigned aso-ebi/);
  assert.ok(pressable('check-my-look-brief-time-of-day'));
  assert.ok(pressable('check-my-look-add-details'));
  assert.equal(pressable('check-my-look-brief-venue'), undefined,
    'Venue and dress code are not mixed into the required occasion details');
  await press('check-my-look-add-details');
  assert.equal(layoutDurations.at(-1), 200, 'Add details expands with the requested 200 ms motion');
  assert.ok(pressable('check-my-look-brief-venue'));
  assert.ok(pressable('check-my-look-brief-dress-code'));
  const dressCodeField = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-brief-field-dress-code');
  assert.ok(dressCodeField, 'Dress code keeps the same compact field style');
  assert.equal((dressCodeField.props.style as Record<string, unknown>).borderStyle, undefined);
  assert.equal((dressCodeField.props.style as Record<string, unknown>).height, undefined);
  assert.doesNotMatch(textContent(), /Denomination/);
  await press('check-my-look-brief-occasion-role');
  for (const value of ['guest', 'family', 'host', 'bridal-party', 'not-sure']) {
    assert.ok(pressable(`check-my-look-brief-occasion-role-${value}`), `role option ${value}`);
  }
  await press('check-my-look-brief-occasion-role-guest');
  await press('check-my-look-brief-time-of-day');
  for (const value of ['daytime', 'evening', 'not-sure']) {
    assert.ok(pressable(`check-my-look-brief-time-of-day-${value}`), `time option ${value}`);
  }
  await press('check-my-look-brief-time-of-day-evening');
  await press('check-my-look-brief-aso-ebi-set');
  assert.ok(pressable('check-my-look-brief-aso-ebi-set-not-sure'));
  assert.ok(pressable('check-my-look-brief-aso-ebi-set-none'));

  await press('check-my-look-occasion-funeral');
  assert.match(textContent(), /Announced colours/);
  assert.match(textContent(), /Assigned group fabric/);
  assert.match(textContent(), /Your role/);
  assert.doesNotMatch(textContent(), /Denomination/);
  if (!pressable('check-my-look-brief-venue')) await press('check-my-look-add-details');
  assert.ok(pressable('check-my-look-brief-time-of-day'));
  await press('check-my-look-brief-occasion-role');
  assert.ok(pressable('check-my-look-brief-occasion-role-not-sure'));
  await press('check-my-look-brief-occasion-role-not-sure');
  await press('check-my-look-brief-time-of-day');
  assert.ok(pressable('check-my-look-brief-time-of-day-not-sure'));
  await press('check-my-look-brief-time-of-day-not-sure');
  await press('check-my-look-brief-announced-colours');
  assert.ok(pressable('check-my-look-brief-announced-colours-not-sure'));
  assert.ok(pressable('check-my-look-brief-announced-colours-none'));
  assert.ok(pressable('check-my-look-brief-colour-red'));
  for (const colour of ['black', 'white', 'grey', 'cream', 'beige', 'camel', 'brown', 'red']) {
    await press(`check-my-look-brief-colour-${colour}`);
  }
  assert.equal(pressable('check-my-look-brief-colour-coral')?.props.disabled, true,
    'additional funeral colours are disabled after eight selections');
  assert.match(textContent(), /Choose up to eight colours/);
  await press('check-my-look-brief-colour-black');
  assert.equal(pressable('check-my-look-brief-colour-coral')?.props.disabled, false,
    'removing a selected colour allows another choice');
  await press('check-my-look-brief-colour-coral');
  await press('check-my-look-brief-announced-colours-not-sure');
  await press('check-my-look-brief-funeral-set');
  assert.ok(pressable('check-my-look-brief-funeral-set-not-sure'));
  assert.ok(pressable('check-my-look-brief-funeral-set-none'));
  assert.ok(pressable('check-my-look-brief-funeral-set-marked-set'));
  assert.ok(pressable('check-my-look-brief-venue'));
  assert.ok(pressable('check-my-look-brief-dress-code'));

  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...props,
      items: [
        { id: 'test-top', photoUri: 'test://top.png', category: 'top', subType: 'blouse', colorFamily: 'navy', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-bottom', photoUri: 'test://bottom', category: 'bottom', subType: 'trousers', colorFamily: 'black', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-hijab', photoUri: 'test://hijab', category: 'jewelry', subType: 'hijab', colorFamily: 'navy', occasionTags: [], seasonTags: [], createdAt: '' },
      ] as WardrobeItem[],
      freeRemaining: 3,
      membershipUnavailable: true,
      coOrdOwnerId: 'test-owner',
      onLinkCoOrd: async () => {},
    }));
  });
  const boardSlotStyles = () => ['dress', 'top', 'bottom', 'shoes', 'layer', 'bag', 'jewellery', 'headwear']
    .map(slot => {
      const style = pressable(`check-my-look-slot-${slot}`)?.props.style as
        (state: { pressed: boolean }) => unknown;
      return style({ pressed: false });
    });
  const closedBoardStyle = boardSlotStyles();
  const boardLayoutAnimations = layoutDurations.length;
  await press('check-my-look-slot-top');
  assert.ok(screen.root.findAllByType('AnimatedView')
    .some(node => node.props.testID === 'check-my-look-picker'),
  'opening a board slot presents the separate picker panel');
  assert.deepEqual(boardSlotStyles(), closedBoardStyle,
    'opening the picker leaves all eight board tile styles unchanged');
  assert.equal(layoutDurations.length, boardLayoutAnimations,
    'opening the picker does not trigger board layout animation');
  const pickerHeader = screen.root.findAllByType('Text')
    .find(node => node.children.join('') === 'Choose a top');
  assert.ok(pickerHeader);
  const pickerPanel = screen.root.findAllByType('AnimatedView')
    .find(node => node.props.testID === 'check-my-look-picker');
  assert.equal((pickerPanel?.props.entering as { name?: string; durationMs?: number }).name, 'SlideInDown');
  assert.equal((pickerPanel?.props.entering as { durationMs?: number }).durationMs, 250);
  assert.ok(pressable('check-my-look-picker-close'));
  assert.ok(screen.root.findAllByType('TextInput')
    .some(node => node.props.testID === 'check-my-look-picker-search'));
  const candidateList = () => screen.root.findAllByType('FlatList')[0];
  assert.equal(candidateList()?.props.numColumns, 3);
  assert.equal(candidateList()?.props.initialNumToRender, 12);
  assert.equal(candidateList()?.props.windowSize, 5);
  let ancestor = (candidateList() as unknown as {
    parent?: { props: Record<string, unknown>; parent?: unknown } | null;
  })?.parent ?? null;
  let nestedInFormScroll = false;
  while (ancestor) {
    if (ancestor.props.testID === 'check-my-look-scroll') nestedInFormScroll = true;
    ancestor = (ancestor.parent as typeof ancestor) ?? null;
  }
  assert.equal(nestedInFormScroll, false,
    'the virtualized grid is not nested inside the form ScrollView');
  const pickerSearch = () => screen.root.findAllByType('TextInput')
    .find(node => node.props.testID === 'check-my-look-picker-search');
  await React.act(async () => { (pickerSearch()?.props.onChangeText as (value: string) => void)('navy'); });
  assert.equal((candidateList()?.props.data as WardrobeItem[]).length, 1,
    'picker search matches a garment colour');
  await React.act(async () => { (pickerSearch()?.props.onChangeText as (value: string) => void)('blouse'); });
  assert.equal((candidateList()?.props.data as WardrobeItem[])[0].id, 'test-top',
    'picker search matches the displayed garment name');
  await React.act(async () => { (pickerSearch()?.props.onChangeText as (value: string) => void)('no match'); });
  assert.ok(screen.root.findAllByType('Text')
    .some(node => node.children.join('') === 'No matching pieces.'));
  await React.act(async () => { (pickerSearch()?.props.onChangeText as (value: string) => void)(''); });
  assert.ok(screen.root.findAllByType('GarmentTile').some(node =>
    node.props.accessibilityLabel === 'Navy blouse cut-out' && node.props.isCutout === true),
  'a stored transparent thumbnail is shown in the picker');
  await press('check-my-look-item-test-top');
  assert.equal(screen.root.findAllByType('AnimatedView')
    .some(node => node.props.testID === 'check-my-look-picker'), false,
  'selecting a new piece closes the picker');
  assert.match(textContent(), /Navy blouse/,
    'the selected piece remains visible in the board summary');
  await press('check-my-look-slot-top');
  await press('check-my-look-item-test-top');
  assert.match(textContent(), /Navy blouse/,
    'tapping the selected piece again closes the picker without deselecting it');
  await press('check-my-look-slot-top');
  await press('check-my-look-picker-clear');
  assert.equal(screen.root.findAllByType('Text')
    .find(node => String(node.props.accessibilityLabel ?? '').startsWith('Selected pieces:'))
    ?.props.accessibilityLabel, 'Selected pieces: none yet',
    'Clear empties the selected board slot');
  await press('check-my-look-slot-top');
  await press('check-my-look-item-test-top');
  await press('check-my-look-slot-bottom');
  await press('check-my-look-item-test-bottom');
  assert.equal(pressable('co-ord-yes')?.props.accessibilityLabel, 'Link as a co-ord set',
    'the manual co-ord link uses the requested quiet prompt');
  const pressables = screen.root.findAllByType('Pressable');
  assert.ok(pressables.findIndex(node => node.props.testID === 'co-ord-yes') <
    pressables.findIndex(node => node.props.testID === 'check-my-look-slot-shoes'),
  'the co-ord link sits immediately after the bottom field and before optional pieces');
  assert.equal(pressable('check-my-look-remove-top')?.props.accessibilityLabel, 'Remove Top',
    'the board remove control uses its slot label');
  assert.equal((pressable('check-my-look-remove-top')?.props.style as Record<string, number>).minHeight, 44,
    'the remove control keeps its requested 44 dp hit area');
  await press('check-my-look-remove-top');
  const boardSummary = () => screen.root.findAllByType('Text')
    .find(node => String(node.props.accessibilityLabel ?? '').startsWith('Selected pieces:'))?.props.accessibilityLabel;
  assert.match(String(boardSummary()), /black trousers/,
    'removing a top keeps the other selected piece');
  assert.doesNotMatch(String(boardSummary()), /Navy blouse/,
    'removing a top clears it from the board summary');
  await press('check-my-look-slot-top');
  await press('check-my-look-item-test-top');
  await press('check-my-look-slot-headwear');
  assert.ok(pressable('check-my-look-item-test-hijab'),
    'covering items can be selected in the headwear slot');
  await press('check-my-look-item-test-hijab');
  assert.equal(pressable('check-my-look-submit')?.props.disabled, true,
    'membership failure blocks an otherwise valid look');
  assert.match(textContent(), /Retry before reviewing this look/);
  await press('check-my-look-membership-retry');
  assert.equal(membershipRetries, 1);
  await press('check-my-look-slot-top');
  await press('check-my-look-item-test-top');
  await press('check-my-look-slot-bottom');
  await press('check-my-look-item-test-bottom');

  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...props,
      items: [
        { id: 'test-top', photoUri: 'test://top', category: 'top', subType: 'blouse', colorFamily: 'navy', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-bottom', photoUri: 'test://bottom', category: 'bottom', subType: 'trousers', colorFamily: 'black', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-jewellery-bracelet', photoUri: 'test://bracelet', category: 'jewelry', subType: 'bracelet', colorFamily: 'gold', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-jewellery-earrings', photoUri: 'test://earrings', category: 'jewelry', subType: 'earrings', colorFamily: 'gold', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-jewellery-necklace', photoUri: 'test://necklace', category: 'jewelry', subType: 'necklace', colorFamily: 'gold', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-jewellery-ring', photoUri: 'test://ring', category: 'jewelry', subType: 'ring', colorFamily: 'gold', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-jewellery-watch', photoUri: 'test://watch', category: 'jewelry', subType: 'watch', colorFamily: 'gold', occasionTags: [], seasonTags: [], createdAt: '' },
        { id: 'test-jewellery-brooch', photoUri: 'test://brooch', category: 'jewelry', subType: 'brooch', colorFamily: 'gold', occasionTags: [], seasonTags: [], createdAt: '' },
      ] as WardrobeItem[],
      freeRemaining: 3,
      membershipUnavailable: false,
    }));
  });
  await press('check-my-look-occasion-interview');
  await press('check-my-look-brief-venue');
  await press('check-my-look-brief-venue-upscale-restaurant');
  await press('check-my-look-brief-dress-code');
  await press('check-my-look-brief-dress-code-conservative');
  await press('check-my-look-slot-top');
  await press('check-my-look-item-test-top');
  await press('check-my-look-slot-bottom');
  await press('check-my-look-item-test-bottom');
  await press('check-my-look-slot-jewellery');
  await press('check-my-look-item-test-jewellery-necklace');
  assert.ok(screen.root.findAllByType('AnimatedView')
    .some(node => node.props.testID === 'check-my-look-picker'),
  'selecting a jewellery piece leaves the grouped picker open');
  await press('check-my-look-item-test-jewellery-earrings');
  await press('check-my-look-item-test-jewellery-bracelet');
  assert.match(textContent(), /3 pieces/, 'the board summarises several jewellery pieces');
  await press('check-my-look-picker-close');
  await press('check-my-look-remove-jewellery');
  assert.match(textContent(), /2 pieces/,
    'removing one jewellery piece preserves the other selected pieces');
  const jewelleryBoardSummary = screen.root.findAllByType('Text')
    .find(node => String(node.props.accessibilityLabel ?? '').startsWith('Selected pieces:'));
  assert.doesNotMatch(String(jewelleryBoardSummary?.props.accessibilityLabel), /gold bracelet/,
    'the removed jewellery ID disappears without clearing the rest');
  await press('check-my-look-slot-jewellery');
  await press('check-my-look-item-test-jewellery-bracelet');
  assert.equal(screen.root.findAllByType('Text')
    .some(node => node.children.join('') === 'Done'), true,
  'the multi-select picker has an explicit Done action');
  await press('check-my-look-picker-close');
  await press('check-my-look-add-details');
  assert.match(textContent(), /Upmarket restaurant · Conservative/,
    'collapsed optional details summarize the selected venue and dress code');
  await press('check-my-look-add-details');
  await press('check-my-look-submit');
  const firstJewelleryRequestIds = (lastCheckRequest as { selection: { itemIds: string[] } })
    .selection.itemIds;
  assert.deepEqual(lastCheckRequest, {
    selection: {
      itemIds: [
        'test-top', 'test-bottom', 'test-jewellery-bracelet',
        'test-jewellery-earrings', 'test-jewellery-necklace',
      ],
      occasion: 'interview',
    },
    brief: {
      context: 'interview', venue: 'upscale-restaurant', dressCode: 'conservative',
    },
  }, 'the transient sheet choices are forwarded with the request');
  await press('check-my-look-slot-jewellery');
  await press('check-my-look-item-test-jewellery-bracelet');
  await press('check-my-look-item-test-jewellery-earrings');
  await press('check-my-look-item-test-jewellery-necklace');
  await press('check-my-look-item-test-jewellery-earrings');
  await press('check-my-look-item-test-jewellery-necklace');
  await press('check-my-look-item-test-jewellery-bracelet');
  await press('check-my-look-picker-close');
  await press('check-my-look-submit');
  assert.deepEqual(
    (lastCheckRequest as { selection: { itemIds: string[] } }).selection.itemIds,
    firstJewelleryRequestIds,
    'the same jewellery set sends the same stable ID order after a different tap order',
  );
  await press('check-my-look-slot-jewellery');
  for (const id of [
    'test-jewellery-bracelet', 'test-jewellery-earrings', 'test-jewellery-necklace',
  ]) await press(`check-my-look-item-${id}`);
  await press('check-my-look-picker-close');
  await press('check-my-look-brief-venue');
  await press('check-my-look-brief-venue-not-sure');
  await press('check-my-look-brief-dress-code');
  await press('check-my-look-brief-dress-code-not-sure');
  await press('check-my-look-submit');
  assert.equal(checkCalls, 3, 'Not sure is optional and never blocks a check');
  await press('check-my-look-brief-venue');
  await press('check-my-look-brief-venue-upscale-restaurant');
  await press('check-my-look-brief-dress-code');
  await press('check-my-look-brief-dress-code-conservative');
  await press('check-my-look-occasion-work');
  assert.equal(pressable('check-my-look-brief-venue')?.props.accessibilityLabel, 'Venue · optional: Choose');
  assert.equal(pressable('check-my-look-brief-dress-code')?.props.accessibilityLabel, 'Dress code · optional: Choose');
  await press('check-my-look-brief-venue');
  await press('check-my-look-brief-venue-workplace');
  await press('check-my-look-brief-dress-code');
  await press('check-my-look-brief-dress-code-business');
  await press('check-my-look-backdrop');
  assert.equal(pressable('check-my-look-brief-venue'), undefined,
    'closing the sheet collapses optional details');
  await press('check-my-look-add-details');
  assert.equal(pressable('check-my-look-brief-venue')?.props.accessibilityLabel, 'Venue · optional: Choose');
  assert.equal(pressable('check-my-look-brief-dress-code')?.props.accessibilityLabel, 'Dress code · optional: Choose');
  await press('check-my-look-occasion-date-select');
  assert.equal(pressable('check-my-look-submit')?.props.disabled, true,
    'the main action is disabled until a Date time is chosen');
  assert.equal(screen.root.findAllByType('Pressable')
    .filter(node => node.props.testID === 'check-my-look-occasion-date').length, 2,
  'the two existing Date option IDs remain on the segmented options');
  await pressLabel('Date daytime');
  await press('check-my-look-submit');
  assert.deepEqual(lastCheckRequest, {
    selection: { itemIds: ['test-top', 'test-bottom'], occasion: 'date-casual' },
    brief: { context: 'date', timeOfDay: 'daytime' },
  }, 'Date daytime keeps the date-casual request value');
  await pressLabel('Date evening');
  await press('check-my-look-submit');
  assert.deepEqual(lastCheckRequest, {
    selection: { itemIds: ['test-top', 'test-bottom'], occasion: 'date-dressy' },
    brief: { context: 'date', timeOfDay: 'evening' },
  }, 'Date evening keeps the date-dressy request value');

  const temperatureInput = () => screen.root.findAllByType('TextInput')
    .find(node => node.props.accessibilityLabel === 'Temperature in degrees Celsius');
  assert.equal(temperatureInput()?.props.value, '', 'no forecast leaves the field empty');
  assert.equal(temperatureInput()?.props.placeholder, 'e.g. 18', 'empty temperature field has a useful placeholder');
  await React.act(async () => {
    screen.update(React.createElement(Component, { ...props, weatherTemperatureC: 19 }));
  });
  assert.equal(temperatureInput()?.props.value, '19', 'cached forecast temperature prefills the editable input');
  assert.match(textContent(), /Current weather: 19 °C/,
    'the forecast is also shown as a quiet hint');
  await React.act(async () => { (temperatureInput()?.props.onChangeText as (value: string) => void)('22'); });
  assert.equal(temperatureInput()?.props.value, '22', 'manual temperature edits replace the forecast value');
  await press('check-my-look-add-details');
  assert.match(textContent(), /22 C/,
    'the collapsed summary tracks the manual temperature');
  await press('check-my-look-add-details');
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...props,
      weatherTemperatureC: null,
      result: { tier: 'free', verdict: 'Not judged', message: "Traditional looks need a stylist's eye. We are still learning these." },
    }));
  });
  const notJudgedText = screen.root.findAllByType('Text').map(node =>
    node.children.map(child => typeof child === 'string' ? child : '').join(''),
  ).join(' ');
  assert.match(notJudgedText, /Traditional looks need a stylist's eye\. We are still learning these\./);
  assert.doesNotMatch(notJudgedText, /What works|Worth reconsidering|Possible swaps/);

  const churchDress = {
    id: 'test-church-dress', photoUri: 'test://dress', category: 'dress' as const,
    subType: 'gown', colorFamily: 'navy', fabric: 'chiffon' as const,
    sleeveLength: 'long' as const, occasionTags: [], seasonTags: [], createdAt: '',
  };
  const consoleErrors: unknown[][] = [];
  const consoleWarnings: unknown[][] = [];
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  console.error = (...args: unknown[]) => { consoleErrors.push(args); originalConsoleError(...args); };
  console.warn = (...args: unknown[]) => { consoleWarnings.push(args); originalConsoleWarn(...args); };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...props, items: [churchDress], freeRemaining: 3, result: null,
    }));
  });
  await press('check-my-look-occasion-church');
  await press('check-my-look-slot-dress');
  await press('check-my-look-item-test-church-dress');
  await press('check-my-look-brief-denomination');
  await press('check-my-look-brief-denomination-anglican');
  const assertInlineFactQuestion = (itemId: string, fact: string, label: string) => {
    const container = screen.root.findAllByType('View')
      .find(node => node.props.testID === `check-my-look-fact-question-${itemId}-${fact}`);
    const questionLabel = screen.root.findAllByType('Text')
      .find(node => node.props.testID === `check-my-look-fact-question-label-${itemId}-${fact}`);
    const options = screen.root.findAllByType('View')
      .find(node => node.props.testID === `check-my-look-fact-question-options-${itemId}-${fact}`);
    assert.ok(container, `${fact} question container is visible`);
    assert.ok(questionLabel, `${fact} question label is visible`);
    assert.ok(options, `${fact} answer chips are shown directly under the label`);
    assert.equal(questionLabel.children.join(''), label);
    assert.equal((container.children[0] as { props: Record<string, unknown> }).props.testID,
      `check-my-look-fact-question-label-${itemId}-${fact}`);
    assert.equal((container.children[1] as { props: Record<string, unknown> }).props.testID,
      `check-my-look-fact-question-options-${itemId}-${fact}`);
    const style = Array.isArray(container.props.style) ? container.props.style : [container.props.style];
    assert.equal(style.some(value => value?.borderStyle === 'dashed'), false,
      `${fact} question has no dashed border`);
    assert.equal(style.some(value => value?.height !== undefined ||
      value?.minHeight !== undefined || value?.flex === 1 || value?.flexGrow !== undefined), false,
    `${fact} question has no fixed or stretched height`);
    const descendants = screen.root.findAllByType('Pressable')
      .filter(node => String(node.props.testID ?? '').startsWith(`check-my-look-fact-${itemId}-${fact}-`));
    assert.ok(descendants.length > 0, `${fact} question exposes answer controls without expanding a row`);
  };
  assertInlineFactQuestion('test-church-dress', 'hemPosition', 'Where does the hem fall on navy gown?');
  const churchQuestion = (fact: string) => screen.root.findAllByType('View')
    .find(node => node.props.testID === `check-my-look-fact-question-test-church-dress-${fact}`);
  const fireQuestionLayout = async (fact: string, y: number, height: number) => {
    const question = churchQuestion(fact);
    assert.ok(question, `${fact} question is mounted`);
    const keyboardScroll = screen.root.findAllByType('KeyboardAwareScrollView')
      .find(node => node.props.testID === 'check-my-look-scroll');
    const questionScrollParent = (question as unknown as {
      parent?: { parent?: { props: Record<string, unknown> } };
    }).parent?.parent;
    assert.ok(keyboardScroll && questionScrollParent?.props.testID === keyboardScroll.props.testID,
      `${fact} question is a direct child with scroll-content-relative coordinates`);
    await React.act(async () => {
      (question.props.onLayout as (event: unknown) => void)({
        nativeEvent: { layout: { x: 0, y, width: 320, height } },
      });
    });
  };
  const initialFormScrollCount = scrollCalls.filter(call => call.id === 'check-my-look-scroll').length;
  await fireQuestionLayout('hemPosition', 220, 180);
  assert.deepEqual(scrollCalls.filter(call => call.id === 'check-my-look-scroll').slice(initialFormScrollCount), [
    { id: 'check-my-look-scroll', y: 204, animated: true },
  ], 'a 640 dp Church question scrolls to its stored content y minus 16 dp');
  const compactWindowHeight = 640;
  const compactScrollViewportHeight = compactWindowHeight - 340;
  assert.ok(204 + compactScrollViewportHeight >= 220 + 180,
    'the supplied 640 dp scroll viewport keeps the question and answer chips above the sticky bar');
  await fireQuestionLayout('hemPosition', 220, 180);
  assert.equal(scrollCalls.filter(call => call.id === 'check-my-look-scroll').length, initialFormScrollCount + 1,
    'repeat layout events do not scroll the same question twice');
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-above-knee'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-at-knee'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-below-knee'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-floor-length'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-not-sure'));
  await press('check-my-look-fact-test-church-dress-hemPosition-at-knee');
  assertInlineFactQuestion('test-church-dress', 'backAndStraps', 'Is the back or strap exposed on navy gown?');
  const beforeSecondQuestion = scrollCalls.filter(call => call.id === 'check-my-look-scroll').length;
  await fireQuestionLayout('backAndStraps', 510, 160);
  assert.deepEqual(scrollCalls.filter(call => call.id === 'check-my-look-scroll').slice(beforeSecondQuestion), [
    { id: 'check-my-look-scroll', y: 494, animated: true },
  ], 'an 800 dp Church question also scrolls from its direct content y');
  const tallWindowHeight = 800;
  const tallScrollViewportHeight = tallWindowHeight - 300;
  assert.ok(494 + tallScrollViewportHeight >= 510 + 160,
    'the supplied 800 dp scroll viewport keeps the question and answer chips above the sticky bar');
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-covered'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-covered-layer'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-no-cover'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-not-sure'));
  await press('check-my-look-fact-test-church-dress-backAndStraps-covered');
  assertInlineFactQuestion('test-church-dress', 'sleeveLining', 'Is navy gown lined?');
  const beforeThirdQuestion = scrollCalls.filter(call => call.id === 'check-my-look-scroll').length;
  await fireQuestionLayout('sleeveLining', 620, 150);
  assert.deepEqual(scrollCalls.filter(call => call.id === 'check-my-look-scroll').slice(beforeThirdQuestion), [
    { id: 'check-my-look-scroll', y: 604, animated: true },
  ], 'each newly mounted Church follow-up scrolls exactly once');
  assert.ok(pressable('check-my-look-fact-test-church-dress-sleeveLining-lined'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-sleeveLining-sheer'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-sleeveLining-not-sure'));
  await press('check-my-look-fact-test-church-dress-sleeveLining-lined');
  await press('check-my-look-submit');
  assert.deepEqual(lastCheckRequest, {
    selection: { itemIds: ['test-church-dress'], occasion: 'event', temperatureC: 22 },
    brief: {
      context: 'church', denomination: 'anglican',
    },
    garmentFacts: {
      'test-church-dress': {
        hemPosition: 'at-or-below-knee', backOrStrapCoverage: 'covered', sleeveLining: 'lined',
      },
    },
  }, 'church chip values map to the transient route garmentFacts structure');

  await press('check-my-look-occasion-casual');
  if ((pressable('check-my-look-add-details')?.props.accessibilityState as { expanded?: boolean })?.expanded !== true) {
    await press('check-my-look-add-details');
  }
  await press('check-my-look-brief-venue');
  await press('check-my-look-brief-venue-place-of-worship');
  assertInlineFactQuestion('test-church-dress', 'hemPosition', 'Where does the hem fall on navy gown?');
  const beforeVenueQuestion = scrollCalls.filter(call => call.id === 'check-my-look-scroll').length;
  await fireQuestionLayout('hemPosition', 400, 180);
  assert.deepEqual(scrollCalls.filter(call => call.id === 'check-my-look-scroll').slice(beforeVenueQuestion), [
    { id: 'check-my-look-scroll', y: 384, animated: true },
  ], 'Place of worship questions use the same native layout path on a 640 dp window');
  const checkLookSource = readFileSync('components/CheckMyLookSheet.tsx', 'utf8');
  assert.match(checkLookSource, /const CHECK_LOOK_PREVIEW_ENABLED = false;/,
    'the preview is committed disabled');
  assert.doesNotMatch(checkLookSource, /measureLayout|\.measure\s*\(/,
    'the screen does not measure question or wrapper refs');
  assert.doesNotMatch(checkLookSource, /\[verdict-layout\]/,
    'the temporary verdict layout log has been removed');
  assert.deepEqual(consoleErrors, [], 'Church and Place of worship questions emit no console.error');
  assert.deepEqual(consoleWarnings, [], 'Church and Place of worship questions emit no console.warn');
  console.error = originalConsoleError;
  console.warn = originalConsoleWarn;

  const unknownDress = { ...churchDress, id: 'test-unknown-dress' };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...props, items: [unknownDress], freeRemaining: 3, result: null,
    }));
  });
  await press('check-my-look-occasion-church');
  await press('check-my-look-slot-dress');
  await press('check-my-look-item-test-unknown-dress');
  await press('check-my-look-brief-denomination');
  await press('check-my-look-brief-denomination-anglican');
  assertInlineFactQuestion('test-unknown-dress', 'hemPosition', 'Where does the hem fall on navy gown?');
  await press('check-my-look-fact-test-unknown-dress-hemPosition-not-sure');
  assertInlineFactQuestion('test-unknown-dress', 'backAndStraps', 'Is the back or strap exposed on navy gown?');
  await press('check-my-look-fact-test-unknown-dress-backAndStraps-not-sure');
  assertInlineFactQuestion('test-unknown-dress', 'sleeveLining', 'Is navy gown lined?');
  await press('check-my-look-fact-test-unknown-dress-sleeveLining-not-sure');
  await press('check-my-look-submit');
  assert.equal(checkCalls, 7, 'Not sure allows the server to ask, without fabricating garment facts');
  assert.deepEqual((lastCheckRequest as { garmentFacts: unknown }).garmentFacts, {
    'test-unknown-dress': { sleeveLining: 'not-sure' },
  }, 'unknown hem and back/strap facts remain absent; explicit lining uncertainty is retained');

  await press('check-my-look-occasion-wedding');
  await press('check-my-look-brief-occasion-role');
  assert.ok(pressable('check-my-look-brief-occasion-role-not-sure'));
  await press('check-my-look-brief-occasion-role-family');
  await press('check-my-look-brief-time-of-day');
  await press('check-my-look-brief-time-of-day-daytime');
  await press('check-my-look-submit');
  assert.deepEqual((lastCheckRequest as { brief: unknown }).brief, {
    context: 'wedding', role: 'family', timeOfDay: 'daytime',
  }, 'the selected optional role and time of day remain transient in the request');
  await press('check-my-look-occasion-owambe');
  await press('check-my-look-brief-occasion-role');
  await press('check-my-look-brief-occasion-role-guest');
  await press('check-my-look-brief-aso-ebi-set');
  await press('check-my-look-brief-aso-ebi-set-none');
  await press('check-my-look-brief-time-of-day');
  await press('check-my-look-brief-time-of-day-evening');
  await press('check-my-look-submit');
  assert.deepEqual((lastCheckRequest as { brief: unknown }).brief, {
    context: 'owambe', role: 'guest', asoEbiGroupId: 'none', timeOfDay: 'evening',
  }, 'Owambe chips use the route brief fields without persistence');
  assert.equal((lastCheckRequest as { garmentFacts?: unknown }).garmentFacts, undefined,
    'church-only facts are cleared when the occasion changes');
  await press('check-my-look-more-occasions');
  await press('check-my-look-occasion-naming-ceremony');
  assert.ok(pressable('check-my-look-brief-occasion-role'));
  assert.ok(pressable('check-my-look-brief-aso-ebi-set'),
    'naming ceremony keeps the role and assigned-set questions');
  await press('check-my-look-occasion-traditional-event');
  assert.equal(pressable('check-my-look-brief-occasion-role'), undefined,
    'traditional event keeps its existing brief-field behavior');
  assert.equal(pressable('check-my-look-brief-aso-ebi-set'), undefined);
  assert.equal(pressable('check-my-look-brief-time-of-day'), undefined);
  const closesBeforeBack = sheetCloseCalls;
  await press('check-my-look-slot-shoes');
  const backModal = screen.root.findAllByType('Modal')[0];
  await React.act(async () => { (backModal?.props.onRequestClose as () => void)(); });
  assert.equal(screen.root.findAllByType('AnimatedView')
    .some(node => node.props.testID === 'check-my-look-picker'), false,
  'Android back closes the piece panel first');
  assert.equal(sheetCloseCalls, closesBeforeBack,
    'closing the piece panel does not close the Check my look sheet');
  await React.act(async () => { (screen.root.findAllByType('Modal')[0]?.props.onRequestClose as () => void)(); });
  assert.equal(sheetCloseCalls, closesBeforeBack + 1,
    'the next Android back closes the main sheet');
  await React.act(async () => { screen.unmount(); });

  const shortsTop = {
    id: 'test-shorts-top', photoUri: 'test://top', category: 'top' as const,
    subType: 'blouse', colorFamily: 'navy', sleeveLength: 'long' as const,
    occasionTags: [], seasonTags: [], createdAt: '',
  };
  const shortsBottom = {
    id: 'test-church-shorts', photoUri: 'test://shorts', category: 'bottom' as const,
    subType: 'shorts', colorFamily: 'black', occasionTags: [], seasonTags: [], createdAt: '',
  };
  await React.act(async () => {
    screen = renderer.create(React.createElement(Component, {
      ...props, items: [shortsTop, shortsBottom] as WardrobeItem[], result: null,
    }));
  });
  await press('check-my-look-slot-top');
  await press(`check-my-look-item-${shortsTop.id}`);
  await press('check-my-look-slot-bottom');
  await press(`check-my-look-item-${shortsBottom.id}`);
  await press('check-my-look-occasion-church');
  await press('check-my-look-brief-denomination');
  await press('check-my-look-brief-denomination-anglican');
  assertInlineFactQuestion(shortsTop.id, 'backAndStraps', 'Is the back or strap exposed on navy blouse?');
  await press(`check-my-look-fact-${shortsTop.id}-backAndStraps-not-sure`);
  assertInlineFactQuestion(shortsBottom.id, 'hemPosition', 'Where does the hem fall on black shorts?');
  for (const value of ['above-knee', 'at-knee', 'below-knee', 'floor-length', 'not-sure']) {
    assert.ok(pressable(`check-my-look-fact-${shortsBottom.id}-hemPosition-${value}`),
      `${value} hem choice is shown for shorts`);
  }
  await React.act(async () => { screen.unmount(); });

  let closeCalls = 0;
  let upgradeAfterCloseCalls = 0;
  const limitedProps: React.ComponentProps<typeof Component> = {
    ...props,
    visible: true,
    result: null,
    error: null,
    onClose() { closeCalls++; },
    onUpgrade() { upgradeAfterCloseCalls++; },
  };
  const mountLimit = async (overrides: Partial<React.ComponentProps<typeof Component>>) => {
    await React.act(async () => {
      screen = renderer.create(React.createElement(Component, { ...limitedProps, ...overrides }));
    });
  };

  await mountLimit({ freeRemaining: 0, isPremium: false });
  assert.match(textContent(), /You’ve used today’s looks\./);
  assert.match(textContent(), /Free includes 5 look checks a day\. Premium includes 30\./);
  const dailyLimitCard = () => screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-daily-limit');
  assert.equal(dailyLimitCard()?.props.accessibilityLiveRegion, 'polite',
    'the limit card announces itself accessibly');
  assert.ok(pressable('check-my-look-limit-upgrade'));
  assert.equal(pressable('check-my-look-submit'), undefined);
  const upgradeStyle = pressable('check-my-look-limit-upgrade')?.props.buttonStyle as Record<string, unknown>;
  assert.equal(upgradeStyle.minHeight, 54);
  assert.equal(pressable('check-my-look-limit-close')?.props.style instanceof Function, true);
  assert.equal(textContent().includes(CHECK_LOOK_DAILY_LIMIT_MESSAGE), false,
    'the daily-limit card uses calm explanatory copy rather than an error');
  assertEditPlacement('Free daily-limit form', false);

  await mountLimit({ freeRemaining: 3, isPremium: false, error: CHECK_LOOK_DAILY_LIMIT_MESSAGE });
  assert.ok(dailyLimitCard(),
    'the server quota response shows the same daily-limit card');
  assert.equal(pressable('check-my-look-retry'), undefined,
    'a quota result does not offer a futile retry');
  assert.ok(pressable('check-my-look-limit-upgrade'));
  assertEditPlacement('server daily-limit form', false);

  await mountLimit({ freeRemaining: 3, isPremium: false, error: 'Your look could not be checked just now. Please try again.' });
  assert.equal(pressable('check-my-look-daily-limit'), undefined,
    'a transient error does not masquerade as a quota limit');
  assert.ok(pressable('check-my-look-retry'),
    'a normal request error keeps the retry action');
  assertEditPlacement('request-error form', false);
  assert.match(textContent(), /Your look could not be checked just now/);

  const premiumQuota = `Your Premium plan includes ${30} look checks a day. Please try again tomorrow.`;
  await mountLimit({ freeRemaining: 0, isPremium: true, error: premiumQuota });
  assert.ok(dailyLimitCard());
  assert.match(textContent(), /Premium includes 30 look checks a day/);
  assert.equal(pressable('check-my-look-limit-upgrade'), undefined,
    'Premium users are not offered an upgrade at their daily limit');
  assertEditPlacement('Premium daily-limit form', false);

  await mountLimit({ freeRemaining: 3, isPremium: false, error: null, allowanceLoading: true });
  assert.match(textContent(), /allowance/i, 'the loading allowance notice remains visible');
  assert.equal(screen.root.findAllByType('Text')
    .filter(node => (node.props.style as Record<string, unknown> | undefined)?.fontSize === 15).length > 0, true,
  'the neutral notice copy uses 15 dp text');
  await mountLimit({ freeRemaining: 3, isPremium: false, error: null, membershipLoading: true });
  assert.match(textContent(), /confirmed coordinated-set membership/i,
    'the wardrobe membership loading state remains distinct');

  Object.assign(globalThis, { __CHECK_LOOK_REDUCED_MOTION__: true });
  const durationCount = layoutDurations.length;
  await mountLimit({
    freeRemaining: 3, isPremium: false, error: null, items: [shortsTop, shortsBottom],
  });
  await press('check-my-look-add-details');
  await press('check-my-look-slot-top');
  const reducedMotionPicker = screen.root.findAllByType('AnimatedView')
    .find(node => node.props.testID === 'check-my-look-picker');
  assert.equal(reducedMotionPicker?.props.entering, undefined);
  assert.equal(reducedMotionPicker?.props.exiting, undefined,
    'the picker panel does not animate when reduced motion is requested');
  await press(`check-my-look-item-${shortsTop.id}`);
  assert.equal(layoutDurations.length, durationCount,
    'the details expansion and board changes do not animate when reduced motion is requested');

  Object.assign(globalThis, { __CHECK_LOOK_TEST_PLATFORM__: 'ios' });
  await mountLimit({ freeRemaining: 0, isPremium: false, error: null });
  await press('check-my-look-limit-upgrade');
  assert.equal(closeCalls, 0, 'the sheet delegates closing to its parent');
  assert.equal(upgradeAfterCloseCalls, 1, 'the sheet immediately delegates the upgrade request');
  const iosModal = screen.root.findAllByType('Modal')[0];
  assert.equal(iosModal.props.visible, true, 'the sheet does not dismiss itself');
  assert.equal(iosModal.props.onDismiss, undefined, 'the sheet has no dismissal-driven navigation');

  Object.assign(globalThis, { __CHECK_LOOK_TEST_PLATFORM__: 'android' });
  await mountLimit({ freeRemaining: 0, isPremium: false, error: null });
  await press('check-my-look-limit-upgrade');
  assert.equal(closeCalls, 0);
  assert.equal(upgradeAfterCloseCalls, 2, 'Android delegates through the same parent-owned handoff');
  await React.act(async () => { screen.unmount(); });

  Object.assign(globalThis, { __CHECK_LOOK_REDUCED_MOTION__: false });
  const premiumResults: CheckLookDisplayResult[] = [
    { source: 'judge', tier: 'premium', verdict: 'Works', reason: 'A polished look.', swapSuggestion: null },
    { source: 'judge', tier: 'premium', verdict: 'Almost', reason: 'A small adjustment.', swapSuggestion: null },
    { source: 'judge', tier: 'premium', verdict: 'Rethink', reason: 'Try a different balance.', swapSuggestion: null },
    {
      source: 'judge', tier: 'premium', verdict: 'Ask',
      reason: 'The print colours determine how this look reads.',
      question: 'Which colour is the print?', missingFact: 'print_colours',
    },
    { source: 'judge', tier: 'premium', verdict: "Can't judge", reason: 'We cannot judge this yet.' },
    { tier: 'premium', verdict: 'Not judged', message: "Your verdict isn't available yet. We're still perfecting it." },
  ];
  await mountLimit({ isPremium: true, freeRemaining: 5, error: null, result: premiumResults[0] });
  for (const result of premiumResults) {
    await React.act(async () => {
      screen.update(React.createElement(Component, {
        ...limitedProps, isPremium: true, freeRemaining: 5, error: null, result,
      }));
    });
    assert.ok(textContent().includes(result.verdict === 'Ask' ? 'One detail to confirm' : result.verdict),
      `the full-height verdict view renders ${result.verdict}`);
    assert.ok(verdictView());
    assertEditPlacement(result.verdict);
    if (result.verdict === 'Ask') {
      const ask = screen.root.findAllByType('View').find(node => node.props.testID === 'check-my-look-ask');
      assert.ok(ask);
      assert.equal(editCheckText(ask.children[0] as Parameters<typeof editCheckText>[0]), result.question);
      assert.equal(editCheckText(ask.children[1] as Parameters<typeof editCheckText>[0]), result.reason,
        'Premium Ask shows its reason directly below the question heading');
      assert.equal((ask.children[1] as { props: Record<string, unknown> }).props.testID, 'check-my-look-ask-reason');
      const reasonStyle = (ask.children[1] as { props: Record<string, unknown> }).props.style as Record<string, unknown>;
      assert.equal(reasonStyle.color, UI_TOKENS.color.muted);
    }
    if (result.verdict === 'Not judged') {
      const note = screen.root.findAllByType('View')
        .find(node => node.props.testID === 'check-my-look-not-judged-note');
      assert.ok(note, 'Not judged keeps its edit guidance');
      assert.equal(editCheckText(note), 'You can edit the look and check again.');
      assert.equal(note.children.length, 1, 'the note contains no removed-button spacer or extra action');
      const noteStyles = Array.isArray(note.props.style) ? note.props.style : [note.props.style];
      assert.equal(noteStyles.some(style => style?.gap !== undefined), false,
        'the retained note has no leftover button gap');
    }
    assert.ok(focusCalls.length > 0, 'the verdict header receives screen-reader focus when the view appears');
    const expectedMark: Record<string, [string, string]> = {
      Works: ['checkmark-circle-outline', UI_TOKENS.color.verdictWorks],
      Almost: ['contrast-outline', UI_TOKENS.color.bronze],
      Rethink: ['refresh-circle-outline', UI_TOKENS.color.bordeaux],
      Ask: ['help-circle-outline', UI_TOKENS.color.navy],
      "Can't judge": ['remove-circle-outline', UI_TOKENS.color.muted],
      'Not judged': ['remove-circle-outline', UI_TOKENS.color.muted],
    };
    const [iconName, iconColor] = expectedMark[result.verdict];
    assert.ok(screen.root.findAllByType('Icon').some(node =>
      node.props.name === iconName && node.props.color === iconColor),
    `${result.verdict} has its specified icon and colour`);
    const verdictText = screen.root.findAllByType('Text')
      .find(node => node.props.testID === 'check-my-look-verdict-word');
    assert.ok(verdictText);
    assert.equal(verdictText.props.accessibilityRole, 'header');
    assert.equal(verdictText.props.accessibilityLiveRegion, 'polite');
    assert.equal(editCheckText(verdictText), result.verdict === 'Ask' ? 'One detail to confirm' : result.verdict,
      `${result.verdict} remains the politely announced verdict heading`);
    const verdictStyles = Array.isArray(verdictText.props.style) ? verdictText.props.style : [verdictText.props.style];
    assert.ok(verdictStyles.some(style => style?.color === UI_TOKENS.color.ink),
      'the verdict word stays ink; the icon carries the verdict colour');
    assert.ok(verdictStyles.some(style => style?.fontSize === (result.verdict === 'Ask' ? 28 : 44)),
      'the verdict word uses the specified serif size');
    assert.equal(verdictText.props.minimumFontScale, 0.82);
    assert.equal(verdictText.props.numberOfLines, 2);
    assert.equal(verdictText.props.adjustsFontSizeToFit, true);
  }
  const sheetStyle = screen.root.findAllByType('KeyboardAvoidingView')
    .find(node => node.props.testID === 'check-my-look-sheet')?.props.style as Array<Record<string, unknown>>;
  assert.ok(sheetStyle.some(style => style?.height === '100%'),
    'the result replaces the form with a full-height view');
  const formWrapper = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-form-wrapper');
  assert.ok(formWrapper);
  assert.ok((formWrapper.props.style as Array<Record<string, unknown>>)
    .some(style => style?.display === 'none'),
  'the native ancestor hides the entire keyboard-controller wrapper, not only its inner scroll');
  assert.ok(formWrapper.children.length > 0, 'the hidden form stays mounted');
  assert.ok(pressable('check-my-look-edit-header'), 'Edit this look stays in the verdict header');
  assert.ok(pressable('check-my-look-another'), 'the sticky bar offers Check another look');
  assert.equal(pressable('check-my-look-edit-action'), undefined,
    'the sticky bar has no second Edit this look action');
  const verdictScroll = () => screen.root.findAllByType('ScrollView')
    .find(node => node.props.testID === 'check-my-look-verdict-scroll');
  const verdictTextNodes = (verdictScroll() as unknown as {
    findAllByType(type: string): Array<{ props: Record<string, unknown> }>;
  }).findAllByType('Text');
  assert.equal(verdictTextNodes[0]?.props.testID, 'check-my-look-verdict-eyebrow',
    'the first verdict text begins at the top, with no spacer before it');
  const verdictContentStyle = verdictScroll()?.props.contentContainerStyle as Record<string, unknown>;
  assert.equal(verdictContentStyle.flexGrow, 1);
  assert.equal(verdictContentStyle.justifyContent, 'flex-start');
  assert.equal(verdictScroll()?.props.showsVerticalScrollIndicator, true);
  assert.ok(flashCalls.includes('check-my-look-verdict-scroll'),
    'the result scroll indicator flashes on first show');
  const containsTestId = (node: { children: unknown[]; props?: Record<string, unknown> }, testID: string): boolean =>
    node.children.some(child => {
      if (child === null || typeof child !== 'object') return false;
      const candidate = child as { children?: unknown[]; props?: Record<string, unknown> };
      return candidate.props?.testID === testID ||
        !!candidate.children && containsTestId(candidate as { children: unknown[]; props?: Record<string, unknown> }, testID);
    });
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: false, freeRemaining: 5, error: null,
      result: {
        source: 'judge', tier: 'free', verdict: 'Works',
        reason: 'A first-look explanation.', reasonAccess: 'first-look',
      },
    }));
  });
  assert.ok(verdictScroll() && containsTestId(verdictScroll() as { children: unknown[]; props?: Record<string, unknown> },
    'check-my-look-free-upsell'), 'the Free Premium card stays inside the verdict scroll content');
  for (const [platform, bottomInset] of [['ios', 34], ['android', 24]] as const) {
    Object.assign(globalThis, {
      __CHECK_LOOK_TEST_PLATFORM__: platform,
      __CHECK_LOOK_SAFE_AREA_INSETS__: { top: 24, bottom: bottomInset, left: 0, right: 0 },
    });
    await mountLimit({
      isPremium: true, freeRemaining: 5, error: null,
      result: { source: 'judge', tier: 'premium', verdict: 'Works', reason: 'Action bar check.', swapSuggestion: null },
    });
    assert.ok(pressable('check-my-look-another'), `${platform} renders Check another look`);
    assert.ok(pressable('check-my-look-edit-header'), `${platform} keeps Edit this look in the header`);
    assert.equal(pressable('check-my-look-edit-action'), undefined,
      `${platform} has no footer Edit this look action`);
    const actionBarStyle = screen.root.findAllByType('View')
      .find(node => node.props.testID === 'check-my-look-sticky-bar')?.props.style as Array<Record<string, unknown>>;
    assert.ok(actionBarStyle.some(style => style?.paddingBottom === Math.max(bottomInset, 16) + 12),
      `${platform} retains the safe-area/gesture-bar inset beneath the remaining footer action`);
  }
  assert.deepEqual(verdictView()?.props.entering, { name: 'SlideInDown', durationMs: 250 });
  assert.deepEqual(verdictView()?.props.exiting, { name: 'SlideOutDown', durationMs: 250 });
  Object.assign(globalThis, { __CHECK_LOOK_REDUCED_MOTION__: true });
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: true, freeRemaining: 5, error: null,
      result: { source: 'judge', tier: 'premium', verdict: 'Works', reason: 'Reduced motion check.', swapSuggestion: null },
    }));
  });
  assert.equal(verdictView()?.props.entering, undefined);
  assert.equal(verdictView()?.props.exiting, undefined, 'the verdict view does not slide when reduced motion is enabled');
  Object.assign(globalThis, { __CHECK_LOOK_REDUCED_MOTION__: false });

  const askFacts = [
    'denomination', 'assigned_set', 'announced_colours', 'hem_position',
    'sleeve_lining', 'sleeve_length', 'back_strap_coverage', 'print_colours',
  ] as const;
  for (const missingFact of askFacts) {
    const result = {
      source: 'judge' as const, tier: 'premium' as const, verdict: 'Ask' as const,
      question: `Question for ${missingFact}`, missingFact,
    };
    await React.act(async () => {
      screen.update(React.createElement(Component, {
        ...limitedProps, isPremium: true, freeRemaining: 5, error: null, result,
      }));
    });
    assert.match(textContent(), new RegExp(`Question for ${missingFact}`));
    assert.ok(screen.root.findAllByType('View').some(node => node.props.testID === 'check-my-look-ask'),
      `Ask controls remain visible for ${missingFact}`);
    assert.ok(screen.root.findAllByType('Icon').some(node => node.props.name === 'help-circle-outline'),
      `Ask has its own icon for ${missingFact}`);
    assert.equal(feedbackView(), undefined, 'Ask never shows thumbs');
  }

  for (const verdict of ['Works', 'Almost', 'Rethink'] as const) {
    const result = {
      source: 'judge' as const, tier: 'premium' as const, verdict,
      reason: 'A private reason.', swapSuggestion: null, feedbackRequestId: `feedback-${verdict}`,
    };
    await React.act(async () => {
      screen.update(React.createElement(Component, {
        ...limitedProps, isPremium: true, freeRemaining: 5, error: null, result,
      }));
    });
    assert.ok(feedbackView(), `${verdict} with a request ID keeps feedback`);
  }
  const firstLookReason = 'A free reason shown on the first eligible look.';
  const freeFirstLook: CheckLookDisplayResult = {
    source: 'judge', tier: 'free', verdict: 'Works', reason: firstLookReason,
    reasonAccess: 'first-look', feedbackRequestId: 'free-first-look',
  };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: false, freeRemaining: 5, error: null, result: freeFirstLook,
    }));
  });
  assertEditPlacement('Free first look');
  const firstLookLabel = screen.root.findAllByType('Text')
    .find(node => node.props.testID === 'check-my-look-first-look-label');
  assert.equal(editCheckText(firstLookLabel!), 'YOUR FIRST LOOK, ON US');
  assert.equal(editCheckText(screen.root.findAllByType('Text')
    .find(node => node.props.testID === 'check-my-look-first-look-reason')!), firstLookReason);
  const firstLookLabelStyle = firstLookLabel?.props.style as Record<string, unknown>;
  assert.equal(firstLookLabelStyle.color, UI_TOKENS.color.bronze);
  assert.equal(firstLookLabelStyle.letterSpacing, 1.1);
  assert.equal(firstLookLabelStyle.fontSize, 11);
  assert.match(textContent(), /That's your free reason\. Premium explains every look and, where one helps, suggests a safe swap\./);
  assert.ok(pressable('check-my-look-see-premium'));
  assert.ok(feedbackView(), 'first-look feedback thumbs remain available');
  assert.equal(screen.root.findAllByType('View').some(node =>
    node.props.testID === 'check-my-look-swap-card'), false,
  'the first-look card never adds a swap card');
  const freeContent = () => screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-free-access-content');
  const firstLookCard = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-free-upsell');
  assert.ok(firstLookCard && freeContent());
  assert.ok(editCheckTree(freeContent()!).some(node =>
    node.props.testID === 'check-my-look-free-upsell'),
  'the first-look card occupies the shared Free access slot');
  assert.equal((firstLookCard.props.style as Array<Record<string, unknown>>)
    .some(style => style?.padding === 12), true, 'the first-look card is smaller than the locked card');
  const upgradesBeforeFirstLook = upgradeAfterCloseCalls;
  await press('check-my-look-see-premium');
  assert.equal(upgradeAfterCloseCalls, upgradesBeforeFirstLook + 1,
    'See Premium delegates to onUpgrade exactly once');

  const freeLocked: CheckLookDisplayResult = {
    source: 'judge', tier: 'free', verdict: 'Almost', reasonAccess: 'locked',
  };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: false, freeRemaining: 5, error: null, result: freeLocked,
    }));
  });
  assertEditPlacement('Free locked');
  assert.equal(screen.root.findAllByType('Text')
    .some(node => node.props.testID === 'check-my-look-first-look-label'), false);
  assert.match(textContent(), /Want to know why\?/);
  assert.match(textContent(), /Your first look came with its reason\. Premium explains every look and, where one helps, suggests a safe swap\./);
  assert.equal(textContent().includes(firstLookReason), false, 'the locked state does not show a reason');
  assert.ok(pressable('check-my-look-see-premium'));
  const lockedCard = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-free-upsell');
  assert.ok(lockedCard && freeContent());
  assert.ok(editCheckTree(freeContent()!).some(node =>
    node.props.testID === 'check-my-look-free-upsell'),
  'the locked card occupies the same Free access slot');
  const lockedCardStyles = Array.isArray(lockedCard.props.style)
    ? lockedCard.props.style as Array<Record<string, unknown>>
    : [lockedCard.props.style as Record<string, unknown>];
  assert.equal(lockedCardStyles.some(style => style?.padding === 12), false,
    'the locked card retains its larger padding');

  const legacyFreeVerdict: CheckLookDisplayResult = { tier: 'free', verdict: 'Almost' };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: false, freeRemaining: 5, error: null, result: legacyFreeVerdict,
    }));
  });
  assertEditPlacement('Free verdict without reason access');
  assert.ok(freeContent(), 'legacy verdicts use the same access slot without a spacer');
  assert.equal(freeContent()?.children.length, 0, 'the no-reason state has no card or extra spacer');
  assert.equal(screen.root.findAllByType('View')
    .some(node => node.props.testID === 'check-my-look-free-upsell'), false);
  assert.equal(screen.root.findAllByType('Text')
    .some(node => node.props.testID === 'check-my-look-first-look-label'), false);
  assert.equal(pressable('check-my-look-see-premium'), undefined);

  for (const askWithheld of [true, false]) {
    const freeCantJudge: CheckLookDisplayResult = {
      source: 'judge', tier: 'free', verdict: "Can't judge",
      ...(askWithheld ? { askWithheld: true as const } : {}),
    };
    await React.act(async () => {
      screen.update(React.createElement(Component, {
        ...limitedProps, isPremium: false, freeRemaining: 5, error: null, result: freeCantJudge,
      }));
    });
    assertEditPlacement(`Free Can't judge, Ask withheld ${askWithheld}`);
    assert.equal(textContent().includes('Premium can ask the one question that settles it.'), askWithheld);
    assert.equal(screen.root.findAllByType('View')
      .some(node => node.props.testID === 'check-my-look-free-upsell'), false,
    "Can't judge never shows either Free access card");
    assert.equal(pressable('check-my-look-see-premium'), undefined);
  }

  const notJudged: CheckLookDisplayResult = {
    tier: 'free', verdict: 'Not judged', message: CHECK_LOOK_UNAVAILABLE_COPY,
  };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: false, freeRemaining: 5, error: null, result: notJudged,
    }));
  });
  assertEditPlacement('Free Not judged');
  assert.ok(textContent().includes(CHECK_LOOK_UNAVAILABLE_COPY));
  assert.equal(pressable('check-my-look-see-premium'), undefined);
  assert.equal(feedbackView(), undefined);
  const legacy = {
    tier: 'premium' as const, verdict: 'Almost' as const,
    working: ['Local: works'], clashes: ['Local: clash'], notes: ['Local: note'],
    swaps: [
      { replacesId: 'unknown-one', replacement: { id: 'legacy-swap-one', category: 'top', subType: 'blouse', colorFamily: 'blue' } as WardrobeItem },
      { replacesId: 'unknown-two', replacement: { id: 'legacy-swap-two', category: 'bottom', subType: 'trousers', colorFamily: 'black' } as WardrobeItem },
      { replacesId: 'unknown-three', replacement: { id: 'legacy-swap-three', category: 'shoes', subType: 'loafers', colorFamily: 'brown' } as WardrobeItem },
    ],
  };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...limitedProps, isPremium: true, freeRemaining: 5, error: null, result: legacy,
    }));
  });
  assertEditPlacement('Premium local legacy');
  for (const copy of ['Local: works', 'Local: clash', 'Local: note', 'blouse', 'trousers', 'loafers']) {
    assert.ok(textContent().includes(copy), `the local result retains ${copy}`);
  }

  const viewTop = {
    id: 'view-top', photoUri: 'test://view-top', category: 'top', subType: 'blouse',
    colorFamily: 'cream', fabric: 'chiffon', pattern: 'floral', sleeveLength: 'long',
    occasionTags: [], seasonTags: [], createdAt: '',
  } as WardrobeItem;
  const viewReplacement = {
    ...viewTop, id: 'view-replacement', photoUri: 'test://view-replacement',
    subType: 'shirt', pattern: 'solid', fabric: 'cotton',
  } as WardrobeItem;
  const viewBottom = {
    id: 'view-bottom', photoUri: 'test://view-bottom', category: 'bottom', subType: 'midi-skirt',
    colorFamily: 'navy', fabric: 'cotton', pattern: 'solid', occasionTags: [], seasonTags: [], createdAt: '',
  } as WardrobeItem;
  let verdictCheckCalls = 0;
  const viewProps = {
    ...limitedProps,
    items: [viewTop, viewReplacement, viewBottom],
    isPremium: true,
    freeRemaining: 5,
    error: null,
    result: null,
    onCheck(request: unknown) { verdictCheckCalls++; lastCheckRequest = request; },
  };
  await React.act(async () => { screen.update(React.createElement(Component, viewProps)); });
  await press('check-my-look-slot-top');
  await press(`check-my-look-item-${viewTop.id}`);
  await press('check-my-look-slot-bottom');
  await press(`check-my-look-item-${viewBottom.id}`);
  await press('check-my-look-occasion-church');
  await press('check-my-look-brief-denomination');
  await press('check-my-look-brief-denomination-anglican');
  assertInlineFactQuestion(viewTop.id, 'backAndStraps', 'Is the back or strap exposed on cream blouse?');
  await press(`check-my-look-fact-${viewTop.id}-backAndStraps-covered`);
  assertInlineFactQuestion(viewTop.id, 'sleeveLining', 'Is cream blouse lined?');
  assert.ok(pressable(`check-my-look-fact-${viewTop.id}-sleeveLining-lined`),
    'answering coverage advances to the next outstanding church fact');
  const askForEdit: CheckLookDisplayResult = {
    source: 'judge', tier: 'premium', verdict: 'Ask',
    question: 'Confirm the denomination.', missingFact: 'denomination',
  };
  await React.act(async () => {
    screen.update(React.createElement(Component, { ...viewProps, result: askForEdit }));
  });
  assertEditPlacement('Premium Ask before edit');
  const board = () => screen.root.findAllByType('View').find(node =>
    node.props.testID === 'check-my-look-outfit-board');
  assert.ok(board(), 'the verdict view uses the read-only OutfitBoard');
  assert.ok(textContent().includes('Cream blouse') && textContent().includes('Navy midi-skirt'));
  await press('check-my-look-edit-header');
  assert.equal(verdictView(), undefined, 'the header Edit action restores the mounted form');
  const restoredForm = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-form-wrapper');
  assert.equal((restoredForm?.props.style as Array<Record<string, unknown>>)
    .some(style => style?.display === 'none'), false);
  assert.equal(pressable('check-my-look-brief-denomination')?.props.accessibilityLabel,
    'Denomination: Anglican', 'Edit returns to the form with the brief answer intact');
  assert.ok(pressable(`check-my-look-fact-${viewTop.id}-sleeveLining-lined`),
    'Edit returns to the form with the selected garments and advances past the retained coverage answer');
  await press('check-my-look-submit');
  assert.equal(verdictCheckCalls, 1);
  assert.deepEqual((lastCheckRequest as { selection: { itemIds: string[] } }).selection.itemIds,
    [viewTop.id, viewBottom.id]);
  assert.equal(
    (lastCheckRequest as { garmentFacts: Record<string, { backOrStrapCoverage?: string }> })
      .garmentFacts[viewTop.id].backOrStrapCoverage,
    'covered',
    'the retained answer is still included when the form is checked',
  );

  const swapResult: CheckLookDisplayResult = {
    source: 'judge', tier: 'premium', verdict: 'Works', reason: 'A balanced look.',
    swapSuggestion: { replacesId: viewTop.id, replacementId: viewReplacement.id },
  };
  await React.act(async () => {
    screen.update(React.createElement(Component, { ...viewProps, result: swapResult }));
  });
  assertEditPlacement('Works with a swap');
  const swapCard = screen.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-swap-card');
  assert.ok(swapCard);
  assert.equal(screen.root.findAllByType('GarmentTile').length, 6,
    'the result shows two swap tiles alongside the selected-look boards');
  const checksBeforeSwap = verdictCheckCalls;
  await press('check-my-look-try-swap');
  assert.equal(verdictCheckCalls, checksBeforeSwap, 'Try this swap does not spend a look check');
  assert.ok(screen.root.findAllByType('Text').some(node =>
    String(node.props.accessibilityLabel ?? '').includes('Selected pieces: cream shirt, navy midi-skirt')));
  assert.equal(verdictView(), undefined);

  const freeResult: CheckLookDisplayResult = { tier: 'free', verdict: 'Almost' };
  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...viewProps, isPremium: false, result: freeResult,
    }));
  });
  await press('check-my-look-another');
  assert.equal(verdictView(), undefined,
    'Check another look returns to the form');
  assert.ok(screen.root.findAllByType('Text').some(node =>
    node.props.accessibilityLabel === 'Selected pieces: none yet'),
  'Check another look clears all selected pieces');
  assert.equal(
    (pressable('check-my-look-occasion-work')?.props.accessibilityState as { selected?: boolean } | undefined)?.selected,
    false,
    'Check another look clears the previous occasion');

  await React.act(async () => {
    screen.update(React.createElement(Component, {
      ...viewProps, isPremium: false, freeRemaining: 0,
      result: { tier: 'free', verdict: 'Works' },
    }));
  });
  assert.ok(screen.root.findAllByType('View').some(node => node.props.testID === 'check-my-look-daily-limit'),
    'a newly reached daily limit replaces Check another look');
  assert.equal(pressable('check-my-look-another'), undefined);
  await React.act(async () => { screen.unmount(); });

  previewBuildEnabled = true;
  const previewBundle = await build({
    stdin: {
      contents: `export {CheckMyLookSheet, VERDICT_EYEBROW} from './components/CheckMyLookSheet';`,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    define: { __DEV__: 'true' },
    plugins: [plugin], external: ['react', 'react/jsx-runtime'],
  });
  previewBuildEnabled = false;
  const previewModule = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', previewBundle.outputFiles[0].text)(
    requireProject, previewModule, previewModule.exports,
  );
  assert.equal(previewModule.exports.VERDICT_EYEBROW, VERDICT_EYEBROW,
    'the preview bundle uses the same exported eyebrow constant');
  const PreviewComponent = previewModule.exports.CheckMyLookSheet as typeof Component;
  const previewCalls = { checks: 0, saves: 0, clears: 0, retries: 0, links: 0, upgrades: 0 };
  const previewProps: React.ComponentProps<typeof PreviewComponent> = {
    ...props,
    items: [],
    isPremium: false,
    freeRemaining: 5,
    allowanceLoading: false,
    membershipLoading: false,
    membershipUnavailable: false,
    checking: false,
    result: null,
    error: null,
    coOrdOwnerId: 'preview-owner',
    onCheck() { previewCalls.checks++; },
    onSavePrintColours: async () => { previewCalls.saves++; },
    onClearResult() { previewCalls.clears++; },
    onRetryMembership() { previewCalls.retries++; },
    onLinkCoOrd: async () => { previewCalls.links++; },
    onUpgrade() { previewCalls.upgrades++; },
  };
  let previewScreen!: {
    root: { findAllByType(type: string): Array<{ props: Record<string, unknown>; children: unknown[] }> };
    update(element: React.ReactElement): void;
    unmount(): void;
  };
  await React.act(async () => {
    previewScreen = renderer.create(React.createElement(PreviewComponent, previewProps));
  });
  const previewPressable = (id: string) => previewScreen.root.findAllByType('Pressable')
    .find(node => node.props.testID === id);
  const previewPress = async (id: string) => {
    const node = previewPressable(id);
    assert.ok(node, `expected preview control ${id}`);
    await React.act(async () => {
      const result = (node.props.onPress as (() => unknown) | undefined)?.();
      if (result instanceof Promise) await result;
    });
  };
  const previewTexts = () => previewScreen.root.findAllByType('Text').map(node =>
    node.children.map(child => typeof child === 'string' ? child : '').join(''),
  ).join(' ');
  const previewView = (id: string) => previewScreen.root.findAllByType('View')
    .find(node => node.props.testID === id);
  const assertPreviewEditPlacement = (branch: string, verdictExpected = true) => {
    const body = previewView('check-my-look-verdict-content');
    const bodyEditActions = body
      ? editCheckTree(body).filter(node =>
        node.props.accessibilityRole === 'button' && editCheckText(node).trim() === 'Edit this look')
      : [];
    assert.equal(bodyEditActions.length, 0, `${branch} has no body-level Edit this look action`);
    assert.equal(previewScreen.root.findAllByType('Pressable')
      .filter(node => node.props.testID === 'check-my-look-edit-action').length, 0,
    `${branch} has no footer Edit this look action`);
    assert.equal(previewView('check-my-look-edit-container'), undefined,
      `${branch} has no empty footer Edit container`);
    assert.equal(previewScreen.root.findAllByType('Text')
      .filter(node => node.props.testID === 'check-my-look-edit-label').length, 0);
    assert.equal(previewScreen.root.findAllByType('Pressable')
      .filter(node => node.props.testID === 'check-my-look-edit-header').length, verdictExpected ? 1 : 0,
    `${branch} ${verdictExpected ? 'preserves the header Edit action' : 'is not a verdict view'}`);
    if (verdictExpected) {
      const stickyBar = previewView('check-my-look-sticky-bar');
      assert.equal(stickyBar?.children.filter(isEditCheckNode).length, 1,
        `${branch} leaves only the primary action or daily-limit card in the footer`);
    }
    const headerLabels = previewScreen.root.findAllByType('Text')
      .filter(node => editCheckText(node).trim() === 'Edit this look');
    assert.equal(headerLabels.length, verdictExpected ? 1 : 0,
      `${branch} only shows Edit this look in the header`);
    const eyebrows = previewScreen.root.findAllByType('Text')
      .filter(node => node.props.testID === 'check-my-look-verdict-eyebrow');
    assert.equal(eyebrows.length, verdictExpected ? 1 : 0,
      `${branch} keeps its existing eyebrow visibility`);
    if (verdictExpected) {
      const eyebrow = eyebrows[0];
      assert.equal(editCheckText(eyebrow), VERDICT_EYEBROW,
        `${branch} uses the shared verdict eyebrow`);
      const eyebrowStyles = Array.isArray(eyebrow.props.style)
        ? eyebrow.props.style as Array<Record<string, unknown>>
        : [eyebrow.props.style as Record<string, unknown>];
      assert.ok(eyebrowStyles.some(style => style?.fontSize === 12 &&
        style?.letterSpacing === 1.2 && style?.color === UI_TOKENS.color.bronze &&
        style?.flexShrink === 1),
      `${branch} keeps tracked bronze styling and can wrap at large text sizes`);
      assert.equal(eyebrow.props.numberOfLines, undefined,
        `${branch} does not clip the eyebrow at large text sizes`);
      assert.doesNotMatch(previewTexts(), /YOUR VERDICT|AMODKA’S REVIEW|AMODKA'S REVIEW/);
    }
  };
  const previewWord = () => previewScreen.root.findAllByType('Text')
    .find(node => node.props.testID === 'check-my-look-verdict-word');
  const displayedPreviewWord = () => {
    const node = previewWord();
    return node?.children.map(child => typeof child === 'string' ? child : '').join('');
  };

  assert.ok(previewView('check-my-look-preview-strip'), 'the development build exposes the preview strip');
  assert.equal(previewTexts().includes('Free includes 5 look checks a day'), true);
  assert.equal(previewView('check-my-look-verdict-view'), undefined);

  await previewPress('check-my-look-preview-plan-premium');
  await previewPress('check-my-look-preview-result-works');
  assert.equal(displayedPreviewWord(), 'Works');
  assertPreviewEditPlacement('Premium Works');
  assert.match(previewTexts(), /The proportions feel balanced/);
  assert.equal(previewView('check-my-look-swap-card'), undefined,
    'Premium Works has a reason and no swap card');
  assert.equal(previewTexts().includes('Work · preview mock'), true,
    'an empty selection uses the named two-piece preview outfit and Work occasion');
  await previewPress('check-my-look-preview-plan-free');
  assertPreviewEditPlacement('Free Works');
  assert.equal(previewView('check-my-look-free-upsell'), undefined,
    'a Free verdict without reason access has no reveal card');
  assert.doesNotMatch(previewTexts(), /The proportions feel balanced/);
  await previewPress('check-my-look-preview-plan-premium');
  assert.match(previewTexts(), /The proportions feel balanced/);
  await previewPress('check-my-look-edit-header');
  assert.equal(previewView('check-my-look-verdict-view'), undefined, 'Edit returns to the form');
  assertPreviewEditPlacement('edited form', false);
  assert.equal(previewTexts().includes('Free includes 5 look checks a day'), true,
    'preview plan changes do not alter the real Free allowance line');

  for (const choice of ['almost', 'rethink'] as const) {
    await previewPress(`check-my-look-preview-result-${choice}`);
    assert.ok(displayedPreviewWord() === (choice === 'almost' ? 'Almost' : 'Rethink'));
    assertPreviewEditPlacement(`Premium ${choice}`);
    assert.match(previewTexts(), /The proportions feel balanced/);
    assert.ok(previewView('check-my-look-swap-card'), `Premium ${choice} has a swap card`);
  }
  await previewPress('check-my-look-try-swap');
  assert.equal(previewView('check-my-look-verdict-view'), undefined);
  assertPreviewEditPlacement('tried-swap form', false);
  assert.match(previewTexts(), /Selected pieces: ivory preview mock shirt, navy preview mock trousers/,
    'Try this swap updates only the local preview selection');

  await previewPress('check-my-look-preview-plan-free');
  await previewPress('check-my-look-preview-result-works');
  assert.equal(displayedPreviewWord(), 'Works');
  assertPreviewEditPlacement('Free Works');
  assert.equal(previewView('check-my-look-free-upsell'), undefined,
    'ordinary Free preview verdicts have no reveal card');
  assert.equal(previewView('check-my-look-swap-card'), undefined);
  await previewPress('check-my-look-preview-result-almost');
  assert.equal(displayedPreviewWord(), 'Almost');
  assertPreviewEditPlacement('Free Almost');
  assert.equal(previewView('check-my-look-free-upsell'), undefined,
    'a Free verdict without a reveal state has no card');
  assert.equal(previewView('check-my-look-swap-card'), undefined);
  await previewPress('check-my-look-preview-result-rethink');
  assert.equal(displayedPreviewWord(), 'Rethink');
  assertPreviewEditPlacement('Free Rethink');
  assert.equal(previewView('check-my-look-free-upsell'), undefined,
    'a Free Rethink without reason access has no card');
  assert.equal(previewView('check-my-look-swap-card'), undefined);

  await previewPress('check-my-look-preview-result-first-look');
  assert.equal(displayedPreviewWord(), 'Works');
  assert.match(previewTexts(), /YOUR FIRST LOOK, ON US/);
  assert.match(previewTexts(), /The proportions feel balanced/);
  assert.ok(previewView('check-my-look-free-upsell'));
  assert.equal(previewView('check-my-look-swap-card'), undefined);
  await previewPress('check-my-look-see-premium');
  assert.equal(previewCalls.upgrades, 1, 'first-look preview See Premium uses the parent upgrade callback');
  await previewPress('check-my-look-preview-result-locked');
  assert.equal(displayedPreviewWord(), 'Works');
  assert.match(previewTexts(), /Want to know why\?/);
  assert.equal(previewTexts().includes('The proportions feel balanced'), false);
  assert.ok(previewView('check-my-look-free-upsell'));

  await previewPress('check-my-look-preview-result-ask');
  assert.equal(displayedPreviewWord(), "Can't judge",
    'Free Ask is projected to the Free R-42 result');
  assertPreviewEditPlacement('Free Ask');
  assert.doesNotMatch(previewTexts(), /Premium can ask the one question that settles it/);
  assert.equal(previewView('check-my-look-ask'), undefined);
  assert.equal(previewView('check-my-look-free-upsell'), undefined);
  await previewPress('check-my-look-preview-plan-premium');
  await previewPress('check-my-look-preview-result-ask');
  assert.equal(displayedPreviewWord(), 'One detail to confirm');
  assertPreviewEditPlacement('Premium Ask');
  assert.match(previewTexts(), /Which colours are visible in this print/);
  assert.ok(previewView('check-my-look-ask'));
  assert.ok(previewPressable('check-my-look-save-print-colours'));
  await previewPress('check-my-look-print-colours-check-look-preview-top-not-sure');
  await previewPress('check-my-look-save-print-colours');
  assert.equal(previewCalls.checks, 0, 'Ask answer and recheck remain local no-ops');
  assert.equal(previewCalls.saves, 0, 'print-colour save is a local no-op');

  await previewPress('check-my-look-preview-result-cant-judge');
  assert.equal(displayedPreviewWord(), "Can't judge");
  assertPreviewEditPlacement("Premium Can't judge");
  assert.match(previewTexts(), /There is not enough information to assess/);
  await previewPress('check-my-look-preview-result-not-judged');
  assert.equal(displayedPreviewWord(), 'Not judged');
  assertPreviewEditPlacement('Not judged');
  assert.ok(previewView('check-my-look-not-judged-note'));
  assert.match(previewTexts(), /Traditional looks need a stylist's eye/);
  assert.match(previewTexts(), /You can edit the look and check again\./);
  assert.equal(previewView('check-my-look-free-upsell'), undefined,
    'Not judged has no Premium upsell');
  await previewPress('check-my-look-preview-result-local-free');
  assert.equal(displayedPreviewWord(), 'Almost');
  assertPreviewEditPlacement('local Free result');
  assert.equal(previewView('check-my-look-free-upsell'), undefined);
  assert.doesNotMatch(previewTexts(), /The proportions feel balanced/,
    'the local Free verdict has no reason');
  await previewPress('check-my-look-preview-result-local-premium');
  assert.equal(displayedPreviewWord(), 'Almost');
  assertPreviewEditPlacement('local Premium lists');
  for (const content of [
    'What works', 'The ivory top brightens', 'Worth reconsidering',
    'Possible swaps', 'A note', 'Try a quieter shoe',
  ]) assert.ok(previewTexts().includes(content), `local Premium includes ${content}`);

  await previewPress('check-my-look-preview-plan-free');
  await previewPress('check-my-look-preview-result-daily-limit');
  assert.ok(previewView('check-my-look-daily-limit'));
  assertPreviewEditPlacement('Free daily-limit form', false);
  assert.match(previewTexts(), /Free includes 5 look checks a day\. Premium includes 30/);
  assert.ok(previewPressable('check-my-look-limit-upgrade'));
  await previewPress('check-my-look-limit-upgrade');
  assert.equal(previewCalls.upgrades, 2, 'the Free daily-limit Upgrade uses the same parent path');
  await previewPress('check-my-look-preview-plan-premium');
  await previewPress('check-my-look-preview-result-daily-limit');
  assertPreviewEditPlacement('Premium daily-limit form', false);
  assert.match(previewTexts(), /Premium includes 30 look checks a day/);
  assert.equal(previewPressable('check-my-look-limit-upgrade'), undefined,
    'the Premium daily limit has no Upgrade button');
  await previewPress('check-my-look-preview-result-request-error');
  assert.equal(previewView('check-my-look-verdict-view'), undefined);
  assertPreviewEditPlacement('request-error form', false);
  assert.match(previewTexts(), /Your look could not be checked just now\. Please try again/);
  await previewPress('check-my-look-retry');
  assert.equal(previewCalls.checks, 0, 'request-error retry does not call the judge');

  await previewPress('check-my-look-preview-result-long-reason');
  assert.equal(displayedPreviewWord(), 'Almost');
  assertPreviewEditPlacement('Premium long reason');
  assert.ok(previewTexts().includes('intentionally very long garment name'),
    'the long reason state uses an overlong garment name for wrap and scroll review');
  assert.match(previewTexts(), /overall combination has a thoughtful foundation/);
  await previewPress('check-my-look-preview-plan-free');
  await previewPress('check-my-look-preview-result-feedback');
  assert.equal(previewView('check-look-feedback'), undefined,
    'Free does not receive preview-only feedback controls');
  assertPreviewEditPlacement('Free feedback-capable result');
  await previewPress('check-my-look-preview-plan-premium');
  await previewPress('check-my-look-preview-result-feedback');
  assert.ok(previewView('check-look-feedback'));
  assertPreviewEditPlacement('Premium feedback result');
  assert.match(previewTexts(), /Preview only — feedback isn’t sent/);
  await previewPress('check-look-thumb-down');
  await previewPress('check-look-reason-too_strict');
  await previewPress('check-look-thumb-up');
  assert.equal((globalThis as typeof globalThis & { __CHECK_LOOK_FEEDBACK_POSTS__?: number })
    .__CHECK_LOOK_FEEDBACK_POSTS__, 0, 'preview thumbs and reason chips never post feedback');

  assert.deepEqual(previewCalls, {
    checks: 0, saves: 0, clears: 0, retries: 0, links: 0, upgrades: 2,
  }, 'the preview does not call look, save, membership or clear-result handlers');

  const realSwapItems: WardrobeItem[] = [
    {
      id: 'preview-real-top-one', photoUri: '', category: 'top', subType: 'silk blouse',
      colorFamily: 'rose', occasionTags: [], seasonTags: [], createdAt: '',
    },
    {
      id: 'preview-real-top-two', photoUri: '', category: 'top', subType: 'cotton blouse',
      colorFamily: 'navy', occasionTags: [], seasonTags: [], createdAt: '',
    },
  ];
  await React.act(async () => {
    previewScreen.update(React.createElement(PreviewComponent, {
      ...previewProps, items: realSwapItems,
    }));
  });
  await previewPress('check-my-look-preview-result-almost');
  assert.ok(previewView('check-my-look-swap-card'));
  assert.match(previewTexts(), /Rose silk blouse/);
  assert.match(previewTexts(), /Navy cotton blouse/);
  assert.equal(previewScreen.root.findAllByType('GarmentTile')
    .filter(node => ['rose', 'navy'].includes(String(node.props.colorFamily))).length, 2,
  'the swap card uses real wardrobe items when a suitable pair exists');
  await React.act(async () => { previewScreen.unmount(); });
  console.log('Check My Look free verdict privacy, transient chip payloads and server-owned quota entry passed.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
