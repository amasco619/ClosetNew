export type BodyType = 'hourglass' | 'pear' | 'apple' | 'rectangle' | 'inverted-triangle' | 'athletic';
export type EyeColor = 'dark-brown' | 'light-brown' | 'hazel' | 'green' | 'blue' | 'grey';
export type SkinTone = 'very-light' | 'light' | 'medium-light' | 'medium' | 'medium-dark' | 'dark' | 'very-dark';
export type Undertone = 'cool' | 'neutral' | 'warm';
export type StyleGoal = 'youthful' | 'elevated' | 'minimal' | 'romantic' | 'bold' | 'classic';
export type ItemCategory = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag' | 'jewelry';
export type OccasionTag = 'work' | 'date-casual' | 'date-dressy' | 'casual' | 'event' | 'interview' | 'wedding' | 'traditional-event' | 'travel' | 'brunch' | 'active' | 'resort' | 'night-out';
export type Industry = 'creative' | 'corporate' | 'tech' | 'unspecified';
export type SeasonTag = 'winter' | 'summer' | 'spring' | 'fall' | 'all-season';

// ─── Sophisticated stylist signals (all optional for backward compatibility) ─────
export type HairColor = 'black' | 'dark-brown' | 'medium-brown' | 'light-brown' | 'blonde' | 'red' | 'grey' | 'silver';
export type HeightBand = 'petite' | 'average' | 'tall';
export type ContrastLevel = 'high' | 'medium' | 'low';
export type MoodGoal = 'confident' | 'soft' | 'joyful' | 'grounded' | 'romantic' | 'powerful';
export type LifePhase = 'none' | 'pregnancy' | 'postpartum' | 'weight-flux' | 'feeling-off';
export type MetalPreference = 'gold' | 'silver' | 'rose-gold' | 'mixed';

export type Pattern = 'solid' | 'stripe' | 'floral' | 'check' | 'print' | 'wax-print' | 'color-block' | 'geometric' | 'animal';
export type PatternScale = 'small' | 'medium' | 'large';
export type Fabric = 'chiffon' | 'silk' | 'satin' | 'linen' | 'lace' | 'cotton' | 'jersey' | 'synthetic' | 'knit' | 'denim' | 'tweed' | 'wool' | 'cashmere' | 'suede' | 'leather' | 'velvet' | 'corduroy' | 'george' | 'swiss voile' | 'aso-oke' | 'akwete' | 'hollandais' | 'cord lace' | 'french lace' | 'beaded lace' | 'ankara/wax print' | 'adire' | 'brocade' | 'sequin' | 'crepe' | 'wool blend' | 'polyester blend';
// Perceived fabric weight. Drives texture-pairing logic ("lighter top + heavier
// bottom in cool seasons reads layered, not lumpy"). Captured at upload, or
// inferred from sub-type for legacy items via `inferFabricWeight()`.
export type FabricWeight = 'light' | 'mid' | 'heavy';
export type Fit = 'slim' | 'regular' | 'loose' | 'oversized' | 'tailored';
export type Neckline = 'crew' | 'v-neck' | 'scoop' | 'turtleneck' | 'boat' | 'square' | 'halter' | 'off-shoulder' | 'collared';
export type SleeveLength = 'sleeveless' | 'short' | 'three-quarter' | 'long';
export type Rise = 'low' | 'mid' | 'high';
export type WarmthBand = 'cold' | 'cool' | 'mild' | 'warm' | 'hot';
export type MetalTone = 'gold' | 'silver' | 'rose-gold' | 'mixed' | 'none';

export type FaceShape = 'round' | 'oval' | 'square' | 'heart' | 'oblong';

export type ColorAversion = string; // e.g. 'yellow', 'orange', 'neon'
export type HeadCoveringPreference = 'always' | 'events' | 'never';

export interface Constraints {
  noSleeveless: boolean;
  noShortSkirts: boolean;
  maxHeelHeight: 'any' | 'low' | 'medium' | 'flat';
  colorAversions?: ColorAversion[];
  /** Optional profile JSON preference; absent keeps the current default styling. */
  headCoveringPreference?: HeadCoveringPreference;
}

