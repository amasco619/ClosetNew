/**
 * Canonical wardrobe tokens shared by storage, pickers and classification.
 * Keep display copy separate from the values persisted or sent to services.
 * This module is deliberately asset-free and has no React dependencies.
 */

export const GARMENT_CATEGORIES = [
  'top', 'bottom', 'dress', 'outerwear', 'shoes', 'bag', 'jewelry',
] as const;
export type ItemCategory = typeof GARMENT_CATEGORIES[number];

export const OCCASION_TAGS = [
  'work', 'date-casual', 'date-dressy', 'casual', 'event', 'interview', 'wedding',
  'traditional-event', 'travel', 'brunch', 'active', 'resort', 'night-out',
] as const;
export type OccasionTag = typeof OCCASION_TAGS[number];

export const SEASON_TAGS = ['winter', 'summer', 'spring', 'fall', 'all-season'] as const;
export type SeasonTag = typeof SEASON_TAGS[number];

export const PATTERNS = [
  'solid', 'stripe', 'floral', 'check', 'print', 'wax-print', 'color-block', 'geometric', 'animal',
] as const;
export type Pattern = typeof PATTERNS[number];

export const PATTERN_SCALES = ['small', 'medium', 'large'] as const;
export type PatternScale = typeof PATTERN_SCALES[number];

/** Historical first-17 values remain an explicit subset; new UI/storage paths use FABRIC_OPTIONS. */
export const ORIGINAL_FABRICS = [
  'chiffon', 'silk', 'satin', 'linen', 'lace', 'cotton', 'jersey', 'synthetic',
  'knit', 'denim', 'tweed', 'wool', 'cashmere', 'suede', 'leather', 'velvet', 'corduroy',
] as const;
export const ADDITIONAL_FABRICS = [
  'george', 'swiss voile', 'aso-oke', 'akwete', 'hollandais', 'cord lace',
  'french lace', 'beaded lace', 'ankara/wax print', 'adire', 'brocade',
  'sequin', 'crepe', 'wool blend', 'polyester blend', 'viscose', 'canvas',
] as const;

export const FABRIC_OPTIONS = [...ORIGINAL_FABRICS, ...ADDITIONAL_FABRICS] as const;
export type Fabric = typeof FABRIC_OPTIONS[number];

export const FABRIC_WEIGHTS = ['light', 'mid', 'heavy'] as const;
export type FabricWeight = typeof FABRIC_WEIGHTS[number];

export const FITS = ['slim', 'regular', 'loose', 'oversized', 'tailored'] as const;
export type Fit = typeof FITS[number];

export const NECKLINES = [
  'crew', 'v-neck', 'scoop', 'turtleneck', 'boat', 'square', 'halter', 'off-shoulder', 'collared',
] as const;
export type Neckline = typeof NECKLINES[number];

export const SLEEVE_LENGTHS = ['sleeveless', 'short', 'three-quarter', 'long'] as const;
export type SleeveLength = typeof SLEEVE_LENGTHS[number];

export const RISES = ['low', 'mid', 'high'] as const;
export type Rise = typeof RISES[number];

export const WARMTH_BANDS = ['cold', 'cool', 'mild', 'warm', 'hot'] as const;
export type WarmthBand = typeof WARMTH_BANDS[number];

export const METAL_TONES = ['gold', 'silver', 'rose-gold', 'mixed', 'none'] as const;
export type MetalTone = typeof METAL_TONES[number];

export const TEXTILE_IDENTITIES = [
  'george', 'hollandais', 'akwete', 'aso-oke', 'adire', 'brocade', 'lace',
  'lace-swiss-voile', 'lace-cord', 'lace-french', 'lace-guipure', 'lace-beaded',
] as const;
export type TextileIdentity = typeof TEXTILE_IDENTITIES[number];

export const PICKER_COLOURS = [
  'black', 'white', 'grey', 'ivory', 'cream', 'stone', 'beige', 'tan', 'camel', 'brown', 'khaki',
  'mustard', 'gold', 'silver', 'red', 'maroon', 'burgundy', 'coral', 'orange', 'yellow',
  'wine', 'olive', 'green', 'emerald', 'mint', 'teal', 'blue', 'royal blue', 'navy',
  'lavender', 'purple', 'pink',
] as const;

