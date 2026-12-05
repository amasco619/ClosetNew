import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLASSIFIER_SUBTYPES_BY_CATEGORY, CURRENT_MANUAL_COLOUR_OPTIONS, CURRENT_MANUAL_FABRIC_OPTIONS,
  FABRIC_OPTIONS, PICKER_COLOURS, PICKER_SUBTYPES_BY_CATEGORY, R55_PENDING_COLOURS,
} from '../shared/garmentVocabulary';
import { COLOR_FAMILY_SWATCHES } from '../constants/colorFamilyOptions';
import { manualSubtypeOptions } from '../constants/manualSubtypeOptions';
import { isFabricOption } from '../constants/fabricOptions';
import {
  isClassificationResponse, processGeminiResult, resolveClassifierColor, SERVER_FAMILY_CENTROID_HSL,
} from '../server/classify-garment';
import { validateMultiItemResult } from '../server/classify-multi-item';
import { exportJudgeItem, type JudgeRequest } from '../server/checkLookJudgeInput';
import { printColoursCantJudgeConditions } from '../server/checkLookPrintColoursCantJudge';
import { recommendationSemanticsSchema, serializeRecommendationSemantics } from '../lib/wardrobeSemantics';
import type { WardrobeItem } from '../constants/types';

const item = (overrides: Partial<WardrobeItem>) => ({
  id: 'one', category: 'top', subType: 'blouse', colorFamily: 'black',
  occasionTags: ['work'], seasonTags: ['all-season'], ...overrides,
}) as WardrobeItem;
function hslRgb({ h, s, l }: { h: number; s: number; l: number }): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  const channels = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return channels.map(value => Math.round((value + m) * 255)) as [number, number, number];
}
for (const colour of R55_PENDING_COLOURS) {
  assert.ok((PICKER_COLOURS as readonly string[]).includes(colour));
  assert.equal(resolveClassifierColor(colour).colorFamily, colour);
  assert.equal(resolveClassifierColor(colour.toUpperCase()).colorFamily, colour);
  const rgbResolution = resolveClassifierColor('unlisted', hslRgb(SERVER_FAMILY_CENTROID_HSL[colour]));
  assert.equal(rgbResolution.colorFamily, colour, `${colour} has its own RGB recovery centroid`);
  assert.equal(rgbResolution.method, 'rgb');
  assert.ok(COLOR_FAMILY_SWATCHES[colour]);
  assert.ok(CURRENT_MANUAL_COLOUR_OPTIONS.includes(colour));
  assert.ok(exportJudgeItem(item({ colorFamily: colour })).includes(`Colour: ${colour};`));
  assert.equal(recommendationSemanticsSchema.safeParse({ printColors: [colour] }).success, true);
  const original = item({ colorFamily: colour, accentColor: colour, printColors: [colour] });
  const local = JSON.parse(JSON.stringify(original));
  assert.equal(local.colorFamily, colour);
  assert.deepEqual(serializeRecommendationSemantics(local).printColors, [colour]);
  const printed = item({ pattern: 'print', printColors: [], confirmedFields: ['printColors'] });
  const plain = item({ id: 'two', category: 'bottom', subType: 'trousers', pattern: 'solid', colorFamily: colour });
  const request = { selection: { itemIds: ['one', 'two'], occasion: 'work' }, brief: { context: 'work' } } as JudgeRequest;
  assert.deepEqual(printColoursCantJudgeConditions(request, [printed, plain], []),
    ['ivory', 'stone', 'tan'].includes(colour) ? [] : ['strict_print_with_non_neutral_plain_piece']);
}
for (const [alias, colour] of Object.entries({
  'ivory white': 'ivory', 'stone grey': 'stone', 'tan brown': 'tan',
  'wine red': 'wine', 'emerald green': 'emerald', royalblue: 'royal blue',
  sage: 'green', taupe: 'beige', cobalt: 'blue',
})) assert.equal(resolveClassifierColor(alias).colorFamily, colour);
for (const subtype of ['cardigan', 'hoodie', 'sports-hoodie']) {
  assert.equal(isClassificationResponse({ category: 'top', subType: subtype }), false);
  assert.equal(isClassificationResponse({ category: 'outerwear', subType: subtype }), true);
  assert.ok((PICKER_SUBTYPES_BY_CATEGORY.outerwear as readonly string[]).includes(subtype));
}
assert.equal(isClassificationResponse({ category: 'outerwear', subType: 'peacoat' }), true);
const peacoat = processGeminiResult({ category: 'outerwear', subType: 'peacoat', colorFamily: 'tan' });
assert.ok(!('refused' in peacoat));
assert.equal(peacoat.subType, 'pea-coat');
assert.ok(exportJudgeItem(item({ category: 'outerwear', subType: 'peacoat' })).includes('Name: peacoat;'),
  'legacy judge spelling must remain accepted');
