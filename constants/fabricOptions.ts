import {
  ADDITIONAL_FABRICS, FABRIC_OPTIONS, JUDGE_FABRIC_LABELS, JUDGE_FABRIC_OPTIONS,
} from '../shared/garmentVocabulary';
import type { Fabric } from '../shared/garmentVocabulary';

export {
  ADDITIONAL_FABRICS, FABRIC_OPTIONS, JUDGE_FABRIC_OPTIONS,
};

export const FABRIC_GROUPS = [
  {
    title: 'Everyday',
    values: [
      'cotton', 'linen', 'jersey', 'synthetic', 'knit', 'denim', 'wool',
      'leather', 'corduroy', 'wool blend', 'polyester blend', 'viscose', 'canvas',
    ],
  },
  {
    title: 'Smart and special',
    values: [
      'chiffon', 'silk', 'satin', 'lace', 'tweed', 'cashmere', 'suede',
      'velvet', 'sequin', 'crepe',
    ],
  },
  {
    title: 'Nigerian fabrics',
    values: [
      'george', 'swiss voile', 'aso-oke', 'akwete', 'hollandais', 'cord lace',
      'french lace', 'beaded lace', 'ankara/wax print', 'adire', 'brocade',
    ],
  },
] as const satisfies readonly { title: string; values: readonly Fabric[] }[];

export function isFabricOption(value?: string): value is Fabric {
  return !!value && (FABRIC_OPTIONS as readonly string[]).includes(value);
}

export function fabricOptionLabel(value: string): string {
  const label = JUDGE_FABRIC_LABELS[value as keyof typeof JUDGE_FABRIC_LABELS] ?? value;
  return label.charAt(0).toUpperCase() + label.slice(1);
}