export const COLOUR_SWATCHES = {
  black: '#1a1a1a', white: '#f5f5f5', grey: '#8B8B8B', ivory: '#FFFFF0',
  cream: '#FFFDD0', stone: '#A8A29E', beige: '#D4C5A9', tan: '#D2B48C',
  camel: '#C19A6B', brown: '#6B4226', khaki: '#BDB76B',
  mustard: '#C9A227', gold: '#C8A951', silver: '#BFC1C2',
  red: '#C0392B', maroon: '#800000', burgundy: '#7D2027',
  coral: '#FF7F50', orange: '#E67E22', yellow: '#F4C542',
  wine: '#722F37', olive: '#556B2F', green: '#27AE60', emerald: '#50C878',
  mint: '#98D8B9', teal: '#1F7A7A', blue: '#3498DB',
  'royal blue': '#4169E1', navy: '#1B2A4A', lavender: '#B57EDC',
  purple: '#7D3C98', pink: '#E8A0BF',
} as const satisfies Record<typeof PICKER_COLOURS[number], string>;

export const UNKNOWN_COLOUR_SWATCH = '#9CA3AF';

export function colourSwatch(value: string): string {
  return COLOUR_SWATCHES[value as keyof typeof COLOUR_SWATCHES] ?? UNKNOWN_COLOUR_SWATCH;
}

/** Compatibility names now point to the full, live manual vocabularies. */
export const CURRENT_MANUAL_FABRIC_OPTIONS = FABRIC_OPTIONS;
export const CURRENT_MANUAL_COLOUR_OPTIONS = PICKER_COLOURS;
/** Legacy test-fixture list; these values are now live in the manual picker. */
export const R55_PENDING_COLOURS = ['ivory', 'stone', 'tan', 'wine', 'emerald', 'royal blue'] as const;

/** These extra colour words belong to Check My Look only, not to wardrobe storage. */
export const JUDGE_ONLY_COLOURS = [
  'ash', 'nude', 'champagne', 'lilac', 'neon',
] as const;

/** Check My Look keeps its existing ordering and tokens, including the judge-only colours. */
export const JUDGE_COLOURS = [
  'black', 'white', 'grey', 'ash', 'ivory', 'cream', 'beige', 'stone', 'nude', 'tan',
  'camel', 'brown', 'khaki', 'mustard', 'gold', 'silver', 'champagne', 'red', 'wine',
  'maroon', 'burgundy', 'coral', 'orange', 'yellow', 'olive', 'green', 'emerald', 'mint',
  'teal', 'blue', 'royal blue', 'navy', 'lavender', 'lilac', 'purple', 'pink', 'neon',
] as const;

/** Classifier prompt and validator keep their pre-existing colour order. */
export const CLASSIFIER_COLOURS = [
  'black', 'white', 'grey', 'ivory', 'cream', 'stone', 'beige', 'tan', 'camel', 'brown', 'red', 'burgundy',
  'coral', 'orange', 'yellow', 'olive', 'green', 'blue', 'navy', 'lavender', 'pink',
  'purple', 'teal', 'mint', 'mustard', 'gold', 'silver', 'khaki', 'maroon',
  'wine', 'emerald', 'royal blue',
] as const;

/** Classifier prompt keeps its existing fabric order; membership equals FABRIC_OPTIONS. */
export const CLASSIFIER_FABRIC_PROMPT_OPTIONS = [
  'cotton', 'linen', 'lace', 'silk', 'chiffon', 'satin', 'wool', 'cashmere',
  'knit', 'denim', 'leather', 'suede', 'velvet', 'corduroy', 'tweed', 'jersey',
  'synthetic', ...ADDITIONAL_FABRICS,
] as const;

export const PRINT_COLOURS = PICKER_COLOURS;
export const MAX_PRINT_COLOURS = 3;
export const FORMALITY_RANGE = { min: 1, max: 10 } as const;

/** The picker order is kept separate from the canonical stored occasion tokens. */
export const OCCASION_PICKER_OPTIONS = [
  'casual', 'work', 'brunch', 'active', 'date-casual', 'date-dressy', 'event',
  'interview', 'travel', 'wedding', 'traditional-event', 'resort', 'night-out',
] as const satisfies readonly OccasionTag[];

export const SEASON_PICKER_OPTIONS = ['all-season', 'spring', 'summer', 'fall', 'winter'] as const satisfies readonly SeasonTag[];

