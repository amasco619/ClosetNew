import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { GarmentGroup, WardrobeItem } from '../constants/types';
import { COLOR_FAMILY_OPTIONS } from '../constants/colorFamilyOptions';
import { mergeWardrobeCorrection, serializeRecommendationSemantics } from '../lib/wardrobeSemantics';
import {
  CHECK_LOOK_PRINT_COLOURS_ENABLED, exportJudgeItem, exportJudgeText, judgeGuard, judgeRequestSchema,
} from '../server/checkLookJudgeInput';
import { buildJudgeBody, MISSING_FACTS, missingFactsFromGuard, parseJudgeResponse } from '../server/checkLookJudge';

const topId = '11111111-1111-4111-8111-111111111111';
const bottomId = '22222222-2222-4222-8222-222222222222';
const dressId = '33333333-3333-4333-8333-333333333333';
const base = (id: string, category: WardrobeItem['category'], subType: string): WardrobeItem => ({
  id, category, subType, colorFamily: 'blue', photoUri: '', createdAt: '',
  occasionTags: [], seasonTags: [],
});
const top = { ...base(topId, 'top', 'blouse'), pattern: 'wax-print' as const };
const bottom = { ...base(bottomId, 'bottom', 'midi-skirt'), pattern: 'floral' as const };
const work = judgeRequestSchema.parse({
  selection: { itemIds: [topId, bottomId], occasion: 'work' },
  brief: { context: 'work' },
});
const casual = judgeRequestSchema.parse({
  selection: { itemIds: [topId, bottomId], occasion: 'casual' },
  brief: { context: 'casual' },
});

assert.equal(COLOR_FAMILY_OPTIONS.length, 26);
assert.deepEqual(COLOR_FAMILY_OPTIONS, [
  'black', 'white', 'grey', 'cream', 'beige', 'camel', 'brown', 'khaki',
  'mustard', 'gold', 'silver', 'red', 'maroon', 'burgundy', 'coral', 'orange', 'yellow',
  'olive', 'green', 'mint', 'teal', 'blue', 'navy', 'lavender', 'purple', 'pink',
]);
assert.equal(CHECK_LOOK_PRINT_COLOURS_ENABLED, false, 'the feature switch defaults off in the test environment');
assert.deepEqual(MISSING_FACTS.at(-1), 'print_colours');
assert.equal(judgeRequestSchema.safeParse({ ...work, printColors: ['red'] }).success, false,
  'print colours remain server-side item semantics, not a new request field');

const notConfirmed = { ...top, printColors: ['teal', 'gold'] };
assert.ok(!exportJudgeItem(notConfirmed, undefined, false).includes('Print colours:'));
assert.ok(!exportJudgeItem(notConfirmed, undefined, true).includes('Print colours:'),
  'unconfirmed classifier or local values never reach judge text');
const confirmed = { ...notConfirmed, confirmedFields: ['printColors'] };
assert.ok(exportJudgeItem(confirmed, undefined, true).includes('Print colours: teal, gold'));
assert.ok(!exportJudgeItem({ ...confirmed, pattern: 'solid' }, undefined, true).includes('Print colours:'));
assert.ok(exportJudgeItem({ ...confirmed, printColors: [] }, undefined, true).includes('Print colours: not sure'));

const offGuard = judgeGuard(work, [top, bottom], [], {}, false);
assert.deepEqual(offGuard.missing, [], 'switch off preserves the existing guard result');
const offText = exportJudgeText(work, [top, bottom], [], {}, offGuard, false);
assert.ok(!offText.includes('print_colours'));
assert.ok(!offText.includes('Print colours:'));

const bothPrinted = judgeGuard(casual, [top, bottom], [], {}, true);
assert.deepEqual(bothPrinted.missing, ['print colours for the selected print']);
assert.deepEqual(missingFactsFromGuard(bothPrinted.missing), ['print_colours']);
const body = buildJudgeBody('synthetic', true, missingFactsFromGuard(bothPrinted.missing));
assert.deepEqual(body.generationConfig.responseSchema.properties.missing_fact.enum, ['print_colours']);
assert.ok(body.generationConfig.responseSchema.properties.verdict.enum.includes('Ask'));
assert.equal(parseJudgeResponse(JSON.stringify({
  verdict: 'Ask', reason: 'Which colours can you see?', missing_fact: 'print_colours',
}), true, false, ['print_colours'])?.missing_fact, 'print_colours');
assert.equal(parseJudgeResponse(JSON.stringify({
  verdict: 'Ask', reason: 'Which colours can you see?', missing_fact: 'print_colours',
}), true, false, ['hem_position']), null);

const plainRedBottom = { ...base(bottomId, 'bottom', 'midi-skirt'), colorFamily: 'red', pattern: 'solid' as const };
assert.deepEqual(judgeGuard(work, [top, plainRedBottom], [], {}, true).missing,
  ['print colours for the selected print'], 'strict context plus a solid non-neutral base piece asks');
const plainNeutralBottom = { ...plainRedBottom, colorFamily: 'navy' };
assert.deepEqual(judgeGuard(work, [top, plainNeutralBottom], [], {}, true).missing, [],
  'neutral solid garments do not trigger the strict contrast condition');
