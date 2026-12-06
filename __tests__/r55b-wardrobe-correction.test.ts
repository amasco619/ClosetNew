import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WardrobeItem } from '../constants/types';
import {
  COLOUR_SWATCHES, PICKER_COLOURS, UNKNOWN_COLOUR_SWATCH, colourSwatch,
} from '../shared/garmentVocabulary';
import { COLOR_FAMILY_SWATCHES } from '../constants/colorFamilyOptions';
import { inferWeight } from '../shared/garmentInference';
import {
  saveWardrobeCorrection, toWardrobeCorrectionError,
} from '../lib/wardrobeSemantics';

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

test('all canonical colours have explicit, non-fallback swatches', () => {
  assert.equal(COLOR_FAMILY_SWATCHES, COLOUR_SWATCHES, 'legacy consumers must use the same map');
  assert.equal(Object.keys(COLOUR_SWATCHES).length, PICKER_COLOURS.length);
  for (const colour of PICKER_COLOURS) {
    assert.ok(COLOUR_SWATCHES[colour], `${colour} is missing its swatch`);
    assert.notEqual(colourSwatch(colour), UNKNOWN_COLOUR_SWATCH, `${colour} resolved to fallback grey`);
  }
});

test('every stored-colour swatch call site resolves all 32 tokens without fallback grey', () => {
  for (const [sourceFile, expectedCalls] of [
    ['app/(tabs)/wardrobe.tsx', 2],
    ['app/add-item.tsx', 1],
    ['components/WardrobePickerFields.tsx', 1],
    ['components/OutfitBoard.tsx', 1],
    ['constants/wardrobeDiagnostics.ts', 1],
  ] as const) {
    const source = readFileSync(join(process.cwd(), sourceFile), 'utf8');
    const expressions = [...source.matchAll(/\b(?:backgroundColor|hex):\s*(colourSwatch\((?:item\.colorFamily|colorFamily|colour|color)\))/g)];
    assert.equal(expressions.length, expectedCalls, `${sourceFile}: a stored-colour swatch no longer uses the shared resolver`);
    for (const [, expression] of expressions) {
      const resolve = new Function('colourSwatch', 'item', 'colorFamily', 'colour', 'color', `return ${expression}`);
      for (const token of PICKER_COLOURS) {
        const result = resolve(colourSwatch, { colorFamily: token }, token, token, token);
        assert.equal(result, COLOUR_SWATCHES[token], `${sourceFile}: ${token}`);
        assert.notEqual(result, UNKNOWN_COLOUR_SWATCH, `${sourceFile}: ${token} resolved to fallback grey`);
      }
    }
  }
  // These photo surfaces do not implement a token-to-swatch map. They retain
  // their image/studio treatment, and their picker surfaces use the shared field.
  for (const sourceFile of [
    'app/item-detail.tsx',
    'app/(tabs)/outfits.tsx',
    'components/CheckMyLookSheet.tsx',
  ]) {
    assert.match(readFileSync(sourceFile, 'utf8'), /GarmentTile|OutfitBoard/);
  }
});

test('the context update method uses the shared correction barrier for both stores', () => {
  const source = readFileSync(join(process.cwd(), 'contexts/AppContext.tsx'), 'utf8');
  assert.match(source, /const updateWardrobeItem = useCallback/);
  assert.match(source, /saveWardrobeCorrection\(item, updates/);
  assert.match(source, /updateWardrobeItemSemantics\(userId, merged\)/);
  assert.match(source, /AsyncStorage\.setItem\(STORAGE_KEYS\.wardrobe, JSON\.stringify\(next\)\)/);
});

test('classifier and saved-edit paths share the same fabric weight inference', async () => {
  assert.match(readFileSync('server/classify-garment.ts', 'utf8'),
    /import \{ inferWeight \} from "\.\.\/shared\/garmentInference"/);
  for (const fabric of ['wool', 'satin', 'cotton', undefined] as const) {
    assert.equal((await saveWardrobeCorrection(baseItem(), { fabric }, async () => {})).weight, inferWeight(fabric));
  }
});

test('saved edits refresh only unconfirmed derived weight and warmth', async () => {
  const wool = await saveWardrobeCorrection(baseItem(), { fabric: 'wool' }, async () => {});
  assert.equal(wool.weight, 'heavy');
  assert.equal(wool.warmthBand, undefined);

  const satin = await saveWardrobeCorrection(baseItem(), { fabric: 'satin' }, async () => {});
  assert.equal(satin.weight, 'light');
  assert.equal(satin.warmthBand, undefined);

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

  // Inclusion, not only a changed token, refreshes unconfirmed weight.
  const restated = await saveWardrobeCorrection({ ...baseItem(), weight: 'heavy' }, { fabric: 'cotton' }, async () => {});
  assert.equal(restated.weight, 'mid');
  assert.equal(restated.warmthBand, 'mild', 'unchanged inputs do not clear warmth');
});

test('derived-value edits preserve formality, rise, accent colour and metal tone', async () => {
  const original = baseItem();
  const corrected = await saveWardrobeCorrection(original, { fabric: 'wool', subType: 'blouse' }, async () => {});
  for (const field of ['formalityLevel', 'rise', 'accentColor', 'metalTone'] as const) {
    assert.equal(corrected[field], original[field], `${field} changed during a derived-value refresh`);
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