export const CONSUMER_VOCABULARY_EXCEPTIONS = [
  {
    consumer: 'classifier-colour-order',
    reason: 'Keeps the shipped classifier prompt/validator order; membership still matches picker colours.',
  },
  {
    consumer: 'classifier-fabric-prompt-order',
    reason: 'Keeps the shipped classifier prompt order; membership still matches stored FABRIC_OPTIONS.',
  },
  {
    consumer: 'judge-colours',
    reason: 'Check My Look accepts its declared judge-only colour names and preserves the shipped prompt order.',
  },
  {
    consumer: 'judge-fabric-display',
    reason: 'Keeps shipped title-case judge labels while stored fabric values remain lowercase.',
  },
  {
    consumer: 'occasion-picker-order',
    reason: 'Keeps the current user-facing selection order without changing stored occasion tokens.',
  },
  {
    consumer: 'season-picker-order',
    reason: 'Keeps the current user-facing selection order without changing stored season tokens.',
  },
] as const;

/**
 * Current subtype chips shown by Add Item and Item Detail. The sorted contents
 * match the existing union of blueprint slots and curated picker additions.
 */
export const PICKER_SUBTYPES_BY_CATEGORY = {
  top: [
    'blouse', 'buba', 'button-down', 'camisole', 'crop-top', 'fitted-top', 'graphic-tee',
    'henley', 'knit-top', 'linen-set', 'long-sleeve', 'polo', 'polo-shirt', 'rashguard',
    'rugby-shirt', 'sequin-top', 'shirt', 'sports-bra', 'sweater', 'sweatshirt', 't-shirt',
    'tank-top', 'turtleneck',
  ],
  bottom: [
    'chinos', 'iro', 'jeans', 'joggers', 'leggings', 'maxi-skirt', 'midi-skirt', 'mini-skirt',
    'pencil-skirt', 'shorts', 'trousers', 'wide-leg', 'wrapper',
  ],
  dress: [
    'abaya', 'aso-ebi', 'bodycon-dress', 'boubou', 'cocktail-dress', 'cover-up', 'gown', 'iro-and-buba',
    'kaftan', 'knit-dress', 'maxi-dress', 'midi-dress', 'mini-dress', 'resort-dress',
    'sheath-dress', 'shirt-dress', 'slip-dress', 'sundress', 'wrap-dress',
  ],
  outerwear: [
    'blazer', 'bomber-jacket', 'cardigan', 'coat', 'denim-jacket', 'hoodie', 'jacket',
    'leather-jacket', 'pea-coat', 'puffer', 'raincoat', 'sports-hoodie', 'trench',
    'varsity-jacket', 'vest', 'windbreaker',
  ],
  shoes: [
    'ankle-boots', 'block-heels', 'boots', 'espadrilles', 'flats', 'heels', 'kitten-heels',
    'loafers', 'mules', 'pumps', 'sandals', 'slingbacks', 'sneakers', 'stilettos',
    'strappy-heels', 'training-shoes',
  ],
  bag: [
    'backpack', 'beach-bag', 'clutch', 'crossbody', 'evening-bag', 'gym-bag', 'mini-bag',
    'shoulder-bag', 'tote', 'wicker-bag',
  ],
  jewelry: [
    'bracelet', 'brooch', 'earrings', 'gele', 'head-scarf', 'headwrap', 'ichafu', 'necklace', 'ring',
    'statement-earrings', 'stole', 'structured-headpiece', 'sunglasses', 'sunhat', 'watch',
  ],
} as const satisfies Record<ItemCategory, readonly string[]>;

