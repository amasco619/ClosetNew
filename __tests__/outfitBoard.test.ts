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
  const candidate = (index: number) => ({
    ...trousers,
    id: `candidate-${index}`,
    category: 'top',
    subType: 'blouse',
    colorFamily: 'navy',
    photoUri: '',
  }) as WardrobeItem;
  const candidateSelection = (selectedId: string | null = null): OutfitBoardSelection => ({
    ...emptySelection, top: selectedId,
  });
  const mountCandidates = async (items: WardrobeItem[], selectedId: string | null = null) => {
    let tree!: ReturnType<typeof renderer.create>;
    await act(async () => {
      tree = renderer.create(React.createElement(OutfitBoard, {
        mode: 'edit',
        items,
        selection: candidateSelection(selectedId),
        activeSlot: 'top',
        candidatesFor: () => items,
        onToggleSlot() {},
      }));
    });
    return tree;
  };
  const candidateScroll = (tree: ReturnType<typeof renderer.create>) =>
    tree.root.findAllByType('ScrollView')
      .find(node => node.props.testID === 'check-my-look-candidate-scroll-top');
  const candidateRows = (tree: ReturnType<typeof renderer.create>) =>
    tree.root.findAllByType('Pressable')
      .filter(node => String(node.props.testID ?? '').startsWith('check-my-look-item-candidate-'));
  const candidateCountText = (tree: ReturnType<typeof renderer.create>) =>
    tree.root.findAllByType('Text')
      .find(node => node.props.testID === 'check-my-look-candidate-count-top')
      ?.children.join('');

  const threeItems = [0, 1, 2].map(candidate);
  const shortList = await mountCandidates(threeItems);
  assert.equal(candidateRows(shortList).length, 3, 'three garments render without a window');
  assert.equal(candidateScroll(shortList)?.props.scrollEnabled, false,
    'three garments do not enable an inner scroll');
  assert.equal(candidateScroll(shortList)?.props.style, undefined,
    'three garments do not leave unused fixed-height space');
  assert.equal(candidateCountText(shortList), undefined,
    'short lists do not show an overflow count');
  await act(async () => { shortList.unmount(); });

  const sixItems = Array.from({ length: 6 }, (_, index) => candidate(index));
  const sixList = await mountCandidates(sixItems);
  assert.equal((candidateScroll(sixList)?.props.style as { height?: number })?.height, 264,
    'six garments use the five-and-a-half-row viewport');
  assert.equal(candidateScroll(sixList)?.props.scrollEnabled, true);
  assert.equal(candidateScroll(sixList)?.props.nestedScrollEnabled, true,
    'the inner scroll supports Android nested gesture dispatch');
  assert.equal(candidateCountText(sixList), 'Showing 5 of 6, scroll for more');
  await act(async () => { sixList.unmount(); });

  const threeHundredItems = Array.from({ length: 300 }, (_, index) => candidate(index));
  let toggled: { slot: OutfitBoardSlotKey; item: WardrobeItem } | undefined;
  let largeList!: ReturnType<typeof renderer.create>;
  await act(async () => {
    largeList = renderer.create(React.createElement(OutfitBoard, {
      mode: 'edit',
      items: threeHundredItems,
      selection: candidateSelection('candidate-0'),
      activeSlot: 'top',
      candidatesFor: () => threeHundredItems,
      onToggleItem: (slot, item) => { toggled = { slot, item }; },
    }));
  });
  assert.equal(candidateRows(largeList).length, 8,
    'a 300-item category mounts only the visible rows and a small buffer');
  assert.equal(candidateCountText(largeList), 'Showing 5 of 300, scroll for more');
  const selectedInitially = candidateRows(largeList)
    .find(node => node.props.testID === 'check-my-look-item-candidate-0');
  assert.equal((selectedInitially?.props.accessibilityState as { selected?: boolean })?.selected, true);
  const largeScroll = candidateScroll(largeList);
  await act(async () => {
    (largeScroll?.props.onScroll as (event: unknown) => void)({
      nativeEvent: { contentOffset: { y: 30 * 48 } },
    });
  });
  assert.equal(candidateRows(largeList).length, 10,
    'scrolling replaces the rendered window rather than mounting the full category');
  assert.equal(candidateRows(largeList)
    .some(node => node.props.testID === 'check-my-look-item-candidate-0'), false,
  'the selected row can scroll out of the rendered window');
  const largeSummary = largeList.root.findAllByType('Text')
    .find(node => node.props.accessibilityLabel === 'Selected pieces: navy blouse');
  assert.ok(largeSummary, 'the selected garment remains visible in the board summary');
  const visibleCandidate = candidateRows(largeList)
    .find(node => node.props.testID === 'check-my-look-item-candidate-30');
  await act(async () => { (visibleCandidate?.props.onPress as () => void)(); });
  assert.deepEqual(toggled, { slot: 'top', item: threeHundredItems[30] },
    'selecting a row in the scrolled window uses the existing selection callback');
  await act(async () => {
    (largeScroll?.props.onScroll as (event: unknown) => void)({
      nativeEvent: { contentOffset: { y: 0 } },
    });
  });
  const selectedAfterReturn = candidateRows(largeList)
    .find(node => node.props.testID === 'check-my-look-item-candidate-0');
  assert.equal((selectedAfterReturn?.props.accessibilityState as { selected?: boolean })?.selected, true,
    'the selected row remains selected after scrolling back');
  await act(async () => { largeList.unmount(); });

  console.log('Outfit board edit and non-interactive view modes passed.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
