import { CURRENT_MANUAL_COLOUR_OPTIONS } from '../shared/garmentVocabulary';

// R-55 adds controls for the six R-54 colours; do not create new chip rows here.
export const COLOR_FAMILY_OPTIONS = CURRENT_MANUAL_COLOUR_OPTIONS;

export const COLOR_FAMILY_SWATCHES: Record<string, string> = {
  black: '#1a1a1a', white: '#f5f5f5', grey: '#8B8B8B', ivory: '#FFFFF0',
  cream: '#FFFDD0', stone: '#A8A29E', beige: '#D4C5A9', tan: '#D2B48C',
  camel: '#C19A6B', brown: '#6B4226', khaki: '#BDB76B',
  mustard: '#C9A227', gold: '#C8A951', silver: '#BFC1C2',
  red: '#C0392B', maroon: '#800000', burgundy: '#7D2027',
  coral: '#FF7F50', orange: '#E67E22', yellow: '#F4C542',
  wine: '#722F37', olive: '#556B2F', green: '#27AE60', emerald: '#50C878',
  mint: '#98D8B9', teal: '#1F7A7A', blue: '#3498DB', royalblue: '#4169E1',
  'royal blue': '#4169E1', navy: '#1B2A4A', lavender: '#B57EDC',
  purple: '#7D3C98', pink: '#E8A0BF',
};
