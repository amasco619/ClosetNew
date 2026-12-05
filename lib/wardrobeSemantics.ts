import { z } from 'zod';
import type { WardrobeItem } from '../constants/types';
import { centroidHsl, hslToLab } from '../constants/colorPerceptual';
import {
  FABRIC_OPTIONS, FABRIC_WEIGHTS, FITS, FORMALITY_RANGE, GARMENT_CATEGORIES,
  MAX_PRINT_COLOURS, MANUAL_ONLY_SUBTYPES, METAL_TONES, NECKLINES, OCCASION_TAGS,
  PATTERNS, PATTERN_SCALES, PICKER_COLOURS, PICKER_SUBTYPES_BY_CATEGORY, RISES,
  SEASON_TAGS, SLEEVE_LENGTHS, TEXTILE_ACCESSORY_SUBTYPES, TEXTILE_IDENTITIES,
  WARMTH_BANDS, FIELD_CATEGORY_APPLICABILITY,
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

export const EDITABLE_WARDROBE_FIELDS = [
  'category', 'subType', 'colorFamily', 'fabric', 'pattern', 'patternScale',
  'printColors', 'fit', 'neckline', 'sleeveLength', 'occasionTags', 'seasonTags',
  'purchasePrice',
] as const;

const CATEGORY_RESET_FIELDS = [
  'fit', 'pattern', 'patternScale', 'printColors', 'fabric', 'neckline', 'sleeveLength',
] as const;

export const WARDROBE_FIELD_LABELS: Record<string, string> = {
  subType: 'Subtype',
  colorFamily: 'Colour',
  patternScale: 'Scale',
  printColors: 'Print colours',
  sleeveLength: 'Sleeve length',
  occasionTags: 'Occasions',
  seasonTags: 'Seasons',
};

export function wardrobeFieldAppliesTo(
  field: keyof typeof FIELD_CATEGORY_APPLICABILITY,
  category: string,
  subType: string,
  pattern?: string,
): boolean {
  const categories = FIELD_CATEGORY_APPLICABILITY[field] as readonly string[];
  if (!categories.includes(category)) return false;
  if (
    category === 'jewelry' &&
    ['fabric', 'pattern', 'patternScale', 'printColors'].includes(field) &&
    !(TEXTILE_ACCESSORY_SUBTYPES as readonly string[]).includes(subType)
  ) return false;
  if (['patternScale', 'printColors'].includes(field) && (!pattern || pattern === 'solid')) return false;
  return true;
}

function hasStoredValue(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== '';
}

export function categoryChangeClearedFields(
  item: WardrobeItem,
  nextCategory: string,
): string[] {
  const cleared = item.subType ? ['subType'] : [];
  for (const field of CATEGORY_RESET_FIELDS) {
    if (!hasStoredValue(item[field]) || wardrobeFieldAppliesTo(field, nextCategory, '', item.pattern)) continue;
    cleared.push(field);
  }
  return cleared;
}

export function categoryChangeUpdates(
  item: WardrobeItem,
  nextCategory: WardrobeItem['category'],
): Partial<Omit<WardrobeItem, 'id' | 'createdAt'>> {
  const updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>> = {
    category: nextCategory,
    subType: '',
  };
  for (const field of categoryChangeClearedFields(item, nextCategory)) {
    if (field !== 'subType') {
      (updates as Record<string, unknown>)[field] = undefined;
    }
  }
  return updates;
}

function validateChangedWardrobeFields(
  item: WardrobeItem,
  updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>,
): void {
  const valuesByField: Record<string, readonly string[]> = {
    category: GARMENT_CATEGORIES,
    colorFamily: PICKER_COLOURS,
    fabric: FABRIC_OPTIONS,
    pattern: PATTERNS,
    patternScale: PATTERN_SCALES,
    fit: FITS,
    neckline: NECKLINES,
    sleeveLength: SLEEVE_LENGTHS,
    rise: RISES,
    warmthBand: WARMTH_BANDS,
    metalTone: METAL_TONES,
  };
  for (const [field, values] of Object.entries(valuesByField)) {
    if (!Object.prototype.hasOwnProperty.call(updates, field)) continue;
    const value = (updates as Record<string, unknown>)[field];
    if (value !== undefined && (typeof value !== 'string' || !values.includes(value))) {
      throw new Error(`Invalid ${field} value`);
    }
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'subType') && updates.subType) {
    const category = updates.category ?? item.category;
    const manualSubtypes = (MANUAL_ONLY_SUBTYPES as Partial<Record<string, readonly string[]>>)[category] ?? [];
    const accepted = [
      ...PICKER_SUBTYPES_BY_CATEGORY[category],
      ...manualSubtypes,
    ];
    if (!accepted.includes(updates.subType as never)) throw new Error('Invalid subType value');
  }
  for (const [field, allowed] of [
    ['occasionTags', OCCASION_TAGS],
    ['seasonTags', SEASON_TAGS],
  ] as const) {
    if (!Object.prototype.hasOwnProperty.call(updates, field)) continue;
    const value = updates[field];
    if (value && (!Array.isArray(value) || value.some(entry => !(allowed as readonly string[]).includes(entry)))) {
      throw new Error(`Invalid ${field} value`);
    }
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'printColors')) {
    const colours = updates.printColors;
    if (
      colours &&
      (colours.length > MAX_PRINT_COLOURS ||
        new Set(colours).size !== colours.length ||
        colours.some(colour => !(PICKER_COLOURS as readonly string[]).includes(colour)))
    ) throw new Error('Invalid printColors value');
  }
  if (
    Object.prototype.hasOwnProperty.call(updates, 'purchasePrice') &&
    updates.purchasePrice !== undefined &&
    (!Number.isFinite(updates.purchasePrice) || updates.purchasePrice <= 0)
  ) throw new Error('Invalid purchasePrice value');
}

function sameEditValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }
  return Object.is(left, right);
}

export function changedWardrobeEditFields(
  original: WardrobeItem,
  draft: WardrobeItem,
): (typeof EDITABLE_WARDROBE_FIELDS)[number][] {
  return EDITABLE_WARDROBE_FIELDS.filter(field => !sameEditValue(original[field], draft[field]));
}

export function wardrobeEditUpdates(
  original: WardrobeItem,
  draft: WardrobeItem,
): Partial<Omit<WardrobeItem, 'id' | 'createdAt'>> {
  const updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>> = Object.fromEntries(
    changedWardrobeEditFields(original, draft).map(field => [field, draft[field]]),
  );
  if (!sameEditValue(original.confirmedFields ?? [], draft.confirmedFields ?? [])) {
    updates.confirmedFields = draft.confirmedFields;
  }
  return updates;
}

/** Stage UI edits without validation; validation runs once at the save barrier. */
export function stageWardrobeCorrection(
  item: WardrobeItem,
  updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>,
): WardrobeItem {
  const changed = SEMANTIC_FIELDS.filter(field => Object.prototype.hasOwnProperty.call(updates, field));
  let confirmedFields = [...new Set([
    ...(item.confirmedFields ?? []),
    ...(updates.confirmedFields ?? []),
    ...changed,
  ])];
  if (Object.prototype.hasOwnProperty.call(updates, 'printColors') && updates.printColors === undefined) {
    confirmedFields = confirmedFields.filter(field => field !== 'printColors');
  }
  return { ...item, ...updates, confirmedFields };
}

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
  validateChangedWardrobeFields(item, updates);
  const corrected = { ...item, ...updates };
  const changed = SEMANTIC_FIELDS.filter(field => Object.prototype.hasOwnProperty.call(updates, field));
  corrected.confirmedFields = [...new Set([
    ...(item.confirmedFields ?? []),
    ...(updates.confirmedFields ?? []),
    ...changed,
  ])];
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
  if (
    updates.category !== undefined &&
    updates.category !== item.category &&
    !updates.subType
  ) throw new Error('Choose a subtype for the new category');
  const corrected = mergeWardrobeCorrection(item, updates);
  await persist(corrected);
  return corrected;
}
