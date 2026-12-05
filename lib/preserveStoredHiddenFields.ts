import type { WardrobeItem } from '../constants/types';

export type HiddenWardrobeFields = Pick<
  WardrobeItem,
  'weight' | 'warmthBand' | 'formalityLevel' | 'rise' | 'accentColor' | 'metalTone'
>;

/** Saved hidden values win on edit; new items keep classifier-derived draft values. */
export function preserveStoredHiddenFields(
  stored: Partial<HiddenWardrobeFields> | undefined,
  draft: Partial<HiddenWardrobeFields>,
): HiddenWardrobeFields {
  return {
    weight: stored?.weight ?? draft.weight,
    warmthBand: stored?.warmthBand ?? draft.warmthBand,
    formalityLevel: stored?.formalityLevel ?? draft.formalityLevel,
    rise: stored?.rise ?? draft.rise,
    accentColor: stored?.accentColor ?? draft.accentColor,
    metalTone: stored?.metalTone ?? draft.metalTone,
  };
}
