import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WardrobeItem } from '../constants/types';
import {
  COLOUR_SWATCHES, PICKER_COLOURS, UNKNOWN_COLOUR_SWATCH, colourSwatch,
} from '../shared/garmentVocabulary';
import { inferWeight } from '../shared/garmentInference';
import { mapDbRowToWardrobeItem } from '../lib/wardrobeMapper';
import {
  mergeWardrobeCorrection, saveWardrobeCorrection, serializeRecommendationSemantics,
  toWardrobeCorrectionError, validateWardrobeItemFields,
} from '../lib/wardrobeSemantics';
import { exportJudgeItem } from '../server/checkLookJudgeInput';

const baseItem = (): WardrobeItem => ({
  id: 'r55b-test-item',
  photoUri: 'owner/r55b-test-item.jpg',
  category: 'top',
  subType: 'shirt',
  colorFamily: 'black',
  occasionTags: ['casual'],
  seasonTags: ['all-season'],
  createdAt: '2026-01-01T00:00:00.000Z',
  fabric: 'cotton',
  pattern: 'floral',
  patternScale: 'medium',
  fit: 'regular',
  neckline: 'crew',
  sleeveLength: 'short',
  weight: 'mid',
  warmthBand: 'mild',
  formalityLevel: 4,
  rise: 'mid',
  accentColor: 'red',
  metalTone: 'gold',
});

function toDatabaseRow(item: WardrobeItem) {
  return {
    id: item.id,
    created_at: item.createdAt,
    image_url: `${item.id}.jpg`,
    cleaned_image_url: null,
    garment_type: item.category,
    sub_type: item.subType,
    color_family: item.colorFamily,
    description: item.description ?? null,
    occasion: item.occasionTags,
    fabric: item.fabric ?? null,
    fit: item.fit ?? null,
    pattern: item.pattern ?? null,
    pattern_scale: item.patternScale ?? null,
    recommendation_semantics: serializeRecommendationSemantics(item),
  };
}

const roundTripCases: Array<{
  field: string;
  updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>;
  exportedText?: string;
}> = [
  { field: 'category', updates: { category: 'shoes', subType: 'flats' } },
  { field: 'subType', updates: { subType: 'blouse' }, exportedText: 'Name: blouse' },
  { field: 'colorFamily', updates: { colorFamily: 'royal blue' }, exportedText: 'Colour: royal blue' },
  { field: 'fabric', updates: { fabric: 'viscose' }, exportedText: 'Fabric: Viscose' },
  { field: 'pattern', updates: { pattern: 'stripe' }, exportedText: 'Notes: stripe' },
  { field: 'patternScale', updates: { patternScale: 'large' } },
  {
    field: 'printColors',
    updates: { printColors: ['ivory'], confirmedFields: ['printColors'] },
    exportedText: 'Print colours: ivory',
  },
  { field: 'fit', updates: { fit: 'loose' }, exportedText: 'fit loose' },
  { field: 'neckline', updates: { neckline: 'v-neck' }, exportedText: 'neckline v-neck' },
  { field: 'sleeveLength', updates: { sleeveLength: 'long' }, exportedText: 'sleeves long' },
];

test('all canonical colours have explicit, non-fallback swatches', () => {
  assert.equal(Object.keys(COLOUR_SWATCHES).length, PICKER_COLOURS.length);
  for (const colour of PICKER_COLOURS) {
    assert.ok(COLOUR_SWATCHES[colour], `${colour} is missing its swatch`);
    assert.notEqual(colourSwatch(colour), UNKNOWN_COLOUR_SWATCH, `${colour} resolved to fallback grey`);
  }
});

test('swatch-bearing screens use the shared wardrobe swatch resolver', () => {
  for (const sourceFile of [
    'app/(tabs)/wardrobe.tsx',
    'app/add-item.tsx',
    'components/WardrobePickerFields.tsx',
    'components/OutfitBoard.tsx',
    'constants/wardrobeDiagnostics.ts',
  ]) {
    assert.match(readFileSync(join(process.cwd(), sourceFile), 'utf8'), /colourSwatch/);
  }
});