for (const [category, subtype] of [
  ['dress', 'abaya'], ['jewelry', 'ichafu'], ['shoes', 'kitten-heels'], ['shoes', 'slingbacks'],
  ['dress', 'sheath-dress'], ['top', 'fitted-top'], ['top', 'graphic-tee'],
]) {
  assert.equal(isClassificationResponse({ category, subType: subtype }), true);
  assert.ok((PICKER_SUBTYPES_BY_CATEGORY as Record<string, readonly string[]>)[category].includes(subtype));
  assert.ok(exportJudgeItem(item({ category, subType: subtype } as Partial<WardrobeItem>)).includes(`Name: ${subtype};`));
}
assert.ok(!(CLASSIFIER_SUBTYPES_BY_CATEGORY.top as readonly string[]).includes('polo'));
for (const subtype of ['gyale', 'kallabi', 'mayafi', 'hijab']) {
  assert.ok(manualSubtypeOptions('jewelry', PICKER_SUBTYPES_BY_CATEGORY.jewelry).includes(subtype));
}
const bulkPanel = readFileSync('components/BulkItemEditPanel.tsx', 'utf8');
assert.match(bulkPanel, /manualSubtypeOptions\(cl\.category/);
assert.match(readFileSync('app/add-item.tsx', 'utf8'), /PICKER_COLOURS as readonly string\[\]/);
assert.equal(CURRENT_MANUAL_FABRIC_OPTIONS.length, 34);
assert.equal(CURRENT_MANUAL_COLOUR_OPTIONS.length, 32);
assert.deepEqual(CURRENT_MANUAL_FABRIC_OPTIONS, FABRIC_OPTIONS);
assert.deepEqual(CURRENT_MANUAL_COLOUR_OPTIONS, PICKER_COLOURS);
for (const fabric of ['viscose', 'canvas']) {
  assert.ok(isFabricOption(fabric));
  assert.ok((FABRIC_OPTIONS as readonly string[]).includes(fabric));
  for (const [category, subtype] of [['shoes', 'sneakers'], ['bag', 'tote']]) {
    const classification = { category, subType: subtype, colorFamily: 'stone', fabric, modelConfidence: 0.9 };
    const result = processGeminiResult(classification);
    assert.ok(!('refused' in result));
    assert.equal(result.fabric, fabric);
    assert.ok(exportJudgeItem(item({ ...result } as Partial<WardrobeItem>)).includes(
      `Fabric: ${fabric === 'viscose' ? 'Viscose' : 'Canvas'};`));
    const multi = validateMultiItemResult({
      items: [0, 1].map(n => ({
        detectionId: `d${n}`, region: { x: n / 2, y: 0, width: 0.4, height: 1 }, classification,
      })),
      relationship: { type: 'multi_item', confidence: 0.9, memberDetectionIds: ['d0', 'd1'] },
    });
    assert.ok(multi);
    assert.equal(multi.items[0].classification.fabric, fabric);
  }
}
console.log('R-54 vocabulary: colours, RGB recovery, print-neutral policy, subtypes and fabric data paths passed.');
