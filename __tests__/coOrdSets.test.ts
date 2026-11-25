import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import React from 'react';
import type { GarmentGroup, WardrobeItem } from '../constants/types';
import { appButtonBoundary } from './helpers/appButtonBoundary';
import { coOrdPairKey, confirmedCoOrdPairs, selectedCoOrdPair, shouldSuggestCoOrd } from '../lib/coOrdSets';
import { exportJudgeText, judgeGuard, judgeRequestSchema } from '../server/checkLookJudgeInput';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const top: WardrobeItem = {
  id: '90000000-0000-4000-8000-000000000001', category: 'top', subType: 'blouse',
  colorFamily: 'blue', fabric: 'cotton', pattern: 'floral', photoUri: '',
  occasionTags: ['casual'], seasonTags: [], createdAt: '',
};
const bottom: WardrobeItem = { ...top, id: '90000000-0000-4000-8000-000000000002', category: 'bottom', subType: 'midi-skirt' };
const group: GarmentGroup = {
  id: 'pair', userId: 'owner', relationshipType: 'coordinated_set',
  confirmationStatus: 'user_confirmed', sharedAttributes: {}, createdAt: '', updatedAt: '',
  members: [top, bottom].map(item => ({ userId: 'owner', groupId: 'pair', garmentId: item.id, createdAt: '' })),
};
let checks = 0;
function check(name: string, fn: () => void) { fn(); checks++; console.log(`PASS ${name}`); }
check('matching non-solid patterns prompt even with different colours and fabrics', () => {
  assert.equal(shouldSuggestCoOrd(top, { ...bottom, colorFamily: 'orange', fabric: 'silk' }), true);
});
check('different or unknown patterns never prompt', () => {
  assert.equal(shouldSuggestCoOrd(top, { ...bottom, pattern: 'stripe' }), false);
  assert.equal(shouldSuggestCoOrd({ ...top, pattern: undefined }, { ...bottom, pattern: undefined }), false);
});
check('solid same non-neutral colour and fabric prompt', () => {
  assert.equal(shouldSuggestCoOrd({ ...top, pattern: 'solid' }, { ...bottom, pattern: 'solid' }), true);
});
check('solid neutral pairs never prompt', () => {
  for (const colorFamily of ['black', 'white', 'cream', 'beige', 'navy', 'olive', 'grey', 'camel']) {
    assert.equal(shouldSuggestCoOrd({ ...top, pattern: 'solid', colorFamily }, { ...bottom, pattern: 'solid', colorFamily }), false);
  }
});
check('solid different colour, missing fabric and different fabric never prompt', () => {
  const a = { ...top, pattern: 'solid' as const }, b = { ...bottom, pattern: 'solid' as const };
  for (const changed of [{ ...b, colorFamily: 'pink' }, { ...b, fabric: undefined }, { ...b, fabric: 'silk' as const }]) {
    assert.equal(shouldSuggestCoOrd(a, changed), false);
  }
});
check('exactly one top and bottom required; accessories allowed', () => {
  assert.equal(selectedCoOrdPair([top]), null);
  assert.equal(selectedCoOrdPair([top, bottom, { ...top, id: 'other' }]), null);
  assert.ok(selectedCoOrdPair([top, bottom, { ...top, category: 'bag' }]));
  assert.equal(coOrdPairKey(top, bottom), coOrdPairKey(bottom, top));
});
const request = judgeRequestSchema.parse({
  selection: { itemIds: [top.id, bottom.id], occasion: 'casual' }, brief: { context: 'casual' },
  garmentFacts: { [top.id]: { backless: false, backOrStrapCoverage: 'covered' }, [bottom.id]: { hemPosition: 'at-or-below-knee' } },
});
const text = (groups: GarmentGroup[], items = [top, bottom]) => exportJudgeText(request, items, groups, {});
check('confirmed pair becomes one safe composite line with member facts, no IDs', () => {
  const output = text([group]), items = output.split('Items:\n')[1];
  assert.equal(items.split('\n').length, 1);
  for (const token of ['Name: confirmed co-ord set;', 'Colour: top blue, bottom blue;', 'Fabric: top cotton, bottom cotton;',
    'Quality: unknown;', 'top blouse', 'bottom midi-skirt', 'hem at-or-below-knee', 'back/strap coverage covered']) assert.ok(items.includes(token), token);
  assert.equal(output.includes(top.id), false);
  assert.equal(judgeGuard(request, [top, bottom], [group], {}).confirmedCoOrdSet, true);
});
check('missing facts remain unknown; unbuilt print colours are not exported', () => {
  const items = [{ ...top, fabric: undefined, colorFamily: 'not-a-colour' }, { ...bottom, fabric: undefined }];
  const output = text([group], items);
  assert.ok(output.includes('Colour: top unknown, bottom blue'));
  assert.ok(output.includes('Fabric: top unknown, bottom unknown'));
  assert.equal(output.includes('Print colours:'), false);
});
check('inferred, rejected, layered, multi_item, incomplete, unrelated and larger groups do not collapse', () => {
  const variants: GarmentGroup[] = [
    { ...group, confirmationStatus: 'ai_inferred' }, { ...group, confirmationStatus: 'user_rejected' },
    { ...group, relationshipType: 'layered' }, { ...group, relationshipType: 'multi_item' },
    { ...group, members: group.members.slice(0, 1) },
    { ...group, members: [group.members[0], { ...group.members[1], garmentId: 'not-selected' }] },
    { ...group, members: [...group.members, { ...group.members[0], garmentId: 'extra' }] },
  ];
  for (const variant of variants) {
    assert.equal(text([variant]), text([]));
    assert.equal(judgeGuard(request, [top, bottom], [variant], {}).confirmedCoOrdSet, undefined);
  }
  assert.equal(confirmedCoOrdPairs([top], [group]).length, 0);
});
check('duplicate groups cannot duplicate composite items', () => {
  assert.equal(confirmedCoOrdPairs([top, bottom], [group, { ...group, id: 'other' }]).length, 1);
});