test('the context update method uses the shared correction barrier for both stores', () => {
  const source = readFileSync(join(process.cwd(), 'contexts/AppContext.tsx'), 'utf8');
  assert.match(source, /const updateWardrobeItem = useCallback/);
  assert.match(source, /saveWardrobeCorrection\(item, updates/);
  assert.match(source, /updateWardrobeItemSemantics\(userId, merged\)/);
  assert.match(source, /AsyncStorage\.setItem\(STORAGE_KEYS\.wardrobe, JSON\.stringify\(next\)\)/);
});

test('classifier and saved-edit paths share the same fabric weight inference', () => {
  for (const fabric of ['wool', 'satin', 'cotton', undefined] as const) {
    assert.equal(mergeWardrobeCorrection(baseItem(), { fabric }).weight, inferWeight(fabric));
  }
});

test('saved edits refresh only unconfirmed derived weight and warmth', async () => {
  const wool = await saveWardrobeCorrection(baseItem(), { fabric: 'wool' }, async () => {});
  assert.equal(wool.weight, 'heavy');

  const satin = await saveWardrobeCorrection(baseItem(), { fabric: 'satin' }, async () => {});
  assert.equal(satin.weight, 'light');

  const cleared = await saveWardrobeCorrection(baseItem(), { fabric: undefined }, async () => {});
  assert.equal(cleared.weight, undefined);

  const confirmed = baseItem();
  confirmed.confirmedFields = ['weight', 'warmthBand'];
  const retained = await saveWardrobeCorrection(confirmed, { fabric: 'wool', subType: 'blouse' }, async () => {});
  assert.equal(retained.weight, 'mid');
  assert.equal(retained.warmthBand, 'mild');

  const outerwear = { ...baseItem(), category: 'outerwear' as const, subType: 'coat', warmthBand: 'cold' as const };
  assert.equal((await saveWardrobeCorrection(outerwear, { subType: 'blazer' }, async () => {})).warmthBand, undefined);

  const changedCategory = await saveWardrobeCorrection(baseItem(), {
    category: 'dress', subType: 'midi-dress',
  }, async () => {});
  assert.equal(changedCategory.warmthBand, undefined);
  assert.equal(changedCategory.weight, 'mid');
});

test('derived-value edits preserve formality, rise, accent colour and metal tone', () => {
  const original = baseItem();
  const corrected = mergeWardrobeCorrection(original, { fabric: 'wool', subType: 'blouse' });
  for (const field of ['formalityLevel', 'rise', 'accentColor', 'metalTone'] as const) {
    assert.equal(corrected[field], original[field], `${field} changed during a derived-value refresh`);
  }
});

test('single add and bulk review payloads use the shared validator for every judge-read field', () => {
  for (const { field, updates } of roundTripCases) {
    const singleAddItem = { ...baseItem(), ...updates };
    const bulkReviewItem = { ...singleAddItem, id: `bulk-${field}` };
    assert.doesNotThrow(() => validateWardrobeItemFields(singleAddItem), `single add rejected ${field}`);
    assert.doesNotThrow(() => validateWardrobeItemFields(bulkReviewItem), `bulk review rejected ${field}`);
  }
});

test('saved-edit changes round-trip through guest JSON and database-row mapping', async () => {
  for (const { field, updates, exportedText } of roundTripCases) {
    for (const storage of ['guest', 'signed-in'] as const) {
      let guestValue = '';
      let databaseValue: ReturnType<typeof toDatabaseRow> | undefined;
      const original = baseItem();
      const saved = await saveWardrobeCorrection(original, updates, async corrected => {
        if (storage === 'guest') {
          guestValue = JSON.stringify([corrected]);
        } else {
          databaseValue = toDatabaseRow(corrected);
        }
      });
      const persisted = storage === 'guest'
        ? JSON.parse(guestValue)[0] as WardrobeItem
        : mapDbRowToWardrobeItem(databaseValue);
      const mapped = mapDbRowToWardrobeItem(toDatabaseRow(persisted));
      const expected = (saved as unknown as Record<string, unknown>)[field];
      assert.deepEqual((mapped as unknown as Record<string, unknown>)[field], expected, `${storage}: ${field}`);
      if (exportedText) {
        assert.ok(exportJudgeItem(mapped, undefined, true).includes(exportedText), `${storage}: ${field} absent from judge item line`);
      } else {
        assert.equal((mapped as unknown as Record<string, unknown>)[field], expected, `${field} is stored but not exported`);
      }
    }
  }
});

test('saved-correction errors expose typed kinds and validation fields', async () => {
  await assert.rejects(
    saveWardrobeCorrection(baseItem(), { fit: 'invalid' as never }, async () => {}),
    error => {
      const typed = toWardrobeCorrectionError(error);
      assert.equal(typed.kind, 'validation');
      assert.equal(typed.field, 'fit');
      return true;
    },
  );
  assert.equal(toWardrobeCorrectionError(Object.assign(new Error('No owned wardrobe item was updated'), { code: 'ROW_NOT_UPDATED' })).kind, 'not-found-or-not-owner');
  assert.equal(toWardrobeCorrectionError(new Error('Network request failed')).kind, 'offline-or-network');
  assert.equal(toWardrobeCorrectionError(new Error('unexpected')).kind, 'unknown');
});
