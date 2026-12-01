import { z } from 'zod';
import type { WardrobeItem } from '../constants/types';
import { centroidHsl, hslToLab } from '../constants/colorPerceptual';
import {
  FABRIC_WEIGHTS, FORMALITY_RANGE, MAX_PRINT_COLOURS, METAL_TONES, NECKLINES,
  PICKER_COLOURS, RISES, SEASON_TAGS, SLEEVE_LENGTHS, TEXTILE_IDENTITIES,
  WARMTH_BANDS,
} from '../shared/garmentVocabulary';

export const SEMANTIC_FIELDS = [
  'category', 'subType', 'colorFamily', 'accentColor', 'pattern', 'patternScale',
  'printColors', 'fabric', 'fit', 'weight', 'neckline', 'sleeveLength', 'rise', 'warmthBand',
  'formalityLevel', 'seasonTags', 'occasionTags', 'metalTone', 'textileIdentity',
  'dominantHsl', 'dominantLab',
] as const;

// Existing normalized columns remain authoritative for identity/material/fit/print.
// Only the previously unrepresented signals live in this bounded nullable object.
export const recommendationSemanticsSchema = z.object({
  accentColor: z.string().min(1).max(64).optional(),
  printColors: z.array(z.enum(PICKER_COLOURS)).max(MAX_PRINT_COLOURS)
    .refine(values => new Set(values).size === values.length, 'Print colours must be unique').optional(),
  weight: z.enum(FABRIC_WEIGHTS).optional(),
  neckline: z.enum(NECKLINES).optional(),
  sleeveLength: z.enum(SLEEVE_LENGTHS).optional(),
  rise: z.enum(RISES).optional(),
  warmthBand: z.enum(WARMTH_BANDS).optional(),
  formalityLevel: z.number().finite().min(FORMALITY_RANGE.min).max(FORMALITY_RANGE.max).optional(),
  seasonTags: z.array(z.enum(SEASON_TAGS)).max(SEASON_TAGS.length).optional(),
  metalTone: z.enum(METAL_TONES).optional(),
  textileIdentity: z.enum(TEXTILE_IDENTITIES).optional(),
  dominantHsl: z.object({
    h: z.number().finite().min(0).max(360),
    s: z.number().finite().min(0).max(1),
    l: z.number().finite().min(0).max(1),
  }).strict().optional(),
  dominantLab: z.object({
    L: z.number().finite().min(0).max(100),
    a: z.number().finite().min(-200).max(200),
    b: z.number().finite().min(-200).max(200),
  }).strict().optional(),
  confirmedFields: z.array(z.enum(SEMANTIC_FIELDS)).max(SEMANTIC_FIELDS.length).optional(),
  // Already exposed by saved-item cost-per-wear UI; preserve that existing edit
  // rather than returning a false success for an unsupported purchase-price save.
  purchasePrice: z.number().finite().positive().max(1000000000).optional(),
}).strict();

export type RecommendationSemantics = z.infer<typeof recommendationSemanticsSchema>;

export function serializeRecommendationSemantics(item: Partial<WardrobeItem>): RecommendationSemantics {
  return recommendationSemanticsSchema.parse({
    accentColor: item.accentColor, weight: item.weight, neckline: item.neckline,
    printColors: item.printColors, textileIdentity: item.textileIdentity,
    sleeveLength: item.sleeveLength, rise: item.rise, warmthBand: item.warmthBand,
    formalityLevel: item.formalityLevel, seasonTags: item.seasonTags, metalTone: item.metalTone,
    dominantHsl: item.dominantHsl, dominantLab: item.dominantLab,
    confirmedFields: item.confirmedFields,
    purchasePrice: item.purchasePrice,
  });
}

export function mergeWardrobeCorrection(
  item: WardrobeItem,
  updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>,
): WardrobeItem {
  const corrected = { ...item, ...updates };
  const changed = SEMANTIC_FIELDS.filter(field => Object.prototype.hasOwnProperty.call(updates, field));
  corrected.confirmedFields = [...new Set([...(item.confirmedFields ?? []), ...changed])];
  if (Object.prototype.hasOwnProperty.call(updates, 'printColors') && updates.printColors === undefined) {
    corrected.confirmedFields = corrected.confirmedFields.filter(field => field !== 'printColors');
  }
  if (changed.length) corrected.modelConfidence = undefined;
  // A user colour correction invalidates image-derived colours, even when an
  // old classifier response also supplies them.
  if (updates.colorFamily !== undefined && updates.colorFamily !== item.colorFamily) {
    corrected.dominantHsl = centroidHsl(updates.colorFamily);
    const hsl = corrected.dominantHsl;
    corrected.dominantLab = hslToLab(hsl.h, hsl.s, hsl.l);
  }
  serializeRecommendationSemantics(corrected);
  return corrected;
}

/** Shared save barrier: a failed persistence call never returns committed truth. */
export async function saveWardrobeCorrection(
  item: WardrobeItem,
  updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>,
  persist: (corrected: WardrobeItem) => Promise<void>,
): Promise<WardrobeItem> {
  const corrected = mergeWardrobeCorrection(item, updates);
  await persist(corrected);
  return corrected;
}
