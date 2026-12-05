import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import {
  CURRENT_MANUAL_FABRIC_OPTIONS,
  FABRIC_OPTIONS,
} from '../shared/garmentVocabulary';
import { COLOR_FAMILY_OPTIONS } from '../constants/colorFamilyOptions';
import { FABRIC_GROUPS, fabricOptionLabel } from '../constants/fabricOptions';

type TestNode = {
  type: unknown;
  props: Record<string, any>;
  children: (TestNode | string)[];
};
type MountedTree = {
  root: {
    findAll: (predicate: (node: TestNode) => boolean) => TestNode[];
  };
  unmount: () => void;
};

const rootDir = process.cwd();
const requireFromProject = createRequire(path.join(rootDir, 'package.json'));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const renderer = requireFromProject('react-test-renderer') as {
  create: (element: React.ReactElement) => MountedTree;
};

const mocks: Record<string, string> = {
  'react-native': `
    import React from 'react';
    const host = name => ({ children, ...props }) => React.createElement(name, props, children);
    export const Modal = host('Modal');
    export const Pressable = host('Pressable');
    export const ScrollView = host('ScrollView');
    export const StyleSheet = { create: styles => styles, absoluteFill: {} };
    export const Text = host('Text');
    export const TextInput = host('TextInput');
    export const View = host('View');
    export const Dimensions = { get: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }) };
    export const PixelRatio = { get: () => 1, getFontScale: () => 1, roundToNearestPixel: value => value };
  `,
  '@expo/vector-icons': `
    import React from 'react';
    export const Ionicons = props => React.createElement('Ionicons', props);
  `,
  'react-native-safe-area-context': `
    export const useSafeAreaInsets = () => ({ top: 0, right: 0, bottom: 12, left: 0 });
  `,
};

const nativeMocks: Plugin = {
  name: 'wardrobe-picker-native-mocks',
  setup(buildApi) {
    buildApi.onResolve({ filter: /.*/ }, args => (
      Object.hasOwn(mocks, args.path)
        ? { path: args.path, namespace: 'wardrobe-picker-mock' }
        : undefined
    ));
    buildApi.onLoad({ filter: /.*/, namespace: 'wardrobe-picker-mock' }, args => ({
      contents: mocks[args.path],
      loader: 'js',
      resolveDir: rootDir,
    }));
  },
};

function nodeByTestID(tree: MountedTree, testID: string): TestNode {
  const found = tree.root.findAll(node =>
    typeof node.type === 'string' && node.props.testID === testID)[0];
  assert.ok(found, `renders testID ${testID}`);
  return found;
}

function words(node: TestNode | string): string {
  return typeof node === 'string' ? node : node.children.map(words).join('');
}

function hasText(tree: MountedTree, text: string): boolean {
  return tree.root.findAll(node => node.type === 'Text' && words(node).includes(text)).length > 0;
}

async function mount(Component: React.ComponentType): Promise<MountedTree> {
  let tree!: MountedTree;
  await React.act(async () => {
    tree = renderer.create(React.createElement(Component));
  });
  return tree;
}

async function press(tree: MountedTree, testID: string) {
  await React.act(async () => {
    nodeByTestID(tree, testID).props.onPress();
  });
}

