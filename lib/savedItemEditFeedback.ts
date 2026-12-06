import {
  toWardrobeCorrectionError,
  WARDROBE_FIELD_LABELS,
} from '@/lib/wardrobeSemantics';

export const SAVED_EDIT_FIELD_LABELS: Record<string, string> = {
  category: 'Category',
  subType: 'Subtype',
  colorFamily: 'Colour',
  fabric: 'Fabric',
  pattern: 'Pattern',
  patternScale: 'Scale',
  printColors: 'Print colours',
  fit: 'Fit',
  neckline: 'Neckline',
  sleeveLength: 'Sleeve length',
  occasionTags: 'Occasions',
  seasonTags: 'Seasons',
  purchasePrice: 'Purchase price',
};

export function savedItemEditFeedback(error: unknown) {
  const typed = toWardrobeCorrectionError(error);
  if (typed.kind === 'validation' && typed.field) {
    const label = SAVED_EDIT_FIELD_LABELS[typed.field] ?? WARDROBE_FIELD_LABELS[typed.field] ?? typed.field;
    return {
      kind: typed.kind,
      field: typed.field,
      message: `One detail isn't valid: ${label}.`,
    };
  }
  if (typed.kind === 'offline-or-network') {
    return {
      kind: typed.kind,
      field: undefined,
      message: "You're offline. Your changes are still here. Try again when you're connected.",
    };
  }
  if (typed.kind === 'not-found-or-not-owner') {
    return {
      kind: typed.kind,
      field: undefined,
      message: 'This item is no longer in your wardrobe.',
    };
  }
  return {
    kind: 'unknown' as const,
    field: undefined,
    message: "Your changes weren't saved. Please try again.",
  };
}
