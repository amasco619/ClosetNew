import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import type { OutfitSet, WearEntry } from '../constants/types';
import { runWearLogUndo } from '../lib/wearLogUndo';
import { CONCIERGE_OCCASIONS } from '../lib/concierge';
import { appButtonBoundary } from './helpers/appButtonBoundary';
import { traditionalGroups, traditionalProfile, traditionalWardrobe } from './fixtures/traditionalWardrobe';
import { generateOutfitPool, applyDailyRotation, INITIAL_ROTATION_STATE } from '../constants/outfitRotation';
import { EMPTY_AFFINITY } from '../constants/affinity';
import { projectWardrobeForStyling } from '../lib/stylingWardrobe';
import { projectRelationshipsForStyling, annotateStylingRelationships } from '../lib/stylingRelationships';
import { buildStylingContextCandidates, asTraditionalOutfits } from '../lib/traditionalStyling';

const date = '2026-10-13';
const model = {
  owner: 'fixture-owner', authenticated: true, premium: true, unavailable: false,
  profile: { ...traditionalProfile, weatherEnabled: true, tempUnit: 'C' as 'C' | 'F' },
  items: [...traditionalWardrobe,
    { ...traditionalWardrobe[2], id: 'work-top', subType: 'custom-work-top', formalityLevel: 6 },
    { ...traditionalWardrobe[3], id: 'work-bottom', subType: 'custom-work-bottom', formalityLevel: 6 }],
  weather: { fetchedAt: Date.now(), lat: 51.5, lon: -0.1, currentTempC: 20, lowC: 12, highC: 24, precipProbability: 0, source: 'gps' as const },
  more: false, total: 11, dataFailure: false, groupFailure: false,
  todaysWear: [] as WearEntry[],
};
let authority: 'premium' | 'denied' | 'unavailable' = 'premium';
let entitlementPending: Promise<void> | undefined, stylingPending: Promise<void> | undefined, wardrobePending: Promise<void> | undefined;
let checks = 0, groupReads = 0;
const mutations: string[] = [], navigation: unknown[] = [];
const exportEvents: string[] = [];
const undoHapticCalls: string[] = [], undoEntryIds: string[] = [];
const fingerprint = (outfit: OutfitSet) => outfit.components
  .map(component => component.matchedItemId)
  .filter(Boolean)
  .sort()
  .join('|');
