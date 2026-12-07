import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import React, { useState } from 'react';
import { act, create, type ReactTestInstance } from 'react-test-renderer';
import Colors from '../constants/colors';
import { savedItemEditFeedback } from '../lib/savedItemEditFeedback';
import { savedEditPhotoHeight } from '../shared/savedEditLayout';
import { WardrobeCorrectionError } from '../lib/wardrobeSemantics';

const requireFromTest = createRequire(`${process.cwd()}/__tests__/itemDetailPolish.test.ts`);

let nativeMocks: Record<string, any> | null = null;
let OptionPickerField: (props: any) => React.ReactElement;
let SelectableTagChip: (props: any) => React.ReactElement;

async function loadMountedComponents() {
  if (nativeMocks) return;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = (tag: string) => ({ children, ...props }: any) =>
    React.createElement(tag, props, children);
  const styleSheet = {
    create: (styles: Record<string, unknown>) => styles,
    absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
    hairlineWidth: 1,
    flatten: (style: unknown) => style,
  };
  nativeMocks = {
    View: host('View'),
    Text: host('Text'),
    Pressable: host('Pressable'),
    ScrollView: host('ScrollView'),
    Modal: host('Modal'),
    TextInput: host('TextInput'),
    StyleSheet: styleSheet,
    Platform: { OS: 'android', select: (options: Record<string, unknown>) => options.android ?? options.default },
    Dimensions: { get: () => ({ width: 390, height: 830 }) },
    PixelRatio: { roundToNearestPixel: (value: number) => value },
    useWindowDimensions: () => ({ width: 390, height: 830, scale: 1, fontScale: 1 }),
  };
  const moduleLoader = Module as unknown as {
    _load: (request: string, parent: NodeModule | null, isMain: boolean) => unknown;
  };
  const originalLoad = moduleLoader._load;
  moduleLoader._load = function(request, parent, isMain) {
    if (request === 'react-native') return nativeMocks;
    if (request === 'react-native-safe-area-context') {
      return {
        SafeAreaProvider: host('SafeAreaProvider'),
        useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
      };
    }
    if (request === '@expo/vector-icons') {
      return { Ionicons: ({ name, ...props }: any) => React.createElement('Icon', { name, ...props }) };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  ({ OptionPickerField } = requireFromTest('../components/WardrobePickerFields'));
  ({ SelectableTagChip } = requireFromTest('../components/SelectableTagChip'));
}

function press(instance: ReactTestInstance) {
  act(() => instance.props.onPress());
}

function findHost(root: ReactTestInstance, type: string, testID: string) {
  const match = root.findAll(node => node.type === type && node.props.testID === testID)[0];
  assert.ok(match, `missing ${type} host with testID ${testID}`);
  return match;
}

test('category picker keeps a staged change in-panel until Change is confirmed', async () => {
  await loadMountedComponents();
  const NativeText = nativeMocks!.Text;
  const NativePressable = nativeMocks!.Pressable;
  function PickerHarness() {
    const [category, setCategory] = useState('Top');
    const [pending, setPending] = useState<string | null>(null);
    const [persistedCategory, setPersistedCategory] = useState('Top');
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(OptionPickerField, {
        testID: 'category',
        label: 'Category',
        value: category,
        options: [{ value: 'top', label: 'Top' }, { value: 'dress', label: 'Dress' }],
        onSelect: (value: string) => {
          setPending(value);
          return false;
        },
        confirmation: pending ? {
          title: 'Change to Dress?',
          message: 'Changing the category clears fields that no longer apply.',
          detail: 'Subtype, Neckline and Sleeve length will be cleared.',
          confirmLabel: 'Change to Dress',
          keepLabel: 'Keep Top',
          onConfirm: () => {
            setCategory('Dress');
            setPending(null);
          },
          onKeep: () => setPending(null),
        } : null,
      }),
      React.createElement(NativeText, { testID: 'persisted' }, persistedCategory),
      React.createElement(NativeText, { testID: 'staged' }, category),
      React.createElement(
        NativePressable,
        { testID: 'save', onPress: () => setPersistedCategory(category) },
        React.createElement(NativeText, null, 'Save'),
      ),
    );
  }

  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(React.createElement(PickerHarness)); });
  press(findHost(renderer.root, 'Pressable', 'category'));
  press(findHost(renderer.root, 'Pressable', 'category-panel-option-dress'));
  assert.equal(findHost(renderer.root, 'View', 'category-confirmation').props.testID, 'category-confirmation');
  const labels = renderer.root.findAll(node => String(node.type) === 'Text').map(node => node.props.children);
  for (const expected of [
    'Change to Dress?',
    'Changing the category clears fields that no longer apply.',
    'Subtype, Neckline and Sleeve length will be cleared.',
    'Change to Dress',
    'Keep Top',
  ]) assert.ok(labels.includes(expected), `confirmation copy missing: ${expected}`);
  assert.equal(findHost(renderer.root, 'Pressable', 'category-confirm-change').props.accessibilityRole, 'button');
  assert.equal(findHost(renderer.root, 'Pressable', 'category-keep-current').props.accessibilityRole, 'button');
  assert.equal(renderer.root.findByProps({ testID: 'persisted' }).props.children, 'Top', 'a picker change must not persist before Save');
  assert.equal(renderer.root.findByProps({ testID: 'staged' }).props.children, 'Top');
  press(findHost(renderer.root, 'Pressable', 'category-keep-current'));
  assert.equal(renderer.root.findAll(node => node.props.testID === 'category-confirmation').length, 0);

  press(findHost(renderer.root, 'Pressable', 'category'));
  press(findHost(renderer.root, 'Pressable', 'category-panel-option-dress'));
  press(findHost(renderer.root, 'Pressable', 'category-confirm-change'));
  assert.equal(renderer.root.findByProps({ testID: 'staged' }).props.children, 'Dress');
  assert.equal(renderer.root.findByProps({ testID: 'persisted' }).props.children, 'Top');
  press(findHost(renderer.root, 'Pressable', 'save'));
  assert.equal(renderer.root.findByProps({ testID: 'persisted' }).props.children, 'Dress');
  act(() => renderer.unmount());
});

