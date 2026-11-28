import Svg, { Path } from 'react-native-svg';

export type GarmentGlyphName =
  | 'dress' | 'top' | 'bottom' | 'shoes' | 'layer' | 'bag' | 'jewellery' | 'headwear';

const GLYPH_PATHS: Record<GarmentGlyphName, string[]> = {
  dress: [
    'M9 3h6l1 3 3 3-2 3-2-1 1 10H8l1-10-2 1-2-3 3-3 1-3Z',
    'M9 6l3 2 3-2',
  ],
  top: [
    'M8 4 12 6 16 4l5 3-2 4-3-1v10H8V10l-3 1-2-4 5-3Z',
    'M10 5l2 2 2-2',
  ],
  bottom: [
    'M7 3h10l1 18h-5l-1-8-1 8H6L7 3Z',
    'M7 6h10',
  ],
  shoes: [
    'M6 3v9l3 2 2 4h9v3H5v-4l-1-3 1-5V3h1Z',
    'M11 18h9',
  ],
  layer: [
    'M8 3 12 5l4-2 5 4-2 4-3-2v12H8V9l-3 2-2-4 5-4Z',
    'M12 5v16',
    'M10 9h.01M14 9h.01',
  ],
  bag: [
    'M4 9h16v12H4z',
    'M8 9V7a4 4 0 0 1 8 0v2',
  ],
  jewellery: [
    'M5 4c0 7 3 11 7 11s7-4 7-11',
    'm10 15 2 3 2-3-2-2-2 2Z',
  ],
  headwear: [
    'M4 14c1-5 4-8 8-8s7 3 8 8H4Z',
    'M3 15h18c-.5 2-2 3-4 3H7c-2 0-3.5-1-4-3Z',
  ],
};

export function GarmentGlyph({
  name,
  accessibilityLabel,
  size = 24,
  color,
}: {
  name: GarmentGlyphName;
  accessibilityLabel: string;
  size?: number;
  color: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessible
      accessibilityLabel={accessibilityLabel}
      fill="none"
    >
      {GLYPH_PATHS[name].map((d, index) => (
        <Path
          key={`${name}-${index}`}
          d={d}
          stroke={color}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
