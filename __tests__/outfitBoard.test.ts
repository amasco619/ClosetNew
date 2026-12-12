import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build, type Plugin } from 'esbuild';
import React from 'react';
import type { WardrobeItem } from '../constants/types';
import type { OutfitBoardSelection, OutfitBoardSlotKey } from '../components/OutfitBoard';
import {
  CLASSIFIER_SUBTYPES_BY_CATEGORY,
  JEWELLERY_PICKER_GROUP_BY_SUBTYPE,
  MANUAL_ONLY_SUBTYPES,
  PICKER_SUBTYPES_BY_CATEGORY,
} from '../shared/garmentVocabulary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks: Record<string, string> = {
  '@expo/vector-icons': `import React from 'react'; export const Ionicons=props=>React.createElement('Icon',props);`,
  '@/components/GarmentTile': `import React from 'react'; export const GarmentTile=props=>React.createElement('GarmentTile',props);`,
  '@/constants/colors': `const Colors={overlay:'rgba(0,0,0,.4)'};export default Colors;`,
  '@/constants/wardrobeLabels': `export const wardrobeItemDisplayName=(colour,subtype)=>colour+' '+subtype;`,
  '@/lib/garmentImage': `export const isTransparentGarmentImage=uri=>uri.endsWith('.png');`,
  'react-native-svg': `import React from 'react';
    const host=name=>({children,...props})=>React.createElement(name,props,children);
    const Svg=host('Svg');export default Svg;export const Path=host('Path');`,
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
    export const View=host('View'),Text=host('Text'),Pressable=host('Pressable'),ScrollView=host('ScrollView'),
      TextInput=host('TextInput');
    export {FlatList};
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
    onToggleSlot?(slot: OutfitBoardSlotKey): void;
    onRemove?(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  }>;
  const OutfitPicker = module.exports.OutfitPicker as React.ComponentType<any>;
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const renderer = require('react-test-renderer') as {
    create(element: React.ReactElement): {
      root: { findAllByType(type: string): Array<{ props: Record<string, unknown>; children: unknown[] }> };
      update(element: React.ReactElement): void;
      unmount(): void;
    };
  };
  const act = React.act;
  const emptySelection: OutfitBoardSelection = {
    dress: null, top: null, bottom: null, shoes: null, layer: null,
    bag: null, jewellery: [], headwear: null,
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
  const jewelleryItem = (id: string, subType: string) => ({
    id, photoUri: '', category: 'jewelry', subType, colorFamily: 'gold',
    occasionTags: [], seasonTags: [], createdAt: '',
  }) as WardrobeItem;

  let edit!: ReturnType<typeof renderer.create>;
  await act(async () => {
    edit = renderer.create(React.createElement(OutfitBoard, {
      mode: 'edit',
      items: [gown, heels, trousers],
      selection: { ...emptySelection, dress: gown.id },
      activeSlot: 'bottom',
    }));
  });
  const editPressables = edit.root.findAllByType('Pressable');
  assert.ok(editPressables.some(node => node.props.testID === 'check-my-look-slot-dress'));
  assert.equal(editPressables.some(node => node.props.testID === 'check-my-look-item-trousers'), false,
    'opening a slot no longer adds candidate rows to the board');
  assert.ok(editPressables.some(node => node.props.testID === 'check-my-look-remove-dress'));
  assert.equal(editPressables.find(node => node.props.testID === 'check-my-look-remove-dress')?.props.hitSlop, 2,
    'the 44 dp remove affordance has a 48 dp effective touch target');
  assert.ok(edit.root.findAllByType('GarmentTile').some(node =>
    node.props.accessibilityLabel === 'Navy gown cut-out' && node.props.isCutout === true),
  'the selected board item shows its existing cut-out thumbnail');
  assert.equal(edit.root.findAllByType('ScrollView')
    .some(node => String(node.props.testID ?? '').startsWith('check-my-look-candidate-')), false,
  'the board has no nested candidate list');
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
    subType: index === 1 ? 'wide-leg' : 'blouse',
    colorFamily: index === 0 ? 'olive' : index === 1 ? 'red' : 'navy',
    photoUri: index % 2 === 0 ? `wardrobe://candidate-${index}.png` : `wardrobe://candidate-${index}.jpg`,
  }) as WardrobeItem;
  const threeHundredItems = Array.from({ length: 500 }, (_, index) => candidate(index));

  const mountBoard = async (selection: OutfitBoardSelection, activeSlot: OutfitBoardSlotKey | null) => {
    let tree!: ReturnType<typeof renderer.create>;
    await act(async () => {
      tree = renderer.create(React.createElement(OutfitBoard, {
        mode: 'edit', items: threeHundredItems, selection, activeSlot, onToggleSlot() {},
      }));
    });
    return tree;
  };
  const boardItemStyle = (tree: ReturnType<typeof renderer.create>, id: string) => {
    const node = tree.root.findAllByType('Pressable').find(item => item.props.testID === id);
    const style = node?.props.style as (state: { pressed: boolean }) => unknown;
    return style({ pressed: false });
  };
  const emptyBoard = await mountBoard(emptySelection, null);
  const closedTileStyle = boardItemStyle(emptyBoard, 'check-my-look-slot-top');
  const emptyTopTile = emptyBoard.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-remove-placeholder-top');
  assert.equal((emptyTopTile?.props.style as { height?: number })?.height, 44,
    'empty and filled slots reserve the same remove-control space');
  const glyphLabels = new Set(emptyBoard.root.findAllByType('Svg')
    .map(node => node.props.accessibilityLabel));
  assert.deepEqual([...glyphLabels].sort(),
    ['Bag', 'Bottom', 'Dress', 'Headwear', 'Jewellery', 'Layer', 'Shoes', 'Top'].sort(),
    'all eight slot glyph labels render accessibly');
  assert.equal(emptyBoard.root.findAllByType('Svg').every(node =>
    node.props.width === 24 && node.props.height === 24 && node.props.viewBox === '0 0 24 24'), true,
  'slot icons use the 24 dp line-art grid');
  assert.equal(emptyBoard.root.findAllByType('Path').every(node =>
    node.props.strokeWidth === 1.5 && node.props.strokeLinecap === 'round' &&
    node.props.strokeLinejoin === 'round'), true,
  'slot icons use consistent 1.5 dp rounded strokes');

  await act(async () => {
    emptyBoard.update(React.createElement(OutfitBoard, {
      mode: 'edit', items: threeHundredItems, selection: emptySelection,
      activeSlot: 'top', onToggleSlot() {},
    }));
  });
  assert.deepEqual(boardItemStyle(emptyBoard, 'check-my-look-slot-top'), closedTileStyle,
    'opening a picker leaves the board tile layout unchanged');
  const boardView = emptyBoard.root.findAllByType('View')
    .find(node => node.props.testID === 'check-my-look-outfit-board');
  assert.ok(boardView);
  assert.equal(emptyBoard.root.findAllByType('Pressable')
    .some(node => String(node.props.testID ?? '').startsWith('check-my-look-item-')), false,
  'candidate tiles are not rendered inside the board');
  await act(async () => { emptyBoard.unmount(); });

  const filledBoard = await mountBoard({ ...emptySelection, top: 'candidate-0' }, 'top');
  const filledTileStyle = boardItemStyle(filledBoard, 'check-my-look-slot-top') as Array<Record<string, unknown>>;
  const emptyTileStyle = closedTileStyle as Array<Record<string, unknown>>;
  const tileHeight = (style: Array<Record<string, unknown>>) => style
    .find(entry => typeof entry === 'object' && entry !== null && 'height' in entry)?.height;
  assert.equal(tileHeight(filledTileStyle), 124);
  assert.equal(tileHeight(emptyTileStyle), 124,
    'empty and filled base tiles keep the same fixed height');
  assert.ok(filledBoard.root.findAllByType('Pressable')
    .some(node => node.props.testID === 'check-my-look-remove-top'));
  await act(async () => { filledBoard.unmount(); });

  let accessoryBoard!: ReturnType<typeof renderer.create>;
  await act(async () => {
    accessoryBoard = renderer.create(React.createElement(OutfitBoard, {
      mode: 'edit',
      items: [heels],
      selection: { ...emptySelection, shoes: heels.id },
    }));
  });
  const accessoryName = accessoryBoard.root.findAllByType('Text')
    .find(node => node.children.join('') === 'Black heels');
  assert.equal(accessoryName?.props.numberOfLines, 1);
  assert.equal(accessoryName?.props.ellipsizeMode, 'tail');
  assert.equal((accessoryName?.props.style as { width?: number; fontSize?: number }).width, 68,
    'the accessory name fits exactly within its 68 dp tile width');
  assert.equal((accessoryName?.props.style as { fontSize?: number }).fontSize, 12,
    'accessory names stay readable at 12 dp');
  await act(async () => { accessoryBoard.unmount(); });

  const earrings = jewelleryItem('earrings', 'earrings');
  const necklace = jewelleryItem('necklace', 'necklace');
  const bracelet = jewelleryItem('bracelet', 'bracelet');
  const jewelryBoardItems = [earrings, necklace, bracelet];
  let removedJewellery: WardrobeItem | undefined;
  let multiBoard!: ReturnType<typeof renderer.create>;
  await act(async () => {
    multiBoard = renderer.create(React.createElement(OutfitBoard, {
      mode: 'edit',
      items: jewelryBoardItems,
      selection: { ...emptySelection, jewellery: ['bracelet', 'earrings', 'necklace'] },
      onRemove: (_slot: OutfitBoardSlotKey, item: WardrobeItem) => { removedJewellery = item; },
    }));
  });
  const jewellerySummary = multiBoard.root.findAllByType('Text')
    .find(node => node.children.join('') === '3 pieces');
  assert.ok(jewellerySummary, 'the Jewellery slot summary shows the multi-piece count');
  const accessibleJewellerySummary = multiBoard.root.findAllByType('Text')
    .find(node => String(node.props.accessibilityLabel ?? '').startsWith('Selected pieces:'));
  assert.match(String(accessibleJewellerySummary?.props.accessibilityLabel), /gold earrings/);
  assert.match(String(accessibleJewellerySummary?.props.accessibilityLabel), /gold necklace/);
  const removeJewellery = multiBoard.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-remove-jewellery');
  assert.equal(removeJewellery?.props.accessibilityLabel, 'Remove Gold bracelet from Jewellery');
  await act(async () => { (removeJewellery?.props.onPress as () => void)(); });
  assert.equal(removedJewellery?.id, 'bracelet',
    'the board removal action identifies one selected jewellery item, not the full set');
  await act(async () => { multiBoard.unmount(); });

  const allVocabularyJewellery = new Set([
    ...PICKER_SUBTYPES_BY_CATEGORY.jewelry,
    ...CLASSIFIER_SUBTYPES_BY_CATEGORY.jewelry,
    ...MANUAL_ONLY_SUBTYPES.jewelry,
  ]);
  for (const subtype of allVocabularyJewellery) {
    assert.ok(JEWELLERY_PICKER_GROUP_BY_SUBTYPE[subtype], `${subtype} has a picker group`);
  }
  assert.equal(JEWELLERY_PICKER_GROUP_BY_SUBTYPE['structured-headpiece'], 'Other');
  assert.equal(JEWELLERY_PICKER_GROUP_BY_SUBTYPE.sunglasses, 'Other');
  assert.equal(JEWELLERY_PICKER_GROUP_BY_SUBTYPE.stole, 'Headwear');
  assert.equal(JEWELLERY_PICKER_GROUP_BY_SUBTYPE.bangle, undefined);

  const mountPicker = async (selectedId: string | null = 'candidate-0') => {
    let tree!: ReturnType<typeof renderer.create>;
    await act(async () => {
      tree = renderer.create(React.createElement(OutfitPicker, {
        slot: { key: 'top', label: 'Top', category: 'top' },
        candidates: threeHundredItems,
        selectedIds: selectedId ? [selectedId] : [],
        onSelect() {},
        onClear() {},
        onClose() {},
      }));
    });
    return tree;
  };
  const picker = await mountPicker();
  const flatList = () => picker.root.findAllByType('FlatList')[0];
  assert.equal(flatList()?.props.numColumns, 3);
  assert.equal(flatList()?.props.initialNumToRender, 12);
  assert.equal(flatList()?.props.windowSize, 5);
  assert.equal(flatList()?.props.removeClippedSubviews, true);
  assert.equal((flatList()?.props.data as WardrobeItem[]).length, 500);
  assert.equal(picker.root.findAllByType('Pressable')
    .filter(node => String(node.props.testID ?? '').startsWith('check-my-look-item-candidate-')).length, 36,
  '500 candidates mount only the initial 12 three-item rows in the list fixture');
  assert.equal(
    (flatList()?.props.getItemLayout as (data: unknown, index: number) => { length: number; offset: number })([], 2).offset,
    344,
    'the picker supplies a fixed row offset for virtualized scrolling',
  );
  assert.ok(picker.root.findAllByType('GarmentTile')
    .some(node => node.props.accessibilityLabel === 'Olive blouse cut-out'));
  assert.ok(picker.root.findAllByType('Svg').some(node => node.props.accessibilityLabel === 'Top'),
    'a non-cut-out colour tile uses the same category glyph set');
  const pickerName = picker.root.findAllByType('Text')
    .find(node => node.children.join('') === 'Olive blouse');
  assert.equal(pickerName?.props.numberOfLines, 2);
  assert.equal((pickerName?.props.style as { fontSize?: number }).fontSize, 13);
  const firstGridItem = picker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-candidate-0');
  const gridStyle = (firstGridItem?.props.style as (state: { pressed: boolean }) => unknown)({
    pressed: false,
  }) as Array<Record<string, unknown>>;
  assert.equal(gridStyle.some(style => style?.minWidth === 96), true);
  const selectedCandidate = picker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-candidate-0');
  assert.equal((selectedCandidate?.props.accessibilityState as { selected?: boolean }).selected, true);
  assert.ok(picker.root.findAllByType('Icon').some(node => node.props.name === 'checkmark'));
  assert.equal(picker.root.findAllByType('Text')
    .some(node => node.children.join('') === '500 pieces'), true);
  const close = picker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-picker-close');
  assert.equal((close?.props.style as { minHeight?: number }).minHeight, 48);

  let selectedCall: { slot: OutfitBoardSlotKey; item: WardrobeItem } | undefined;
  let closeCalls = 0;
  const selectedTree = await (async () => {
    let tree!: ReturnType<typeof renderer.create>;
    await act(async () => {
      tree = renderer.create(React.createElement(OutfitPicker, {
        slot: { key: 'top', label: 'Top', category: 'top' },
        candidates: threeHundredItems,
        selectedIds: ['candidate-0'],
        onSelect: (slot: OutfitBoardSlotKey, item: WardrobeItem) => { selectedCall = { slot, item }; },
        onClear() {},
        onClose() { closeCalls++; },
      }));
    });
    return tree;
  })();
  const selectedPress = selectedTree.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-candidate-0');
  await act(async () => { (selectedPress?.props.onPress as () => void)(); });
  assert.equal(selectedCall, undefined, 'tapping the selected piece does not deselect it');
  assert.equal(closeCalls, 1, 'tapping the selected piece closes the picker');
  const otherPress = selectedTree.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-candidate-1');
  await act(async () => { (otherPress?.props.onPress as () => void)(); });
  assert.deepEqual(selectedCall, { slot: 'top', item: threeHundredItems[1] });
  assert.equal(closeCalls, 2, 'selecting a different piece closes the picker');

  const search = picker.root.findAllByType('TextInput')
    .find(node => node.props.testID === 'check-my-look-picker-search');
  assert.equal(search?.props.placeholder, 'Search by name or colour');
  await act(async () => { (search?.props.onChangeText as (value: string) => void)('olive'); });
  assert.equal((flatList()?.props.data as WardrobeItem[]).length, 1,
    'search filters candidates by colour');
  assert.equal((flatList()?.props.data as WardrobeItem[])[0].id, 'candidate-0');
  await act(async () => { (search?.props.onChangeText as (value: string) => void)('wide-leg'); });
  assert.equal((flatList()?.props.data as WardrobeItem[])[0].id, 'candidate-1',
    'search filters candidates by displayed garment name');
  await act(async () => { (search?.props.onChangeText as (value: string) => void)('no match'); });
  assert.equal(picker.root.findAllByType('FlatList').length, 0);
  assert.ok(picker.root.findAllByType('Text')
    .some(node => node.children.includes('No matching pieces.')));
  await act(async () => { picker.unmount(); selectedTree.unmount(); });

  let clearCall: { slot: OutfitBoardSlotKey; item: WardrobeItem } | undefined;
  let clearCloseCalls = 0;
  let clearTree!: ReturnType<typeof renderer.create>;
  await act(async () => {
    clearTree = renderer.create(React.createElement(OutfitPicker, {
      slot: { key: 'top', label: 'Top', category: 'top' },
      candidates: threeHundredItems,
      selectedIds: ['candidate-0'],
      onSelect() {},
      onClear: (slot: OutfitBoardSlotKey, item: WardrobeItem) => { clearCall = { slot, item }; },
      onClose() { clearCloseCalls++; },
    }));
  });
  const clearButton = clearTree.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-picker-clear');
  assert.ok(clearButton);
  await act(async () => { (clearButton?.props.onPress as () => void)(); });
  assert.deepEqual(clearCall, { slot: 'top', item: threeHundredItems[0] });
  assert.equal(clearCloseCalls, 1);
  await act(async () => { clearTree.unmount(); });

  const jewelleryCandidates = [
    earrings, necklace, bracelet,
    jewelleryItem('statement-earrings', 'statement-earrings'),
    jewelleryItem('watch', 'watch'),
    jewelleryItem('ring', 'ring'),
    jewelleryItem('brooch', 'brooch'),
    jewelleryItem('sunglasses', 'sunglasses'),
    jewelleryItem('headpiece', 'structured-headpiece'),
  ];
  let jewellerySelectCalls = 0;
  let jewelleryCloseCalls = 0;
  let jewelleryPicker!: ReturnType<typeof renderer.create>;
  await act(async () => {
    jewelleryPicker = renderer.create(React.createElement(OutfitPicker, {
      slot: { key: 'jewellery', label: 'Jewellery', category: 'jewelry', optional: true },
      candidates: jewelleryCandidates,
      selectedIds: [],
      onSelect() { jewellerySelectCalls++; },
      onClear() {},
      onClose() { jewelleryCloseCalls++; },
    }));
  });
  const jewelleryGroups = jewelleryPicker.root.findAllByType('Text')
    .filter(node => String(node.props.testID ?? '').startsWith('check-my-look-jewellery-group-'))
    .map(node => node.children.join(''));
  assert.deepEqual(jewelleryGroups, ['Ears', 'Neck', 'Wrist', 'Hands', 'Other']);
  const earringsPressable = jewelleryPicker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-earrings');
  await act(async () => { (earringsPressable?.props.onPress as () => void)(); });
  assert.equal(jewellerySelectCalls, 1);
  assert.equal(jewelleryCloseCalls, 0, 'selecting jewellery keeps the picker open');
  const jewelleryDone = jewelleryPicker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-picker-close');
  assert.equal(jewelleryDone?.props.accessibilityLabel, 'Close piece picker');
  assert.equal(jewelleryPicker.root.findAllByType('Text')
    .some(node => node.children.join('') === 'Done'), true);
  await act(async () => { (jewelleryDone?.props.onPress as () => void)(); });
  assert.equal(jewelleryCloseCalls, 1, 'Done closes the jewellery picker');
  await act(async () => { jewelleryPicker.unmount(); });

  let cappedPicker!: ReturnType<typeof renderer.create>;
  await act(async () => {
    cappedPicker = renderer.create(React.createElement(OutfitPicker, {
      slot: { key: 'jewellery', label: 'Jewellery', category: 'jewelry', optional: true },
      candidates: jewelleryCandidates,
      selectedIds: ['earrings', 'necklace', 'bracelet', 'statement-earrings', 'watch', 'ring'],
      onSelect() {},
      onClear() {},
      onClose() {},
    }));
  });
  assert.ok(cappedPicker.root.findAllByType('Text')
    .some(node => node.props.testID === 'check-my-look-jewellery-cap' &&
      node.children.join('') === 'That is the most we can check at once: six pieces.'));
  assert.equal((cappedPicker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-brooch')
    ?.props.accessibilityState as { disabled?: boolean }).disabled, true);
  assert.equal((cappedPicker.root.findAllByType('Pressable')
    .find(node => node.props.testID === 'check-my-look-item-earrings')
    ?.props.accessibilityState as { disabled?: boolean }).disabled, false,
  'selected jewellery remains available to toggle off at the cap');
  await act(async () => { cappedPicker.unmount(); });

  console.log('Outfit board and grouped multi-select jewellery picker passed.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