test('category picker closes immediately when no clear confirmation is needed', async () => {
  await loadMountedComponents();
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(OptionPickerField, {
        testID: 'category',
        label: 'Category',
        value: 'top',
        options: [{ value: 'top', label: 'Top' }, { value: 'dress', label: 'Dress' }],
        onSelect: () => true,
      }));
  });
  press(findHost(renderer.root, 'Pressable', 'category'));
  assert.equal(findHost(renderer.root, 'Modal', 'category-panel-modal').props.visible, true);
  press(findHost(renderer.root, 'Pressable', 'category-panel-option-dress'));
  assert.equal(findHost(renderer.root, 'Modal', 'category-panel-modal').props.visible, false);
  assert.equal(renderer.root.findAll(node => node.props.testID === 'category-confirmation').length, 0);
  act(() => renderer.unmount());
});

test('shared selected chips render a leading check and retain unselected labels', async () => {
  await loadMountedComponents();
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(
      React.Fragment,
      null,
      React.createElement(SelectableTagChip, { testID: 'selected-chip', selected: true, onPress: () => {}, children: 'Work' }),
      React.createElement(SelectableTagChip, { testID: 'plain-chip', selected: false, onPress: () => {}, children: 'Casual' }),
    ));
  });
  const selected = findHost(renderer.root, 'Pressable', 'selected-chip');
  assert.equal(selected.props.accessibilityState.selected, true);
  const selectedText = selected.findAll(node => String(node.type) === 'Text')
    .find(node => node.props.children === 'Work');
  assert.ok(selectedText);
  assert.ok(selected.props.style.flat(Infinity).some(
    (style: any) => style?.backgroundColor === Colors.primary,
  ), 'selected chips use the navy fill');
  assert.ok(selectedText.props.style.flat(Infinity).some(
    (style: any) => style?.color === Colors.textOnDark,
  ), 'selected labels use the ivory text colour');
  const selectedCheck = selected.findAll(node => String(node.type) === 'Icon' && node.props.name === 'checkmark');
  assert.equal(selectedCheck.length, 1);
  assert.equal(selectedCheck[0].props.color, Colors.textOnDark);
  const plain = findHost(renderer.root, 'Pressable', 'plain-chip');
  assert.equal(plain.props.accessibilityState.selected, false);
  assert.equal(plain.findAll(node => String(node.type) === 'Icon' && node.props.name === 'checkmark').length, 0);
  const savedEdit = readFileSync('app/item-detail.tsx', 'utf8');
  const moreDetails = savedEdit.slice(
    savedEdit.indexOf('<SectionLabel>Occasions</SectionLabel>'),
    savedEdit.indexOf('<SectionLabel>Purchase price</SectionLabel>'),
  );
  assert.equal((moreDetails.match(/<SelectableTagChip/g) ?? []).length, 2);
  assert.match(moreDetails, /<SelectableTagChip[\s\S]*saved-item-occasion-\$\{tag\}[\s\S]*selected=\{selected\}/);
  assert.match(moreDetails, /<SelectableTagChip[\s\S]*saved-item-season-\$\{tag\}[\s\S]*selected=\{selected\}/);
  act(() => renderer.unmount());
});

