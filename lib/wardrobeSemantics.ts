import { z } from 'zod';
import type { WardrobeItem } from '../constants/types';
import { centroidHsl, hslToLab } from '../constants/colorPerceptual';
import { inferWeight } from '../shared/garmentInference';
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

export type WardrobeCorrectionErrorKind =
  | 'validation'
  | 'not-found-or-not-owner'
  | 'offline-or-network'
  | 'unknown';

export class WardrobeCorrectionError extends Error {
  constructor(
    readonly kind: WardrobeCorrectionErrorKind,
    readonly field?: string,
    message = kind === 'validation' ? `Invalid ${field} value` : 'Wardrobe correction could not be saved',
  ) {
    super(message);
    this.name = 'WardrobeCorrectionError';
  }
}

export function toWardrobeCorrectionError(error: unknown): WardrobeCorrectionError {
  if (error instanceof WardrobeCorrectionError) return error;
  const detail = error as {
    name?: string; message?: string; code?: string; status?: number;
    issues?: Array<{ path?: PropertyKey[] }>;
  } | null;
  const message = detail?.message ?? '';
  const code = detail?.code ?? '';
  if (detail?.issues?.length) {
    const field = detail.issues[0].path?.[0];
    return new WardrobeCorrectionError('validation', field ? String(field) : undefined);
  }
  const invalidField = message.match(/^Invalid ([A-Za-z]+) value$/)?.[1];
  if (invalidField) return new WardrobeCorrectionError('validation', invalidField);
  if (/Choose a subtype/.test(message)) return new WardrobeCorrectionError('validation', 'subType');
  if (code === 'ROW_NOT_UPDATED' || /wardrobe item not found|no owned wardrobe item/i.test(message)) {
    return new WardrobeCorrectionError('not-found-or-not-owner');
  }
  if (
    detail?.status === 0 ||
    /^(ECONN|ETIMEDOUT|ENET|FETCH)/i.test(code) ||
    /network request failed|failed to fetch|fetch failed|offline|connection timed out/i.test(message)
  ) return new WardrobeCorrectionError('offline-or-network');
  return new WardrobeCorrectionError('unknown', undefined, message || undefined);
}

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

export function validateWardrobeItemFields(
  item: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>,
  fields: readonly string[] = Object.keys(item),
): void {
  const selected = new Set(fields);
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
    weight: FABRIC_WEIGHTS,
  };
  for (const [field, values] of Object.entries(valuesByField)) {
    if (!selected.has(field) || !Object.prototype.hasOwnProperty.call(item, field)) continue;
    const value = (item as Record<string, unknown>)[field];
    if (value !== undefined && (typeof value !== 'string' || !values.includes(value))) {
      throw new WardrobeCorrectionError('validation', field);
    }
  }
  if (selected.has('subType') && item.subType) {
    const category = item.category;
    if (!category || !(GARMENT_CATEGORIES as readonly string[]).includes(category)) {
      throw new WardrobeCorrectionError('validation', 'category');
    }
    const manualSubtypes = (MANUAL_ONLY_SUBTYPES as Partial<Record<string, readonly string[]>>)[category] ?? [];
    const accepted = [
      ...PICKER_SUBTYPES_BY_CATEGORY[category],
      ...manualSubtypes,
    ];
    if (!accepted.includes(item.subType as never)) throw new WardrobeCorrectionError('validation', 'subType');
  }
  for (const [field, allowed] of [
    ['occasionTags', OCCASION_TAGS],
    ['seasonTags', SEASON_TAGS],
  ] as const) {
    if (!selected.has(field) || !Object.prototype.hasOwnProperty.call(item, field)) continue;
    const value = item[field];
    if (value && (!Array.isArray(value) || value.some(entry => !(allowed as readonly string[]).includes(entry)))) {
      throw new WardrobeCorrectionError('validation', field);
    }
  }
  if (selected.has('printColors') && Object.prototype.hasOwnProperty.call(item, 'printColors')) {
    const colours = item.printColors;
    if (
      colours &&
      (!Array.isArray(colours) ||
        colours.length > MAX_PRINT_COLOURS ||
        new Set(colours).size !== colours.length ||
        colours.some(colour => !(PICKER_COLOURS as readonly string[]).includes(colour)))
    ) throw new WardrobeCorrectionError('validation', 'printColors');
  }
  if (
    selected.has('purchasePrice') &&
    Object.prototype.hasOwnProperty.call(item, 'purchasePrice') &&
    item.purchasePrice !== undefined &&
    (!Number.isFinite(item.purchasePrice) || item.purchasePrice <= 0)
  ) throw new WardrobeCorrectionError('validation', 'purchasePrice');
}

function validateChangedWardrobeFields(
  item: WardrobeItem,
  updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>,
): void {
  validateWardrobeItemFields({ ...item, ...updates }, Object.keys(updates));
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
  try {
    if (
      updates.category !== undefined &&
      updates.category !== item.category &&
      !updates.subType
    ) throw new WardrobeCorrectionError('validation', 'subType', 'Choose a subtype for the new category');
    const corrected = mergeWardrobeCorrection(item, updates);
    // Refresh derived facts only at the save barrier, not while staging/mirroring
    // canonical corrections. Explicit confirmations always take precedence.
    const derivedInputIncluded = (['category', 'subType', 'fabric'] as const).some(field =>
      Object.prototype.hasOwnProperty.call(updates, field),
    );
    if (derivedInputIncluded && !corrected.confirmedFields?.includes('weight')) {
      corrected.weight = inferWeight(corrected.fabric);
    }
    const derivedInputChanged = (['category', 'subType', 'fabric'] as const).some(field =>
      Object.prototype.hasOwnProperty.call(updates, field) && !sameEditValue(item[field], updates[field]),
    );
    if (derivedInputChanged && !corrected.confirmedFields?.includes('warmthBand')) {
      corrected.warmthBand = undefined;
    }
    serializeRecommendationSemantics(corrected);
    await persist(corrected);
    return corrected;
  } catch (error) {
    throw toWardrobeCorrectionError(error);
  }
}