/** Exact Gemini response-validator subtype vocabulary. */
export const CLASSIFIER_SUBTYPES_BY_CATEGORY = {
  top: [
    't-shirt', 'long-sleeve', 'polo-shirt', 'henley', 'rugby-shirt', 'tank-top', 'crop-top',
    'shirt', 'button-down', 'blouse', 'sweater', 'turtleneck', 'knit-top', 'camisole',
    'sweatshirt', 'sports-bra', 'rashguard', 'sequin-top', 'linen-set', 'buba',
    'fitted-top', 'graphic-tee',
  ],
  bottom: [
    'jeans', 'trousers', 'chinos', 'wide-leg', 'joggers', 'shorts', 'leggings', 'mini-skirt',
    'midi-skirt', 'maxi-skirt', 'pencil-skirt', 'iro', 'wrapper',
  ],
  dress: [
    'midi-dress', 'maxi-dress', 'mini-dress', 'wrap-dress', 'shirt-dress', 'cocktail-dress',
    'knit-dress', 'bodycon-dress', 'slip-dress', 'gown', 'sundress', 'resort-dress',
    'cover-up', 'kaftan', 'aso-ebi', 'iro-and-buba', 'boubou', 'abaya', 'sheath-dress',
  ],
  outerwear: [
    'blazer', 'coat', 'pea-coat', 'trench', 'jacket', 'cardigan', 'hoodie', 'sports-hoodie',
    'bomber-jacket', 'leather-jacket', 'puffer', 'raincoat', 'vest', 'denim-jacket',
    'windbreaker', 'varsity-jacket',
  ],
  shoes: [
    'sneakers', 'training-shoes', 'heels', 'pumps', 'stilettos', 'strappy-heels', 'block-heels',
    'flats', 'boots', 'ankle-boots', 'sandals', 'espadrilles', 'loafers', 'mules',
    'kitten-heels', 'slingbacks',
  ],
  bag: [
    'tote', 'crossbody', 'clutch', 'backpack', 'shoulder-bag', 'mini-bag', 'gym-bag',
    'wicker-bag', 'evening-bag', 'beach-bag',
  ],
  jewelry: [
    'necklace', 'earrings', 'bracelet', 'ring', 'watch', 'brooch', 'statement-earrings',
    'sunglasses', 'sunhat', 'gele', 'headwrap', 'head-scarf', 'structured-headpiece', 'stole',
    'ichafu',
  ],
} as const satisfies Record<ItemCategory, readonly string[]>;

/** The AI and picker keep their shipped category-specific contracts; these are intentional gaps. */
export const PICKER_CLASSIFIER_SUBTYPE_EXCEPTIONS = [
  {
    category: 'top',
    pickerOnly: ['polo'],
    classifierOnly: [],
    reason: 'Polo remains manual-only because it overlaps the existing polo-shirt classifier subtype.',
  },
  {
    category: 'dress',
    pickerOnly: [],
    classifierOnly: [],
    reason: 'Picker and classifier now share the dress subtype list.',
  },
  {
    category: 'outerwear',
    pickerOnly: [],
    classifierOnly: [],
    reason: 'The picker is canonical; peacoat is accepted as an alias for pea-coat.',
  },
  {
    category: 'shoes',
    pickerOnly: [],
    classifierOnly: [],
    reason: 'Picker and classifier now share the shoe subtype list.',
  },
] as const;

/** Exact subtype wording in the single-item classifier prompt. */
export const CLASSIFIER_PROMPT_SUBTYPES_BY_CATEGORY = {
  top: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.top],
  bottom: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.bottom],
  dress: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.dress],
  outerwear: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.outerwear],
  shoes: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.shoes],
  bag: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.bag],
  jewelry: [...CLASSIFIER_SUBTYPES_BY_CATEGORY.jewelry],
} as const satisfies Record<ItemCategory, readonly string[]>;

export const CLASSIFIER_PROMPT_SUBTYPE_EXCEPTIONS = [] as const;

/** Manual-only values remain offered in the accessory picker without AI taxonomy support. */
export const MANUAL_ONLY_SUBTYPES = {
  jewelry: ['gyale', 'kallabi', 'mayafi', 'hijab'],
} as const satisfies Partial<Record<ItemCategory, readonly string[]>>;

export type JewelleryPickerGroup = 'Ears' | 'Neck' | 'Wrist' | 'Hands' | 'Other' | 'Headwear';
export const JEWELLERY_PICKER_GROUP_BY_SUBTYPE: Readonly<Record<string, JewelleryPickerGroup>> =
  Object.freeze({
    earrings: 'Ears',
    'statement-earrings': 'Ears',
    necklace: 'Neck',
    bracelet: 'Wrist',
    watch: 'Wrist',
    ring: 'Hands',
    brooch: 'Other',
    sunglasses: 'Other',
    'structured-headpiece': 'Other',
    gele: 'Headwear',
    'head-scarf': 'Headwear',
    headscarf: 'Headwear',
    headwrap: 'Headwear',
    ichafu: 'Headwear',
    stole: 'Headwear',
    sunhat: 'Headwear',
    gyale: 'Headwear',
    kallabi: 'Headwear',
    mayafi: 'Headwear',
    hijab: 'Headwear',
    hat: 'Headwear',
    cap: 'Headwear',
    scarf: 'Headwear',
    'head-tie': 'Headwear',
    turban: 'Headwear',
  });

/** Judge-only inputs accepted for fixture terminology not offered as picker options. */
export const JUDGE_ONLY_SUBTYPES = [
  'peacoat', 'kimono jacket', 'trainers', 'skirt suit', 'head tie', 'iro and buba',
  'block sandals', 'trench coat', 'low heels', 'flat sandals', 'scarf', 'turban',
] as const;
// Keep historical peacoat exports byte-identical; new classifier storage uses pea-coat.

