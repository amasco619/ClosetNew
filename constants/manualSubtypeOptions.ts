import { MANUAL_ONLY_SUBTYPES } from '../shared/garmentVocabulary';
import type { ItemCategory } from '../shared/garmentVocabulary';

export { MANUAL_ONLY_SUBTYPES };

const manualOptions: Partial<Record<ItemCategory, readonly string[]>> = MANUAL_ONLY_SUBTYPES;

export function manualSubtypeOptions(category: ItemCategory, existing: readonly string[]): string[] {
  return [...new Set([...existing, ...(manualOptions[category] ?? [])])];
}
