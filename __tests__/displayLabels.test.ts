import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FABRIC_OPTIONS, JUDGE_FABRIC_LABELS, PICKER_COLOURS,
} from '../shared/garmentVocabulary';
import { wardrobeItemDisplayName } from '../constants/wardrobeLabels';
import {
  colourLabel, colourLabelInSentence, fabricLabel, sentenceCaseFirst,
  wardrobeItemNameInSentence, wardrobeItemNameLabel,
} from '../lib/displayLabels';

for (const colour of PICKER_COLOURS) {
  const expected = colour.charAt(0).toUpperCase() + colour.slice(1);
  assert.equal(colourLabel(colour), expected, `${colour} uses sentence case on its own`);
}
assert.equal(colourLabel('royal blue'), 'Royal blue');
assert.equal(colourLabel('gray'), 'Grey');
assert.equal(colourLabelInSentence('Royal Blue'), 'royal blue');
assert.equal(wardrobeItemNameLabel('royal blue', 'wrap-dress'), 'Royal blue wrap-dress');
assert.equal(wardrobeItemNameInSentence('royal blue', 'wrap-dress'), 'royal blue wrap-dress');

const fabricOverrides = JUDGE_FABRIC_LABELS as Record<string, string>;
assert.equal(PICKER_COLOURS.length, 32);
assert.equal(FABRIC_OPTIONS.length, 34);
for (const fabric of FABRIC_OPTIONS) {
  const source = fabricOverrides[fabric] ?? fabric;
  const expected = source.charAt(0).toUpperCase() + source.slice(1).toLowerCase();
  assert.equal(fabricLabel(fabric), expected, `${fabric} uses sentence case on its own`);
}
assert.equal(fabricLabel('swiss voile'), 'Swiss voile');
assert.equal(fabricLabel('aso-oke'), 'Aso-oke');
assert.equal(fabricLabel('ankara/wax print'), 'Ankara/wax print');
assert.equal(sentenceCaseFirst('ROYAL BLUE WRAP DRESS'), 'Royal blue wrap dress');

assert.equal(
  wardrobeItemDisplayName('royal blue', 'wrap-dress'),
  'royal blue Wrap-dress',
  'the existing item-name value remains unchanged for persistence',
);

const displaySources: Record<string, RegExp> = {
  'app/add-item.tsx': /colourLabel\(/,
  'app/bulk-review.tsx': /colourLabel\(/,
  'app/choose-30.tsx': /colourLabel\(/,
  'app/diagnostics.tsx': /colourLabel\(/,
  'app/item-detail.tsx': /wardrobeItemNameLabel\(/,
  'app/multi-item-review.tsx': /colourLabelInSentence\(/,
  'app/personal-intelligence.tsx': /wardrobeItemNameLabel\(/,
  'app/wear-log.tsx': /wardrobeItemAccessibilityLabel\(/,
  'app/(tabs)/index.tsx': /wardrobeItemAccessibilityLabel\(/,
  'app/(tabs)/outfits.tsx': /wardrobeItemNameInSentence\(/,
  'app/(tabs)/wardrobe.tsx': /fabricLabel\(/,
  'components/AddedLooksSheet.tsx': /sentenceCaseFirst\(/,
  'components/BulkItemEditPanel.tsx': /wardrobeItemAccessibilityLabel\(/,
  'components/CheckMyLookSheet.tsx': /wardrobeItemNameInSentence\(/,
  'components/OutfitBoard.tsx': /wardrobeItemNameLabel\(/,
  'components/PrintColourChips.tsx': /colourLabel\(/,
  'components/TravelPlannerView.tsx': /wardrobeItemNameLabel\(/,
  'components/WardrobePickerFields.tsx': /colourLabel\(/,
  'constants/fabricOptions.ts': /return fabricLabel\(value\)/,
  'constants/wardrobeDiagnostics.ts': /wardrobeItemNameLabel\(/,
};
for (const [file, usage] of Object.entries(displaySources)) {
  const source = readFileSync(file, 'utf8');
  assert.match(source, /displayLabels/, `${file} imports the shared label rule`);
  assert.match(source, usage, `${file} uses the shared label rule`);
}

const pickerFields = readFileSync('components/WardrobePickerFields.tsx', 'utf8');
assert.doesNotMatch(pickerFields, /\btitleCase\b/);
assert.match(pickerFields, /colourLabel\(colour\)/);
assert.match(pickerFields, /fieldValueLabel\(value\)/);
assert.match(readFileSync('constants/fabricOptions.ts', 'utf8'), /return fabricLabel\(value\)/);

console.log('Display labels: all 32 colours, 34 fabrics, display call sites and unchanged persisted names passed.');