test('saved-edit errors distinguish all four correction outcomes', () => {
  assert.deepEqual(
    savedItemEditFeedback(new WardrobeCorrectionError('validation', 'neckline')),
    { kind: 'validation', field: 'neckline', message: "One detail isn't valid: Neckline." },
  );
  assert.equal(
    savedItemEditFeedback(new Error('Network request failed')).message,
    "You're offline. Your changes are still here. Try again when you're connected.",
  );
  assert.equal(
    savedItemEditFeedback(Object.assign(new Error('No owned wardrobe item was updated'), { code: 'ROW_NOT_UPDATED' })).message,
    'This item is no longer in your wardrobe.',
  );
  assert.equal(
    savedItemEditFeedback(new Error('unexpected failure')).message,
    "Your changes weren't saved. Please try again.",
  );
});

test('saved-edit first-screen photo height is 150 dp at 830 and 96 dp on short windows', () => {
  assert.equal(savedEditPhotoHeight(830), 150);
  assert.equal(savedEditPhotoHeight(640), 96);
  const screen = readFileSync('app/item-detail.tsx', 'utf8');
  const basics = screen.slice(screen.indexOf('<SectionLabel>THE BASICS</SectionLabel>'));
  assert.ok(basics.indexOf('saved-item-category') < basics.indexOf('saved-item-subtype'));
  assert.ok(basics.indexOf('saved-item-subtype') < basics.indexOf('saved-item-colour'));
  assert.match(screen, /style=\{\[styles\.image, \{ height: photoHeight \}\]\}/);
});

test('saved edit keeps its specified copy, discard emphasis, validation outline and save stitch', () => {
  const screen = readFileSync('app/item-detail.tsx', 'utf8');
  const addItem = readFileSync('app/add-item.tsx', 'utf8');
  assert.match(screen, /confirmLabel: 'Keep editing',\s*cancelLabel: 'Discard'/);
  assert.match(screen, /Occasions, seasons and price/);
  assert.match(addItem, /Occasions and seasons/);
  assert.match(screen, /successLabel="Saved"/);
  assert.match(screen, /styles\.invalidField/);
  assert.match(screen, /saved-item-back-to-wardrobe/);
  assert.match(screen, /onDone=\{\(\) => router\.back\(\)\}/);
  assert.match(screen, /confirmation=\{pendingCategory \?/);
  assert.match(screen, /Change to \$\{CATEGORY_OPTIONS/);
});