assert.deepEqual(judgeGuard(casual, [top, plainRedBottom], [], {}, true).missing, [],
  'non-neutral solids alone do not trigger outside strict occasions');

const shoes = { ...base(bottomId, 'shoes', 'heels'), colorFamily: 'red', pattern: 'solid' as const };
assert.deepEqual(judgeGuard(work, [top, shoes], [], {}, true).missing, [],
  'shoes do not count as the second garment');
const bag = { ...base(bottomId, 'bag', 'tote'), colorFamily: 'red', pattern: 'solid' as const };
assert.deepEqual(judgeGuard(work, [top, bag], [], {}, true).missing, [],
  'bags do not count as the second garment');
const earrings = { ...base(bottomId, 'jewelry', 'earrings'), colorFamily: 'red', pattern: 'solid' as const };
assert.deepEqual(judgeGuard(work, [top, earrings], [], {}, true).missing, [],
  'jewellery other than gele does not count as the second garment');
const outerwear = { ...base(bottomId, 'outerwear', 'blazer'), colorFamily: 'red', pattern: 'solid' as const };
assert.deepEqual(judgeGuard(work, [top, outerwear], [], {}, true).missing, [],
  'outerwear does not count as the second garment');
const gele = { ...base(bottomId, 'jewelry', 'gele'), colorFamily: 'red', pattern: 'solid' as const };
assert.deepEqual(judgeGuard(work, [top, gele], [], {}, true).missing,
  ['print colours for the selected print'], 'a solid, non-neutral gele counts for strict occasions');

const answered = { ...top, printColors: [], confirmedFields: ['printColors'] };
const answeredBottom = { ...bottom, printColors: [], confirmedFields: ['printColors'] };
assert.deepEqual(judgeGuard(casual, [answered, answeredBottom], [], {}, true).missing, [],
  'a confirmed Not sure answer does not ask again');
const groupId = '44444444-4444-4444-8444-444444444444';
const group: GarmentGroup = {
  id: groupId, userId: 'owner', relationshipType: 'coordinated_set',
  confirmationStatus: 'user_confirmed', sharedAttributes: {}, createdAt: '', updatedAt: '',
  members: [topId, bottomId].map(garmentId => ({ userId: 'owner', groupId, garmentId, createdAt: '' })),
};
assert.deepEqual(judgeGuard(casual, [top, bottom], [group], {}, true).missing, [],
  'an unconfirmed print inside a confirmed co-ord does not trigger the two-print condition');

const printPair = [
  { ...top, printColors: ['purple'], confirmedFields: ['printColors'] },
  { ...bottom, printColors: [], confirmedFields: ['printColors'] },
];
const pairRequest = judgeRequestSchema.parse({
  selection: { itemIds: [topId, bottomId], occasion: 'casual' },
  brief: { context: 'casual' },
});
const pairGuard = judgeGuard(pairRequest, printPair, [group], {}, true);
const pairText = exportJudgeText(pairRequest, printPair, [group], {}, pairGuard, true);
assert.match(pairText, /top blouse \(.*Print colours: purple\)/);
assert.match(pairText, /bottom midi-skirt \(.*Print colours: not sure\)/);

assert.deepEqual(serializeRecommendationSemantics({
  printColors: ['teal', 'gold'], confirmedFields: ['printColors'],
}).printColors, ['teal', 'gold']);
assert.throws(() => serializeRecommendationSemantics({ printColors: ['teal', 'teal'] }));
assert.throws(() => serializeRecommendationSemantics({ printColors: ['teal', 'gold', 'red', 'blue'] }));
assert.throws(() => serializeRecommendationSemantics({ printColors: ['not-a-picker-colour'] }));
const userCorrection = mergeWardrobeCorrection(top, { printColors: ['purple'] });
assert.deepEqual(userCorrection.printColors, ['purple']);
assert.ok(userCorrection.confirmedFields?.includes('printColors'));

const client = readFileSync('components/CheckMyLookSheet.tsx', 'utf8');
const single = readFileSync('app/add-item.tsx', 'utf8');
const edit = readFileSync('app/item-detail.tsx', 'utf8');
const bulk = readFileSync('components/BulkItemEditPanel.tsx', 'utf8');
const route = readFileSync('server/checkLookJudgeRoute.ts', 'utf8');
assert.match(route, /print_colours: "Which colours can you see in the print\?"/);
assert.match(client, /onSavePrintColours\(item\.id, printColourAnswers\[item\.id\]\.values\)/);
assert.match(single, /pattern && pattern !== 'solid'/);
assert.match(single, /printColorsConfirmed/);
assert.match(single, /testID="add-item-print-colours"/);
assert.match(single, /onNotSure={markPrintColorsNotSure}/);
assert.match(edit, /item\.pattern && item\.pattern !== 'solid'/);
assert.match(edit, /<PrintColourChips/);
assert.match(bulk, /cl\.pattern && cl\.pattern !== 'solid'/);
assert.match(bulk, /bulk-print-colours-/);
assert.match(bulk, /confirmedFields: \[\.\.\.new Set\(\[\.\.\.\(cl\.confirmedFields \?\? \[\]\), 'printColors'\]\)\]/);

console.log('Print-colour semantics, switch, guard, exporter, Ask schema and save wiring passed');
