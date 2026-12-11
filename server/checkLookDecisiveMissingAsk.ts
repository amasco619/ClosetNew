import type { CheckLookBrief } from "../lib/checkLookGuard";
import type { WardrobeItem } from "../constants/types";
import type { MissingFact } from "./checkLookJudge";
import { isCheckLookColourNonNeutral } from "./checkLookPrintColoursCantJudge";

// Response-only policy. This never changes the guard, prompt or cached model answer.
export const CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED =
  process.env.CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED === "true";
export const DECISIVE_MISSING_ASK_REASON = "An occasion detail needs confirmation.";
export const CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED =
  process.env.CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED === "true";
export const CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED =
  process.env.CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED === "true";
export const _testOverrides: {
  funeralNeutralMainColour?: boolean;
  asoEbiEvidence?: boolean;
} = {};

const FUNERAL_NEUTRAL_MAIN_COLOURS = new Set(["black", "navy", "charcoal"]);
const STRONG_ASO_EBI_FABRICS = new Set([
  "french lace", "beaded lace", "george", "cord lace", "aso oke",
]);

function mainGarment(items: readonly WardrobeItem[]): WardrobeItem | undefined {
  return items.find(item => item.category === "dress") ??
    items.find(item => item.category === "top") ??
    items.find(item => item.category === "bottom");
}

function hasAsoEbiEvidence(items: readonly WardrobeItem[]): boolean {
  const mainItems = items.filter(item =>
    item.category === "top" || item.category === "bottom" || item.category === "dress",
  );
  return mainItems.some(item => isCheckLookColourNonNeutral(item.colorFamily)) ||
    mainItems.some(item => STRONG_ASO_EBI_FABRICS.has(
      item.fabric?.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ") ?? "",
    ));
}

export function decisiveMissingAsk(
  verdict: string,
  brief: CheckLookBrief,
  missing: readonly string[],
  enabled: boolean,
  items: readonly WardrobeItem[] = [],
): { label: string; missingFact: MissingFact } | null {
  if (!enabled || verdict !== "Works") return null;
  if (brief.context === "funeral") {
    if (brief.assignedGroupId === "not-sure" && missing.includes("assigned funeral set")) {
      return { label: "assigned funeral set", missingFact: "assigned_set" };
    }
    if (missing.includes("announced funeral colours") &&
        (brief.announcedColours.kind === "not-sure" ||
         (brief.announcedColours.kind === "colours" && brief.announcedColours.values.length === 0))) {
      const main = mainGarment(items);
      if ((_testOverrides.funeralNeutralMainColour ??
          CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED) && main &&
          FUNERAL_NEUTRAL_MAIN_COLOURS.has(main.colorFamily.trim().toLowerCase())) return null;
      return { label: "announced funeral colours", missingFact: "announced_colours" };
    }
  }
  if ((brief.context === "traditional-wedding" || brief.context === "owambe" ||
       brief.context === "naming-ceremony") &&
      brief.asoEbiGroupId === "not-sure" && missing.includes("assigned aso-ebi")) {
    if ((_testOverrides.asoEbiEvidence ?? CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED) &&
        !hasAsoEbiEvidence(items)) return null;
    return { label: "assigned aso-ebi", missingFact: "assigned_set" };
  }
  return null;
}
