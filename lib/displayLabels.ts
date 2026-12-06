import { wardrobeValueLabel } from '../constants/wardrobeLabels';
import {
  FABRIC_OPTIONS,
  JUDGE_FABRIC_LABELS,
  PICKER_COLOURS,
} from '../shared/garmentVocabulary';

const colours = new Set<string>(PICKER_COLOURS);
const fabrics = new Set<string>(FABRIC_OPTIONS);

export function sentenceCaseFirst(text: string): string {
  const sentence = text.toLowerCase();
  return sentence ? sentence.charAt(0).toUpperCase() + sentence.slice(1) : sentence;
}

export function colourLabel(token: string): string {
  return sentenceCaseFirst(colours.has(token) ? token : wardrobeValueLabel(token));
}

export function colourLabelInSentence(token: string): string {
  return colourLabel(token).toLowerCase();
}

export function wardrobeItemNameInSentence(colour: string, subType: string): string {
  const colourName = colour.toLowerCase() === 'unknown' ? '' : colourLabelInSentence(colour);
  return [colourName, subType].filter(Boolean).join(' ');
}

export function wardrobeItemNameLabel(colour: string, subType: string): string {
  return sentenceCaseFirst(wardrobeItemNameInSentence(colour, subType));
}

export function wardrobeItemAccessibilityLabel(
  colour: string | undefined,
  subType: string,
  detail = 'garment',
): string {
  const name = colour
    ? wardrobeItemNameLabel(colour, subType)
    : sentenceCaseFirst(subType);
  return sentenceCaseFirst(`${name} ${detail}`.trim());
}

export function fabricLabel(token: string): string {
  const label = JUDGE_FABRIC_LABELS[token as keyof typeof JUDGE_FABRIC_LABELS] ?? token;
  return sentenceCaseFirst(label);
}

export function fieldValueLabel(token: string): string {
  if (colours.has(token)) return colourLabel(token);
  if (fabrics.has(token)) return fabricLabel(token);
  const label = wardrobeValueLabel(token);
  return label.charAt(0).toUpperCase() + label.slice(1);
}