async function mounted() {
  const mocks: Record<string, string> = {
    '@/components/AppButton': appButtonBoundary,
    'react-native': `import React from 'react'; const host=n=>({children,...p})=>React.createElement(n,p,children);
      export const View=host('View'),Text=host('Text'),Pressable=host('Pressable'); export const StyleSheet={create:v=>v};`,
    '@react-native-async-storage/async-storage': `export const values=new Map(); export const storage={fail:false};
      export default {getItem:async k=>values.get(k)??null,setItem:async(k,v)=>{if(storage.fail)throw Error('offline');values.set(k,v)}};`,
  };
  const built = await build({
    stdin: { contents: `export {CoOrdLinkControls} from './components/CoOrdLinkControls';
      export {values,storage} from '@react-native-async-storage/async-storage';`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
    plugins: [{ name: 'native', setup(bundle) {
      bundle.onResolve({ filter: /.*/ }, args => mocks[args.path] ? { path: args.path, namespace: 'mock' } : undefined);
      bundle.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: mocks[args.path], loader: 'js' }));
    } }],
  });
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(require, module, module.exports);
  const { CoOrdLinkControls, values, storage } = module.exports;
  const renderer = require('react-test-renderer');
  let screen: any, links = 0, changed = 0, fail = false;
  let props = { ownerId: 'owner', items: [top, bottom], groups: [] as GarmentGroup[],
    onLink: async (a: WardrobeItem, b: WardrobeItem) => { assert.deepEqual([a, b], [top, bottom]); if (fail) throw Error('save'); links++; },
    onChanged: () => { changed++; } };
  const node = (id: string) => screen.root.findAllByType('Pressable').find((n: any) => n.props.testID === id);
  const words = () => screen.root.findAllByType('Text').map((n: any) => n.children.join('')).join(' ');
  const mount = async () => { await React.act(async () => { screen = renderer.create(React.createElement(CoOrdLinkControls, props)); }); };
  const unmount = async () => { await React.act(async () => screen.unmount()); };
  const press = async (id: string) => { await React.act(async () => { node(id).props.onPress(); }); };
  await mount();
  assert.ok(words().includes('Is this a co-ord set?'));
  await press('co-ord-yes'); assert.equal(links, 1); assert.equal(changed, 1);
  await press('co-ord-no'); assert.equal(links, 1); assert.equal(node('co-ord-no'), undefined);
  assert.ok(words().includes('Wearing these as a matching set?'));
  assert.ok(values.get('amodka:co-ord-declined:owner').includes(top.id));
  await unmount(); await mount(); assert.equal(node('co-ord-no'), undefined);
  await press('co-ord-yes'); assert.equal(links, 2); // Manual overrides a remembered No.
  fail = true; await press('co-ord-yes'); assert.ok(words().includes('could not be linked'));
  assert.equal(links, 2); assert.equal(node('co-ord-yes').props.disabled, false);
  await unmount();
  props = { ...props, ownerId: 'another-owner' };
  await mount(); assert.ok(node('co-ord-no')); // Account-isolated remembered choice.
  storage.fail = true; await press('co-ord-no'); assert.ok(words().includes('could not be saved')); assert.ok(node('co-ord-no'));
  storage.fail = false;
  await unmount();
  props = { ...props, groups: [group] };
  await mount(); assert.equal(node('co-ord-yes'), undefined); await unmount();
  props = { ...props, groups: [], items: [{ ...top, pattern: 'solid', colorFamily: 'black' }, { ...bottom, pattern: 'solid', colorFamily: 'black' }] as WardrobeItem[] };
  await mount();
  assert.equal(node('co-ord-no'), undefined);
  assert.ok(words().includes('Wearing these as a matching set?'));
  assert.equal((node('co-ord-yes')?.props.style as Record<string, unknown>).borderWidth, undefined,
    'the manual co-ord option is a quiet text link, not a bordered chip');
  await unmount();
  let release!: () => void;
  let pendingCalls = 0;
  props = { ...props, items: [top, bottom], onLink: async () => {
    pendingCalls++;
    await new Promise<void>(resolve => { release = resolve; });
  } };
  await mount();
  await React.act(async () => {
    node('co-ord-yes').props.onPress();
    node('co-ord-yes').props.onPress();
  });
  assert.equal(pendingCalls, 1);
  assert.equal(node('co-ord-yes').props.disabled, true);
  await React.act(async () => { release(); });
  assert.equal(node('co-ord-yes').props.disabled, false);
  await unmount();
  console.log('PASS mounted Yes, No, remembered No, manual linking, account isolation, save failures and already linked');
  checks++;
}

mounted().then(() => {
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/check-r22-payloads.ts', '--verify'], { stdio: 'inherit' });
  console.log(`PASS ${checks} co-ord test groups and 108 unchanged payloads`);
}).catch(error => { console.error(error); process.exitCode = 1; });
