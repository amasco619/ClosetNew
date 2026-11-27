import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build, type Plugin } from 'esbuild';
import React from 'react';
import type { WardrobeItem } from '../constants/types';
import type { OutfitBoardSelection, OutfitBoardSlotKey } from '../components/OutfitBoard';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks: Record<string, string> = {
  '@expo/vector-icons': `import React from 'react'; export const Ionicons=props=>React.createElement('Icon',props);`,
  '@/components/GarmentTile': `import React from 'react'; export const GarmentTile=props=>React.createElement('GarmentTile',props);`,
  '@/constants/wardrobeLabels': `export const wardrobeItemDisplayName=(colour,subtype)=>colour+' '+subtype;`,
  '@/lib/garmentImage': `export const isTransparentGarmentImage=uri=>uri.endsWith('.png');`,
  'react-native-reanimated': `export const useReducedMotion=()=>false;`,
  'react-native': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    export const View=host('View'),Text=host('Text'),Pressable=host('Pressable'),ScrollView=host('ScrollView');
    export const LayoutAnimation={configureNext(){}};
    export const StyleSheet={create:value=>value};`,
};
const plugin: Plugin = {
  name: 'outfit-board-native-fixtures',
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
  const bundled = await build({
    entryPoints: ['components/OutfitBoard.tsx'],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    plugins: [plugin],
    external: ['react', 'react/jsx-runtime'],
  });
  const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(
    requireProject, module, module.exports,
  );
  const OutfitBoard = module.exports.OutfitBoard as React.ComponentType<{
    mode: 'edit' | 'view';
    items: WardrobeItem[];
    selection: OutfitBoardSelection;
    activeSlot?: OutfitBoardSlotKey | null;
    candidatesFor?(slot: OutfitBoardSlotKey): readonly WardrobeItem[];
    onToggleSlot?(slot: OutfitBoardSlotKey): void;
    onToggleItem?(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
    onRemove?(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  }>;
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const renderer = require('react-test-renderer') as {
    create(element: React.ReactElement): {
      root: { findAllByType(type: string): Array<{ props: Record<string, unknown>; children: unknown[] }> };
      unmount(): void;
    };
  };
  const act = React.act;
  const emptySelection: OutfitBoardSelection = {
    dress: null, top: null, bottom: null, shoes: null, layer: null,
    bag: null, jewellery: null, headwear: null,
  };
  const gown = {
    id: 'gown', photoUri: 'wardrobe://gown.png', category: 'dress', subType: 'gown',
    colorFamily: 'navy', occasionTags: [], seasonTags: [], createdAt: '',
  } as WardrobeItem;
  const heels = {
    id: 'heels', photoUri: 'wardrobe://heels.jpg', category: 'shoes', subType: 'heels',
    colorFamily: 'black', occasionTags: [], seasonTags: [], createdAt: '',
  } as WardrobeItem;
  const trousers = {
    id: 'trousers', photoUri: 'wardrobe://trousers.png', category: 'bottom', subType: 'trousers',
    colorFamily: 'olive', occasionTags: [], seasonTags: [], createdAt: '',
  } as WardrobeItem;

  let edit!: ReturnType<typeof renderer.create>;
  await act(async () => {
    edit = renderer.create(React.createElement(OutfitBoard, {
      mode: 'edit',
      items: [gown, heels, trousers],
      selection: { ...emptySelection, dress: gown.id },
      activeSlot: 'bottom',
      candidatesFor: slot => slot === 'bottom' ? [trousers] : [],
    }));
  });
  const editPressables = edit.root.findAllByType('Pressable');
  assert.ok(editPressables.some(node => node.props.testID === 'check-my-look-slot-dress'));
  assert.ok(editPressables.some(node => node.props.testID === 'check-my-look-item-trousers'));
  assert.ok(editPressables.some(node => node.props.testID === 'check-my-look-remove-dress'));
  assert.equal(editPressables.find(node => node.props.testID === 'check-my-look-remove-dress')?.props.hitSlop, 2,
    'the 44 dp remove affordance has a 48 dp effective touch target');
  assert.ok(edit.root.findAllByType('GarmentTile').some(node =>
    node.props.accessibilityLabel === 'navy gown cut-out' && node.props.isCutout === true),
  'the selected board item shows its existing cut-out thumbnail');
  assert.ok(edit.root.findAllByType('GarmentTile').some(node =>
    node.props.accessibilityLabel === 'olive trousers cut-out'),
  'picker candidates show a thumbnail beside their name');
  await act(async () => { edit.unmount(); });

  let view!: ReturnType<typeof renderer.create>;
  await act(async () => {
    view = renderer.create(React.createElement(OutfitBoard, {
      mode: 'view',
      items: [gown, heels],
      selection: { ...emptySelection, dress: gown.id, shoes: heels.id },
    }));
  });
  assert.equal(view.root.findAllByType('Pressable').length, 0,
    'the reusable view mode is not interactive');
  assert.equal(view.root.findAllByType('View')
    .some(node => node.props.testID === 'check-my-look-outfit-board'), true);
  const summary = view.root.findAllByType('Text')
    .find(node => String(node.props.accessibilityLabel ?? '').startsWith('Selected pieces:'));
  assert.equal(summary?.props.accessibilityLabel, 'Selected pieces: navy gown, black heels');
  await act(async () => { view.unmount(); });
  console.log('Outfit board edit and non-interactive view modes passed.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
