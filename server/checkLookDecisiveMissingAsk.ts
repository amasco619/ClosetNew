import type { CheckLookBrief } from "../lib/checkLookGuard";
import type { MissingFact } from "./checkLookJudge";

// Response-only policy. This never changes the guard, prompt or cached model answer.
export const CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED =
  process.env.CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED === "true";
export const DECISIVE_MISSING_ASK_REASON = "An occasion detail needs confirmation.";

export function decisiveMissingAsk(
  verdict: string,
  brief: CheckLookBrief,
  missing: readonly string[],
  enabled: boolean,
): { label: string; missingFact: MissingFact } | null {
  if (!enabled || verdict !== "Works") return null;
  if (brief.context === "funeral") {
    if (brief.assignedGroupId === "not-sure" && missing.includes("assigned funeral set")) {
      return { label: "assigned funeral set", missingFact: "assigned_set" };
    }
    if (missing.includes("announced funeral colours") &&
        (brief.announcedColours.kind === "not-sure" ||
         (brief.announcedColours.kind === "colours" && brief.announcedColours.values.length === 0))) {
      return { label: "announced funeral colours", missingFact: "announced_colours" };
    }
  }
  if ((brief.context === "traditional-wedding" || brief.context === "owambe" ||
       brief.context === "naming-ceremony") &&
      brief.asoEbiGroupId === "not-sure" && missing.includes("assigned aso-ebi")) {
    return { label: "assigned aso-ebi", missingFact: "assigned_set" };
  }
  return null;
}
