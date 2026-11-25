import type { Request, Response } from "express";
import axios from "axios";
import { ADDITIONAL_FABRICS } from "../constants/fabricOptions";
import { reportError } from "../shared/observability";
import { flattenGarmentPngOnStudio } from "./garmentPng";
import {
  CLASSIFIER_TOTAL_DEADLINE_MS,
  getClassifierModelOrder,
  runGeminiClassifier,
  startClassifierTrace,
  type ClassifierTrace,
} from "./classifierReliability";

type ItemCategory = "top" | "bottom" | "dress" | "outerwear" | "shoes" | "bag" | "jewelry";
type OccasionTag = "work" | "casual" | "date-casual" | "date-dressy" | "event" | "interview" | "wedding" | "traditional-event" | "travel" | "brunch" | "active" | "resort" | "night-out";
type SeasonTag = "spring" | "summer" | "fall" | "winter" | "all-season";

// ─── Deterministic occasion rules ────────────────────────────────────────────
// These are kept as authoritative business rules; Gemini identifies the garment,
// then we apply our own occasion/season logic so the engine stays consistent.

const SUBTYPE_OCCASIONS: Record<string, OccasionTag[]> = {
  // Tops
  "t-shirt":        ["casual"],
  "long-sleeve":    ["casual", "date-casual"],
  "polo-shirt":     ["casual", "work"],
  "henley":         ["casual"],
  "rugby-shirt":    ["casual"],
  "tank-top":       ["casual", "active"],
  "crop-top":       ["casual", "date-casual", "active"],
  "shirt":          ["work", "casual", "date-casual", "date-dressy"],
  "button-down":    ["work", "casual", "date-casual"],
  "blouse":         ["work", "date-dressy", "event"],
  "sweater":        ["casual", "date-casual", "brunch"],
  "cardigan":       ["work", "casual", "brunch"],
  "turtleneck":     ["work", "casual", "date-dressy"],
  "knit-top":       ["casual", "work", "date-casual"],
  "camisole":       ["casual", "date-dressy", "night-out"],
  "hoodie":         ["casual", "active"],
  "sweatshirt":     ["casual", "active"],
  "sports-bra":     ["active"],
  "sports-hoodie":  ["active"],
  "windbreaker":    ["casual", "active"],
  "rashguard":      ["active", "resort"],
  "sequin-top":     ["night-out", "event"],
  "linen-set":      ["casual", "brunch", "resort"],
  // Outerwear
  "blazer":         ["work", "event", "date-dressy", "interview"],
  "coat":           ["work", "casual"],
  "peacoat":        ["work", "casual", "date-dressy"],
  "trench":         ["work", "casual", "travel"],
  "jacket":         ["casual", "date-casual"],
  "bomber-jacket":  ["casual", "date-casual"],
  "leather-jacket": ["casual", "date-dressy", "night-out"],
  "puffer":         ["casual", "travel"],
  "raincoat":       ["casual", "travel"],
  "vest":           ["casual", "work"],
  "denim-jacket":   ["casual", "date-casual", "brunch"],
  // Bottoms
  "jeans":          ["casual", "date-casual", "brunch"],
  "trousers":       ["work", "date-dressy", "event", "interview"],
  "chinos":         ["work", "casual", "date-casual"],
  "wide-leg":       ["casual", "date-casual", "work", "brunch"],
  "joggers":        ["casual", "active"],
  "shorts":         ["casual", "active"],
  "leggings":       ["casual", "active"],
  "mini-skirt":     ["casual", "date-casual", "night-out"],
  "midi-skirt":     ["work", "date-dressy", "event", "brunch"],
  "maxi-skirt":     ["casual", "date-casual", "resort"],
  "pencil-skirt":   ["work", "date-dressy", "interview"],
  // Dresses
  "midi-dress":     ["date-dressy", "event", "brunch"],
  "maxi-dress":     ["casual", "date-dressy", "event", "resort"],
  "mini-dress":     ["date-dressy", "event", "night-out"],
  "wrap-dress":     ["date-dressy", "work", "brunch"],
  "shirt-dress":    ["work", "casual", "date-casual", "brunch"],
  "cocktail-dress": ["event", "date-dressy", "night-out"],
  "knit-dress":     ["casual", "date-casual", "work"],
  "bodycon-dress":  ["night-out", "date-dressy"],
  "slip-dress":     ["date-dressy", "night-out", "event"],
  "gown":           ["wedding", "event", "traditional-event"],
  "sundress":       ["casual", "brunch", "resort"],
  "resort-dress":   ["resort", "casual"],
  "cover-up":       ["resort"],
  "kaftan":         ["resort", "casual", "traditional-event"],
  // Shoes
  "sneakers":       ["casual", "active"],
  "training-shoes": ["active"],
  "heels":          ["date-dressy", "event", "work", "night-out"],
  "pumps":          ["work", "event", "date-dressy", "interview"],
  "stilettos":      ["night-out", "event", "date-dressy"],
  "strappy-heels":  ["night-out", "event", "date-dressy"],
  "block-heels":    ["work", "casual", "date-casual"],
  "ankle-boots":    ["casual", "date-casual", "date-dressy"],
  "flats":          ["work", "casual", "brunch"],
  "boots":          ["casual", "date-casual"],
  "sandals":        ["casual", "date-casual", "brunch", "resort"],
  "espadrilles":    ["casual", "brunch", "resort"],
  "loafers":        ["work", "casual", "brunch"],
  "mules":          ["casual", "date-casual", "date-dressy"],
  // Bags
  "tote":           ["work", "casual", "brunch"],
  "crossbody":      ["casual", "date-casual", "brunch", "travel"],
  "clutch":         ["date-dressy", "event", "night-out"],
  "backpack":       ["casual", "active", "travel"],
  "shoulder-bag":   ["work", "casual", "date-dressy"],
  "mini-bag":       ["date-dressy", "event", "night-out"],
  "gym-bag":        ["active"],
  "wicker-bag":     ["casual", "brunch", "resort"],
  "evening-bag":    ["night-out", "event"],
  "beach-bag":      ["resort"],
  // Jewelry
  "necklace":       ["date-dressy", "event", "casual", "brunch"],
  "earrings":       ["date-dressy", "event", "work"],
  "bracelet":       ["casual", "date-casual"],
  "ring":           ["casual", "work"],
  "watch":          ["work", "casual"],
  "brooch":         ["work", "event"],
  "statement-earrings": ["night-out", "event", "date-dressy"],
  "sunglasses":     ["casual", "brunch", "resort"],
  "sunhat":         ["resort", "casual"],
};

