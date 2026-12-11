import { ALL_PATTERNS } from "../constants/types";
import type { GarmentGroup, WardrobeItem } from "../constants/types";
import { PICKER_COLOURS } from "../shared/garmentVocabulary";
import { confirmedCoOrdPairs } from "../lib/coOrdSets";
import type { JudgeRequest } from "./checkLookJudgeInput";

export const CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED =
  process.env.CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED === "true";

export type PrintColoursCantJudgeCondition =
  | "two_prints_outside_confirmed_co_ord"
  | "strict_print_with_non_neutral_plain_piece";

const NEUTRAL_COLOURS = new Set([
  "black", "white", "grey", "ash", "ivory", "cream", "beige", "stone", "tan", "camel", "navy",
]);
const STORED_COLOURS = new Set<string>(PICKER_COLOURS);
const MAIN_GARMENT_CATEGORIES = new Set(["top", "bottom", "dress"]);

function isPrint(item: WardrobeItem): boolean {
  const pattern = item.pattern?.trim().toLowerCase();
  return !!pattern && pattern !== "solid" && pattern !== "unknown" &&
    (ALL_PATTERNS as readonly string[]).includes(pattern);
}

function isExplicitNotSure(item: WardrobeItem): boolean {
  return item.confirmedFields?.includes("printColors") === true &&
    Array.isArray(item.printColors) && item.printColors.length === 0;
}

function isPickerNonNeutralColour(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return false;
  const colours = normalized.split(/\s+and\s+|[,/&+-]/i).map(part => part.trim()).filter(Boolean);
  if (!colours.length || colours.some(colour => !STORED_COLOURS.has(colour))) return false;
  return colours.some(colour => !NEUTRAL_COLOURS.has(colour));
}

export function isCheckLookColourNonNeutral(value: string | undefined): boolean {
  return isPickerNonNeutralColour(value);
}

function isPlainContrastItem(item: WardrobeItem): boolean {
  const isGele = item.category === "jewelry" && item.subType.trim().toLowerCase() === "gele";
  return item.pattern === "solid" &&
    (MAIN_GARMENT_CATEGORIES.has(item.category) || isGele) &&
    isPickerNonNeutralColour(item.colorFamily);
}

function isStrictOccasion(request: JudgeRequest): boolean {
  return request.brief.context === "work" || request.brief.context === "interview" ||
    ("dressCode" in request.brief &&
      ["business", "conservative", "formal"].includes(request.brief.dressCode ?? ""));
}

export function printColoursCantJudgeConditions(
  request: JudgeRequest,
  items: readonly WardrobeItem[],
  groups: readonly GarmentGroup[],
): PrintColoursCantJudgeCondition[] {
  const selected = request.selection.itemIds
    .map(id => items.find(item => item.id === id))
    .filter((item): item is WardrobeItem => !!item);
  const prints = selected.filter(isPrint);
  const unanswered = new Set(prints.filter(isExplicitNotSure).map(item => item.id));
  if (!unanswered.size) return [];

  const conditions: PrintColoursCantJudgeCondition[] = [];
  const confirmedPairs = confirmedCoOrdPairs(selected, groups);
  const isSameConfirmedSet = (a: WardrobeItem, b: WardrobeItem) =>
    confirmedPairs.some(([top, bottom]) =>
      (top.id === a.id && bottom.id === b.id) || (top.id === b.id && bottom.id === a.id));

  if (prints.some((item, index) => prints.slice(index + 1).some(other =>
    (unanswered.has(item.id) || unanswered.has(other.id)) && !isSameConfirmedSet(item, other)))) {
    conditions.push("two_prints_outside_confirmed_co_ord");
  }

  if (isStrictOccasion(request) && prints.some(item => unanswered.has(item.id)) &&
      selected.some(isPlainContrastItem)) {
    conditions.push("strict_print_with_non_neutral_plain_piece");
  }
  return conditions;
}
