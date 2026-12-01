import {
  ADDITIONAL_FABRICS, FABRIC_OPTIONS, JUDGE_FABRIC_LABELS, JUDGE_FABRIC_OPTIONS,
} from '../shared/garmentVocabulary';
import type { Fabric } from '../shared/garmentVocabulary';

export { ADDITIONAL_FABRICS, FABRIC_OPTIONS, JUDGE_FABRIC_OPTIONS };

export function isFabricOption(value?: string): value is Fabric {
  return !!value && (FABRIC_OPTIONS as readonly string[]).includes(value);
}

export function fabricOptionLabel(value: string): string {
  return JUDGE_FABRIC_LABELS[value as keyof typeof JUDGE_FABRIC_LABELS] ?? value;
}
