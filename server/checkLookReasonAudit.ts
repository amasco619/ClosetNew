import type { WardrobeItem } from "../constants/types";
import type { CheckLookBrief } from "../lib/checkLookGuard";
import { checkLookOccasionLabel } from "./checkLookReasonTemplates";

export const CHECK_LOOK_REASON_AUDIT_ENABLED =
  process.env.CHECK_LOOK_REASON_AUDIT_ENABLED === "true";

export interface CheckLookReasonAuditCounts {
  item_name_count: number;
  colour_count: number;
  fabric_count: number;
  subtype_count: number;
  occasion_count: number;
}

function mentions(reason: string, value: string | undefined): boolean {
  const term = value?.trim().toLowerCase();
  if (!term || term.length < 2) return false;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "i").test(reason);
}

function countDistinctMatches(reason: string, values: readonly (string | undefined)[]): number {
  return [...new Set(values.map(value => value?.trim().toLowerCase()).filter(Boolean) as string[])]
    .filter(value => mentions(reason, value)).length;
}

export function auditCheckLookReason(
  reason: string,
  items: readonly WardrobeItem[],
  brief: CheckLookBrief,
): CheckLookReasonAuditCounts {
  const namedItems = items as readonly (WardrobeItem & { name?: string; displayName?: string })[];
  return {
    item_name_count: countDistinctMatches(reason, namedItems.flatMap(item => [
      item.name, item.displayName,
    ])),
    colour_count: countDistinctMatches(reason, items.map(item => item.colorFamily)),
    fabric_count: countDistinctMatches(reason, items.map(item => item.fabric)),
    subtype_count: countDistinctMatches(reason, items.map(item => item.subType)),
    occasion_count: countDistinctMatches(reason, [brief.context, checkLookOccasionLabel(brief)]),
  };
}

export function logCheckLookReasonAudit(
  reason: string,
  items: readonly WardrobeItem[],
  brief: CheckLookBrief,
  enabled = CHECK_LOOK_REASON_AUDIT_ENABLED,
  logger: (line: string) => void = console.info,
): CheckLookReasonAuditCounts | null {
  if (!enabled) return null;
  const counts = auditCheckLookReason(reason, items, brief);
  logger(JSON.stringify({ event: "check_look_reason_audit", ...counts }));
  return counts;
}