const DISPLAYNAME_OCCASION_OVERRIDES: Record<string, OccasionTag[]> = {
  "Dress shirt":         ["work", "date-dressy", "event", "interview"],
  "Oxford shirt":        ["work", "date-dressy", "interview"],
  "Flannel shirt":       ["casual"],
  "Chambray shirt":      ["casual"],
  "Button-down shirt":   ["work", "casual", "date-casual"],
  "Polo shirt":          ["casual", "work"],
  "Long-sleeve t-shirt": ["casual", "date-casual"],
  "Hoodie":              ["casual", "active"],
  "Sweatshirt":          ["casual", "active"],
  "Pullover":            ["casual"],
  "Jumper":              ["casual", "date-casual"],
  "Bomber jacket":       ["casual", "date-casual"],
  "Leather jacket":      ["casual", "date-dressy", "night-out"],
  "Denim jacket":        ["casual", "brunch"],
  "Windbreaker":         ["casual", "active"],
  "Parka":               ["casual", "travel"],
  "Suit jacket":         ["work", "event", "interview"],
  "Sport coat":          ["work", "date-dressy"],
  "Peacoat":             ["work", "casual", "date-dressy"],
  "Overcoat":            ["work", "casual"],
  "Trench coat":         ["work", "casual", "travel"],
  "Pencil skirt":        ["work", "date-dressy", "interview"],
  "Mini skirt":          ["casual", "date-casual", "night-out"],
  "Midi skirt":          ["work", "date-dressy", "event", "brunch"],
  "Maxi skirt":          ["casual", "date-casual", "resort"],
  "A-line skirt":        ["casual", "date-casual", "brunch"],
  "Sundress":            ["casual", "brunch", "resort"],
  "Evening gown":        ["event", "wedding", "traditional-event"],
  "Cocktail dress":      ["event", "date-dressy", "night-out"],
  "Shift dress":         ["work", "date-dressy"],
  "Wrap dress":          ["date-dressy", "work", "brunch"],
  "Maxi dress":          ["casual", "date-dressy", "event", "resort"],
  "Bodycon dress":       ["night-out", "date-dressy"],
  "Slip dress":          ["date-dressy", "night-out", "event"],
  "Sequin top":          ["night-out", "event"],
  "Sports bra":          ["active"],
  "Gym bag":             ["active"],
  "Swimsuit":            ["resort"],
  "Cover-up":            ["resort"],
  "Kaftan":              ["resort", "casual", "traditional-event"],
  "Resort dress":        ["resort", "casual"],
  "Espadrilles":         ["casual", "brunch", "resort"],
  "Training shoes":      ["active"],
  "Running shoes":       ["active"],
};

export function inferOccasions(subType: string | null, displayName: string): OccasionTag[] {
  if (DISPLAYNAME_OCCASION_OVERRIDES[displayName]) {
    return DISPLAYNAME_OCCASION_OVERRIDES[displayName];
  }
  if (subType && SUBTYPE_OCCASIONS[subType]) {
    return SUBTYPE_OCCASIONS[subType];
  }
  return ["casual"];
}

// ─── Deterministic season rules ───────────────────────────────────────────────

const FABRIC_SEASONS: Partial<Record<string, SeasonTag[]>> = {
  linen:     ["spring", "summer"],
  lace:      ["spring", "summer"],
  silk:      ["spring", "summer"],
  chiffon:   ["spring", "summer"],
  wool:      ["fall", "winter"],
  cashmere:  ["fall", "winter"],
  tweed:     ["fall", "winter"],
  corduroy:  ["fall", "winter"],
  velvet:    ["fall", "winter"],
  leather:   ["fall", "winter"],
  suede:     ["fall", "winter"],
  knit:      ["fall", "winter"],
  satin:     ["fall", "winter"],
};

const SUBTYPE_SEASONS: Partial<Record<string, SeasonTag[]>> = {
  "tank-top":      ["spring", "summer"],
  "crop-top":      ["spring", "summer"],
  "camisole":      ["spring", "summer"],
  "rashguard":     ["spring", "summer"],
  "sports-bra":    ["spring", "summer"],
  "shorts":        ["spring", "summer"],
  "sandals":       ["spring", "summer"],
  "espadrilles":   ["spring", "summer"],
  "mini-dress":    ["spring", "summer"],
  "mini-skirt":    ["spring", "summer"],
  "sundress":      ["spring", "summer"],
  "resort-dress":  ["spring", "summer"],
  "cover-up":      ["spring", "summer"],
  "kaftan":        ["spring", "summer"],
  "swimsuit":      ["spring", "summer"],
  "sweater":       ["fall", "winter"],
  "turtleneck":    ["fall", "winter"],
  "cardigan":      ["fall", "winter"],
  "knit-top":      ["fall", "winter"],
  "knit-dress":    ["fall", "winter"],
  "hoodie":        ["fall", "winter"],
  "sweatshirt":    ["fall", "winter"],
  "puffer":        ["fall", "winter"],
  "peacoat":       ["fall", "winter"],
  "coat":          ["fall", "winter"],
  "boots":         ["fall", "winter"],
  "ankle-boots":   ["fall", "winter"],
};

export function inferSeasonTags(subType: string | null, fabric: string | null): SeasonTag[] {
  if (fabric) {
    const fromFabric = FABRIC_SEASONS[fabric];
    if (fromFabric) return fromFabric;
  }
  if (subType) {
    const fromSubType = SUBTYPE_SEASONS[subType];
    if (fromSubType) return fromSubType;
  }
  return ["all-season"];
}

// ─── Weight inference from fabric ────────────────────────────────────────────

export function inferWeight(fabric: string | null | undefined): "light" | "mid" | "heavy" | undefined {
  if (!fabric) return undefined;
  if (["wool", "cashmere", "leather", "velvet", "tweed", "suede"].includes(fabric)) return "heavy";
  if (["silk", "satin", "linen", "lace", "chiffon"].includes(fabric)) return "light";
  return "mid";
}

// ─── Description builder ──────────────────────────────────────────────────────

export function buildDescription(displayName: string, colorFamily: string | null): string {
  if (colorFamily) {
    const capitalizedColor = colorFamily.charAt(0).toUpperCase() + colorFamily.slice(1);
    const lower = displayName.toLowerCase();
    // Avoid doubling the colour if Gemini already started the displayName with it
    // e.g. "Green rugby shirt" + colorFamily "green" → don't produce "Green green rugby shirt"
    if (lower.startsWith(colorFamily.toLowerCase())) {
      return displayName.charAt(0).toUpperCase() + displayName.slice(1);
    }
    return `${capitalizedColor} ${lower}`;
  }
  return displayName;
}

// ─── Perceptual colour helpers (sRGB → HSL / CIE Lab) ────────────────────────
// Restored for computing dominantHsl / dominantLab from Gemini's dominant RGB.

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      case bn: h = (rn - gn) / d + 4; break;
    }
    h *= 60;
  }
  return { h, s, l };
}

