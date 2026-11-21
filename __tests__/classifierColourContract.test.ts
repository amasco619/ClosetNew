import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MULTI_ITEM_PROMPT, validateMultiItemResult } from '../server/classify-multi-item';
import {
  GEMINI_PROMPT, SERVER_FAMILY_CENTROID_HSL, VALID_COLOR_FAMILIES,
  isClassificationResponse, processGeminiResult,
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