export interface UserProfile {
  name: string;
  bodyType: BodyType | null;
  eyeColor: EyeColor | null;
  skinTone: SkinTone | null;
  undertone: Undertone | null;
  styleGoalPrimary: StyleGoal | null;
  styleGoalSecondary: StyleGoal | null;
  lifestyleWork: number;
  lifestyleCasual: number;
  lifestyleEvents: number;
  lifestyleActive: number;
  lifestyleBrunch: number;
  constraints: Constraints;
  onboardingComplete: boolean;
  onboardingProgressStep?: number | null;
  // Sophisticated stylist fields (optional)
  hairColor?: HairColor | null;
  heightBand?: HeightBand | null;
  contrastLevel?: ContrastLevel | null;
  metalPreference?: MetalPreference | null;
  lifePhase?: LifePhase | null;
  defaultMood?: MoodGoal | null;
  industry?: Industry | null;
  faceShape?: FaceShape | null;
  dismissedProfileNudge?: string; // YYYY-MM-DD
  weatherEnabled?: boolean;       // weather-aware outerwear (defaults true)
  tempUnit?: 'C' | 'F';           // explicit temperature unit preference (Celsius when unset)
  isGuest?: boolean;              // true while using app without an account
}

export interface WeatherSnapshot {
  fetchedAt: number;            // ms epoch when snapshot was taken
  lat: number;
  lon: number;
  currentTempC: number;
  highC: number;
  lowC: number;
  precipProbability: number;    // 0..1, daily max
  source: 'gps' | 'ip';
  locationLabel?: string;
}

export interface WardrobeItem {
  id: string;
  photoUri: string;
  /** Local guest photo metadata only; never persisted to the wardrobe DB. */
  localPhotoDimensions?: { width: number; height: number };
  guestSyncNeedsManualRetry?: boolean;
  category: ItemCategory;
  subType: string;
  colorFamily: string;
  description?: string;
  occasionTags: OccasionTag[];
  seasonTags: SeasonTag[];
  formalityLevel?: number;
  /** Explicit user corrections, including a deliberate unknown value.
   *  Suggestions/defaults must not overwrite these fields. */
  confirmedFields?: string[];
  purchasePrice?: number;
  createdAt: string;
  // Sophisticated stylist signals (all optional)
  pattern?: Pattern;
  patternScale?: PatternScale;
  /** User-confirmed colours visible inside a non-solid print. */
  printColors?: string[];
  fabric?: Fabric;
  weight?: FabricWeight;       // perceived fabric weight (texture pairing)
  fit?: Fit;
  metalTone?: MetalTone;       // for jewelry, buckles, hardware
  accentColor?: string;         // secondary color for prints/color-blocks
  mood?: MoodGoal[];            // moods this item naturally evokes
  neckline?: Neckline;         // tops / dresses
  sleeveLength?: SleeveLength; // tops / dresses / outerwear
  rise?: Rise;                 // bottoms
  warmthBand?: WarmthBand;     // how warm/cool this item feels to wear
  // Perceptual colour signals — derived from the dominant garment pixel at
  // upload time, or backfilled from the colour-family centroid for legacy
  // items. Used by the combo scorer to reason about temperature, value, and
  // saturation harmony across a look. Family labels still drive UI.
  dominantHsl?: { h: number; s: number; l: number };  // h: 0-360, s/l: 0-1
  dominantLab?: { L: number; a: number; b: number };  // CIE Lab
  // Classifier confidence returned by Gemini (0–1). Stored at upload time only —
  // not updated when the user edits fields manually. Values below
  // LOW_CONFIDENCE_THRESHOLD trigger a subtle "Review classification" indicator.
  modelConfidence?: number;
  /** Durable Supabase Storage path (e.g. "userId/itemId.jpg").
   *  Present for items uploaded after Phase 5B; absent for legacy items whose
   *  photoUri is already a full public URL.  Used by AppContext to persist the
   *  path (not the signed URL) in the DB. */
  storagePath?: string;
}

export type GarmentRelationshipType =
  | 'coordinated_set'
  | 'multi_item'
  | 'layered';

export type GarmentGroupConfirmationStatus =
  | 'ai_inferred'
  | 'user_confirmed'
  | 'user_rejected';

export interface GarmentGroupMember {
  userId: string;
  groupId: string;
  garmentId: string;
  createdAt: string;
}

export interface GarmentGroup {
  id: string;
  userId: string;
  relationshipType: GarmentRelationshipType;
  relationshipConfidence?: number;
  confirmationStatus: GarmentGroupConfirmationStatus;
  sharedAttributes: Record<string, unknown>;
  sourceImagePath?: string;
  members: GarmentGroupMember[];
  createdAt: string;
  updatedAt: string;
}