async function loadPickerFields() {
  const built = await build({
    entryPoints: [path.join(rootDir, 'components/WardrobePickerFields.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    alias: { '@': rootDir },
    plugins: [nativeMocks],
  });
  const mod: { exports: Record<string, any> } = { exports: {} };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports,
  );
  assert.ok(mod.exports.ColourPickerField);
  assert.ok(mod.exports.FabricPickerField);
  return mod.exports;
}

async function main() {
  const pickerFields = await loadPickerFields();
  const ColourPickerField = pickerFields.ColourPickerField as React.ComponentType<any>;
  const FabricPickerField = pickerFields.FabricPickerField as React.ComponentType<any>;
  const OptionPickerField = pickerFields.OptionPickerField as React.ComponentType<any>;

  const allGroupedFabrics = FABRIC_GROUPS.flatMap(group => group.values);
  assert.equal(allGroupedFabrics.length, FABRIC_OPTIONS.length);
  assert.equal(new Set(allGroupedFabrics).size, FABRIC_OPTIONS.length);
  assert.deepEqual([...allGroupedFabrics].sort(), [...FABRIC_OPTIONS].sort());
  assert.equal(COLOR_FAMILY_OPTIONS.length, 32);
  assert.equal(CURRENT_MANUAL_FABRIC_OPTIONS.length, 34);
  console.log('✓ fabric groups and manual panels expose all 34 fabrics and 32 colours');

  function ColourHarness() {
    const [value, setValue] = React.useState<string | undefined>();
    return React.createElement(ColourPickerField, {
      label: 'Colour',
      value,
      required: true,
      testID: 'add-item-colour',
      onSelect: setValue,
    });
  }
  const colourTree = await mount(ColourHarness);
  assert.equal(nodeByTestID(colourTree, 'add-item-colour').props.accessibilityRole, 'button');
  assert.equal(nodeByTestID(colourTree, 'add-item-colour').props.accessibilityLabel, 'Colour, Choose');
  assert.ok(words(nodeByTestID(colourTree, 'add-item-colour')).includes('*'));
  await press(colourTree, 'add-item-colour');
  const colourModal = nodeByTestID(colourTree, 'add-item-colour-panel-modal');
  assert.equal(colourModal.props.visible, true);
  assert.equal(
    nodeByTestID(colourTree, 'add-item-colour-panel-option-blue').props.accessibilityLabel,
    'Colour, Blue',
  );
  await press(colourTree, 'add-item-colour-panel-option-blue');
  assert.equal(nodeByTestID(colourTree, 'add-item-colour').props.accessibilityLabel, 'Colour, Blue');
  assert.equal(nodeByTestID(colourTree, 'add-item-colour-panel-modal').props.visible, false);
  await press(colourTree, 'add-item-colour');
  const visibleColours = colourTree.root.findAll(node =>
    typeof node.type === 'string' &&
    typeof node.props.testID === 'string' &&
    node.props.testID.startsWith('add-item-colour-panel-option-'));
  assert.equal(visibleColours.length, 32);
  assert.deepEqual(
    visibleColours.map(node => node.props.accessibilityLabel).sort(),
    COLOR_FAMILY_OPTIONS.map(colour =>
      `Colour, ${colour.charAt(0).toUpperCase()}${colour.slice(1)}`).sort(),
  );
  const selectedBlue = nodeByTestID(colourTree, 'add-item-colour-panel-option-blue');
  assert.equal(selectedBlue.props.accessibilityState.selected, true);
  const blueRing = colourTree.root.findAll(node => node.type === 'View').find(node => {
    const style = Array.isArray(node.props.style) ? node.props.style : [node.props.style];
    const merged = Object.assign({}, ...style);
    return merged.width === 46 && merged.borderColor === '#101826';
  });
  assert.ok(blueRing, 'selected swatch renders a ring');
  const blueRingStyle = Object.assign(
    {},
    ...(Array.isArray(blueRing.props.style) ? blueRing.props.style : [blueRing.props.style]),
  );
  assert.equal(blueRingStyle.borderWidth, 2, 'selected swatch uses a 2 dp ring');
  assert.equal(blueRingStyle.borderColor, '#101826', 'selected swatch ring is navy');
  assert.ok(
    colourTree.root.findAll(node => node.type === 'Ionicons' && node.props.name === 'checkmark').length > 0,
    'selected swatch renders a check',
  );
  await React.act(async () => colourTree.unmount());
  console.log('✓ mounted Add Item colour row selects stored token blue and announces Blue');

  function NotSureHarness() {
    const [value, setValue] = React.useState<string | undefined>();
    const [notSure, setNotSure] = React.useState(false);
    return React.createElement(OptionPickerField, {
      label: 'Pattern',
      value,
      notSure,
      optional: true,
      testID: 'pattern-field',
      options: [{ value: 'solid', label: 'Solid' }, { value: 'print', label: 'Print' }],
      onSelect: (next: string) => { setValue(next); setNotSure(false); },
      onNotSure: () => { setValue(undefined); setNotSure(true); },
    });
  }
  const notSureTree = await mount(NotSureHarness);
  assert.equal(nodeByTestID(notSureTree, 'pattern-field').props.accessibilityLabel, 'Pattern, Choose');
  await press(notSureTree, 'pattern-field');
  assert.equal(nodeByTestID(notSureTree, 'pattern-field-panel-not-sure').props.accessibilityState.selected, false);
  await press(notSureTree, 'pattern-field-panel-not-sure');
  assert.equal(nodeByTestID(notSureTree, 'pattern-field').props.accessibilityLabel, 'Pattern, Not sure');
  await press(notSureTree, 'pattern-field');
  assert.equal(nodeByTestID(notSureTree, 'pattern-field-panel-not-sure').props.accessibilityState.selected, true);
  await React.act(async () => notSureTree.unmount());
  console.log('✓ unset and confirmed Not sure states remain distinct in saved fields');

  function PrintColourHarness() {
    const [values, setValues] = React.useState<string[]>([]);
    const [notSure, setNotSure] = React.useState(false);
    return React.createElement(ColourPickerField, {
      label: 'Print colours',
      values,
      notSure,
      multiple: true,
      optional: true,
      testID: 'add-item-print-colours',
      onToggle: (colour: string) => setValues(current => {
        if (current.includes(colour)) return current.filter(value => value !== colour);
        return current.length < 3 ? [...current, colour] : current;
      }),
      onNotSure: () => {
        setValues([]);
        setNotSure(true);
      },
    });
  }
  const printTree = await mount(PrintColourHarness);
  await press(printTree, 'add-item-print-colours');
  const printOrder = printTree.root.findAll(node =>
    node.props.testID === 'add-item-print-colours-panel-not-sure' ||
    node.props.testID === 'add-item-print-colours-panel-option-black');
  assert.equal(printOrder[0]?.props.testID, 'add-item-print-colours-panel-not-sure');
  for (const colour of ['black', 'white', 'grey']) {
    await press(printTree, `add-item-print-colours-panel-option-${colour}`);
  }
  assert.equal(
    nodeByTestID(printTree, 'add-item-print-colours-panel-option-cream').props.disabled,
    true,
  );
  assert.ok(nodeByTestID(printTree, 'add-item-print-colours-panel-not-sure'));
  assert.ok(nodeByTestID(printTree, 'add-item-print-colours-panel-done'));
  await press(printTree, 'add-item-print-colours-panel-not-sure');
  assert.equal(nodeByTestID(printTree, 'add-item-print-colours').props.accessibilityLabel, 'Print colours, Not sure');
  await React.act(async () => printTree.unmount());
  console.log('✓ print colours stay capped at three; Not sure remains above the swatches');

  let selectedFabric = '';
  let selectedFabricNotSure = false;
  function FabricHarness() {
    const [value, setValue] = React.useState<string | undefined>();
    const [notSure, setNotSure] = React.useState(false);
    return React.createElement(FabricPickerField, {
      value,
      notSure,
      testID: 'add-item-fabric',
      onSelect: (fabric: string) => {
        selectedFabric = fabric;
        setValue(fabric);
        setNotSure(false);
      },
      onNotSure: () => {
        selectedFabricNotSure = true;
        setValue(undefined);
        setNotSure(true);
      },
    });
  }
  const fabricTree = await mount(FabricHarness);
  await press(fabricTree, 'add-item-fabric');
  assert.ok(hasText(fabricTree, 'Everyday'));
  assert.ok(hasText(fabricTree, 'Smart and special'));
  assert.ok(hasText(fabricTree, 'Nigerian fabrics'));
  const visibleFabricOptions = fabricTree.root.findAll(node =>
    typeof node.type === 'string' &&
    typeof node.props.testID === 'string' &&
    node.props.testID.startsWith('add-item-fabric-panel-option-'));
  assert.equal(visibleFabricOptions.length, 34);
  assert.deepEqual(
    visibleFabricOptions.map(node => node.props.accessibilityLabel).sort(),
    FABRIC_OPTIONS.map(fabric => `Fabric, ${fabricOptionLabel(fabric)}`).sort(),
  );
  const notSureOrder = fabricTree.root.findAll(node =>
    node.props.testID === 'add-item-fabric-panel-results' ||
    node.props.testID === 'add-item-fabric-panel-not-sure');
  assert.equal(notSureOrder[1]?.props.testID, 'add-item-fabric-panel-not-sure');
  await React.act(async () => {
    nodeByTestID(fabricTree, 'add-item-fabric-search').props.onChangeText('wax print');
  });
  assert.equal(nodeByTestID(fabricTree, 'add-item-fabric-panel-option-ankara/wax print').props.accessibilityState.selected, false);
  assert.equal(hasText(fabricTree, 'Nigerian fabrics'), false);
  await press(fabricTree, 'add-item-fabric-panel-option-ankara/wax print');
  assert.equal(selectedFabric, 'ankara/wax print');
  assert.equal(nodeByTestID(fabricTree, 'add-item-fabric').props.accessibilityLabel, 'Fabric, Ankara/wax print');
  assert.equal(nodeByTestID(fabricTree, 'add-item-fabric-panel-modal').props.visible, false);
  await press(fabricTree, 'add-item-fabric');
  await React.act(async () => {
    nodeByTestID(fabricTree, 'add-item-fabric-search').props.onChangeText('no such fabric');
  });
  assert.ok(hasText(fabricTree, 'No fabric matches'));
  assert.ok(nodeByTestID(fabricTree, 'add-item-fabric-panel-not-sure'));
  await press(fabricTree, 'add-item-fabric-panel-not-sure');
  assert.equal(selectedFabricNotSure, true);
  assert.equal(nodeByTestID(fabricTree, 'add-item-fabric').props.accessibilityLabel, 'Fabric, Not sure');
  await React.act(async () => fabricTree.unmount());
  console.log('✓ fabric search ignores group headings, shows the empty state, and preserves token values');

  const addItemSource = fs.readFileSync(path.join(rootDir, 'app/add-item.tsx'), 'utf8');
  const bulkReviewSource = fs.readFileSync(path.join(rootDir, 'components/BulkItemEditPanel.tsx'), 'utf8');
  const savedItemEditorSource = fs.readFileSync(path.join(rootDir, 'app/item-detail.tsx'), 'utf8');
  for (const source of [addItemSource, bulkReviewSource, savedItemEditorSource]) {
    assert.match(source, /<ColourPickerField/);
    assert.match(source, /<FabricPickerField/);
    assert.doesNotMatch(source, /<PrintColourChips/);
    assert.doesNotMatch(source, /colorGrid/);
  }
  assert.match(savedItemEditorSource, /testID="saved-item-save"/);
  assert.match(savedItemEditorSource, /categoryChangeClearedFields/);
  assert.match(savedItemEditorSource, /Discard your changes\?/);
  assert.match(savedItemEditorSource, /saved-item-more-details/);
  assert.match(savedItemEditorSource, /We read these from your photo\. Correct anything that looks wrong\./);
  assert.doesNotMatch(savedItemEditorSource, /ADD_ITEM_(?:WEIGHT|WARMTH|FORMALITY|RISE|ACCENT_COLOR|METAL_TONE)_CONTROL_ENABLED/);
  assert.match(addItemSource, /colorFamily,\s*description/);
  assert.match(addItemSource, /printColors,\s*[\r\n]+\s*fabric:\s*asFabric\(fabric\)/);
  console.log('✓ single add, bulk review, and saved edit share the colour and fabric panels');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
