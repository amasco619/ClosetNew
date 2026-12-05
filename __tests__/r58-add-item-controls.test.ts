import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  ADD_ITEM_ACCENT_COLOR_CONTROL_ENABLED,
  ADD_ITEM_FORMALITY_CONTROL_ENABLED,
  ADD_ITEM_METAL_TONE_CONTROL_ENABLED,
  ADD_ITEM_RISE_CONTROL_ENABLED,
  ADD_ITEM_WARMTH_CONTROL_ENABLED,
  ADD_ITEM_WEIGHT_CONTROL_ENABLED,
} from '../constants/featureFlags';
import { effectiveFormality, textureHarmony } from '../constants/outfitScoring';
import { effectiveWarmth, outerwearWeatherScore } from '../constants/weatherPure';
import type { WardrobeItem, WeatherSnapshot } from '../constants/types';
import { inferWeight } from '../server/classify-garment';
import { preserveStoredHiddenFields } from '../lib/preserveStoredHiddenFields';
import { ENGINE_ONLY_NO_USER_CONTROL_FIELDS } from '../shared/garmentVocabulary';

const addItemSource = readFileSync('app/add-item.tsx', 'utf8');
const bulkPanelSource = readFileSync('components/BulkItemEditPanel.tsx', 'utf8');
const bulkReviewSource = readFileSync('app/bulk-review.tsx', 'utf8');
const editRouteSource = readFileSync('app/(tabs)/index.tsx', 'utf8');

function item(
  id: string,
  category: WardrobeItem['category'],
  subType: string,
  extra: Partial<WardrobeItem> = {},
): WardrobeItem {
  return {
    id,
    photoUri: '',
    category,
    subType,
    colorFamily: 'black',
    description: '',
    occasionTags: [],
    seasonTags: [],
    createdAt: '',
    ...extra,
  };
}

test('the six requested controls are hidden behind default-off flags', () => {
  assert.deepEqual([
    ADD_ITEM_WEIGHT_CONTROL_ENABLED,
    ADD_ITEM_WARMTH_CONTROL_ENABLED,
    ADD_ITEM_FORMALITY_CONTROL_ENABLED,
    ADD_ITEM_RISE_CONTROL_ENABLED,
    ADD_ITEM_ACCENT_COLOR_CONTROL_ENABLED,
    ADD_ITEM_METAL_TONE_CONTROL_ENABLED,
  ], [false, false, false, false, false, false]);
  assert.deepEqual(ENGINE_ONLY_NO_USER_CONTROL_FIELDS, ['weight', 'warmthBand', 'formalityLevel']);

  for (const field of [
    'ADD_ITEM_WEIGHT_CONTROL_ENABLED',
    'ADD_ITEM_WARMTH_CONTROL_ENABLED',
    'ADD_ITEM_FORMALITY_CONTROL_ENABLED',
    'ADD_ITEM_RISE_CONTROL_ENABLED',
    'ADD_ITEM_ACCENT_COLOR_CONTROL_ENABLED',
    'ADD_ITEM_METAL_TONE_CONTROL_ENABLED',
  ]) assert.match(addItemSource, new RegExp(`${field} &&`));
  assert.match(bulkPanelSource, /ADD_ITEM_WEIGHT_CONTROL_ENABLED && isCore/);
});