/** Items with modelConfidence below this threshold show a "Review" indicator. */
export const LOW_CONFIDENCE_THRESHOLD = 0.65;

export interface OutfitComponent {
  category: ItemCategory;
  subType: string;
  colorFamily: string;
  owned: boolean;
  matchedItemId?: string;
  photoUri?: string;
}

export interface OutfitSet {
  id: string;
  scenario: OccasionTag;
  components: OutfitComponent[];
  rationale?: string;           // Human-readable one-liner: why this works
  confidenceScore?: number;     // total score, for display/debugging
  heroId?: string;              // wardrobe id of the statement piece this look
                                //   was built around (see pickHero). Used by
                                //   the rationale to name the focal piece and
                                //   by the rotation to diversify across days.
  /**
   * Generation path — records which stage of the candidate pipeline produced
   * this outfit so the UI layer can distinguish strict from relaxed results.
   *
   *   'strict'       Hero-seeded: a distinctive hero piece anchors the outfit
   *                  and all formality/mood gates passed at Level 0.
   *   'relaxed'      Fallback-core: no hero qualified for the scenario (small
   *                  wardrobe, no distinctive items), so the engine fell back
   *                  to building a core from the top-rated tops/dresses.  All
   *                  hard constraints (weather, formality, volume) still hold.
   *
   * Absent/undefined should be treated as 'strict' by consumers.
   * Do NOT surface the raw value in user-facing copy without translation.
   */
  generationPath?: 'strict' | 'relaxed';
}

export interface WearEntry {
  id: string;
  date: string;              // YYYY-MM-DD
  occasion: OccasionTag;
  outfitFingerprint: string; // sorted matched item IDs joined by '|'
  itemIds: string[];         // wardrobe item IDs worn
  loggedAt: string;          // ISO timestamp
  heroId?: string;           // wardrobe id of the focal piece at time of logging
}

export type ReactionType = 'love' | 'not-today';

export interface OutfitReaction {
  id: string;
  outfitFingerprint: string;
  type: ReactionType;
  date: string;              // YYYY-MM-DD of reaction
  scenario: OccasionTag;
}

export interface MoodOfDay {
  date: string;              // YYYY-MM-DD
  mood: MoodGoal | null;     // null = user explicitly cleared mood for today
}

export interface SavedLook {
  id: string;                // RecommendedOutfitGroup.id (recipe id)
  customName?: string;       // user-provided rename; falls back to recipe label
  savedAt: string;           // ISO timestamp
}

// ─── Canonical UI option lists ─────────────────────────────────────────────────
// Single source of truth for every attribute picker in the app.
// Add a value to the union type above AND to the matching array below — every
// consumer (add-item, bulk-review, BulkItemEditPanel) picks it up automatically.

export const ALL_PATTERNS: readonly Pattern[] = [
  'solid', 'stripe', 'floral', 'check', 'print', 'wax-print', 'color-block', 'geometric', 'animal',
] as const;

export const ALL_PATTERN_SCALES: readonly PatternScale[] = ['small', 'medium', 'large'] as const;

export const ALL_FABRICS: readonly Fabric[] = [
  'chiffon', 'silk', 'satin', 'linen', 'lace', 'cotton', 'jersey', 'synthetic',
  'knit', 'denim', 'tweed', 'wool', 'cashmere', 'suede', 'leather', 'velvet', 'corduroy',
] as const;

export const ALL_FABRIC_WEIGHTS: readonly FabricWeight[] = ['light', 'mid', 'heavy'] as const;

export const ALL_FITS: readonly Fit[] = ['slim', 'regular', 'loose', 'oversized', 'tailored'] as const;

export const ALL_NECKLINES: readonly Neckline[] = [
  'crew', 'v-neck', 'scoop', 'turtleneck', 'boat', 'square', 'halter', 'off-shoulder', 'collared',
] as const;

export const ALL_SLEEVES: readonly SleeveLength[] = ['sleeveless', 'short', 'three-quarter', 'long'] as const;

export const ALL_RISES: readonly Rise[] = ['low', 'mid', 'high'] as const;

export const ALL_WARMTHS: readonly WarmthBand[] = ['cold', 'cool', 'mild', 'warm', 'hot'] as const;
