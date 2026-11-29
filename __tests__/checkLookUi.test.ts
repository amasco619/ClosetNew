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
    export const authenticatedApiRequest=()=>{throw Error('Unexpected feedback request')};`,
  'react-native': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const measuredHost=React.forwardRef((props,ref)=>{
      React.useImperativeHandle(ref,()=>({
        measureLayout:(_relative,onSuccess)=>onSuccess(0,120),
      }),[]);
      return React.createElement('View',props,props.children);
    });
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
    export const View=measuredHost,Text=host('Text'),Pressable=host('Pressable'),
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
const plugin: Plugin = {
  name: 'check-look-native-fixtures',
  setup(bundle) {
    bundle.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'fixture' } : undefined,
    );
    bundle.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
      contents: mocks[args.path], loader: 'js', resolveDir: process.cwd(),
    }));
  },
};

async function main() {
  const diagnosticLogs: Array<Record<string, unknown>> = [];
  const originalInfo = console.info;
  console.info = (...args: unknown[]) => {
    if (args[0] === '[verdict-layout]') diagnosticLogs.push(JSON.parse(String(args[1])));
    else originalInfo(...args);
  };
  const layoutDurations: number[] = [];
  const focusCalls: number[] = [];
  const scrollCalls: Array<Record<string, unknown>> = [];
  const flashCalls: string[] = [];
  Object.assign(globalThis, {
    __DEV__: true,
    __CHECK_LOOK_TEST_PLATFORM__: 'ios',
    __CHECK_LOOK_REDUCED_MOTION__: false,
    __CHECK_LOOK_SAFE_AREA_INSETS__: { top: 0, bottom: 24, left: 0, right: 0 },
    __CHECK_LOOK_LAYOUT_ANIMATIONS__: layoutDurations,
    __CHECK_LOOK_FOCUS_CALLS__: focusCalls,
    __CHECK_LOOK_SCROLL_CALLS__: scrollCalls,
    __CHECK_LOOK_FLASH_CALLS__: flashCalls,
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
        export {CheckMyLookSheet} from './components/CheckMyLookSheet';
        export {getVerdictLayoutChecks} from './hooks/useVerdictLayoutDiagnostics';
      `,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    plugins: [plugin], external: ['react', 'react/jsx-runtime'],
  });
  const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(
    requireProject, module, module.exports,
  );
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
  const layoutChecks = module.exports.getVerdictLayoutChecks as (
    rects: Record<string, { x: number; y: number; width: number; height: number }>,
    insets: { top: number; right: number; bottom: number; left: number },
  ) => Record<string, number | boolean | null>;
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
    node.props.accessibilityLabel === 'navy blouse cut-out' && node.props.isCutout === true),
  'a stored transparent thumbnail is shown in the picker');
  await press('check-my-look-item-test-top');
  assert.equal(screen.root.findAllByType('AnimatedView')
    .some(node => node.props.testID === 'check-my-look-picker'), false,
  'selecting a new piece closes the picker');
  assert.match(textContent(), /navy blouse/,
    'the selected piece remains visible in the board summary');
  await press('check-my-look-slot-top');
  await press('check-my-look-item-test-top');
  assert.match(textContent(), /navy blouse/,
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
  assert.equal(pressable('co-ord-yes')?.props.accessibilityLabel, 'Wearing these as a matching set?',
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
  assert.doesNotMatch(String(boardSummary()), /navy blouse/,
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
  await press('check-my-look-add-details');
  assert.match(textContent(), /Upmarket restaurant · Conservative/,
    'collapsed optional details summarize the selected venue and dress code');
  await press('check-my-look-add-details');
  await press('check-my-look-submit');
  assert.deepEqual(lastCheckRequest, {
    selection: { itemIds: ['test-top', 'test-bottom'], occasion: 'interview' },
    brief: {
      context: 'interview', venue: 'upscale-restaurant', dressCode: 'conservative',
    },
  }, 'the transient sheet choices are forwarded with the request');
  await press('check-my-look-brief-venue');
  await press('check-my-look-brief-venue-not-sure');
  await press('check-my-look-brief-dress-code');
  await press('check-my-look-brief-dress-code-not-sure');
  await press('check-my-look-submit');
  assert.equal(checkCalls, 2, 'Not sure is optional and never blocks a check');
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
  assert.ok(scrollCalls.some(call => call.id === 'check-my-look-scroll' && call.y === 108),
    'a newly appeared church fact scrolls into view');
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-above-knee'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-at-knee'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-below-knee'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-floor-length'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-hemPosition-not-sure'));
  await press('check-my-look-fact-test-church-dress-hemPosition-at-knee');
  assertInlineFactQuestion('test-church-dress', 'backAndStraps', 'Is the back or strap exposed on navy gown?');
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-covered'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-covered-layer'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-no-cover'));
  assert.ok(pressable('check-my-look-fact-test-church-dress-backAndStraps-not-sure'));
  await press('check-my-look-fact-test-church-dress-backAndStraps-covered');
  assertInlineFactQuestion('test-church-dress', 'sleeveLining', 'Is navy gown lined?');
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
  assert.equal(checkCalls, 6, 'Not sure allows the server to ask, without fabricating garment facts');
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

  await mountLimit({ freeRemaining: 3, isPremium: false, error: CHECK_LOOK_DAILY_LIMIT_MESSAGE });
  assert.ok(dailyLimitCard(),
    'the server quota response shows the same daily-limit card');
  assert.equal(pressable('check-my-look-retry'), undefined,
    'a quota result does not offer a futile retry');
  assert.ok(pressable('check-my-look-limit-upgrade'));

  await mountLimit({ freeRemaining: 3, isPremium: false, error: 'Your look could not be checked just now. Please try again.' });
  assert.equal(pressable('check-my-look-daily-limit'), undefined,
    'a transient error does not masquerade as a quota limit');
  assert.ok(pressable('check-my-look-retry'),
    'a normal request error keeps the retry action');
  assert.match(textContent(), /Your look could not be checked just now/);

  const premiumQuota = `Your Premium plan includes ${30} look checks a day. Please try again tomorrow.`;
  await mountLimit({ freeRemaining: 0, isPremium: true, error: premiumQuota });
  assert.ok(dailyLimitCard());
  assert.match(textContent(), /Premium includes 30 look checks a day/);
  assert.equal(pressable('check-my-look-limit-upgrade'), undefined,
    'Premium users are not offered an upgrade at their daily limit');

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
    { source: 'judge', tier: 'premium', verdict: 'Ask', question: 'Which colour is the print?', missingFact: 'print_colours' },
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
  assert.ok(pressable('check-my-look-edit-action'), 'the sticky bar also offers Edit this look');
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
      result: { tier: 'free', verdict: 'Works', feedbackRequestId: undefined },
    }));
  });
  assert.ok(verdictScroll() && containsTestId(verdictScroll() as { children: unknown[]; props?: Record<string, unknown> },
    'check-my-look-free-upsell'), 'the Free Premium card stays inside the verdict scroll content');
  // Replay the owner's BEFORE-FIX native measurements. In particular the form
  // *inner scroll* was zero, but the keyboard controller's outer wrapper grew.
  const beforeFix = {
    sheet: { x: 0, y: 0, width: 411.4285583496094, height: 882.2857055664062 },
    header: { x: 22.095237731933594, y: 43.80952453613281, width: 367.23809814453125, height: 49.142822265625 },
    form: { x: 0, y: 0, width: 0, height: 0 },
    verdictView: { x: 22.095237731933594, y: 411.047607421875, width: 367.23809814453125, height: 318.4761962890625 },
    scroll: { x: 0, y: 0, width: 367.23809814453125, height: 318.4761962890625 },
    content: { x: 0, y: 8, width: 367.23809814453125, height: 520 },
    footer: { x: 22.095237731933594, y: 729.1428833007812, width: 367.23809814453125, height: 152.761962890625 },
    editContainer: { x: 0, y: 76.95237731933594, width: 367.23809814453125, height: 48 },
    editButton: { x: 126.0952377319336, y: 0, width: 115.04762268066406, height: 48 },
  };
  const beforeChecks = layoutChecks(beforeFix, { top: 35.80952453613281, right: 0, bottom: 14.857142448425293, left: 0 });
  assert.ok(Number(beforeChecks.gapBelowHeader) > 318,
    'the original phone measurements fail the directly-under-header acceptance');
  assert.equal(beforeChecks.editHasTouchTarget, true);
  assert.equal(beforeChecks.editAboveSafeBottom, true,
    'windowHeight is not the full translucent Android modal height');
  assert.equal(beforeChecks.editLabelMeasured, null,
    'the original measurements do not prove whether the glyphs were painted');
  // Feed realistic after-fix layout events into the mounted screen. This verifies
  // event wiring/invariants, not Yoga or physical-device rendering.
  const observedRects = {
    sheet: { x: 0, y: 0, width: 400, height: 800 },
    header: { x: 22, y: 32, width: 356, height: 48 },
    form: { x: 0, y: 0, width: 0, height: 0 },
    verdictView: { x: 22, y: 80, width: 356, height: 560 },
    scroll: { x: 0, y: 0, width: 356, height: 560 },
    content: { x: 0, y: 8, width: 356, height: 520 },
    footer: { x: 22, y: 640, width: 356, height: 160 },
    checkAnotherButton: { x: 0, y: 0, width: 356, height: 54 },
    editButton: { x: 0, y: 0, width: 356, height: 48 },
    editContainer: { x: 0, y: 76, width: 356, height: 48 },
    editLabel: { x: 8, y: 14, width: 115, height: 20 },
  };
  const diagnosticTargets = {
    sheet: 'check-my-look-sheet',
    header: 'check-my-look-verdict-header',
    form: 'check-my-look-form-wrapper',
    verdictView: 'check-my-look-verdict-view',
    scroll: 'check-my-look-verdict-scroll',
    content: 'check-my-look-verdict-content',
    footer: 'check-my-look-sticky-bar',
    checkAnotherButton: 'check-my-look-another',
    editButton: 'check-my-look-edit-action',
    editContainer: 'check-my-look-edit-container',
    editLabel: 'check-my-look-edit-label',
  };
  await React.act(async () => {
    for (const [part, id] of Object.entries(diagnosticTargets)) {
      const target = ['View', 'Text', 'ScrollView', 'KeyboardAwareScrollView', 'KeyboardAvoidingView', 'AnimatedView', 'Pressable']
        .flatMap(type => screen.root.findAllByType(type)).find(node => node.props.testID === id);
      assert.ok(target, `${part} is mounted and measurable`);
      const event = { nativeEvent: { layout: observedRects[part as keyof typeof observedRects] } };
      (target.props.onLayout as (event: unknown) => void)(event);
    }
    await new Promise(resolve => setTimeout(resolve, 520));
  });
  const measured = diagnosticLogs.findLast(log => log.phase === 'after_500ms');
  assert.ok(measured, 'the delayed diagnostic is emitted');
  for (const [part, rectangle] of Object.entries(observedRects)) {
    assert.deepEqual(measured[part], rectangle, `${part} records the actual event, not its style`);
  }
  assert.ok(diagnosticLogs.some(log => log.phase === 'appeared'));
  assert.equal(measured.windowHeight, 800);
  assert.equal(measured.coordinateSpace, 'parent-relative');
  assert.deepEqual(measured.checks, {
    formCollapsed: true, gapBelowHeader: 0, contentOverflows: false,
    footerFitsSheet: true, editHasTouchTarget: true, editAboveSafeBottom: true, editLabelMeasured: true,
  }, 'native event rectangles satisfy the layout acceptance checks');
  assert.equal(observedRects.content.y, 8, 'the content begins 8dp below the header');
  const smallPhoneChecks = layoutChecks({
    ...observedRects,
    sheet: { ...observedRects.sheet, height: 640 },
    verdictView: { ...observedRects.verdictView, height: 400 },
    scroll: { ...observedRects.scroll, height: 400 },
    footer: { ...observedRects.footer, y: 480 },
  }, { top: 0, right: 0, bottom: 24, left: 0 });
  assert.equal(smallPhoneChecks.contentOverflows, true, '640dp content can scroll');
  assert.equal(smallPhoneChecks.footerFitsSheet, true, '640dp footer fits');
  assert.equal(smallPhoneChecks.editAboveSafeBottom, true, '640dp Edit target clears the safe area');
  assert.deepEqual(measured.safeAreaInsets, { top: 0, right: 0, bottom: 24, left: 0 });
  assert.equal(measured.formMeasurementMayPrecedeHide, true,
    'an old form measurement must not be misreported as a measured zero height');
  Object.assign(globalThis, { __DEV__: false });
  await mountLimit({
    result: { tier: 'free', verdict: 'Works' }, isPremium: false, freeRemaining: 5, error: null,
  });
  const productionLogCount = diagnosticLogs.length;
  await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 520)); });
  assert.equal(diagnosticLogs.length, productionLogCount, 'production does not log layout diagnostics');
  console.info = originalInfo;
  Object.assign(globalThis, { __DEV__: true });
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
    const editAction = pressable('check-my-look-edit-action');
    assert.ok(editAction, `${platform} renders Edit this look below the primary action`);
    const editStyles = (editAction.props.style as (state: { pressed: boolean }) => Array<Record<string, unknown>>)({ pressed: false });
    assert.ok(editStyles.some(style => style?.minHeight === 48));
    const editLabel = screen.root.findAllByType('Text')
      .find(node => node.props.testID === 'check-my-look-edit-label');
    assert.equal((editLabel?.props.style as Record<string, unknown>).color, UI_TOKENS.color.bronze);
    const actionBarStyle = screen.root.findAllByType('View')
      .find(node => node.props.testID === 'check-my-look-sticky-bar')?.props.style as Array<Record<string, unknown>>;
    assert.ok(actionBarStyle.some(style => style?.gap === 12), `${platform} keeps the 12 dp button gap`);
    assert.ok(actionBarStyle.some(style => style?.paddingBottom === Math.max(bottomInset, 16) + 12),
      `${platform} applies the safe-area/gesture-bar inset beneath both buttons`);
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
  for (const [result, expectedUpsells] of [
    [{ tier: 'free', verdict: 'Works', reason: 'must not render', feedbackRequestId: 'free-works' }, 1],
    [{ tier: 'free', verdict: 'Almost', reason: 'must not render' }, 1],
    [{ tier: 'free', verdict: 'Rethink', reason: 'must not render' }, 1],
    [{ source: 'judge', tier: 'free', verdict: "Can't judge", reason: 'must not render' }, 1],
    [{ tier: 'free', verdict: 'Not judged', message: CHECK_LOOK_UNAVAILABLE_COPY }, 0],
  ] as const) {
    await React.act(async () => {
      screen.update(React.createElement(Component, {
        ...limitedProps, isPremium: false, freeRemaining: 5, error: null,
        result: result as unknown as CheckLookDisplayResult,
      }));
    });
    const upsells = screen.root.findAllByType('View')
      .filter(node => node.props.testID === 'check-my-look-free-upsell');
    assert.equal(upsells.length, expectedUpsells, 'Free sees one upgrade card, except Not judged');
    if (result.verdict !== 'Not judged') {
      assert.doesNotMatch(textContent(), /must not render|A private reason|swapSuggestion/,
        'Free results never expose Premium reason or swap content');
      assert.ok(pressable('check-my-look-see-premium'));
      if (result.verdict === "Can't judge") {
        assert.ok(textContent().includes('Premium can ask the one question that settles it.'));
      } else {
        assert.ok(textContent().includes('Want to know why?'));
        assert.ok(textContent().includes('Premium adds the reason and a safe swap from your own wardrobe.'));
      }
    } else {
      assert.ok(textContent().includes(CHECK_LOOK_UNAVAILABLE_COPY));
      assert.equal(pressable('check-my-look-see-premium'), undefined);
      assert.equal(feedbackView(), undefined);
    }
  }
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
  const board = () => screen.root.findAllByType('View').find(node =>
    node.props.testID === 'check-my-look-outfit-board');
  assert.ok(board(), 'the verdict view uses the read-only OutfitBoard');
  assert.ok(textContent().includes('cream blouse') && textContent().includes('navy midi-skirt'));
  await press('check-my-look-edit-action');
  assert.equal(verdictView(), undefined, 'the native bottom Edit action restores the mounted form');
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
  console.log('Check My Look free verdict privacy, transient chip payloads and server-owned quota entry passed.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