let blur: (() => void) | undefined;
const generic = () => applyDailyRotation(
  generateOutfitPool(projectWardrobeForStyling(model.items).v37Items, model.profile, null, [], date, [], EMPTY_AFFINITY, model.weather, model.premium),
  INITIAL_ROTATION_STATE, date, new Set(), model.premium, false,
).outfits;
const getEventStyling = async () => ({
  outfits: generic().filter(outfit => outfit.scenario === 'event'),
  gapNotes: [],
  groups: [],
});
const getTraditional = async () => {
  groupReads++;
  const result = buildStylingContextCandidates(
    projectRelationshipsForStyling(projectWardrobeForStyling(model.items, traditionalGroups), 'fixture-owner'),
    'traditional', model.profile, null, [], date, [], EMPTY_AFFINITY, model.weather, model.premium,
  );
  if (stylingPending) await stylingPending;
  if (model.groupFailure) throw new Error('controlled group read failure');
  const daily = applyDailyRotation(result.pool, INITIAL_ROTATION_STATE, date, new Set(), model.premium, false);
  return { outfits: annotateStylingRelationships(asTraditionalOutfits(daily.outfits), result.relationshipUnits ?? []), notice: result.notice };
};
const fixture = {
  fontsLoaded: true,
  reduceMotion: false,
  push: (route: unknown) => navigation.push(route),
  focus: (cleanup: () => void) => { blur = cleanup; },
  state: () => ({
    profile: model.profile, weather: model.weather, isAuthenticated: model.authenticated, authenticatedUserId: model.owner,
    isPremium: model.premium, entitlementUnavailable: model.unavailable, appReady: true, isLoading: false,
    dataUnavailable: model.dataFailure, startupError: false, retryInitialization: () => { model.dataFailure = false; },
    refreshPremiumEntitlement: async (rejectUnavailable = false) => {
      assert.equal(rejectUnavailable, true, 'Concierge requests an unambiguous authoritative result');
      checks++;
      if (entitlementPending) await entitlementPending;
      model.unavailable = authority === 'unavailable';
      model.premium = authority === 'premium';
      if (authority === 'unavailable' && rejectUnavailable) throw new Error('controlled entitlement service unavailable');
      return model.premium;
    },
    outfitSets: generic(), getStylingRecommendations: getTraditional,
    getEventStylingRecommendations: getEventStyling, outfitStylingGapNotes: [],
    wardrobeItems: model.items, activeWardrobeItems: model.items,
    wardrobeTotalCount: model.total, wardrobeHasMore: model.more,
    loadAllWardrobeItems: async () => { if (wardrobePending) await wardrobePending; },
    lastAddedSuggestions: [], clearLastAddedSuggestions: () => mutations.push('suggestions'),
    todaysWear: model.todaysWear, wearHistory: [],
    logWear: (outfit: OutfitSet) => {
      mutations.push('wear');
      const now = new Date();
      model.todaysWear = [...model.todaysWear, {
        id: 'mounted-wear-entry',
        date: now.toISOString().slice(0, 10),
        occasion: outfit.scenario,
        outfitFingerprint: fingerprint(outfit),
        itemIds: outfit.components.map(component => component.matchedItemId).filter((id): id is string => Boolean(id)),
        loggedAt: now.toISOString(),
      }];
    },
    undoWear: (entryId: string) => runWearLogUndo(
      entryId,
      () => { undoHapticCalls.push('light'); return Promise.resolve(); },
      id => undoEntryIds.push(id),
    ),
    isWornToday: (outfit: OutfitSet) => model.todaysWear.some(entry =>
      entry.date === new Date().toISOString().slice(0, 10) && entry.outfitFingerprint === fingerprint(outfit)),
    todayMood: null, setTodayMood: () => mutations.push('mood'),
    reactToOutfit: () => mutations.push('reaction'), getOutfitReaction: () => null,
    profileCompleteness: 1, shouldShowProfileNudge: false, dismissProfileNudge: () => mutations.push('profile'),
    missingDimensions: [], getItemWearCount: () => 0,
  }),
  setCheckLookResult: undefined as ((result: unknown) => void) | undefined,
};
Object.assign(globalThis, {
  __conciergeUi: fixture,
  __lookExportEvents: exportEvents,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (callback: (time: number) => void) => { callback(0); return 1; },
  cancelAnimationFrame: () => {},
});
const mocks: Record<string, string> = {
  '@/components/AppButton': appButtonBoundary,
  '../../hooks/useCheckLookReview': `import React from 'react';
    export const useCheckLookReview=({localCheck})=>{
      const [result,setResult]=React.useState(null),[error,setError]=React.useState(null),[checking,setChecking]=React.useState(false);
      globalThis.__conciergeUi.setCheckLookResult=setResult;
      const clear=React.useCallback(()=>{setResult(null);setError(null)},[]);
      const run=async request=>{setChecking(true);clear();try{await localCheck(request)}catch(failure){setError(failure?.message??String(failure))}finally{setChecking(false)}};
      return {checking,result,error,run,clear,cancel:clear};
    };`,
  '../../lib/checkLookClient': `export class CheckLookClientError extends Error {}`,
  '../../components/TravelPlanner': `export default ()=>null;`,
  '@/components/CheckLookFeedback': `export default ()=>null;`,
  '@react-native-async-storage/async-storage': `const store=new Map();
    export default {getItem:async key=>key.includes('@amodka_check_look_free_v1')?'5':store.get(key)??null,
      setItem:async(key,value)=>store.set(key,value)};`,
  '../../components/LockedLookSilhouettes': `import React from 'react';export default ()=>React.createElement('Svg');`,
  '@/contexts/LuxuryFeedbackContext': `export const useDialog=()=>({confirm:async()=>false,notify:()=>{},alert:()=>{}});export const useToast=()=>({show:()=>{}});`,
  '@/components/GarmentTile': `import React from 'react';export const GarmentTile=({uri,...props})=>React.createElement('Image',{...props,source:{uri}});`,
  'react-native': `import React from 'react';const host=n=>({children,...p})=>React.createElement(n,p,children);
    const FlatListMock=({data=[],renderItem,keyExtractor,initialNumToRender=10,numColumns=1,...props})=>
      React.createElement('FlatList',{...props,data,numColumns},data.slice(0,initialNumToRender*numColumns)
        .map((item,index)=>React.cloneElement(renderItem({item,index}),{key:keyExtractor?.(item,index)??String(index)})));
    export const View=host('View'),Text=host('Text'),Pressable=host('Pressable'),Image=host('Image'),TextInput=host('TextInput'),
    ScrollView=host('ScrollView'),ActivityIndicator=host('ActivityIndicator'),Modal=host('Modal'),FlatList=FlatListMock,
    AccessibilityInfo={setAccessibilityFocus(){}},findNodeHandle=()=>1,
    Keyboard={dismiss(){}},LayoutAnimation={configureNext(){}},
    StyleSheet={create:value=>value,absoluteFill:{position:'absolute',top:0,right:0,bottom:0,left:0}},
    useWindowDimensions=()=>({width:400,height:800}),
    Dimensions={get:()=>({width:400,height:800})};
    export const Platform={OS:'web',select:o=>o.default},Alert={alert:()=>{}};`,
  'react-native-reanimated': `import React from 'react';const chain={delay:()=>chain,duration:()=>chain};
    const fade=name=>({duration:milliseconds=>({name,duration:milliseconds})});
    export const FadeInDown=chain,FadeInUp=chain,FadeIn=fade('fade-in'),FadeOut=fade('fade-out');
    export const SlideInDown=fade('slide-in'),SlideOutDown=fade('slide-out');
    export const useReducedMotion=()=>globalThis.__conciergeUi.reduceMotion;
    export default {View:({children,...p})=>React.createElement('AnimatedView',p,children)};`,
  'react-native-safe-area-context': `import React from 'react';
    export const SafeAreaProvider=({children,...props})=>React.createElement('SafeAreaProvider',props,children);
    export const useSafeAreaInsets=()=>({top:24,bottom:20,left:0,right:0});`,
  'react-native-keyboard-controller': `import React from 'react';const host=n=>({children,...p})=>React.createElement(n,p,children);
    export const KeyboardAvoidingView=host('KeyboardAvoidingView'),KeyboardAwareScrollView=host('KeyboardAwareScrollView');`,
  'react-native-svg': `import React from 'react';const host=n=>({children,...p})=>React.createElement(n,p,children);
    const Svg=host('Svg');export default Svg;export const Path=host('Path');`,
  'expo-router': `import React from 'react';export const router={push:globalThis.__conciergeUi.push};
    export const useFocusEffect=cb=>React.useEffect(()=>{const cleanup=cb();globalThis.__conciergeUi.focus(cleanup);return cleanup;},[cb]);`,
  '@expo/vector-icons': `import React from 'react';export const Ionicons=props=>React.createElement('Ionicons',props);`,
  'expo-haptics': `export const selectionAsync=async()=>{},notificationAsync=async()=>{},impactAsync=async()=>{};
    export const NotificationFeedbackType={Warning:'warning',Success:'success'},ImpactFeedbackStyle={Light:'light'};`,
  'react-native-view-shot': `export const captureRef=async()=>{globalThis.__lookExportEvents.push('capture');return 'file://look.png';};`,
  'expo-sharing': `export const isAvailableAsync=async()=>false,shareAsync=async()=>{globalThis.__lookExportEvents.push('share');};`,
  '@/components/OOTDStoryCard': `export default ()=>null;`,
  '../../lib/responsive': `export const rs=x=>x;`, '@/lib/responsive': `export const rs=x=>x;`,
  '@/constants/weather': `export const defaultTempUnit=()=>'C';export {formatTemp,formatTempValue} from '${path.join(process.cwd(), 'constants/weatherPure.ts')}';`,
  '@/contexts/AppContext': `export const useApp=()=>globalThis.__conciergeUi.state();`,
  'expo-font': `export const isLoaded=()=>globalThis.__conciergeUi.fontsLoaded;`,
  '@/lib/database': `export const getGarmentGroups=async()=>[]; export const createGarmentGroup=async()=>{throw Error('Unexpected co-ord save')};`,
};
const plugin: Plugin = { name: 'concierge-native-fixtures', setup(bundle) {
  bundle.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'fixture' } : undefined);
  bundle.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js', resolveDir: process.cwd() }));
} };
type Node = { children: (Node | string)[]; props: Record<string, unknown>; findAllByType(type: string): Node[] };
const words = (node: Node | string): string => typeof node === 'string' ? node : node.children.map(words).join('');
const styleObject = (style: unknown): Record<string, unknown> => {
  const styles = Array.isArray(style) ? style : [style];
  return Object.assign({}, ...styles.filter(value => value && typeof value === 'object'));
};
const pressableStyle = (node: Node, pressed = false) => {
  const style = node.props.style;
  return styleObject(typeof style === 'function' ? (style as (state: { pressed: boolean }) => unknown)({ pressed }) : style);
};
const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
const renderer = requireProject('react-test-renderer');

