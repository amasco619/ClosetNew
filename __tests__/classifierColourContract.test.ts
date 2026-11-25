import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MULTI_ITEM_PROMPT, validateMultiItemResult } from '../server/classify-multi-item';
import {
  CLASSIFIER_COLOR_RGB_MAX_DELTA_E, CLASSIFIER_COLOR_SYNONYMS,
  GEMINI_PROMPT, SERVER_FAMILY_CENTROID_HSL, VALID_COLOR_FAMILIES,
  getClassifierColorResolutionCounts, isClassificationResponse, processGeminiResult,
  recordClassifierColorResolution, resolveClassifierColor,
} from '../server/classify-garment';
import { FAMILY_CENTROID_HSL } from '../constants/colorPerceptual';

const expected = [
  'black', 'white', 'grey', 'cream', 'beige', 'camel', 'brown', 'khaki',
  'mustard', 'gold', 'silver', 'red', 'maroon', 'burgundy', 'coral', 'orange', 'yellow',
  'olive', 'green', 'mint', 'teal', 'blue', 'navy', 'lavender', 'purple', 'pink',
];
assert.equal(expected.length, 26);
assert.equal(new Set(expected).size, 26);
assert.deepEqual([...VALID_COLOR_FAMILIES].sort(), [...expected].sort());