/** Category context for subtype exceptions present in today's named fixtures. */
export const FIXTURE_SUBTYPE_CATEGORY_EXCEPTIONS = {
  judgeOnly: { trainers: 'shoes', 'low heels': 'shoes' },
  manualOnly: { hijab: 'jewelry' },
} as const;

export const CLASSIFIER_SUBTYPE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  peacoat: 'pea-coat',
  'head tie': 'gele',
  'head-tie': 'gele',
  'aso-oke gele': 'gele',
  'head wrap': 'headwrap',
  'head-wrap': 'headwrap',
  'head scarf': 'head-scarf',
  headscarf: 'head-scarf',
  'chiffon head scarf': 'head-scarf',
  'structured headpiece': 'structured-headpiece',
  'kente stole': 'stole',
  'kente-pattern stole': 'stole',
  'woven stole': 'stole',
  'aso ebi': 'aso-ebi',
  'iro & buba': 'iro-and-buba',
  'iro and buba': 'iro-and-buba',
  'iro/buba': 'iro-and-buba',
  'buba blouse': 'buba',
  'wrapper skirt': 'wrapper',
  'iro/wrapper': 'wrapper',
  'grand boubou': 'boubou',
  caftan: 'kaftan',
});

export const JUDGE_SUBTYPE_ALLOWLIST = [
  ...new Set([
    ...Object.values(PICKER_SUBTYPES_BY_CATEGORY).flat(),
    ...Object.values(MANUAL_ONLY_SUBTYPES).flat(),
    ...Object.values(CLASSIFIER_SUBTYPES_BY_CATEGORY).flat(),
    ...JUDGE_ONLY_SUBTYPES,
  ]),
];

/** Judge wording exception: it can describe a wide-leg silhouette beyond stored Fit tokens. */
export const JUDGE_ONLY_FITS = ['wide-leg'] as const;
/** Judge wording exception: "round" remains outside the stored neckline vocabulary. */
export const JUDGE_ONLY_NECKLINES = ['round'] as const;

export const JUDGE_FABRIC_LABELS = {
  george: 'George',
  'swiss voile': 'Swiss voile',
  akwete: 'Akwete',
  hollandais: 'Hollandais',
  'french lace': 'French lace',
  'ankara/wax print': 'Ankara/wax print',
  viscose: 'Viscose',
  canvas: 'Canvas',
} as const;

/** Judge-only display spellings preserve the shipped exporter; app storage remains lowercase. */
export const JUDGE_FABRIC_OPTIONS = [
  ...ORIGINAL_FABRICS,
  'George', 'Swiss voile', 'aso-oke', 'Akwete', 'Hollandais', 'cord lace',
  'French lace', 'beaded lace', 'Ankara/wax print', 'adire', 'brocade',
  'sequin', 'crepe', 'wool blend', 'polyester blend', 'Viscose', 'Canvas',
] as const;

export const JUDGE_FABRIC_DISPLAY_EXCEPTIONS = [{
  values: ['George', 'Swiss voile', 'Akwete', 'Hollandais', 'French lace', 'Ankara/wax print', 'Viscose', 'Canvas'],
  reason: 'Preserves the existing judge exporter labels while the app stores lowercase fabric tokens.',
}] as const;

export const CLASSIFIER_COLOR_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  sage: 'green',
  'sage green': 'green',
  forest: 'green',
  'forest green': 'green',
  moss: 'olive',
  'moss green': 'olive',
  lime: 'green',
  'lime green': 'green',
  charcoal: 'grey',
  'charcoal grey': 'grey',
  'off white': 'cream',
  'ivory white': 'ivory',
  'stone grey': 'stone',
  'stone gray': 'stone',
  'tan brown': 'tan',
  'wine red': 'wine',
  'emerald green': 'emerald',
  royalblue: 'royal blue',
  taupe: 'beige',
  rose: 'pink',
  blush: 'pink',
  peach: 'coral',
  'burnt orange': 'orange',
  rust: 'brown',
  cobalt: 'blue',
  'cobalt blue': 'blue',
  turquoise: 'teal',
  mauve: 'lavender',
  plum: 'purple',
  aubergine: 'purple',
  'mustard yellow': 'mustard',
  bronze: 'gold',
  'rose gold': 'gold',
});