async function main() {
  const bundled = await build({
    entryPoints: ['app/(tabs)/outfits.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    plugins: [plugin], external: ['react', 'react/jsx-runtime'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(requireProject, module, module.exports);
  const Screen = (module.exports as { default: React.ComponentType }).default;
  let screen!: { root: Node; update(node: React.ReactNode): void; unmount(): void };
  await React.act(async () => { screen = renderer.create(React.createElement(Screen)); });
  const ids = (id: string) => screen.root.findAllByType('Pressable').filter(node => node.props.testID === id);
  const status = (name: string) => screen.root.findAllByType('View').some(node => node.props.testID === `concierge-result-${name}`);
  const text = (value: string) => screen.root.findAllByType('Text').some(node => words(node).includes(value));
  const clickLabel = async (label: string) => React.act(async () => {
    const node = screen.root.findAllByType('Pressable').find(item => item.props.accessibilityLabel === label);
    assert.ok(node, `missing accessible button ${label}`);
    (node.props.onPress as () => void)();
  });
  const click = async (id: string) => React.act(async () => {
    const node = ids(id)[0]; assert.ok(node, `missing ${id}`);
    assert.notEqual(node.props.disabled, true, `${id} is disabled`);
    (node.props.onPress as () => void)();
  });
  const rerender = async () => React.act(async () => { screen.update(React.createElement(Screen)); });
  const mainHeading = () => screen.root.findAllByType('Text').find(node => words(node) === 'Your Looks');
  assert.equal(styleObject(mainHeading()?.props.style).fontFamily, 'CormorantGaramond_500Medium');
  const lookNames = () => screen.root.findAllByType('Text').filter(node => node.props.testID === 'look-title');
  assert.ok(lookNames().length > 0, 'mounted Looks screen renders at least one look name');
  for (const heading of lookNames()) {
    assert.equal(styleObject(heading.props.style).fontFamily, 'Inter_600SemiBold');
    assert.equal(heading.props.numberOfLines, 1, 'look names retain their single-line truncation');
    assert.equal(styleObject(heading.props.style).fontStyle, undefined, 'small look names are no longer italic');
  }
  fixture.fontsLoaded = false;
  await rerender();
  assert.equal(styleObject(mainHeading()?.props.style).fontFamily, 'serif', 'system serif is used while custom fonts are unavailable');
  fixture.fontsLoaded = true;
  await rerender();
  assert.equal(styleObject(mainHeading()?.props.style).fontFamily, 'CormorantGaramond_500Medium',
    'the display face is selected after the font loads');
  const plan = async (occasion: string) => {
    await click('concierge-entry');
    assert.equal(ids('concierge-submit')[0].props.disabled, true);
    assert.ok(screen.root.findAllByType('Modal').some(node => node.props['aria-label'] === 'Plan an occasion today'));
    assert.ok(screen.root.findAllByType('Text').some(node => node.props.role === 'heading' && words(node) === 'What’s the occasion?'));
    await click(`concierge-option-${occasion}`);
    assert.deepEqual(ids(`concierge-option-${occasion}`)[0].props.accessibilityState, { checked: true });
    assert.equal(ids(`concierge-option-${occasion}`)[0].props['aria-checked'], true);
    await click('concierge-submit');
  };
  const snapshot = JSON.stringify({ items: model.items, profile: model.profile });
  for (const option of CONCIERGE_OCCASIONS) {
    const beforeChecks = checks, beforeReads = groupReads;
    await plan(option.id);
    assert.equal(checks, beforeChecks + 2, 'entry and handoff both use fresh authority');
    assert.equal(ids('concierge-submit').length, 0, 'modal dismissed after real handoff');
    const images = screen.root.findAllByType('Image').map(node => (node.props.source as { uri: string })?.uri).sort();
    if (option.id !== 'traditional-event') {
      const expected = generic().filter(outfit => outfit.scenario === option.id).flatMap(outfit => outfit.components.map(component => component.photoUri)).filter(Boolean).sort();
        const pages = screen.root.findAllByType('View').filter(node => /^look-page-\d+$/.test(String(node.props.testID)));
        assert.equal(pages.length, generic().filter(outfit => outfit.scenario === option.id).length,
          `${option.id} has one page for each existing selected-scenario look`);
        assert.ok(images.every(uri => expected.includes(uri)), `${option.id} renders only garments from its selected-scenario looks`);
      assert.equal(groupReads, beforeReads);
      assert.ok(status(expected.length ? 'ready' : 'empty'));
    } else {
      assert.equal(groupReads, beforeReads + 1);
      assert.ok(status('ready') && text('Styled as a set'));
      assert.ok(images.includes('test://wardrobe-buba') && images.includes('test://wardrobe-iro'));
    }
    await click('concierge-exit');
  }
  assert.deepEqual(mutations, []);
  assert.equal(JSON.stringify({ items: model.items, profile: model.profile }), snapshot);
  await plan('traditional-event');
  assert.ok(text('20°C'));
  model.profile = { ...model.profile, tempUnit: 'F' };
  await rerender();
  assert.ok(text('68°F'));
  model.profile = { ...model.profile, weatherEnabled: false };
  await rerender();
  assert.ok(text('Weather guidance is switched off.'));
  const beforeRepeat = groupReads;
  await plan('traditional-event');
  assert.equal(groupReads, beforeRepeat + 1, 'same occasion makes a fresh Traditional request');
  model.groupFailure = true;
  await plan('traditional-event');
  assert.ok(status('failure') && !status('empty'));
  model.groupFailure = false;
  await click('concierge-result-retry');
  assert.ok(status('ready'));

  await click('concierge-exit');
  authority = 'unavailable';
  await click('concierge-entry');
  assert.ok(ids('concierge-access-retry').length && !ids('concierge-upgrade').length);
  authority = 'premium';
  await click('concierge-access-retry');
  authority = 'denied'; // Losing entitlement between entry and submission must not show results.
  await click('concierge-option-wedding');
  await click('concierge-submit');
  assert.ok(ids('concierge-upgrade').length && !status('ready'));
  await click('concierge-upgrade');
  assert.ok(navigation.includes('/premium'));
  model.authenticated = false;
  await rerender();
  const beforeGuest = checks;
  await click('concierge-entry');
  assert.ok(ids('concierge-sign-in').length);
  assert.equal(checks, beforeGuest);
  await click('concierge-sign-in');
  assert.ok(navigation.includes('/sign-in'));

  model.authenticated = true; model.premium = true; authority = 'premium'; model.unavailable = false;
  await rerender();
  let release = () => {};
  entitlementPending = new Promise<void>(resolve => { release = resolve; });
  await click('concierge-entry');
  assert.ok(text('Checking access'));
  await click('concierge-close');
  await React.act(async () => { release(); await entitlementPending; });
  entitlementPending = undefined;
  assert.equal(ids('concierge-submit').length, 0, 'closed planner rejects late authority response');
  stylingPending = new Promise<void>(resolve => { release = resolve; });
  await plan('traditional-event');
  assert.ok(status('loading') && !status('empty'));
  model.owner = 'different-owner';
  await rerender();
  await React.act(async () => { release(); await stylingPending; });
  stylingPending = undefined;
  assert.ok(!status('ready') && !text('Styled as a set'), 'account switch clears intent and rejects old results');

  model.owner = 'fixture-owner';
  await rerender();
  const savedItems = model.items;
  model.items = []; model.total = 1; model.more = true;
  wardrobePending = new Promise<void>(resolve => { release = resolve; });
  await rerender();
  await plan('work');
  assert.ok(status('loading') && !status('insufficient'));
  model.total = 0; model.more = false;
  await rerender();
  await React.act(async () => { release(); await wardrobePending; });
  wardrobePending = undefined;
  assert.ok(status('insufficient'));
  model.dataFailure = true;
  await rerender();
  assert.ok(status('failure'));
  await click('concierge-result-retry');
  await rerender();
  assert.ok(status('insufficient'));
  model.items = savedItems; model.total = savedItems.length;
  await rerender();
  await plan('traditional-event');
  await React.act(async () => { blur?.(); });
  assert.ok(!status('ready'), 'tab exit discards transient plan');
  assert.deepEqual(mutations, []);
  const overflow = screen.root.findAllByType('Pressable').find(node =>
    String(node.props.testID).startsWith('look-overflow-'),
  );
  assert.ok(overflow, 'each look exposes its overflow action');
  const lookId = String(overflow.props.testID).slice('look-overflow-'.length);
  await click(`look-overflow-${lookId}`);
  const sheetModal = screen.root.findAllByType('Modal').find(node => node.props.testID === `look-action-modal-${lookId}`);
  assert.equal(sheetModal?.props.visible, true, 'overflow opens the native action sheet');
  assert.ok(screen.root.findAllByType('View').some(node => node.props.testID === `look-action-sheet-${lookId}`));
  await click(`look-action-not-today-${lookId}`);
  assert.equal(mutations.at(-1), 'reaction', 'Not today invokes the existing reaction callback');
  await click(`look-overflow-${lookId}`);
  await click(`look-action-export-${lookId}`);
  await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 180)); });
  assert.deepEqual(exportEvents, ['capture', 'share'], 'Export look invokes the existing capture/share path');

  await clickLabel('Work');
  model.todaysWear = [];
  await rerender();
  const wearButton = screen.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === 'Wear today');
  assert.ok(wearButton, 'an available look retains its Wear today action');
  const wearStyle = pressableStyle(wearButton);
  assert.equal(wearStyle.backgroundColor, '#101522');
  assert.equal(wearStyle.minHeight, 56);
  assert.equal(wearStyle.borderRadius, 28);
  assert.equal(wearButton.findAllByType('Ionicons')[0].props.color, '#FFFFFF');
  const wearLabel = wearButton.findAllByType('Text').find(node => words(node) === 'Wear today');
  assert.equal(styleObject(wearLabel?.props.style).fontSize, 14);
  assert.equal(styleObject(wearLabel?.props.style).color, '#FFFFFF');
  const wearAnimated = screen.root.findAllByType('AnimatedView').find(node =>
    String(node.props.testID).startsWith('wear-state-') && words(node).includes('Wear today'),
  );
  assert.equal(wearAnimated?.props.entering, undefined, 'initial button render is not animated');
  assert.equal((wearAnimated?.props.exiting as { duration?: number })?.duration, 150);

  await click(String(wearButton.props.testID));
  await rerender();
  await rerender();
  const undoButton = screen.root.findAllByType('Pressable').find(node =>
    node.props.accessibilityLabel === 'Undo wearing this look today',
  );
  assert.ok(undoButton, 'a worn look displays the existing Undo action');
  const undoStyle = pressableStyle(undoButton);
  assert.equal(undoStyle.backgroundColor, 'transparent');
  assert.equal(undoStyle.borderWidth, 1);
  assert.equal(undoStyle.borderColor, '#101522');
  assert.equal(pressableStyle(undoButton, true).backgroundColor, '#1015220F');
  assert.equal(undoButton.findAllByType('Ionicons')[0].props.color, '#101522');
  const undoLabel = undoButton.findAllByType('Text').find(node => words(node) === 'Undo');
  assert.equal(styleObject(undoLabel?.props.style).fontSize, 14);
  assert.equal(styleObject(undoLabel?.props.style).color, '#101522');
  const undoAnimated = screen.root.findAllByType('AnimatedView').find(node =>
    String(node.props.testID).startsWith('wear-state-') && words(node).includes('Undo'),
  );
  assert.equal((undoAnimated?.props.entering as { duration?: number })?.duration, 150);
  assert.equal((undoAnimated?.props.exiting as { duration?: number })?.duration, 150);

  fixture.reduceMotion = true;
  await rerender();
  const reducedMotionUndo = screen.root.findAllByType('AnimatedView').find(node =>
    String(node.props.testID).startsWith('wear-state-') && words(node).includes('Undo'),
  );
  assert.equal(reducedMotionUndo?.props.entering, undefined);
  assert.equal(reducedMotionUndo?.props.exiting, undefined);
  fixture.reduceMotion = false;

  const lookIdToUndo = String(undoButton.props.testID).slice('look-wear-'.length);
  const outfitToUndo = generic().find(outfit => outfit.id === lookIdToUndo);
  assert.ok(outfitToUndo);
  const entryToUndo = model.todaysWear.find(entry => entry.outfitFingerprint === fingerprint(outfitToUndo));
  assert.ok(entryToUndo);
  const hapticsBeforeUndo = undoHapticCalls.length;
  await click(String(undoButton.props.testID));
  assert.equal(undoHapticCalls.length, hapticsBeforeUndo + 1, 'Undo requests exactly one light haptic');
  assert.equal(undoHapticCalls.at(-1), 'light');
  assert.equal(undoEntryIds.at(-1), entryToUndo.id, 'Undo invokes the same wear-log handler with its entry ID');

  model.premium = false;
  model.dataFailure = false;
  model.total = model.items.length;
  await rerender();
  await click('check-my-look-entry');
  await click('check-my-look-slot-dress');
  await click('check-my-look-item-western-dress');
  await click('check-my-look-occasion-casual');
  await click('check-my-look-submit');
  assert.ok(screen.root.findAllByType('View').some(node =>
    node.props.testID === 'check-my-look-daily-limit'),
  'the real CheckMyLookSheet reaches its daily-limit state');

  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const upgradeTimers: Array<{ id: number; callback: () => void; delay: number; cleared: boolean; fired: boolean }> = [];
  let timerId = 0;
  globalThis.setTimeout = ((callback: TimerHandler, delay = 0) => {
    const timer: typeof upgradeTimers[number] = {
      id: ++timerId,
      callback: () => {},
      delay,
      cleared: false,
      fired: false,
    };
    if (typeof callback === 'function') timer.callback = () => {
      timer.fired = true;
      callback();
    };
    upgradeTimers.push(timer);
    return { testTimerId: timer.id } as unknown as ReturnType<typeof setTimeout>;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((handle: ReturnType<typeof setTimeout>) => {
    const id = (handle as unknown as { testTimerId?: number }).testTimerId;
    const timer = upgradeTimers.find(value => value.id === id);
    if (timer) timer.cleared = true;
  }) as unknown as typeof clearTimeout;
  try {
    const premiumRoutesBefore = navigation.filter(route => route === '/premium').length;
    const upgradeButton = screen.root.findAllByType('Pressable')
      .find(node => node.props.testID === 'check-my-look-limit-upgrade');
    assert.ok(upgradeButton, 'the Free daily-limit card offers Premium');
    await React.act(async () => {
      const onPress = upgradeButton.props.onPress as () => Promise<void>;
      await Promise.all([onPress(), onPress()]);
    });
    const firstUpgradeTimer = upgradeTimers.find(timer => timer.delay === 400 && !timer.cleared && !timer.fired);
    assert.ok(firstUpgradeTimer, 'the Looks screen owns a 400 ms dismissal timer');
    assert.equal(navigation.filter(route => route === '/premium').length, premiumRoutesBefore,
      'navigation waits until after the sheet-close delay');
    assert.equal(screen.root.findAllByType('Modal')
      .find(node => node.props.testID === 'check-my-look-modal')?.props.visible, false,
    'the sheet is closed before navigation');
    await React.act(async () => { firstUpgradeTimer.callback(); });
    assert.equal(navigation.filter(route => route === '/premium').length, premiumRoutesBefore + 1,
      'double pressing the upgrade button navigates exactly once');

    await click('check-my-look-entry');
    assert.equal(typeof fixture.setCheckLookResult, 'function',
      'the mounted Looks route exposes its live result state to the fixture');
    await React.act(async () => {
      fixture.setCheckLookResult?.({
        source: 'judge', tier: 'free', verdict: 'Works', reason: 'A first-look reason.',
        reasonAccess: 'first-look',
      });
    });
    const verdictUpgradeRoutesBefore = navigation.filter(route => route === '/premium').length;
    await click('check-my-look-see-premium');
    const verdictUpgradeTimer = upgradeTimers.find(timer =>
      timer.delay === 400 && !timer.cleared && !timer.fired);
    assert.ok(verdictUpgradeTimer, 'the Free verdict delegates the hand-off to the Looks screen');
    assert.equal(screen.root.findAllByType('Modal')
      .find(node => node.props.testID === 'check-my-look-modal')?.props.visible, false,
    'the verdict sheet closes before navigation');
    assert.equal(navigation.filter(route => route === '/premium').length, verdictUpgradeRoutesBefore);
    await React.act(async () => { verdictUpgradeTimer.callback(); });
    assert.equal(navigation.filter(route => route === '/premium').length, verdictUpgradeRoutesBefore + 1,
      'See Premium navigates once after the verdict sheet closes');

    await click('check-my-look-entry');
    await click('check-my-look-slot-dress');
    await click('check-my-look-item-western-dress');
    await click('check-my-look-occasion-casual');
    await click('check-my-look-submit');
    const secondUpgradeButton = screen.root.findAllByType('Pressable')
      .find(node => node.props.testID === 'check-my-look-limit-upgrade');
    assert.ok(secondUpgradeButton, 'the limit can be reached again in the mounted fixture');
    await click('check-my-look-limit-upgrade');
    const secondUpgradeTimer = upgradeTimers.find(timer => timer.delay === 400 && !timer.cleared && !timer.fired);
    assert.ok(secondUpgradeTimer);
    await React.act(async () => { screen.unmount(); });
    assert.equal(secondUpgradeTimer.cleared, true, 'unmounting the Looks screen clears its pending navigation');
    assert.equal(navigation.filter(route => route === '/premium').length, premiumRoutesBefore + 2,
      'unmounting before the timer fires does not navigate');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }

  console.log('Mounted Looks: typography, planner and wear actions, real CheckMyLookSheet upgrade handoff, dismissal timing and unmount cleanup passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