function arrayValues(source: string, declaration: RegExp): string[] {
  const match = source.match(declaration);
  assert.ok(match, `source contains ${declaration}`);
  return [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map(value => value[1]);
}

const app = readFileSync('contexts/AppContext.tsx', 'utf8');
const pickerSource = readFileSync('constants/colorFamilyOptions.ts', 'utf8');
const picker = arrayValues(pickerSource, /COLOR_FAMILY_OPTIONS = \[([\s\S]*?)\n\] as const/);
assert.deepEqual([...picker].sort(), [...expected].sort(), 'picker and classifier accept the same 26 colours');
assert.match(app, /const colorFamilies: string\[\] = \[\.\.\.COLOR_FAMILY_OPTIONS\]/,
  'AppContext exposes the shared 26-colour picker list');

const judgeSource = readFileSync('server/checkLookJudgeInput.ts', 'utf8');
const judgeColours = arrayValues(judgeSource, /const colours = \[([\s\S]*?)\] as const/);
for (const colour of expected) {
  assert.ok(judgeColours.includes(colour), `judge exporter accepts ${colour}`);
  assert.ok(GEMINI_PROMPT.includes(`"${colour}"`), `single-item prompt includes ${colour}`);
  assert.ok(MULTI_ITEM_PROMPT.includes(`"${colour}"`), `multi-item prompt includes ${colour}`);
}
for (const colour of ['purple', 'teal', 'mint', 'mustard', 'gold', 'silver', 'khaki', 'maroon']) {
  assert.deepEqual(
    SERVER_FAMILY_CENTROID_HSL[colour],
    FAMILY_CENTROID_HSL[colour],
    `${colour} classifier HSL validation uses the shared centroid`,
  );
  const response = {
    category: 'top', subType: 'blouse', colorFamily: colour, accentColor: colour,
  };
  assert.ok(isClassificationResponse(response), `single-item response validator accepts ${colour}`);
  const processed = processGeminiResult(response as never);
  assert.ok(!('refused' in processed), `${colour} classification is processed`);
  if (!('refused' in processed)) {
    assert.equal(processed.colorFamily, colour);
    assert.equal(processed.accentColor, colour, `${colour} accent survives processing`);
  }
  const multi = validateMultiItemResult({
    items: ['first', 'second'].map((detectionId, index) => ({
      detectionId,
      region: { x: index * 0.5, y: 0, width: 0.4, height: 0.8 },
      classification: {
        category: 'top', subType: 'blouse', colorFamily: colour, accentColor: colour,
        modelConfidence: 0.9,
      },
    })),
    relationship: {
      type: 'multi_item', confidence: 0.9, memberDetectionIds: ['first', 'second'],
      sharedAttributes: { colorFamily: colour },
    },
  });
  assert.ok(multi, `multi-item validator accepts shared ${colour}`);
  assert.equal(multi?.items[0].classification.colorFamily, colour);
  assert.equal(multi?.items[1].classification.accentColor, colour);
}

for (const [word, expectedColour] of Object.entries(CLASSIFIER_COLOR_SYNONYMS)) {
  const resolved = resolveClassifierColor(word);
  assert.deepEqual(resolved, { originalWord: word, colorFamily: expectedColour, method: 'synonym' },
    `${word} resolves through the fixed synonym table`);
  assert.ok(VALID_COLOR_FAMILIES.has(expectedColour), `${word} maps to a picker value`);
}

const r43 = resolveClassifierColor('sage', [112, 138, 120]);
assert.deepEqual(r43, { originalWord: 'sage', colorFamily: 'green', method: 'synonym' },
  'the exact R-43 sage response uses the fixed alias before RGB');
const rgbFallback = resolveClassifierColor('off-palette sample', [38, 124, 217]);
assert.equal(rgbFallback.method, 'rgb');
assert.equal(rgbFallback.colorFamily, 'blue');
const unresolvedWithoutRgb = resolveClassifierColor('unlisted colour');
assert.deepEqual(unresolvedWithoutRgb, { originalWord: 'unlisted colour', colorFamily: null, method: 'unset' });
const unresolvedFarRgb = resolveClassifierColor('unlisted colour', [255, 0, 255]);
assert.equal(unresolvedFarRgb.method, 'unset');
assert.equal(unresolvedFarRgb.colorFamily, null);
assert.equal(CLASSIFIER_COLOR_RGB_MAX_DELTA_E, 25);

const base = { category: 'bottom', subType: 'trousers', colorFamily: 'sage', dominantRgb: [112, 138, 120] };
assert.equal(isClassificationResponse(base), true, 'a non-picker colour alone does not reject a classification');
const recovered = processGeminiResult(base as never);
assert.ok(!('refused' in recovered));
if (!('refused' in recovered)) {
  assert.equal(recovered.colorFamily, 'green');
  assert.equal(recovered.colorResolution?.method, 'synonym');
}
assert.equal(isClassificationResponse({ ...base, category: 'not-a-category' }), false,
  'category validation remains strict');
assert.equal(isClassificationResponse({ ...base, subType: 'invented-type' }), false,
  'subtype validation remains strict');

const countsBefore = getClassifierColorResolutionCounts();
const savedInfo = console.info;
const emitted: string[] = [];
console.info = (...args: unknown[]) => { emitted.push(args.join(' ')); };
try {
  recordClassifierColorResolution({ originalWord: 'sage', colorFamily: 'green', method: 'synonym' });
} finally {
  console.info = savedInfo;
}
const countLine = emitted.map(line => {
  try { return JSON.parse(line); } catch { return null; }
}).find(value => value?.event === 'classifier_colour_resolution');
assert.equal(countLine?.originalWord, 'sage');
assert.equal(countLine?.resolvedColour, 'green');
assert.equal(countLine?.method, 'synonym');
assert.equal(typeof countLine?.count, 'number');
assert.equal('image' in (countLine ?? {}), false);
assert.equal('account' in (countLine ?? {}), false);
assert.equal(getClassifierColorResolutionCounts().total, countsBefore.total + 1);

const multiWithOffPaletteColor = validateMultiItemResult({
  items: ['first', 'second'].map((detectionId, index) => ({
    detectionId, region: { x: index * 0.5, y: 0, width: 0.4, height: 0.8 },
    classification: {
      category: 'bottom', subType: 'trousers', colorFamily: 'sage',
      dominantRgb: [112, 138, 120], modelConfidence: 0.9,
    },
  })),
  relationship: { type: 'multi_item', confidence: 0.9, memberDetectionIds: ['first', 'second'] },
});
assert.ok(multiWithOffPaletteColor, 'multi-item validation keeps valid garments with an off-palette colour');
assert.equal(multiWithOffPaletteColor?.items[0].classification.colorFamily, 'green');
const multiWithUnsetColor = validateMultiItemResult({
  items: ['first', 'second'].map((detectionId, index) => ({
    detectionId, region: { x: index * 0.5, y: 0, width: 0.4, height: 0.8 },
    classification: {
      category: 'bottom', subType: 'trousers', colorFamily: 'unknown custom colour', modelConfidence: 0.9,
    },
  })),
  relationship: { type: 'multi_item', confidence: 0.9, memberDetectionIds: ['first', 'second'] },
});
assert.ok(multiWithUnsetColor, 'multi-item validation accepts a classification whose colour must be chosen');
assert.equal(multiWithUnsetColor?.items[0].classification.colorFamily, null);

const addSource = readFileSync('app/add-item.tsx', 'utf8');
const bulkSource = readFileSync('app/bulk-review.tsx', 'utf8');
const multiSource = readFileSync('app/multi-item-review.tsx', 'utf8');
assert.match(addSource, /Suggestions are a starting point\. Your selections are the authority\./);
assert.match(addSource, /colorFamily:\s*data\.colorFamily\s*\|\|\s*''/);
assert.match(bulkSource, /Colour to review/);
assert.match(bulkSource, /Choose a colour for \$\{missingColourCount\}/);
assert.doesNotMatch(bulkSource, /colorFamily:\s*c\.colorFamily\s*\|\|\s*'black'/,
  'bulk upload never invents black when colour is unset');
assert.match(bulkSource, /confirmedFields: c\.confirmedFields\?\.includes\('printColors'\) \? \['printColors'\] : \[\]/,
  'a classifier colour remains a suggestion, not an automatically confirmed field');
assert.match(multiSource, /Suggested colour:/);
assert.match(multiSource, /Choose a colour for each selected piece before saving/);

for (const distinction of [
  'purple is deeper than lavender',
  'teal is distinct from blue and green',
  'mint is pale green',
  'mustard is earthy yellow',
  'gold and silver have a metallic sheen',
  'khaki is distinct from beige and olive',
  'maroon is darker and browner than burgundy',
]) {
  assert.ok(GEMINI_PROMPT.includes(distinction), `single-item prompt distinguishes ${distinction}`);
  assert.ok(MULTI_ITEM_PROMPT.includes(distinction), `multi-item prompt distinguishes ${distinction}`);
}