export const JUDGE_COLOUR_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'coral red': 'coral',
  'navy blue': 'navy',
  'off white': 'cream',
  'ivory white': 'ivory',
  'emerald green': 'emerald',
  'wine red': 'wine',
  'champagne gold': 'champagne',
  gray: 'grey',
  coralred: 'coral',
  navyblue: 'navy',
  offwhite: 'cream',
  royalblue: 'royal blue',
});

export const CLASSIFIER_PATTERN_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  ankara: 'wax-print',
  'wax print': 'wax-print',
  'african wax print': 'wax-print',
  'african wax-print': 'wax-print',
});

export const CLASSIFIER_FABRIC_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'african lace': 'lace',
  'french lace': 'lace',
  'lace fabric': 'lace',
});

const ALL_CATEGORIES = [...GARMENT_CATEGORIES] as const;
export const CORE_GARMENT_CATEGORIES = ['top', 'bottom', 'dress', 'outerwear'] as const;
export const TEXTILE_ACCESSORY_SUBTYPES = ['stole', 'gele', 'headwrap', 'head-scarf'] as const;
export const MATERIAL_CATEGORY_ADDITIONS = ['shoes', 'bag'] as const;
export const CONDITIONAL_FIELD_APPLICABILITY = {
  textileAccessoryCategory: 'jewelry',
  textileAccessorySubtypes: TEXTILE_ACCESSORY_SUBTYPES,
  materialOnlyCategories: MATERIAL_CATEGORY_ADDITIONS,
} as const;

/** Category scope from the current single-add refinement conditions. */
export const FIELD_CATEGORY_APPLICABILITY = {
  category: ALL_CATEGORIES,
  subType: ALL_CATEGORIES,
  colorFamily: ALL_CATEGORIES,
  accentColor: ALL_CATEGORIES,
  fit: CORE_GARMENT_CATEGORIES,
  pattern: ALL_CATEGORIES,
  patternScale: ALL_CATEGORIES,
  printColors: ALL_CATEGORIES,
  fabric: [...CORE_GARMENT_CATEGORIES, 'jewelry', 'shoes', 'bag'],
  weight: CORE_GARMENT_CATEGORIES,
  neckline: ['top', 'dress', 'outerwear'],
  sleeveLength: ['top', 'dress', 'outerwear'],
  rise: ['bottom'],
  warmthBand: ['outerwear'],
  metalTone: ['jewelry', 'bag', 'shoes'],
  occasionTags: ALL_CATEGORIES,
  seasonTags: ALL_CATEGORIES,
  formalityLevel: ALL_CATEGORIES,
  textileIdentity: [],
} as const;

/** Engine-only, no user control: retain these persisted fields and read-time fallbacks. */
export const ENGINE_ONLY_NO_USER_CONTROL_FIELDS = [
  'weight', 'warmthBand', 'formalityLevel',
] as const;

/** Additional conditional rules used by Add Item, kept explicit for contract audits. */
export const FIELD_APPLICABILITY_CONDITIONS = {
  pattern: `all categories; jewellery only for ${TEXTILE_ACCESSORY_SUBTYPES.join(', ')}`,
  patternScale: 'only when pattern is non-solid and pattern is shown',
  printColors: 'only when pattern is non-solid and pattern is shown',
  fabric: `core categories, textile jewellery (${TEXTILE_ACCESSORY_SUBTYPES.join(', ')}), shoes and bags`,
  textileIdentity: 'not exposed in a picker',
} as const;

export const FIELD_VALIDATION_EXCEPTIONS = [{
  field: 'accentColor',
  consumer: 'recommendationSemanticsSchema',
  reason: 'Preserves the existing bounded free-text schema; classifier output remains restricted to classifier colours.',
}] as const;

export const SEMANTIC_JSON_LAYOUT_EXCEPTIONS = [{
  fields: [
    'category', 'subType', 'colorFamily', 'pattern', 'patternScale', 'fabric', 'fit', 'occasionTags',
  ],
  reason: 'These values remain in their existing normalized wardrobe columns, not the recommendation_semantics JSON object.',
}] as const;

/** Display labels are overrides only; stored tokens remain the keys. */
export const GARMENT_DISPLAY_LABEL_OVERRIDES = {
  category: { jewelry: 'Jewellery & accessories' },
  fabric: JUDGE_FABRIC_LABELS,
  metalTone: { 'rose-gold': 'Rose gold' },
} as const;

export function optionDisplayLabel(value: string): string {
  return value.replace(/-/g, ' ');
}
