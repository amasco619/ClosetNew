import assert from 'node:assert/strict';
import type { WardrobeItem } from '../constants/types';
import {
  categoryChangeClearedFields, categoryChangeUpdates, mergeWardrobeCorrection,
  saveWardrobeCorrection, stageWardrobeCorrection, wardrobeEditUpdates, wardrobeFieldAppliesTo,
} from '../lib/wardrobeSemantics';

const original: WardrobeItem = {
  id: 'wardrobe-item',
  photoUri: 'file:///wardrobe-item.jpg',
  category: 'top',
  subType: 'shirt',
  colorFamily: 'blue',
  occasionTags: ['work'],
  seasonTags: ['all-season'],
  createdAt: '2026-01-01T00:00:00.000Z',
  fabric: 'cotton',
  pattern: 'stripe',
  patternScale: 'small',
  printColors: ['white'],
  fit: 'regular',
  neckline: 'crew',
  sleeveLength: 'long',
  weight: 'mid',
  warmthBand: 'mild',
  formalityLevel: 6,
  rise: 'mid',
  accentColor: 'white',
  metalTone: 'gold',
};

async function main() {
  assert.equal(wardrobeFieldAppliesTo('fabric', 'shoes', 'sneakers'), true);
  assert.equal(wardrobeFieldAppliesTo('pattern', 'bag', 'tote'), true);
  assert.equal(wardrobeFieldAppliesTo('fabric', 'jewelry', 'earrings'), false);
  assert.equal(wardrobeFieldAppliesTo('fabric', 'jewelry', 'stole'), true);

  const fieldsCleared = categoryChangeClearedFields(original, 'shoes');
  assert.deepEqual(fieldsCleared, ['subType', 'fit', 'neckline', 'sleeveLength']);
  const categoryUpdates = categoryChangeUpdates(original, 'shoes');
  const changedCategory = mergeWardrobeCorrection(original, categoryUpdates);
  assert.equal(changedCategory.category, 'shoes');
  assert.equal(changedCategory.subType, '');
  assert.equal(changedCategory.fit, undefined);
  assert.equal(changedCategory.fabric, 'cotton');
  assert.equal(changedCategory.pattern, 'stripe');
  for (const field of ['weight', 'warmthBand', 'formalityLevel', 'rise', 'accentColor', 'metalTone'] as const) {
    assert.equal(changedCategory[field], original[field], `${field} stays intact after an edit`);
  }

  const changedColour = mergeWardrobeCorrection(original, { colorFamily: 'royal blue' });
  assert.deepEqual(wardrobeEditUpdates(original, changedColour), {
    colorFamily: 'royal blue', confirmedFields: ['colorFamily'],
  });
  const confirmedSameColour = stageWardrobeCorrection(original, { colorFamily: 'blue' });
  assert.deepEqual(wardrobeEditUpdates(original, confirmedSameColour), { confirmedFields: ['colorFamily'] });
  let persisted: WardrobeItem | undefined;
  const saved = await saveWardrobeCorrection(original, { colorFamily: 'royal blue' }, async corrected => {
    persisted = corrected;
  });
  assert.equal(persisted?.colorFamily, 'royal blue');
  assert.equal(saved.colorFamily, 'royal blue');
  const guestReload = JSON.parse(JSON.stringify(saved)) as WardrobeItem;
  for (const field of ['weight', 'warmthBand', 'formalityLevel', 'rise', 'accentColor', 'metalTone'] as const) {
    assert.equal(persisted?.[field], original[field], `${field} round-trips through a saved edit`);
    assert.equal(guestReload[field], original[field], `${field} survives a guest JSON round-trip`);
  }

  assert.doesNotThrow(() => mergeWardrobeCorrection(original, { fabric: 'viscose' }));
  assert.doesNotThrow(() => mergeWardrobeCorrection(original, { colorFamily: 'ivory' }));
  assert.throws(() => mergeWardrobeCorrection(original, { fabric: 'not-a-fabric' as never }), /Invalid fabric/);
  assert.throws(() => mergeWardrobeCorrection(original, { colorFamily: 'not-a-colour' }), /Invalid colorFamily/);
  await assert.rejects(
    saveWardrobeCorrection(original, { category: 'shoes' }, async () => {}),
    /Choose a subtype/,
  );
  console.log('✓ saved edits validate once, reset inapplicable fields, and preserve all six hidden values');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
