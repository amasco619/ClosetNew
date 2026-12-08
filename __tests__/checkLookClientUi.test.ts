import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';
import React from 'react';
import type { CheckMyLookSheetProps } from '../components/CheckMyLookSheet';
import type { CheckLookRequest } from '../lib/checkLookGuard';
import { getCheckLookLocalPreflightReason } from '../lib/checkLook';
import { judgeRequestSchema } from '../server/checkLookJudgeInput';
import { appButtonBoundary } from './helpers/appButtonBoundary';

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  __DEV__: true,
  requestAnimationFrame: (callback: (time: number) => void) => { callback(0); return 1; },
  cancelAnimationFrame: () => {},
});
const judgeDevLogs: Array<Record<string, unknown>> = [];
const originalConsoleInfo = console.info;
console.info = (...args: unknown[]) => {
  if (args[0] === '[check-my-look]' && args[1] && typeof args[1] === 'object') {
    judgeDevLogs.push(args[1] as Record<string, unknown>);
  } else originalConsoleInfo(...args);
};
const mocks: Record<string, string> = {
  '@react-native-async-storage/async-storage': `export default {getItem:async()=>null,setItem:async()=>{}};`,
  '@/components/AppButton': appButtonBoundary,
  '@expo/vector-icons': `import React from 'react'; export const Feather=props=>React.createElement('Icon',props);
    export const Ionicons=props=>React.createElement('Icon',props);`,
  '@/components/GarmentTile': `import React from 'react'; export const GarmentTile=props=>React.createElement('GarmentTile',props);`,
  'react-native-svg': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const Svg=host('Svg');export default Svg;export const Path=host('Path');`,
  'react-native-keyboard-controller': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    export const KeyboardAvoidingView=host('KeyboardAvoidingView'),
      KeyboardAwareScrollView=host('KeyboardAwareScrollView');`,
  'react-native-reanimated': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const transition=name=>({duration:ms=>({name,durationMs:ms})});
    const Animated={View:host('AnimatedView')};
    export default Animated;
    export const FadeIn=transition('FadeIn'),FadeOut=transition('FadeOut'),
      SlideInDown=transition('SlideInDown'),SlideOutDown=transition('SlideOutDown');
    export const useReducedMotion=()=>false;`,
  'react-native': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const FlatList=({data=[],renderItem,keyExtractor,initialNumToRender=10,numColumns=1,...props})=>
      React.createElement('FlatList',{...props,data,initialNumToRender,numColumns},
        data.slice(0,initialNumToRender*numColumns).map((item,index)=>
          React.cloneElement(renderItem({item,index}),{key:keyExtractor?.(item,index)??String(index)})));
    export const View=host('View'),Text=host('Text'),Pressable=host('Pressable'),
      ScrollView=host('ScrollView'),Modal=host('Modal'),TextInput=host('TextInput');
    export const AccessibilityInfo={setAccessibilityFocus(){}},findNodeHandle=()=>1;
    export const Dimensions={get:()=>({width:400,height:800})};
    export {FlatList};
    export const Keyboard={dismiss(){}};
    export const LayoutAnimation={configureNext(){}};
    export const AppState={currentState:'active',addEventListener(){return {remove(){}}}};
    export const Platform={OS:'web',select:options=>options.default};
    export const StyleSheet={create:value=>value,absoluteFill:{}};`,
  'expo-font': `export const isLoaded=()=>true;`,
  'react-native-safe-area-context': `import React from 'react';
    const SafeAreaProvider=({children,...props})=>React.createElement('SafeAreaProvider',props,children);
    export {SafeAreaProvider};
    export const useSafeAreaInsets=()=>({top:0,bottom:0,left:0,right:0});`,
  '@/lib/lookCardPresentation': `export const isHeadwearSubtype=value=>['gele','hijab'].includes(value);`,
  './query-client': `export class ApiRequestError extends Error {
    constructor(message,kind,status,code){super(message);this.name='ApiRequestError';this.kind=kind;this.status=status;this.code=code}
    } export const authenticatedApiRequest=()=>{throw Error('Missing test transport')};`,
};
async function main() {
  const built = await build({
    stdin: { contents: `
      export {CheckMyLookSheet} from './components/CheckMyLookSheet';
      export {useCheckLookReview} from './hooks/useCheckLookReview';
      export * from './lib/checkLookClient';
      export {ApiRequestError} from './lib/query-client';
    `, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'],
    plugins: [{ name: 'judge-client-fixtures', setup(bundle) {
      bundle.onResolve({ filter: /.*/ }, args => {
        const key = args.path === './lib/query-client' ? './query-client' : args.path;
        return Object.hasOwn(mocks, key) ? { path: key, namespace: 'mock' } : undefined;
      });
      bundle.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({
        contents: mocks[args.path], loader: 'js', resolveDir: process.cwd(),
      }));
    } }],
  });
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(require, module, module.exports);
  const api = module.exports;
  const renderer = require('react-test-renderer');
  const top = { id: '00000000-0000-4000-8000-000000000001', category: 'top', subType: 'blouse',
    colorFamily: 'navy', sleeveLength: 'long', fabric: 'cotton', photoUri: '', occasionTags: [], seasonTags: [], createdAt: '' };
  const bottom = { ...top, id: '00000000-0000-4000-8000-000000000002', category: 'bottom', subType: 'trousers' };
  const replacement = { ...top, id: '00000000-0000-4000-8000-000000000003', colorFamily: 'cream' };
  const dress = { ...top, id: '00000000-0000-4000-8000-000000000004', category: 'dress', subType: 'midi-dress' };
  let calls: any[] = [];
  let localCalls = 0;
  let handler: () => Promise<Response>;
  let controls: any;
  let latestRequest: CheckLookRequest;
  let screen: any;
  let savedPrintColours: Array<{ itemId: string; colours: string[] }> = [];
  let ownerId = 'test-owner';
  const reply = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });
  const withoutSubmissionKey = (body: Record<string, unknown>) => {
    const { idempotencyKey: _idempotencyKey, ...request } = body;
    return request;
  };
  const fail = (kind: string, status?: number, code?: string) => async () => {
    throw new api.ApiRequestError('DO NOT SHOW RAW SERVER DETAILS', kind, status, code);
  };
  type PreflightMode = 'wax-print' | 'headwear' | 'traditional-tag' | 'traditional-subtype';
  function Harness({
    premium = false, guardFailure = false, printAsk = false, coordSet = false,
    preflightMode,
  }: {
    premium?: boolean; guardFailure?: boolean; printAsk?: boolean; coordSet?: boolean;
    preflightMode?: PreflightMode;
  }) {
    const sheetItems = [
      { ...top,
        ...(guardFailure ? { sleeveLength: 'sleeveless' } : {}),
        ...(printAsk ? { pattern: 'floral' } : {}),
        ...(preflightMode === 'wax-print' ? { pattern: 'wax-print' } : {}),
        ...(preflightMode === 'headwear' ? { subType: 'headwrap' } : {}),
        ...(preflightMode === 'traditional-tag' ? { occasionTags: ['traditional-event'] } : {}),
        ...(preflightMode === 'traditional-subtype' ? { subType: 'iro' } : {}),
      },
      bottom, replacement, dress,
    ] as any[];
    const groups = coordSet ? [{
      id: '00000000-0000-4000-8000-000000000099', userId: ownerId,
      relationshipType: 'coordinated_set', confirmationStatus: 'user_confirmed',
      sharedAttributes: {}, createdAt: '', updatedAt: '',
      members: [top.id, bottom.id].map(garmentId => ({
        garmentId, groupId: '00000000-0000-4000-8000-000000000099',
        userId: ownerId, createdAt: '',
      })),
    }] as any : [];
    controls = api.useCheckLookReview({
      premium, ownerId,
      localCheck: async () => {
        localCalls++;
        return coordSet || preflightMode
          ? { tier: premium ? 'premium' : 'free', verdict: 'Not judged',
            message: "Traditional looks need a stylist's eye. We are still learning these." }
          : { tier: 'free', verdict: 'Works' };
      },
    });
    const props: CheckMyLookSheetProps = {
      visible: true, items: sheetItems,
      groups, isPremium: premium, freeRemaining: 5, allowanceLoading: false,
      membershipLoading: false, membershipUnavailable: false,
      constraints: guardFailure ? { noSleeveless: true } : undefined,
      checking: controls.checking, result: controls.result, error: controls.error,
      onOpen() {}, onClose: controls.cancel, onRetryMembership() {}, onUpgrade() {},
      onClearResult: controls.clear,
      onCheck(request) {
        latestRequest = request;
        const selected = request.selection.itemIds
          .map(id => sheetItems.find(item => item.id === id))
          .filter((item): item is NonNullable<typeof item> => !!item);
        void controls.run(request, getCheckLookLocalPreflightReason(selected) ?? undefined);
      },
      onSavePrintColours: async (itemId, colours) => { savedPrintColours.push({ itemId, colours }); },
    };
    return React.createElement(api.CheckMyLookSheet, props);
  }
  const node = (id: string) => screen.root.findAllByType('Pressable').find((value: any) => value.props.testID === id);
  const text = () => screen.root.findAllByType('Text').map((value: any) => value.children.join('')).join(' ');
  const press = async (id: string) => {
    assert.ok(node(id), id);
    assert.notEqual(node(id).props.disabled, true, `${id} should be enabled`);
    await React.act(async () => { node(id).props.onPress(); });
  };
  async function mount(
    premium = false, reset = true, guardFailure = false, printAsk = false,
    coordSet = false, preflightMode?: PreflightMode,
  ) {
    if (reset) api.resetJudgeClientForTests();
    calls = []; localCalls = 0; savedPrintColours = [];
    api._testOverrides.post = async (...args: any[]) => {
      if (args[1] === '/api/check-my-look') {
        const payload = withoutSubmissionKey(args[2]);
        assert.match(String(args[2].idempotencyKey), /^[0-9a-f-]{36}$/i);
        assert.equal(judgeRequestSchema.safeParse(payload).success, true, 'every mounted request matches the real route schema');
      }
      calls.push(args);
      return handler();
    };
    await React.act(async () => {
      screen = renderer.create(React.createElement(Harness, {
        premium, guardFailure, printAsk, coordSet, preflightMode,
      }));
    });
    assert.equal(node('check-my-look-submit').props.disabled, true);
    await press('check-my-look-slot-top');
    await press(`check-my-look-item-${top.id}`);
    await press('check-my-look-slot-bottom');
    await press(`check-my-look-item-${bottom.id}`);
    await press('check-my-look-occasion-casual');
  }
  async function unmount() { await React.act(async () => { screen.unmount(); }); }
  const submit = () => press('check-my-look-submit');

  handler = reply({
    verdict: 'Almost', reason: 'FIRST LOOK REASON', reasonAccess: 'first-look',
  });
  await mount();
  await submit();
  assert.deepEqual(controls.result, {
    source: 'judge', tier: 'free', verdict: 'Almost',
    reasonAccess: 'first-look', reason: 'FIRST LOOK REASON',
  });
  assert.match(text(), /FIRST LOOK REASON/);
  assert.equal(localCalls, 0);
  assert.deepEqual(calls[0].slice(0, 2), ['POST', '/api/check-my-look']);
  assert.deepEqual(withoutSubmissionKey(calls[0][2]), {
    selection: { itemIds: [top.id, bottom.id], occasion: 'casual' }, brief: { context: 'casual' },
  });
  assert.equal(calls[0][3].timeoutMs, 6000);
  await unmount();

  handler = reply({ verdict: 'Almost', reasonAccess: 'locked' });
  await mount(); await submit();
  assert.deepEqual(controls.result, {
    source: 'judge', tier: 'free', verdict: 'Almost', reasonAccess: 'locked',
  });
  assert.equal(localCalls, 0);
  await unmount();

  const legacyRequestId = '12345678-1234-4123-8123-123456789abc';
  handler = reply({ verdict: 'Works', request_id: legacyRequestId });
  await mount(); await submit();
  assert.deepEqual(controls.result, {
    source: 'judge', tier: 'free', verdict: 'Works', feedbackRequestId: legacyRequestId,
  });
  assert.equal(Object.hasOwn(controls.result, 'reasonAccess'), false,
    'legacy keyless responses stay verdict-only and do not invent reveal access');
  await unmount();

  handler = reply({ verdict: 'Almost', reason: 'PRIVATE PREMIUM REASON' });
  await mount(); await submit();
  assert.equal(controls.result, null, 'a Free reason without declared access is rejected');
  assert.equal(localCalls, 0, 'an invalid response does not fall back to local scoring');
  assert.equal(controls.error, 'Your look could not be checked just now. Please try again.');
  assert.match(text(), /Your look could not be checked just now\. Please try again\./);
  assert.doesNotMatch(text(), /PRIVATE PREMIUM REASON/);
  await unmount();

  for (const premium of [false, true]) {
    handler = reply({
      verdict: 'Almost',
      reason: 'The selected sleeves are shorter than your preference.',
      ...(premium ? { reasonAccess: 'premium' } : { reasonAccess: 'first-look' }),
      swapSuggestion: { replacesId: top.id, replacementId: replacement.id },
    });
    await mount(premium, true, true);
    await submit();
    assert.equal(calls.length, 1, 'a local guard failure is submitted to the server');
    assert.equal(localCalls, 0, 'a server verdict does not run the local check');
    assert.equal(controls.result.verdict, 'Almost');
    if (premium) {
      assert.match(text(), /shorter than your preference/);
      assert.match(text(), /SWAP IN cream blouse/i);
    } else {
      assert.equal(controls.result.reasonAccess, 'first-look');
      assert.equal(controls.result.reason, 'The selected sleeves are shorter than your preference.');
      assert.match(text(), /shorter than your preference/);
    }
    await unmount();
  }

  handler = reply({ verdict: 'Works', reason: 'The pieces work well together.', reasonAccess: 'premium',
    swapSuggestion: { replacesId: top.id, replacementId: replacement.id } });
  await mount(true);
  await submit();
  assert.match(text(), /The pieces work well together/);
  assert.match(text(), /SWAP IN cream blouse/i);
  await unmount();
  handler = reply({ verdict: 'Works', reason: 'A calm balance.', reasonAccess: 'premium', swapSuggestion: null });
  await mount(true);
  await submit();
  assert.match(text(), /A calm balance/);
  assert.doesNotMatch(text(), /try cream/);
  await unmount();

  for (const premium of [false, true]) {
    handler = reply(premium
      ? { verdict: "Can't judge", reason: "We can't judge this without the print's colours.", reasonAccess: 'premium' }
      : { verdict: "Can't judge", askWithheld: true });
    await mount(premium);
    await submit();
    assert.equal(controls.result.verdict, "Can't judge");
    if (!premium) {
      assert.deepEqual(controls.result, {
        source: 'judge', tier: 'free', verdict: "Can't judge", askWithheld: true,
      },
        'the mounted Free Ask projection contains no reason, question, swap or feedback receipt');
    }
    assert.equal(node('check-my-look-error'), undefined, "Can't judge is a result, not an error state");
    assert.equal(node('check-look-feedback'), undefined, "Can't judge has no thumbs");
    assert.match(text(), /Can't judge/);
    assert.doesNotMatch(text(), /One detail to confirm|Which colours can you see|Possible swaps/);
    if (premium) {
      assert.match(text(), /We can't judge this without the print's colours\./);
    } else {
      assert.doesNotMatch(text(), /We can't judge this without the print's colours\./);
    }
    await unmount();
  }

  for (const [kind, status, code, local, message] of [
    ['client', 401, 'authentication_required', true, null],
    ['client', 403, 'ai_processing_consent_required', true, null],
    ['client', 403, 'permission_denied', false, /try again/i],
    ['client', 400, 'invalid_check_look_request', false, /try again/i],
    ['client', 404, 'selected_items_unavailable', false, /try again/i],
    ['client', 429, 'check_look_daily_limit', false, /Free.*5 look checks/],
    ['server', 503, 'check_look_quota_unavailable', false, /try again/i],
    ['server', 503, 'check_look_details_unavailable', false, /try again/i],
    ['server', 503, 'ai_processing_preference_unavailable', false, /try again/i],
    ['timeout', undefined, undefined, false, /try again/i],
    ['network', undefined, undefined, false, /offline.*Reconnect/],
  ] as const) {
    handler = fail(kind, status, code);
    await mount();
    await submit();
    assert.equal(localCalls, local ? 1 : 0, `${status}/${code} local fallback`);
    if (message) assert.match(text(), message);
    else { assert.equal(controls.error, null); assert.equal(controls.result.verdict, 'Works'); }
    assert.doesNotMatch(text(), /DO NOT SHOW RAW|consent required/i);
    await unmount();
  }
  assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'auth_required'));
  assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'consent_required'));
  assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'http_error' && entry.status === 429));
  handler = fail('client', 429, 'check_look_daily_limit');
  await mount(true); await submit();
  assert.match(text(), /Premium.*30 look checks/); assert.equal(localCalls, 0);
  await unmount();

  for (const context of ['traditional-wedding', 'owambe', 'naming-ceremony']) {
    handler = reply({ verdict: 'Works', reason: 'A balanced look.', reasonAccess: 'first-look' });
    await mount();
    if (context !== 'owambe') await press('check-my-look-more-occasions');
    await press(`check-my-look-occasion-${context}`);
    assert.equal(node('check-my-look-submit').props.disabled, true);
    await press('check-my-look-brief-occasion-role');
    assert.equal(node('check-my-look-brief-occasion-role-not-sure').props.accessibilityState.selected, false);
    await press('check-my-look-brief-occasion-role-not-sure');
    assert.equal(node('check-my-look-submit').props.disabled, true);
    await press('check-my-look-brief-aso-ebi-set');
    await press('check-my-look-brief-aso-ebi-set-none');
    await submit();
    assert.deepEqual(latestRequest!.brief, { context, role: 'not-sure', asoEbiGroupId: 'none' });
    await unmount();
  }

  handler = reply({ useLocalCheck: true, reason: 'unavailable' });
  await mount(); await submit(); await press('check-my-look-edit-header'); await submit();
  assert.equal(calls.length, 2); assert.equal(localCalls, 2);
  assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'directive_unavailable'));
  assert.equal(controls.error, null); await unmount();

  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    handler = reply({ useLocalCheck: true, reason: 'disabled' });
    await mount(); await submit(); await press('check-my-look-edit-header'); await submit();
    assert.equal(calls.length, 1, 'cached disabled directive sends no second request');
    assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'directive_disabled'));
    assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'cached_disabled'));
    now += 14 * 60_000;
    await press('check-my-look-edit-header'); await submit(); assert.equal(calls.length, 1);
    api.recordJudgeActivity(false);
    now += 2 * 60 * 60_000;
    api.recordJudgeActivity(true);
    await press('check-my-look-edit-header'); await submit(); assert.equal(calls.length, 1, 'background time does not expire capability');
    await unmount();
    await mount(false, false); await submit();
    assert.equal(calls.length, 0, 'disabled capability survives closing/reopening the sheet');
    now += 60_001;
    await press('check-my-look-edit-header'); await submit(); assert.equal(calls.length, 1, '15 foreground minutes re-asks the server');
    await unmount();
  } finally { Date.now = realNow; }

  for (const fact of [
    'denomination', 'assigned_set', 'announced_colours', 'hem_position', 'sleeve_lining',
    'sleeve_length', 'back_strap_coverage', 'print_colours',
  ]) {
    handler = reply({ verdict: 'Ask', reason: 'A detail is missing.', reasonAccess: 'premium',
      question: fact === 'sleeve_length' ? 'How long are the sleeves on this piece?'
        : fact === 'print_colours' ? 'Which colours can you see in the print?' : 'Could you confirm this detail?',
      missing_fact: fact, swapSuggestion: null });
    await mount(true, true, false, fact === 'print_colours');
    if (fact === 'print_colours') {
      // No brief chip is needed for this fact; it applies to the selected print.
    } else if (fact === 'denomination' || fact === 'hem_position' || fact === 'sleeve_lining' ||
        fact === 'sleeve_length' || fact === 'back_strap_coverage') {
      await press('check-my-look-occasion-church');
      assert.equal(node('check-my-look-submit').props.disabled, true, 'required choice is not preselected');
      await press('check-my-look-brief-denomination');
      assert.equal(node('check-my-look-brief-denomination-not-sure').props.accessibilityState.selected, false);
      await press('check-my-look-brief-denomination-not-sure');
    } else {
      await press('check-my-look-more-occasions');
      await press('check-my-look-occasion-funeral');
      await press('check-my-look-brief-announced-colours');
      await press('check-my-look-brief-announced-colours-not-sure');
      assert.equal(node('check-my-look-submit').props.disabled, true);
      await press('check-my-look-brief-funeral-set');
      await press('check-my-look-brief-funeral-set-not-sure');
    }
    if (fact === 'hem_position') {
      await press('check-my-look-slot-dress');
      await press(`check-my-look-item-${dress.id}`);
    }
    assert.equal(node('check-my-look-submit').props.disabled, false, 'Not sure counts as chosen');
    await submit();
    assert.equal(node('check-look-thumb-up'), undefined, 'Ask never has thumbs');
    assert.match(text(), fact === 'sleeve_length'
      ? /How long are the sleeves on this piece\?/
      : fact === 'print_colours' ? /Which colours can you see in the print\?/
      : /Could you confirm this detail/);
    assert.match(text(), /A detail is missing/);
    const askTextNodes = screen.root.findByProps({ testID: 'check-my-look-ask' }).findAllByType('Text');
    assert.equal(askTextNodes[1].props.testID, 'check-my-look-ask-reason',
      'Premium Ask reason appears directly below the question heading');
    handler = reply({ verdict: 'Works', reason: 'Thank you.', reasonAccess: 'premium', swapSuggestion: null });
    if (fact === 'print_colours') {
      for (const colour of ['teal', 'purple', 'gold']) {
        assert.ok(node(`check-my-look-print-colours-${top.id}-${colour}`), `${colour} chip is available`);
        await press(`check-my-look-print-colours-${top.id}-${colour}`);
      }
      assert.equal(node(`check-my-look-print-colours-${top.id}-red`).props.disabled, true,
        'a fourth colour cannot be selected');
      handler = reply({ verdict: 'Works', reason: 'Thank you.', reasonAccess: 'premium', swapSuggestion: null });
      await press('check-my-look-save-print-colours');
      assert.deepEqual(savedPrintColours, [{ itemId: top.id, colours: ['teal', 'purple', 'gold'] }]);
    }
    else if (fact === 'denomination') await press('check-my-look-answer-anglican');
    else if (fact === 'assigned_set') await press('check-my-look-answer-none');
    else if (fact === 'announced_colours') {
      await press('check-my-look-answer-black');
      await press('check-my-look-answer-white');
      assert.equal(calls.length, 1, 'all announced colours can be chosen before resubmitting');
      await press('check-my-look-answer-colours-confirm');
    }
    else if (fact === 'hem_position') await press(`check-my-look-answer-${dress.id}-below-knee`);
    else if (fact === 'sleeve_lining') await press(`check-my-look-answer-${top.id}-lined`);
    else if (fact === 'sleeve_length') {
      assert.match(text(), /How long are the sleeves on this piece\?/);
      for (const value of ['sleeveless', 'short', 'three-quarter', 'long', 'not-sure']) {
        assert.ok(node(`check-my-look-answer-${top.id}-${value}`), `${value} sleeve answer is shown`);
      }
      await press(`check-my-look-answer-${top.id}-short`);
    } else if (fact === 'back_strap_coverage') {
      assert.ok(node(`check-my-look-fact-${top.id}-backAndStraps-covered`));
      assert.ok(node(`check-my-look-fact-${top.id}-backAndStraps-no-cover`));
      assert.ok(node(`check-my-look-fact-${top.id}-backAndStraps-not-sure`));
      await press(`check-my-look-fact-${top.id}-backAndStraps-no-cover`);
    }
    assert.equal(calls.length, 2);
    if (fact === 'denomination') assert.equal((latestRequest!.brief as any).denomination, 'anglican');
    if (fact === 'assigned_set') assert.equal((latestRequest!.brief as any).assignedGroupId, 'none');
    if (fact === 'announced_colours') assert.deepEqual((latestRequest!.brief as any).announcedColours, { kind: 'colours', values: ['black', 'white'] });
    if (fact === 'sleeve_lining') assert.equal(latestRequest!.garmentFacts?.[top.id].sleeveLining, 'lined');
    if (fact === 'sleeve_length') assert.equal(latestRequest!.garmentFacts?.[top.id].sleeveLength, 'short');
    if (fact === 'back_strap_coverage') {
      assert.equal(latestRequest!.garmentFacts?.[top.id].backOrStrapCoverage, 'exposed-no-cover');
      assert.equal(latestRequest!.garmentFacts?.[top.id].sleeveLining, undefined);
    }
    if (fact === 'hem_position') assert.equal(latestRequest!.garmentFacts?.[dress.id].hemPosition, 'at-or-below-knee');
    if (fact === 'print_colours') {
      assert.deepEqual(withoutSubmissionKey(calls[1][2]), withoutSubmissionKey(calls[0][2]),
        'the exact same selection and brief are resubmitted after saving');
    }
    await unmount();
  }

  handler = reply({ verdict: 'Ask', reason: 'One fact is missing.', reasonAccess: 'premium',
    question: 'Which colours can you see in the print?', missing_fact: 'print_colours', swapSuggestion: null });
  await mount(true, true, false, true); await submit();
  assert.ok(node(`check-my-look-print-colours-${top.id}-not-sure`));
  await press(`check-my-look-print-colours-${top.id}-not-sure`);
  handler = reply({ verdict: 'Almost', reason: 'Thank you.', reasonAccess: 'premium', swapSuggestion: null });
  await press('check-my-look-save-print-colours');
  assert.deepEqual(savedPrintColours, [{ itemId: top.id, colours: [] }]);
  assert.deepEqual(withoutSubmissionKey(calls[1][2]), withoutSubmissionKey(calls[0][2]));
  await unmount();

  for (const premium of [false, true]) {
    const requestId = '12345678-1234-4123-8123-123456789abc';
    handler = reply({
      verdict: 'Works', reason: 'A balanced look.',
      reasonAccess: premium ? 'premium' : 'first-look', request_id: requestId,
    });
    await mount(premium); await submit();
    assert.ok(screen.root.findAllByProps({ testID: 'check-look-feedback' }).length);
    assert.ok(node('check-look-thumb-up')); assert.ok(node('check-look-thumb-down'));
    let feedbackCalls = 0;
    handler = async () => { feedbackCalls++; return new Response('{"saved":true}'); };
    await press('check-look-thumb-down');
    assert.match(text(), /This helps us improve Check my look/);
    await press('check-look-reason-too_strict');
    await press('check-look-feedback-skip');
    assert.equal(feedbackCalls, 2);
    const feedback = calls.filter(call => call[1] === '/api/check-my-look/feedback');
    assert.equal(feedback.length, 2);
    assert.deepEqual(feedback[1][2], { request_id: requestId, thumbs: 'down', reason_chip: 'too_strict' });
    assert.match(text(), /Works/);
    await unmount();
  }
  let quietRetries = 0;
  api._testOverrides.post = async () => { quietRetries++; throw new api.ApiRequestError('offline', 'network'); };
  await api.sendLookFeedback('12345678-1234-4123-8123-123456789abc', 'down', null);
  assert.equal(quietRetries, 2, 'offline feedback retries exactly once and does not throw');

  handler = async () => new Response('not JSON');
  await mount(); await submit(); assert.equal(localCalls, 0); assert.match(text(), /try again/i); await unmount();
  assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'invalid_response'));
  handler = reply({ useLocalCheck: true }); // Missing reason is not a valid directive.
  await mount(); await submit(); assert.equal(localCalls, 0); assert.match(text(), /try again/i); await unmount();
  handler = async () => new Promise(() => {});
  api._testOverrides.budgetMs = 20;
  await mount();
  await submit();
  assert.equal(controls.checking, true); assert.match(text(), /Checking…/);
  // Even direct duplicate callbacks cannot start a second request.
  await React.act(async () => { void controls.run(latestRequest!); });
  assert.equal(calls.length, 1);
  await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  assert.equal(controls.checking, false); assert.equal(localCalls, 0);
  assert.match(text(), /try again/i); await unmount();
  assert.ok(judgeDevLogs.some(entry => entry.reason_code === 'timeout'));
  delete api._testOverrides.budgetMs;
  let release!: (value: Response) => void;
  handler = () => new Promise(resolve => { release = resolve; });
  await mount(); await submit();
  ownerId = 'another-owner';
  await React.act(async () => { screen.update(React.createElement(Harness)); });
  await React.act(async () => { release(new Response(JSON.stringify({ useLocalCheck: true, reason: 'unavailable' }))); });
  assert.equal(localCalls, 0, 'a late directive cannot consume the old local allowance after account switch');
  assert.equal(controls.result, null);
  await unmount();
  ownerId = 'test-owner';
  handler = () => new Promise(resolve => { release = resolve; });
  await mount(); await submit();
  await React.act(async () => { controls.cancel(); });
   await React.act(async () => { release(new Response(JSON.stringify({
     verdict: 'Works', reason: 'A balanced look.', reasonAccess: 'first-look',
   }))); });
  assert.equal(controls.result, null, 'a response arriving after close is discarded');
  assert.equal(controls.checking, false); await unmount();
  handler = reply({ verdict: 'Works', reason: 'A balanced look.', reasonAccess: 'first-look' });
  await mount(false, true, false, false, true);
  await submit();
  assert.equal(calls.length, 1, 'a confirmed co-ord is sent to the judge');
  assert.equal(localCalls, 0);
  await unmount();

  handler = reply({ useLocalCheck: true, reason: 'disabled' });
  await mount(false, true, false, false, true);
  await submit();
  assert.equal(calls.length, 1);
  assert.equal(localCalls, 1);
  assert.equal(controls.result.verdict, 'Not judged',
    'the local evaluator may still abstain for a confirmed set after the server directive');
  await unmount();

  for (const [preflightMode, condition] of [
    ['wax-print', 'wax_print'],
    ['headwear', 'headwear'],
  ] as const) {
    handler = reply({ verdict: 'Works' });
    await mount(false, true, false, false, false, preflightMode);
    await submit();
    assert.equal(calls.length, 0, `${preflightMode} remains local`);
    assert.equal(localCalls, 1);
    assert.equal(controls.result.verdict, 'Not judged');
    assert.ok(judgeDevLogs.some(entry =>
      entry.reason_code === 'local_preflight_not_judged' && entry.condition === condition,
    ));
    await unmount();
  }

  assert.ok(judgeDevLogs.every(entry =>
    Object.keys(entry).every(key => ['reason_code', 'condition', 'status'].includes(key)),
  ), 'diagnostics contain only reason codes and safe enum/status fields');
  assert.ok(!JSON.stringify(judgeDevLogs).includes(ownerId));

  const logsBeforeProductionMode = judgeDevLogs.length;
  (globalThis as any).__DEV__ = false;
  handler = reply({ useLocalCheck: true, reason: 'unavailable' });
  await mount(false, true, false, false, false, 'wax-print');
  await submit();
  assert.equal(judgeDevLogs.length, logsBeforeProductionMode,
    'reason-code logs are suppressed outside development builds');
  await unmount();
  (globalThis as any).__DEV__ = true;
  console.info = originalConsoleInfo;
  console.log('Mounted judge client: payload privacy, responses, errors, fallback scopes, foreground cache, Ask resubmission, loading and deadline passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