export function rgbToLab(r: number, g: number, b: number): { L: number; a: number; b: number } {
  const lin = [r, g, b].map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const X = (lin[0] * 0.4124564 + lin[1] * 0.3575761 + lin[2] * 0.1804375) / 0.95047;
  const Y = (lin[0] * 0.2126729 + lin[1] * 0.7151522 + lin[2] * 0.0721750);
  const Z = (lin[0] * 0.0193339 + lin[1] * 0.1191920 + lin[2] * 0.9503041) / 1.08883;
  const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : (7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

// sRGB HSL → RGB (inverse of rgbToHsl). Used by the centroid correction path
// to re-derive Lab from a corrected HSL value.
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0, g1 = 0, b1 = 0;
  if      (hp < 1) { r1 = c; g1 = x; }
  else if (hp < 2) { r1 = x; g1 = c; }
  else if (hp < 3) { g1 = c; b1 = x; }
  else if (hp < 4) { g1 = x; b1 = c; }
  else if (hp < 5) { r1 = x; b1 = c; }
  else             { r1 = c; b1 = x; }
  const m = l - c / 2;
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

// ─── RGB/colorFamily consistency validation ───────────────────────────────────
// When Gemini provides a dominantRgb that is clearly inconsistent with the
// stated colorFamily (e.g. because the background contaminated the sampled
// pixel), we substitute the family centroid so perceptual scoring remains
// meaningful. The colorFamily label itself is never changed — only the derived
// HSL/Lab values used for combo scoring.
//
// Thresholds are intentionally loose to avoid over-correcting colours near
// family boundaries. Adjust here rather than scattering magic numbers.
const DOMINANT_RGB_HUE_THRESHOLD_DEG = 40;
const DOMINANT_RGB_ACHROMATIC_SAT_THRESHOLD = 0.25;

// Representative HSL per valid colour family. Mirrors the FAMILY_CENTROID_HSL
// table in constants/colorPerceptual.ts (kept separate — server cannot import
// client constants).
export const SERVER_FAMILY_CENTROID_HSL: Record<string, { h: number; s: number; l: number }> = {
  black:    { h:   0, s: 0.00, l: 0.05 },
  white:    { h:   0, s: 0.00, l: 0.97 },
  grey:     { h:   0, s: 0.00, l: 0.55 },
  cream:    { h:  42, s: 0.45, l: 0.92 },
  beige:    { h:  36, s: 0.30, l: 0.78 },
  camel:    { h:  33, s: 0.45, l: 0.55 },
  brown:    { h:  25, s: 0.50, l: 0.30 },
  red:      { h:   0, s: 0.85, l: 0.45 },
  burgundy: { h: 345, s: 0.65, l: 0.30 },
  coral:    { h:  10, s: 0.80, l: 0.65 },
  orange:   { h:  25, s: 0.85, l: 0.55 },
  yellow:   { h:  55, s: 0.90, l: 0.60 },
  mustard:  { h:  48, s: 0.75, l: 0.50 },
  gold:     { h:  48, s: 0.85, l: 0.55 },
  olive:    { h:  75, s: 0.45, l: 0.35 },
  khaki:    { h:  50, s: 0.30, l: 0.55 },
  green:    { h: 140, s: 0.50, l: 0.40 },
  mint:     { h: 150, s: 0.40, l: 0.80 },
  teal:     { h: 175, s: 0.55, l: 0.40 },
  blue:     { h: 215, s: 0.70, l: 0.50 },
  navy:     { h: 220, s: 0.55, l: 0.20 },
  silver:   { h:   0, s: 0.00, l: 0.75 },
  lavender: { h: 265, s: 0.40, l: 0.75 },
  purple:   { h: 275, s: 0.55, l: 0.45 },
  pink:     { h: 340, s: 0.55, l: 0.75 },
  maroon:   { h:   0, s: 0.70, l: 0.30 },
};

// Families where hue is meaningless — only saturation/lightness matter.
const ACHROMATIC_FAMILIES = new Set(["black", "white", "grey"]);

function serverHueDist(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 360 - diff);
}

/**
 * Validates the RGB-derived HSL against the Gemini-stated colorFamily.
 *
 * Returns:
 *   hsl      — the HSL to use (original if consistent, centroid if corrected)
 *   corrected — true when a correction was applied (for logging only)
 *
 * The correction is conservative: a 40° hue tolerance prevents over-correcting
 * legitimate colours near family boundaries (e.g. a warm burgundy near red).
 */
export function validateDominantHsl(
  rgbHsl: { h: number; s: number; l: number },
  colorFamily: string | null,
): { hsl: { h: number; s: number; l: number }; corrected: boolean } {
  if (!colorFamily) return { hsl: rgbHsl, corrected: false };
  const centroid = SERVER_FAMILY_CENTROID_HSL[colorFamily];
  if (!centroid) return { hsl: rgbHsl, corrected: false };

  if (ACHROMATIC_FAMILIES.has(colorFamily)) {
    // black/white/grey: hue is irrelevant — flag only if the RGB is clearly chromatic
    if (rgbHsl.s > DOMINANT_RGB_ACHROMATIC_SAT_THRESHOLD) {
      return { hsl: centroid, corrected: true };
    }
    return { hsl: rgbHsl, corrected: false };
  }

  // Chromatic and near-neutral families (cream/beige/navy/olive etc.): hue check
  if (serverHueDist(rgbHsl.h, centroid.h) > DOMINANT_RGB_HUE_THRESHOLD_DEG) {
    return { hsl: centroid, corrected: true };
  }
  return { hsl: rgbHsl, corrected: false };
}

// ─── Valid value sets (used for validation after Gemini response) ─────────────

export const VALID_CATEGORIES = new Set<string>(["top", "bottom", "dress", "outerwear", "shoes", "bag", "jewelry"]);

export const VALID_SUBTYPES_BY_CATEGORY: Record<string, string[]> = {
  top: [
    "t-shirt","long-sleeve","polo-shirt","henley","rugby-shirt",
    "tank-top","crop-top","shirt","button-down","blouse",
    "sweater","cardigan","turtleneck","knit-top","camisole",
    "hoodie","sweatshirt","sports-bra","sports-hoodie",
    "rashguard","sequin-top","linen-set","buba",
  ],
  bottom: [
    "jeans","trousers","chinos","wide-leg","joggers",
    "shorts","leggings","mini-skirt","midi-skirt","maxi-skirt","pencil-skirt","iro","wrapper",
  ],
  dress: [
    "midi-dress","maxi-dress","mini-dress","wrap-dress","shirt-dress","cocktail-dress",
    "knit-dress","bodycon-dress","slip-dress","gown","sundress",
    "resort-dress","cover-up","kaftan","aso-ebi","iro-and-buba","boubou",
  ],
  outerwear: [
    "blazer","coat","peacoat","trench","jacket","hoodie",
    "bomber-jacket","leather-jacket","puffer","raincoat","vest","denim-jacket","windbreaker",
  ],
  shoes: [
    "sneakers","training-shoes","heels","pumps","stilettos","strappy-heels","block-heels",
    "flats","boots","ankle-boots","sandals","espadrilles","loafers","mules",
  ],
  bag: [
    "tote","crossbody","clutch","backpack","shoulder-bag","mini-bag",
    "gym-bag","wicker-bag","evening-bag","beach-bag",
  ],
  jewelry: [
    "necklace","earrings","bracelet","ring","watch","brooch",
    "statement-earrings","sunglasses","sunhat",
    "gele","headwrap","head-scarf","structured-headpiece","stole",
  ],
};

export const VALID_COLOR_FAMILIES = new Set<string>([
  "black","white","grey","cream","beige","camel","brown",
  "red","burgundy","coral","orange","yellow","olive","green",
  "blue","navy","lavender","pink","purple","teal","mint","mustard",
  "gold","silver","khaki","maroon",
]);

/**
 * Fixed, reviewed fallbacks for colour words outside the picker vocabulary.
 * Keys are normalised to lowercase words; outputs are always picker values.
 */
export const CLASSIFIER_COLOR_SYNONYMS: Readonly<Record<string, string>> = Object.freeze({
  sage: "green",
  "sage green": "green",
  forest: "green",
  "forest green": "green",
  moss: "olive",
  "moss green": "olive",
  lime: "green",
  "lime green": "green",
  charcoal: "grey",
  "charcoal grey": "grey",
  "off white": "cream",
  taupe: "beige",
  rose: "pink",
  blush: "pink",
  peach: "coral",
  "burnt orange": "orange",
  rust: "brown",
  cobalt: "blue",
  "cobalt blue": "blue",
  turquoise: "teal",
  mauve: "lavender",
  plum: "purple",
  aubergine: "purple",
  "mustard yellow": "mustard",
  bronze: "gold",
  "rose gold": "gold",
});

export const CLASSIFIER_COLOR_RGB_MAX_DELTA_E = 25;

export type ClassifierColorResolution = {
  originalWord: string;
  colorFamily: string | null;
  method: "synonym" | "rgb" | "unset";
};

export type ClassifierColorResolutionInfo = ClassifierColorResolution;

function normalizeColorWord(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function isDominantRgb(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 &&
    value.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255);
}

function labDistance(
  left: { L: number; a: number; b: number },
  right: { L: number; a: number; b: number },
): number {
  return Math.hypot(left.L - right.L, left.a - right.a, left.b - right.b);
}

/**
 * Resolve only the colour field. Category, subtype and all other required
 * classifier fields retain their existing strict validation.
 */
export function resolveClassifierColor(
  rawColor: unknown,
  dominantRgb?: unknown,
): ClassifierColorResolution {
  const originalWord = typeof rawColor === "string"
    ? (/^[a-zA-Z]+(?:[ -][a-zA-Z]+){0,2}$/.test(rawColor.trim()) && rawColor.trim().length <= 48
      ? rawColor.trim() : "[invalid-colour-token]")
    : rawColor == null ? "" : "[non-string]";

  if (typeof rawColor === "string" && VALID_COLOR_FAMILIES.has(rawColor)) {
    return { originalWord, colorFamily: rawColor, method: "synonym" };
  }

  const normalised = typeof rawColor === "string" ? normalizeColorWord(rawColor) : "";
  if (VALID_COLOR_FAMILIES.has(normalised)) {
    return { originalWord, colorFamily: normalised, method: "synonym" };
  }
  const synonym = CLASSIFIER_COLOR_SYNONYMS[normalised];
  if (synonym) {
    return { originalWord, colorFamily: synonym, method: "synonym" };
  }

  if (isDominantRgb(dominantRgb)) {
    const observed = rgbToLab(dominantRgb[0], dominantRgb[1], dominantRgb[2]);
    let nearest: { name: string; distance: number } | undefined;
    for (const name of VALID_COLOR_FAMILIES) {
      const centroid = SERVER_FAMILY_CENTROID_HSL[name];
      if (!centroid) continue;
      const [r, g, b] = hslToRgb(centroid.h, centroid.s, centroid.l);
      const distance = labDistance(observed, rgbToLab(r, g, b));
      if (!nearest || distance < nearest.distance) nearest = { name, distance };
    }
    if (nearest && nearest.distance <= CLASSIFIER_COLOR_RGB_MAX_DELTA_E) {
      return { originalWord, colorFamily: nearest.name, method: "rgb" };
    }
  }

  return { originalWord, colorFamily: null, method: "unset" };
}

const classifierColorResolutionCounts = new Map<string, number>();
let classifierColorResolutionTotal = 0;

/** Count-only structured diagnostic; never includes an image or account field. */
export function recordClassifierColorResolution(resolution: ClassifierColorResolutionInfo): void {
  classifierColorResolutionTotal += 1;
  const rawWord = resolution.originalWord || "(empty)";
  const word = classifierColorResolutionCounts.has(rawWord) || classifierColorResolutionCounts.size < 256
    ? rawWord : "(other)";
  const wordCount = (classifierColorResolutionCounts.get(word) ?? 0) + 1;
  classifierColorResolutionCounts.set(word, wordCount);
  console.info(JSON.stringify({
    event: "classifier_colour_resolution",
    originalWord: word,
    resolvedColour: resolution.colorFamily ?? "unset",
    method: resolution.method,
    count: wordCount,
    totalCount: classifierColorResolutionTotal,
  }));
}

export function getClassifierColorResolutionCounts(): {
  total: number;
  byWord: Record<string, number>;
} {
  return { total: classifierColorResolutionTotal, byWord: Object.fromEntries(classifierColorResolutionCounts) };
}

const VALID_FABRICS = new Set<string>([
  "cotton","linen","lace","silk","chiffon","satin","wool","cashmere",
  "knit","denim","leather","suede","velvet","corduroy","tweed","jersey","synthetic",
  ...ADDITIONAL_FABRICS,
]);

const VALID_PATTERNS = new Set<string>(["solid","stripe","floral","check","print","wax-print","color-block","geometric","animal"]);
const VALID_PATTERN_SCALES = new Set<string>(["small","medium","large"]);
const VALID_FITS = new Set<string>(["slim","regular","loose","oversized","tailored"]);
const VALID_NECKLINES = new Set<string>(["crew","v-neck","scoop","turtleneck","boat","square","halter","off-shoulder","collared"]);
const VALID_SLEEVE_LENGTHS = new Set<string>(["sleeveless","short","three-quarter","long"]);
const VALID_RISES = new Set<string>(["low","mid","high"]);
const VALID_WARMTH_BANDS = new Set<string>(["cold","cool","mild","warm","hot"]);

const SUBTYPE_ALIASES: Record<string, string> = {
  "head tie": "gele",
  "head-tie": "gele",
  "aso-oke gele": "gele",
  "head wrap": "headwrap",
  "head-wrap": "headwrap",
  "head scarf": "head-scarf",
  "headscarf": "head-scarf",
  "chiffon head scarf": "head-scarf",
  "structured headpiece": "structured-headpiece",
  "kente stole": "stole",
  "kente-pattern stole": "stole",
  "woven stole": "stole",
  "aso ebi": "aso-ebi",
  "iro & buba": "iro-and-buba",
  "iro and buba": "iro-and-buba",
  "iro/buba": "iro-and-buba",
  "buba blouse": "buba",
  "wrapper skirt": "wrapper",
  "iro/wrapper": "wrapper",
  "grand boubou": "boubou",
  "caftan": "kaftan",
};

const PATTERN_ALIASES: Record<string, string> = {
  "ankara": "wax-print",
  "wax print": "wax-print",
  "african wax print": "wax-print",
  "african wax-print": "wax-print",
};

const FABRIC_ALIASES: Record<string, string> = {
  "african lace": "lace",
  "french lace": "lace",
  "lace fabric": "lace",
};

function normalizeTaxonomyValue(value: string | null | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function normalizeGarmentSubType(value: string | null | undefined): string {
  const normalized = normalizeTaxonomyValue(value);
  return SUBTYPE_ALIASES[normalized] ?? normalized;
}

export function normalizeGarmentPattern(value: string | null | undefined): string {
  const normalized = normalizeTaxonomyValue(value);
  return PATTERN_ALIASES[normalized] ?? normalized;
}

export function normalizeGarmentFabric(value: string | null | undefined): string {
  const normalized = normalizeTaxonomyValue(value);
  return FABRIC_ALIASES[normalized] ?? normalized;
}

// ─── Pure processing function ─────────────────────────────────────────────────
// Separating parse/validate/build from the HTTP layer makes the core logic
// directly testable without Express req/res or Gemini API calls.

export interface ClassificationResult {
  category: ItemCategory | null;
  subType: string | null;
  colorFamily: string | null;
  /** Internal route telemetry; stripped before sending the response to clients. */
  colorResolution?: ClassifierColorResolutionInfo;
  accentColor?: string;
  description: string;
  occasionTags: OccasionTag[];
  seasonTags: SeasonTag[];
  pattern?: string;
  patternScale?: string;
  fit?: string;
  neckline?: string;
  sleeveLength?: string;
  rise?: string;
  warmthBand?: string;
  fabric?: string;
  weight?: "light" | "mid" | "heavy";
  dominantHsl?: { h: number; s: number; l: number };
  dominantLab?: { L: number; a: number; b: number };
  modelConfidence: number;
  source: "gemini";
}

export type GuardrailResult = { refused: true; reason: string };

const DEFAULT_REFUSAL_REASON = "This image could not be classified as a clothing item.";

function sanitizeRefusalReason(reason: unknown): string {
  if (typeof reason !== "string") return DEFAULT_REFUSAL_REASON;
  const sanitized = reason.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  return sanitized || DEFAULT_REFUSAL_REASON;
}

export function processGeminiResult(parsed: GeminiResult): ClassificationResult | GuardrailResult {
  // Content guardrail
  if (parsed.refused) {
    return {
      refused: true,
      reason: sanitizeRefusalReason(parsed.reason),
    };
  }

  // A textile or a waist sash is not a stole. Require an explicit garment-use
  // assessment before accepting this accessory from either classifier route.
  if (parsed.category === "jewelry" &&
      normalizeGarmentSubType(parsed.subType) === "stole" &&
      parsed.wearPosition !== "shoulder-neck") {
    return { refused: true, reason: "This does not clearly show a shoulder or neck stole. Please photograph the wearable item." };
  }

  // Validate and sanitise each field
  const category = VALID_CATEGORIES.has(parsed.category ?? "")
    ? (parsed.category as ItemCategory)
    : null;

  const normalizedSubType = normalizeGarmentSubType(parsed.subType);
  const validSubTypes = category ? VALID_SUBTYPES_BY_CATEGORY[category] : [];
  const subType = validSubTypes.includes(normalizedSubType)
    ? normalizedSubType
    : null;

  const colorResolution = resolveClassifierColor(parsed.colorFamily, parsed.dominantRgb);
  const colorFamily = colorResolution.colorFamily;

  const accentColor =
    parsed.accentColor && VALID_COLOR_FAMILIES.has(parsed.accentColor)
      ? parsed.accentColor
      : undefined;

  const rawFabric = normalizeTaxonomyValue(parsed.fabric);
  const normalizedFabric = normalizeGarmentFabric(parsed.fabric);
  const fabric = VALID_FABRICS.has(rawFabric) ? rawFabric
    : VALID_FABRICS.has(normalizedFabric) ? normalizedFabric : undefined;

  const normalizedPattern = normalizeGarmentPattern(parsed.pattern);
  const pattern =
    VALID_PATTERNS.has(normalizedPattern)
      ? normalizedPattern
      : undefined;

  const patternScale =
    parsed.patternScale && VALID_PATTERN_SCALES.has(parsed.patternScale)
      ? parsed.patternScale
      : undefined;

  const fit =
    parsed.fit && VALID_FITS.has(parsed.fit)
      ? parsed.fit
      : undefined;

  const neckline =
    parsed.neckline && VALID_NECKLINES.has(parsed.neckline)
      ? parsed.neckline
      : undefined;

  const sleeveLength =
    parsed.sleeveLength && VALID_SLEEVE_LENGTHS.has(parsed.sleeveLength)
      ? parsed.sleeveLength
      : undefined;

  const rise =
    parsed.rise && VALID_RISES.has(parsed.rise)
      ? parsed.rise
      : undefined;

  const warmthBand =
    parsed.warmthBand && VALID_WARMTH_BANDS.has(parsed.warmthBand)
      ? parsed.warmthBand
      : undefined;

  const modelConfidence =
    typeof parsed.modelConfidence === "number"
      ? Math.min(1, Math.max(0, parsed.modelConfidence))
      : 0.7;

  const displayName = parsed.displayName ??
    (category ? category.charAt(0).toUpperCase() + category.slice(1) : "Clothing item");
  const description = buildDescription(displayName, colorFamily);
  const occasionTags = inferOccasions(subType, displayName);
  const weight = inferWeight(fabric);
  const seasonTags = inferSeasonTags(subType, fabric ?? null);

  // Derive perceptual colour signals from Gemini's representative RGB
  let dominantHsl: { h: number; s: number; l: number } | undefined;
  let dominantLab: { L: number; a: number; b: number } | undefined;

  if (
    Array.isArray(parsed.dominantRgb) &&
    parsed.dominantRgb.length === 3 &&
    parsed.dominantRgb.every((v: unknown) => typeof v === "number" && v >= 0 && v <= 255)
  ) {
    const [r, g, b] = parsed.dominantRgb as [number, number, number];
    const rawHsl = rgbToHsl(r, g, b);
    const { hsl: validatedHsl, corrected } = validateDominantHsl(rawHsl, colorFamily);
    if (corrected) {
      // Image-derived colour values are not operational diagnostics.
      const [cr, cg, cb] = hslToRgb(validatedHsl.h, validatedHsl.s, validatedHsl.l);
      dominantHsl = validatedHsl;
      dominantLab = rgbToLab(cr, cg, cb);
    } else {
      dominantHsl = rawHsl;
      dominantLab = rgbToLab(r, g, b);
    }
  }

  return {
    category,
    subType,
    colorFamily,
    ...(colorResolution.method !== "synonym" ||
        typeof parsed.colorFamily !== "string" ||
        !VALID_COLOR_FAMILIES.has(parsed.colorFamily)
      ? { colorResolution }
      : {}),
    accentColor,
    description,
    occasionTags,
    seasonTags,
    pattern,
    patternScale,
    fit,
    neckline,
    sleeveLength,
    rise,
    warmthBand,
    fabric,
    weight,
    dominantHsl,
    dominantLab,
    modelConfidence,
    source: "gemini",
  };
}

// ─── Gemini classifier ────────────────────────────────────────────────────────

export const GEMINI_PROMPT = `You are a fashion classification AI for a wardrobe styling app. Your job is to identify the clothing item shown in the image and return a structured JSON response.

CONTENT GUARDRAILS — check these FIRST before classifying:
If the image is ANY of the following, do NOT classify — return a refusal:
- Blurry, too dark, or unreadable
- No clothing item visible (blank wall, furniture, food, scenery, etc.)
- A selfie or portrait where the person's face is the main subject
- Explicit, inappropriate, or sexually suggestive content
- Animals, pets, or non-fashion subjects
- Several unrelated garments with no single item clearly dominating (a pile of clothes or a full outfit flat-lay).

A matching pair (shoes, sandals, boots, earrings, gloves, socks) and a coordinated set worn as a unit (e.g. a two-piece set) count as ONE item and must be classified, not refused for containing multiple pieces. For multiple garments, refuse only when they are unrelated and no single item clearly dominates. When in doubt about multiple garments, classify the dominant item instead of refusing. Use the existing supported schema; do not invent a new set subtype.

If a guardrail is triggered, return ONLY this JSON:
{ "refused": true, "reason": "A brief plain-English reason the user will see, e.g. 'This looks like a selfie rather than a clothing item. Please photograph the garment on its own or on a hanger.'" }

─── CLASSIFICATION (only if no guardrail triggered) ───────────────────────────

Return a JSON object with these fields:

category (required): Exactly one of: "top" | "bottom" | "dress" | "outerwear" | "shoes" | "bag" | "jewelry"

subType (required): Exactly one value from the list for the chosen category:
  top       → "t-shirt" | "long-sleeve" | "polo-shirt" | "henley" | "rugby-shirt" | "tank-top" | "crop-top" | "shirt" | "button-down" | "blouse" | "sweater" | "cardigan" | "turtleneck" | "knit-top" | "camisole" | "hoodie" | "sweatshirt" | "sports-bra" | "sports-hoodie" | "windbreaker" | "rashguard" | "sequin-top" | "linen-set" | "buba"
  bottom    → "jeans" | "trousers" | "chinos" | "wide-leg" | "joggers" | "shorts" | "leggings" | "mini-skirt" | "midi-skirt" | "maxi-skirt" | "pencil-skirt" | "iro" | "wrapper"
  dress     → "midi-dress" | "maxi-dress" | "mini-dress" | "wrap-dress" | "shirt-dress" | "cocktail-dress" | "knit-dress" | "bodycon-dress" | "slip-dress" | "gown" | "sundress" | "resort-dress" | "cover-up" | "kaftan" | "aso-ebi" | "iro-and-buba" | "boubou"
  outerwear → "blazer" | "coat" | "peacoat" | "trench" | "jacket" | "hoodie" | "bomber-jacket" | "leather-jacket" | "puffer" | "raincoat" | "vest" | "denim-jacket"
  shoes     → "sneakers" | "training-shoes" | "heels" | "pumps" | "stilettos" | "strappy-heels" | "block-heels" | "flats" | "boots" | "ankle-boots" | "sandals" | "espadrilles" | "loafers" | "mules"
  bag       → "tote" | "crossbody" | "clutch" | "backpack" | "shoulder-bag" | "mini-bag" | "gym-bag" | "wicker-bag" | "evening-bag" | "beach-bag"
  jewelry   → "necklace" | "earrings" | "bracelet" | "ring" | "watch" | "brooch" | "statement-earrings" | "sunglasses" | "sunhat" | "gele" | "headwrap" | "head-scarf" | "structured-headpiece" | "stole"

African/Nigerian garment guidance:
- Do not refuse a clear fashion head covering just because it is culturally specific or is not a conventional Western garment.
- Classify a gele/head tie, including an Ankara or aso-oke gele, as category "jewelry", subType "gele". For Ankara, describe the textile with pattern "wax-print"; only name a fabric when it is supported by the available fabric values.
- Use "headwrap" for a wrapped head covering that is not specifically a gele; use "head-scarf" for a soft scarf worn on the head (fabric "chiffon" only when applicable); use "structured-headpiece" for sculptural or structured ceremonial headwear.
- Use "buba" for an individual buba blouse, "iro" or "wrapper" for an individual wrapped lower garment, and "iro-and-buba" when the coordinated outfit is shown as one wardrobe item.
- Use "aso-ebi" for a complete coordinated aso-ebi outfit, and "boubou" for a boubou/grand boubou.
- Ankara/African wax print describes pattern, not silhouette: keep the garment's canonical subType and use pattern "wax-print".
- For a clearly identifiable shoulder/neck stole (including a Kente or Kente-pattern stole), use category "jewelry" and subType "stole" with wearPosition "shoulder-neck". A garment on a hanger can qualify if its intended shoulder/neck use is clear. Do not use stole for bare Kente cloth, loose/decorative textile, a waist sash, a neck scarf, a lower-body wrapper or a gele/headwrap. Refuse loose/non-wearable textiles rather than treating them as jewelry.
- "Kente" describes a textile tradition or visual motif, not the garment's cut or proof of authentic hand-weaving. Name a Kente or Kente-pattern stole only when visually justified; do not infer cotton or silk from its appearance, and never convert a Kente motif to pattern "wax-print". If the material or pattern cannot be identified independently, omit that field.

displayName (required): A concise human-readable name for the specific item, e.g. "Trench coat", "Floral midi dress", "Leather ankle boots". Use title case.

wearPosition (required only for jewelry/stole, omit otherwise): Exactly "shoulder-neck" when the image clearly identifies an accessory intended to be worn over the shoulders or around the neck as a stole. If this cannot be established, return a refusal, not a stole classification.

colorFamily (required): The primary/dominant colour of the garment. Exactly one of:
  "black" | "white" | "grey" | "cream" | "beige" | "camel" | "brown" | "red" | "burgundy" | "coral" | "orange" | "yellow" | "olive" | "green" | "blue" | "navy" | "lavender" | "pink" | "purple" | "teal" | "mint" | "mustard" | "gold" | "silver" | "khaki" | "maroon"

accentColor (optional): If the garment has a clearly visible secondary colour, provide it using the same list. Omit if solid or no distinct accent.

Colour distinctions: purple is deeper than lavender; teal is distinct from blue and green; mint is pale green; mustard is earthy yellow; gold and silver have a metallic sheen unlike yellow and grey; khaki is distinct from beige and olive; maroon is darker and browner than burgundy.

fabric (optional): Best-guess material. One of:
  "cotton" | "linen" | "lace" | "silk" | "chiffon" | "satin" | "wool" | "cashmere" | "knit" | "denim" | "leather" | "suede" | "velvet" | "corduroy" | "tweed" | "jersey" | "synthetic"
  | ${ADDITIONAL_FABRICS.map(value => `"${value}"`).join(" | ")}
  Omit if genuinely unclear.

pattern (optional): One of: "solid" | "stripe" | "floral" | "check" | "print" | "wax-print" | "color-block" | "geometric" | "animal"
  Use "wax-print" for Ankara/African wax-resist textiles with bold repeating motifs.
  Default to "solid" if the item has no print. Omit only if truly indeterminate.

patternScale (optional): Only include when pattern is NOT solid. One of: "small" | "medium" | "large"

fit (optional): Overall silhouette/cut of the garment. One of: "slim" | "regular" | "loose" | "oversized" | "tailored"
  Include for tops, bottoms, dresses, outerwear. Omit for shoes, bags, jewelry.

neckline (required for top and dress, omit for all others): One of: "crew" | "v-neck" | "scoop" | "turtleneck" | "boat" | "square" | "halter" | "off-shoulder" | "collared"

sleeveLength (required for top and dress, omit for all others): One of: "sleeveless" | "short" | "three-quarter" | "long"
  This field is critical — it powers the user's no-sleeveless preference. Always include it for tops and dresses.

rise (optional): For bottoms only (jeans, trousers, skirts, etc.). One of: "low" | "mid" | "high"
  Omit for all other categories.

warmthBand (optional): For outerwear only — the warmth level of the layer. One of: "cold" | "cool" | "mild" | "warm" | "hot"
  (cold = heavy winter coat; hot = very lightweight summer layer/vest). Omit for all other categories.

dominantRgb (required): The representative sRGB colour of the garment's primary colour family as a 3-element array [R, G, B] where each value is an integer 0–255. This must correspond to the chosen colorFamily (e.g. a navy item → approximately [26, 42, 74]). Used for perceptual colour scoring.

modelConfidence (required): Your confidence in the classification as a decimal between 0.0 and 1.0.

Return ONLY valid JSON. No markdown, no code fences, no commentary.`;

export const CLASSIFIER_MODELS = getClassifierModelOrder();

interface GeminiResult {
  refused?: boolean;
  reason?: string;
  category?: string;
  subType?: string;
  displayName?: string;
  colorFamily?: unknown;
  accentColor?: string;
  fabric?: string;
  pattern?: string;
  patternScale?: string;
  fit?: string;
  neckline?: string;
  sleeveLength?: string;
  rise?: string;
  warmthBand?: string;
  dominantRgb?: [number, number, number];
  modelConfidence?: number;
  wearPosition?: string;
}

export function isClassificationResponse(value: unknown): value is GeminiResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const parsed = value as GeminiResult;
  if (parsed.refused === true) return true;
  if (
    typeof parsed.category !== "string" ||
    typeof parsed.subType !== "string" ||
    !VALID_CATEGORIES.has(parsed.category)
  ) {
    return false;
  }
  const normalizedSubType = normalizeGarmentSubType(parsed.subType);
  return VALID_SUBTYPES_BY_CATEGORY[parsed.category]?.includes(normalizedSubType) ?? false;
}

function malformedClassifierResponse(res: Response, trace: ClassifierTrace) {
  trace.setOutcomeCode("MALFORMED_RESPONSE");
  reportError(new Error("Malformed classifier response"), "classifier_parse", {
    category: "malformed_response",
    code: "MALFORMED_RESPONSE",
    dependency: "gemini",
    status: 502,
    retryable: false,
    route: "/api/classify-garment",
    requestId: trace.requestId,
  });
  return res.status(502).json({
    error: "classifier_malformed_response",
    code: "MALFORMED_RESPONSE",
    retryable: false,
  });
}

export async function classifyGarment(req: Request, res: Response) {
  const startedAt = Date.now();
  const trace = startClassifierTrace(res, "/api/classify-garment", startedAt);
  let providerImageBase64: string | undefined;
  let providerImageMimeType = "image/jpeg";
  try {
    const { imageBase64, imageUrl, imageMimeType } = req.body;

    if ((!imageBase64 && !imageUrl) || (imageBase64 && imageUrl)) {
      trace.setOutcomeCode("INVALID_IMAGE_INPUT");
      return res.status(400).json({ error: "imageBase64 or imageUrl required" });
    }
    if (imageMimeType !== undefined && !["image/jpeg", "image/png"].includes(imageMimeType)) {
      trace.setOutcomeCode("INVALID_MIME");
      return res.status(400).json({ error: "unsupported_image_mime_type" });
    }

    if (imageBase64) {
      providerImageMimeType = imageMimeType ?? "image/jpeg";
      const inputBytes = Buffer.from(imageBase64, "base64");
      let providerBytes = Buffer.from(inputBytes);
      if (providerImageMimeType === "image/png") {
        try {
          providerBytes = Buffer.from(flattenGarmentPngOnStudio(inputBytes));
        } catch {
          trace.setOutcomeCode("INVALID_PNG");
          return res.status(400).json({ error: "invalid_png_image" });
        }
      }
      providerImageBase64 = providerBytes.toString("base64");
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      trace.setOutcomeCode("MISSING_API_KEY");
      return res.status(500).json({ error: "missing_gemini_api_key", code: "PROVIDER_UNAVAILABLE" });
    }

    // Build the Gemini request parts
    const textPart = { text: GEMINI_PROMPT };

    let imagePart: object;
    if (imageBase64) {
      imagePart = {
        inlineData: {
          mimeType: providerImageMimeType,
          data: providerImageBase64,
        },
      };
    } else {
      imagePart = {
        fileData: {
          fileUri: imageUrl,
          mimeType: "image/jpeg",
        },
      };
    }

    const geminiReq = {
      contents: [
        {
          parts: [textPart, imagePart],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: 512,
      },
    };

    const run = await runGeminiClassifier({
      models: getClassifierModelOrder(),
      apiKey,
      baseRequestBody: geminiReq,
      initialMaxOutputTokens: 512,
      deadlineAt: startedAt + CLASSIFIER_TOTAL_DEADLINE_MS,
      trace,
      decode: (geminiResponse) => {
        const rawText = geminiResponse.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof rawText !== "string") return { kind: "malformed_json" };
        let responseValue: unknown;
        try {
          responseValue = JSON.parse(rawText);
        } catch {
          return { kind: "malformed_json" };
        }
        if (!isClassificationResponse(responseValue)) {
          return { kind: "invalid", code: "INVALID_SCHEMA" };
        }
        const parsed = responseValue as GeminiResult;
        if (parsed.refused === true) return { kind: "refused", value: parsed };
        return { kind: "success", value: parsed };
      },
    });

    if (run.decision.kind === "malformed_json" || run.decision.kind === "invalid") {
      return malformedClassifierResponse(res, trace);
    }

    // ── Delegate to pure processing function ─────────────────────────────────
    const parsed = run.decision.kind === "success" || run.decision.kind === "refused"
      ? run.decision.value
      : undefined;
    const result = parsed ? processGeminiResult(parsed) : { refused: true as const };

    if ("refused" in result && result.refused) {
      trace.setOutcomeCode("CONTENT_GUARDRAIL");
      return res.status(422).json({
        error: "content_guardrail",
        code: "UNREADABLE_PHOTO",
        ...("reason" in result && result.reason ? { reason: result.reason } : {}),
      });
    }

    trace.setOutcomeCode("OK");
    const successResult = result as ClassificationResult;
    if (successResult.colorResolution) recordClassifierColorResolution(successResult.colorResolution);
    const { colorResolution: _colorResolution, ...clientResult } = successResult;
    return res.json(clientResult);
  } catch (err: any) {
    const status = err?.response?.status;
    const isTimeout = err?.code === "ECONNABORTED"
      || err?.code === "ETIMEDOUT"
      || err?.name === "TimeoutError"
      || (typeof err?.message === "string" && err.message.toLowerCase().includes("timeout"));
    const hasResponse = Boolean(err?.response);
    const errorMessage = typeof err?.message === "string" ? err.message.toLowerCase() : "";
    const isNetwork = !hasResponse && (
      axios.isAxiosError(err)
      || ["ENOTFOUND", "ECONNRESET", "EHOSTUNREACH", "ECONNREFUSED"].includes(err?.code)
      || errorMessage.includes("network")
      || errorMessage.includes("offline")
    );

    if (status === 404) {
      trace.setOutcomeCode("MODEL_NOT_FOUND");
      reportError(new Error("Configured classifier model is unavailable"), "classifier_model_configuration", {
        category: "external_dependency",
        code: "EXTERNAL_DEPENDENCY_ERROR",
        dependency: "gemini",
        status,
        retryable: false,
        route: "/api/classify-garment",
        requestId: trace.requestId,
      });
      return res.status(502).json({
        error: "classifier_upstream_failure", code: "PROVIDER_UNAVAILABLE", retryable: false,
      });
    }
    if (isTimeout) {
      trace.setOutcomeCode("REQUEST_TIMEOUT");
      reportError(new Error("Classifier request timed out"), "classifier_request", {
        category: "timeout",
        code: "REQUEST_TIMEOUT",
        dependency: "gemini",
        status: 504,
        retryable: true,
        route: "/api/classify-garment",
        requestId: trace.requestId,
      });
      return res.status(504).json({ error: "classifier_timeout", code: "PROVIDER_TIMEOUT" });
    }
    if (status === 429) {
      trace.setOutcomeCode("RATE_LIMITED");
      reportError(new Error("Classifier upstream rate limit"), "classifier_request", {
        category: "rate_limit",
        code: "RATE_LIMITED",
        dependency: "gemini",
        status,
        retryable: true,
        route: "/api/classify-garment",
        requestId: trace.requestId,
      });
      return res.status(429).json({ error: "rate_limited", code: "PROVIDER_QUOTA" });
    }
    if (status >= 500 && status <= 599) {
      trace.setOutcomeCode("EXTERNAL_DEPENDENCY_ERROR");
      reportError(new Error("Classifier upstream failure"), "classifier_request", {
        category: "external_dependency",
        code: "EXTERNAL_DEPENDENCY_ERROR",
        dependency: "gemini",
        status,
        retryable: true,
        route: "/api/classify-garment",
        requestId: trace.requestId,
      });
      return res.status(502).json({ error: "classifier_upstream_failure", code: "PROVIDER_UNAVAILABLE" });
    }
    if (status >= 400 && status <= 499) {
      trace.setOutcomeCode("PROVIDER_HTTP_ERROR");
      return res.status(502).json({ error: "classifier_upstream_failure", code: "PROVIDER_UNAVAILABLE" });
    }
    if (isNetwork) {
      trace.setOutcomeCode("NETWORK_ERROR");
      reportError(new Error("Classifier network failure"), "classifier_request", {
        category: "network",
        code: "NETWORK_ERROR",
        dependency: "gemini",
        retryable: true,
        route: "/api/classify-garment",
        requestId: trace.requestId,
      });
      return res.status(503).json({ error: "classifier_network_failure", code: "PROVIDER_UNAVAILABLE" });
    }
    trace.setOutcomeCode("INTERNAL_ERROR");
    reportError(new Error("Unexpected classifier failure"), "classifier_request", {
      category: "internal",
      code: "INTERNAL_ERROR",
      dependency: "gemini",
      status,
      retryable: false,
      route: "/api/classify-garment",
      requestId: trace.requestId,
    });
    return res.status(500).json({
      error: "classification_failed",
      code: "INTERNAL_ERROR",
    });
  }
}
