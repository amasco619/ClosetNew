import type { WardrobeItem } from "../constants/types";
import type { CheckLookBrief } from "../lib/checkLookGuard";

export const CHECK_LOOK_REASON_TEMPLATES_ENABLED =
  process.env.CHECK_LOOK_REASON_TEMPLATES_ENABLED === "true";

export const CHECK_LOOK_REASON_TEMPLATES = {
  N1: "{piece} ends above the knee, which is short for {occasion}: a longer hem would work.",
  N2: "{piece} leaves your back or straps uncovered for {occasion}: add a layer that covers them.",
  N3: "{piece} has sheer sleeves without a confirmed lining for {occasion}: a lined layer would work.",
  N4: "{piece} conflicts with one of your saved preferences for {occasion}: choose a piece that fits them.",
  N5: "{piece} may read as bridal for {occasion}: check the couple's colours or choose another colour.",
  N6: "{piece} is outside the assigned colours for {occasion}: choose a piece in the assigned colours.",
  N7: "{piece} is too casual for {occasion}: choose a smarter piece.",
  N8: "{piece} is too informal for a {dressCode} dress code at {occasion}: choose a smarter piece.",
  N9: "Coverage expectations differ between congregations, so we need to know before judging {piece} for {occasion}.",
  R6: "{piece} doesn't meet one of the requirements for {occasion}: swap it for a piece that does.",
  "R6-CHURCH-SLEEVE": "{piece} is sleeveless for {occasion}: add a layer with sleeves.",
  "R6-PENTECOSTAL-MODESTY": "{piece} isn't marked modest under the Pentecostal rule for {occasion}: confirm it or add a layer.",
  R37: "We can't judge {pieceLower} for {occasion} without the colours in its print.",
  "R40-FUNERAL-COLOURS": "We need to confirm the announced colours before we judge this look for {occasion}.",
  "R40-FUNERAL-ASSIGNED-SET": "We need to confirm the assigned set before we judge this look for {occasion}.",
  "R40-ASO-EBI": "We need to confirm the assigned aso-ebi set before we judge this look for {occasion}.",
  "R60-HOT-WOOL": "{piece} in {fabric} is too warm for {occasion} at {temperature}°C: swap it for a lighter piece.",
  "R60-OWAMBE-WHITE-SNEAKERS": "White sneakers are too casual for {occasion}: swap them for smarter shoes.",
  "R60-BUSINESS-JEANS": "Jeans are too casual for the business dress code at {occasion}: swap them for smarter bottoms.",
  "R60-WORK-JEWELLERY-COUNT": "That is {count} jewellery pieces, a lot for {occasion}: wear fewer.",
} as const;

export type CheckLookReasonTemplateId = keyof typeof CHECK_LOOK_REASON_TEMPLATES;

export function checkLookPieceLabel(items: readonly WardrobeItem[]): string {
  const item = items.find(value => value.category === "dress") ??
    items.find(value => value.category === "top") ??
    items.find(value => value.category === "bottom") ??
    items[0];
  if (!item) return "this piece";
  const subtype = item.subType.trim().toLowerCase().replace(/[_\s]+/g, "-");
  const colour = item.colorFamily.trim().toLowerCase();
  const hasKnownColour = !!colour &&
    !/^(?:unknown\b|not[- ]?sure\b|multi(?:colou?r)?\b|various\b|multiple\b)/i.test(colour);
  const colourPrefix = hasKnownColour ? `${colour} ` : "";
  const pairSubtypes = new Set([
    "jeans", "trousers", "shorts", "leggings", "sneakers", "trainers",
    "boots", "sandals", "earrings", "gloves", "sunglasses",
  ]);
  if (pairSubtypes.has(subtype)) return `the pair of ${colourPrefix}${subtype}`;
  return subtype ? `the ${colourPrefix}${subtype}` : `the ${colourPrefix}${item.category}`;
}

export function checkLookOccasionLabel(brief: CheckLookBrief): string {
  const labels: Record<string, string> = {
    "traditional-wedding": "a traditional wedding",
    "naming-ceremony": "a naming ceremony",
    "traditional-event": "a traditional event",
    "owambe": "an owambe",
    "church": "a church service",
    "funeral": "a funeral",
    "interview": "an interview",
    "work": "work",
    "date": "a date",
    "casual": "a casual occasion",
    "travel": "a trip",
    "event": "an event",
    "wedding": "a wedding",
  };
  return labels[brief.context] ?? brief.context.replace(/-/g, " ");
}

export function checkLookDressCodeLabel(value: string | undefined): string {
  const labels: Record<string, string> = {
    "smart-casual": "smart casual",
    "black-tie": "black tie",
  };
  return value ? labels[value] ?? value.replace(/-/g, " ") : "formal";
}

export function renderCheckLookReason(
  templateId: CheckLookReasonTemplateId,
  values: Partial<Record<"piece" | "pieceLower" | "occasion" | "dressCode" | "fabric" | "temperature" | "count", string | number>> = {},
): string {
  const template: string = CHECK_LOOK_REASON_TEMPLATES[templateId];
  return template.replace(/\{(piece|pieceLower|occasion|dressCode|fabric|temperature|count)\}/g, (_match, key: string, offset: number) => {
    const value = String(values[key as keyof typeof values] ?? (
      key === "piece" ? "This piece" :
        key === "pieceLower" ? "this piece" :
          key === "occasion" ? "this occasion" :
            key === "dressCode" ? "formal" : "this detail"
    ));
    return key === "piece" && offset === 0
      ? value.replace(/^./, first => first.toUpperCase())
      : value;
  });
}

export function templatedCheckLookReason(
  templateId: CheckLookReasonTemplateId,
  brief: CheckLookBrief,
  items: readonly WardrobeItem[],
  extra: Partial<Record<"dressCode" | "fabric" | "temperature" | "count", string | number>> = {},
): string {
  return renderCheckLookReason(templateId, {
    piece: checkLookPieceLabel(items),
    pieceLower: checkLookPieceLabel(items),
    occasion: checkLookOccasionLabel(brief),
    ...extra,
  });
}
