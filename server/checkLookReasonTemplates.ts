import type { WardrobeItem } from "../constants/types";
import type { CheckLookBrief } from "../lib/checkLookGuard";

export const CHECK_LOOK_REASON_TEMPLATES_ENABLED =
  process.env.CHECK_LOOK_REASON_TEMPLATES_ENABLED === "true";

export const CHECK_LOOK_REASON_TEMPLATES = {
  N1: "{piece} has a hem above the knee for {occasion}.",
  N2: "{piece} needs a worn cover for {occasion}.",
  N3: "{piece} has a sheer sleeve without confirmed lining for {occasion}.",
  N4: "{piece} conflicts with one of your preferences for {occasion}.",
  N5: "{piece} may read as bridal for {occasion}; check the couple's colours.",
  N6: "{piece} does not match the assigned colours for {occasion}.",
  N7: "{piece} may be too informal for {occasion}.",
  N8: "{piece} may not suit the formal dress code for {occasion}.",
  N9: "Please confirm whether {piece} meets coverage expectations for {occasion}.",
  R6: "{piece} is affected by a wardrobe preference for {occasion}.",
  R37: "I can't assess print colours on {pieceLower} for {occasion}.",
  R40: "Please confirm the {missing} for {occasion}.",
  "R60-HOT-WOOL": "{piece} in {fabric} may be too warm for {occasion} at {temperature}°C.",
  "R60-OWAMBE-WHITE-SNEAKERS": "White sneakers may be too casual for {occasion}.",
  "R60-BUSINESS-JEANS": "Jeans may be too casual for the business dress code at {occasion}.",
  "R60-WORK-JEWELLERY-COUNT": "This look has {count} jewellery pieces for {occasion}; consider wearing fewer.",
} as const;

export type CheckLookReasonTemplateId = keyof typeof CHECK_LOOK_REASON_TEMPLATES;

export function checkLookPieceLabel(items: readonly WardrobeItem[]): string {
  const item = items.find(value => value.category === "dress") ??
    items.find(value => value.category === "top") ??
    items.find(value => value.category === "bottom") ??
    items[0];
  if (!item) return "This piece";
  const subtype = item.subType.trim().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  return subtype ? `The ${subtype}` : `The ${item.category}`;
}

export function checkLookOccasionLabel(brief: CheckLookBrief): string {
  const labels: Record<string, string> = {
    "traditional-wedding": "the traditional wedding",
    "naming-ceremony": "the naming ceremony",
    "traditional-event": "the traditional event",
    "owambe": "the owambe",
    "church": "church",
    "funeral": "the funeral",
    "interview": "the interview",
    "work": "work",
  };
  return labels[brief.context] ?? `the ${brief.context.replace(/-/g, " ")}`;
}

export function renderCheckLookReason(
  templateId: CheckLookReasonTemplateId,
  values: Partial<Record<"piece" | "pieceLower" | "occasion" | "fabric" | "temperature" | "count" | "missing", string | number>> = {},
): string {
  const template: string = CHECK_LOOK_REASON_TEMPLATES[templateId];
  return template.replace(/\{(piece|pieceLower|occasion|fabric|temperature|count|missing)\}/g, (_match, key: string) =>
    String(values[key as keyof typeof values] ?? (
      key === "piece" ? "This piece" :
        key === "pieceLower" ? "this piece" :
          key === "occasion" ? "this occasion" : "this detail"
    )),
  );
}

export function templatedCheckLookReason(
  templateId: CheckLookReasonTemplateId,
  brief: CheckLookBrief,
  items: readonly WardrobeItem[],
  extra: Partial<Record<"fabric" | "temperature" | "count" | "missing", string | number>> = {},
): string {
  return renderCheckLookReason(templateId, {
    piece: checkLookPieceLabel(items),
    pieceLower: checkLookPieceLabel(items).replace(/^./, first => first.toLowerCase()),
    occasion: checkLookOccasionLabel(brief),
    ...extra,
  });
}