test('saved edit preserves all six stored hidden values in its save payload', () => {
  const stored = {
    weight: 'heavy',
    warmthBand: 'cold',
    formalityLevel: 8,
    rise: 'high',
    accentColor: 'emerald',
    metalTone: 'rose-gold',
  } satisfies Partial<WardrobeItem>;
  const changedDraft = {
    weight: 'light',
    warmthBand: 'mild',
    formalityLevel: 2,
    rise: 'low',
    accentColor: 'blue',
    metalTone: 'silver',
  } satisfies Partial<WardrobeItem>;

  assert.deepEqual(preserveStoredHiddenFields(stored, changedDraft), stored);
  assert.match(addItemSource, /preserveStoredHiddenFields\(replacementItem,/);
  for (const field of ['weight', 'warmthBand', 'formalityLevel', 'rise', 'accentColor', 'metalTone']) {
    assert.match(addItemSource, new RegExp(`${field}:\\s*savedHiddenFields\\.${field}`));
  }
  assert.match(addItemSource, /replaceWardrobeItem\(replaceItemId, wardrobeItem\)/);
  assert.match(editRouteSource, /replaceItemId:\s*item\.id/);
});

test('new-item derived values still reach the payload when no saved value exists', () => {
  const derived = {
    weight: 'light',
    warmthBand: 'cool',
    rise: 'high',
    accentColor: 'emerald',
  } satisfies Partial<WardrobeItem>;
  const payload = preserveStoredHiddenFields(undefined, derived);
  assert.equal(payload.weight, 'light');
  assert.equal(payload.warmthBand, 'cool');
  assert.equal(payload.rise, 'high');
  assert.equal(payload.accentColor, 'emerald');
  assert.equal(payload.formalityLevel, undefined);
  assert.equal(payload.metalTone, undefined);
  assert.match(bulkReviewSource, /weight:\s*asWeight\(c\.weight\)/);
  assert.match(bulkReviewSource, /warmthBand:\s*asWarmth\(c\.warmthBand\)/);
  assert.doesNotMatch(bulkReviewSource, /formalityLevel:\s*c\./);
  assert.equal(inferWeight('linen'), 'light');
  assert.equal(inferWeight('cashmere'), 'heavy');
});

test('More details is collapsed, 56dp high, and still saves occasion and season tags', () => {
  assert.match(addItemSource, /const \[moreDetailsExpanded,\s*setMoreDetailsExpanded\] = useState\(false\)/);
  assert.match(addItemSource, /testID="add-item-more-details"/);
  assert.match(addItemSource, /More details/);
  assert.match(addItemSource, /Occasions and seasons/);
  assert.match(addItemSource, />Optional</);
  assert.match(addItemSource, /moreDetailsExpanded && \(/);
  assert.match(addItemSource, /moreDetailsToggle:\s*\{\s*height:\s*56/);
  assert.match(addItemSource, /occasionTags:\s*occasions/);
  assert.match(addItemSource, /seasonTags:\s*seasons/);
  assert.match(addItemSource, /setMoreDetailsExpanded\(false\)/);
  assert.match(bulkPanelSource, /OCCASIONS\.map/);
  assert.match(bulkPanelSource, /SEASONS\.map/);
});

test('items without explicit fields use the reported daily-engine fallbacks', () => {
  const puffer = item('puffer', 'outerwear', 'puffer');
  assert.equal(effectiveWarmth(puffer), 'cold');
  assert.equal(effectiveFormality(puffer), 5);
  const coldDryDay: WeatherSnapshot = {
    fetchedAt: 0, lat: 0, lon: 0, currentTempC: 4, highC: 7, lowC: 4,
    precipProbability: 0, source: 'gps',
  };
  assert.equal(outerwearWeatherScore(puffer, coldDryDay), 3);

  const missingWeights = [
    item('tee', 'top', 't-shirt'),
    item('jeans', 'bottom', 'jeans'),
    item('puffer-core', 'outerwear', 'puffer'),
  ];
  const subtypeFallbackWeights = [
    item('tee', 'top', 't-shirt', { weight: 'light' }),
    item('jeans', 'bottom', 'jeans', { weight: 'mid' }),
    item('puffer-core', 'outerwear', 'puffer', { weight: 'heavy' }),
  ];
  assert.equal(textureHarmony(missingWeights, 'summer'), -2);
  assert.equal(
    textureHarmony(missingWeights, 'summer'),
    textureHarmony(subtypeFallbackWeights, 'summer'),
  );
});
