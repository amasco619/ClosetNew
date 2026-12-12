import fs from "node:fs";
import path from "node:path";
import type { Constraints, GarmentGroup, WardrobeItem } from "../constants/types";
import {
  guardCheckLook,
  _testOverrides as guardOverrides,
  type CheckLookBrief,
  type CheckLookGarmentFacts,
  type CheckLookRequest,
} from "../lib/checkLookGuard";
import {
  floorJudgeAnswer,
  _testOverrides as floorOverrides,
  type CheckLookFloorRule,
} from "../server/checkLookFloor";
import {
  decisiveMissingAsk,
  _testOverrides as askOverrides,
} from "../server/checkLookDecisiveMissingAsk";
import { printColoursCantJudgeConditions } from "../server/checkLookPrintColoursCantJudge";
import type { JudgeAnswer, JudgeResult, MissingFact } from "../server/checkLookJudge";
import type { JudgeRequest } from "../server/checkLookJudgeInput";

type JudgeVerdict = JudgeResult["verdict"];

const AUTHORIZED_FILES = {
  set4a: "docs/reports/judge-experiment/set4a-r14-run.jsonl",
  set4b: "docs/reports/judge-experiment/set4b-run.jsonl",
  set4bChurch: "docs/reports/judge-experiment/set4b-church-run.jsonl",
  set5R35: "docs/reports/judge-experiment/r35/r35-run.jsonl",
  r44: "docs/reports/judge-experiment/r44/r44-run.jsonl",
  set6Structured: "attached_assets/set6-looks-structured-v3_1795891790866.json",
  set6Preflight: "docs/reports/r48-set6/r48b/r48b-preflight.json",
  set6Run: "docs/reports/r48-set6/r48b/r48b-run.jsonl",
  set6Resume: "docs/reports/r48-set6/r48b/r48b-resume-run.jsonl",
} as const;

const CHURCH_OVERRIDE_IDS = new Set(["B10", "B11", "B12", "B13", "B14", "B25"]);
const FLAG_PROVENANCE_IDS = new Set(["W5-B", "B07"]);
const RULE_INPUT_LOOKS = new Set([
  "Set4|W5-B", "Set4|B07", "Set6|L01", "Set6|L02", "Set5|L20",
]);
const PROVENANCE_COMMENT =
  "# Provenance: Set 4 payload selection rests on the R-44 stripped_fabric flag (false=full-fact, true=fabric-stripped); the R-44 writer is not in the repo.";

function readJsonl<T = Record<string, any>>(filePath: string): T[] {
  return fs
    .readFileSync(filePath, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(line => JSON.parse(line) as T);
}

function normaliseSubtype(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

function inferCategory(name: string): WardrobeItem["category"] {
  const s = normaliseSubtype(name);
  if (["blazer", "coat", "trench", "jacket", "cardigan"].includes(s)) return "outerwear";
  if (
    [
      "dress", "midi-dress", "mini-dress", "maxi-dress", "gown", "abaya", "kaftan",
      "shirt-dress", "slip-dress", "sundress", "bodycon-dress", "iro-and-buba",
      "linen-set", "top-and-skirt-set",
    ].includes(s)
  ) {
    return "dress";
  }
  if (
    [
      "top", "shirt", "blouse", "t-shirt", "camisole", "crop-top", "sweater",
    ].includes(s)
  ) {
    return "top";
  }
  if (
    [
      "trousers", "jeans", "wide-leg", "skirt", "midi-skirt", "mini-skirt", "wrapper", "shorts",
    ].includes(s)
  ) {
    return "bottom";
  }
  if (
    [
      "pumps", "heels", "block-heels", "kitten-heels", "low-heels", "stilettos",
      "strappy-heels", "flats", "loafers", "sandals", "sneakers", "trainers",
      "boots", "ankle-boots",
    ].includes(s)
  ) {
    return "shoes";
  }
  if (["bag", "tote", "clutch"].includes(s)) return "bag";
  if (["necklace", "earrings", "bracelet", "ring", "watch", "gele", "hijab"].includes(s)) {
    return "jewelry";
  }
  throw new Error(`Unmapped item subtype: ${name}`);
}

function parseBrief(raw: Record<string, any>): { brief: CheckLookBrief; temperatureC?: number } {
  const ctx = raw.context as CheckLookBrief["context"];
  const temperatureC = typeof raw.temperature_c === "number" ? raw.temperature_c : undefined;
  const venue = raw.venue ?? undefined;
  const dressCode = raw.dress_code ?? undefined;
  const denomination = raw.denomination ?? undefined;
  const role = raw.role ?? undefined;
  const timeOfDay = raw.time_of_day ?? undefined;

  if (ctx === "church") {
    return {
      brief: {
        context: "church",
        denomination: denomination ?? "not-sure",
        ...(venue ? { venue } : {}),
        ...(dressCode ? { dressCode } : {}),
      },
      temperatureC,
    };
  }
  if (ctx === "funeral") {
    let announcedColours: { kind: "not-sure" } | { kind: "none" } | { kind: "colours"; values: string[] };
    if (Array.isArray(raw.announced_colours)) {
      announcedColours = raw.announced_colours.length
        ? { kind: "colours", values: raw.announced_colours }
        : { kind: "not-sure" };
    } else if (raw.announced_colours === "none") {
      announcedColours = { kind: "none" };
    } else if (typeof raw.announced_colours === "string" && raw.announced_colours !== "not-sure") {
      announcedColours = {
        kind: "colours",
        values: raw.announced_colours.split(/[,/]|(?:\s+and\s+)/i).map((s: string) => s.trim()).filter(Boolean),
      };
    } else {
      announcedColours = { kind: "not-sure" };
    }
    return {
      brief: {
        context: "funeral",
        announcedColours,
        assignedGroupId: raw.assigned_set ?? "none",
        ...(role ? { role } : {}),
        ...(denomination ? { denomination } : {}),
        ...(timeOfDay ? { timeOfDay } : {}),
        ...(venue ? { venue } : {}),
        ...(dressCode ? { dressCode } : {}),
      },
      temperatureC,
    };
  }
  if (ctx === "traditional-wedding" || ctx === "owambe" || ctx === "naming-ceremony") {
    return {
      brief: {
        context: ctx,
        role: role ?? "guest",
        asoEbiGroupId: raw.assigned_set ?? "none",
        ...(denomination ? { denomination } : {}),
        ...(timeOfDay ? { timeOfDay } : {}),
        ...(venue ? { venue } : {}),
        ...(dressCode ? { dressCode } : {}),
      },
      temperatureC,
    };
  }
  if (ctx === "wedding" || ctx === "event") {
    return {
      brief: {
        context: ctx,
        ...(role ? { role } : {}),
        ...(denomination ? { denomination } : {}),
        ...(timeOfDay ? { timeOfDay } : {}),
        ...(venue ? { venue } : {}),
        ...(dressCode ? { dressCode } : {}),
      },
      temperatureC,
    };
  }
  if (ctx === "date") {
    return {
      brief: {
        context: "date",
        ...(denomination ? { denomination } : {}),
        ...(timeOfDay ? { timeOfDay } : {}),
        ...(venue ? { venue } : {}),
        ...(dressCode ? { dressCode } : {}),
      },
      temperatureC,
    };
  }
  return {
    brief: {
      context: ctx,
      ...(denomination ? { denomination } : {}),
      ...(venue ? { venue } : {}),
      ...(dressCode ? { dressCode } : {}),
    },
    temperatureC,
  };
}

interface ParsedLook {
  request: CheckLookRequest;
  items: WardrobeItem[];
  groups: GarmentGroup[];
  constraints?: Partial<Constraints>;
}

function makeItem(
  id: string,
  name: string,
  colour: string,
  fabric?: string,
  pattern?: string,
  sleeveLength?: WardrobeItem["sleeveLength"],
  printColors?: string[],
  printColorsUnknown?: boolean,
): WardrobeItem {
  const category = inferCategory(name);
  const subType = normaliseSubtype(name);
  return {
    id,
    category,
    subType,
    colorFamily: colour,
    photoUri: "",
    createdAt: "",
    occasionTags: [],
    seasonTags: [],
    fabric: (fabric || undefined) as WardrobeItem["fabric"],
    pattern: (pattern as WardrobeItem["pattern"]) || "solid",
    sleeveLength,
    ...(printColorsUnknown
      ? { printColors: [], confirmedFields: ["printColors"] }
      : printColors?.length
        ? { printColors, confirmedFields: ["printColors"] }
        : {}),
  };
}

function parseItemsBlock(
  itemsBlock: string,
  briefRaw: Record<string, any>,
  constraints?: Partial<Constraints>,
): ParsedLook {
  const items: WardrobeItem[] = [];
  const groups: GarmentGroup[] = [];
  const garmentFacts: Record<string, CheckLookGarmentFacts> = {};
  let idx = 0;

  for (const line of itemsBlock.split(/\r?\n/)) {
    if (!line.startsWith("Name:")) continue;
    const fields = Object.fromEntries(
      line
        .split(";")
        .map(part => {
          const colon = part.indexOf(":");
          if (colon < 0) return null;
          return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
        })
        .filter((x): x is [string, string] => Boolean(x)),
    );
    const name = fields["Name"];
    const colour = fields["Colour"] ?? "";
    const fabric = fields["Fabric"];
    const notes = fields["Notes"] ?? "";

    if (name === "confirmed co-ord set") {
      const topMatch = notes.match(/top\s+([a-z-]+)\s+\(([^)]+)\)/i);
      const bottomMatch = notes.match(/bottom\s+([a-z-]+)\s+\(([^)]+)\)/i);
      const memberIds: string[] = [];
      for (const [role, match] of [
        ["top", topMatch],
        ["bottom", bottomMatch],
      ] as const) {
        if (!match) continue;
        const sub = match[1];
        const detail = match[2];
        const pat = detail.split(";")[0].trim();
        const unknownPrint = /Print colours:\s*not sure/i.test(detail);
        const pcMatch = detail.match(/Print colours:\s*(.+)$/i);
        const printColors = !unknownPrint && pcMatch
          ? pcMatch[1].split(",").map(s => s.trim()).filter(Boolean)
          : undefined;
        const id = `item-${++idx}`;
        memberIds.push(id);
        items.push(makeItem(id, sub, colour, fabric, pat, undefined, printColors, unknownPrint));
      }
      if (memberIds.length === 2) {
        groups.push({
          id: `coord-${groups.length + 1}`,
          relationshipType: "coordinated_set",
          confirmationStatus: "user_confirmed",
          members: memberIds.map(garmentId => ({ garmentId, role: "member" })),
        } as unknown as GarmentGroup);
      }
      continue;
    }

    const id = `item-${++idx}`;
    let sleeveLength: WardrobeItem["sleeveLength"] | undefined;
    const facts: CheckLookGarmentFacts = {};
    const sleeveMatch = notes.match(/sleeves\s+(sleeveless|short|three-quarter|long)/i);
    if (sleeveMatch) {
      sleeveLength = sleeveMatch[1].toLowerCase() as WardrobeItem["sleeveLength"];
      facts.sleeveLength = sleeveLength;
    }
    const hemMatch = notes.match(/hem\s+(above-knee|at-or-below-knee)/i);
    if (hemMatch) facts.hemPosition = hemMatch[1].toLowerCase() as CheckLookGarmentFacts["hemPosition"];
    const backMatch = notes.match(/back\/strap coverage\s+(covered|exposed-with-cover|exposed-no-cover)/i);
    if (backMatch) {
      facts.backOrStrapCoverage = backMatch[1].toLowerCase() as CheckLookGarmentFacts["backOrStrapCoverage"];
    }
    const liningMatch = notes.match(/sleeve lining\s+(lined|sheer|not-sure)/i);
    if (liningMatch) {
      facts.sleeveLining = liningMatch[1].toLowerCase() as CheckLookGarmentFacts["sleeveLining"];
    }
    if (Object.keys(facts).length) garmentFacts[id] = facts;

    const firstNoteToken = notes.split(/[,;]/)[0]?.trim().toLowerCase() || "solid";
    const pattern = ["solid", "floral", "stripe", "wax-print", "print", "plaid", "check", "polka-dot"].includes(firstNoteToken)
      ? firstNoteToken
      : "solid";
    const unknownPrint = /Print colours:\s*not sure/i.test(notes);
    const pcMatch = notes.match(/Print colours:\s*([^;]+)/i);
    const printColors = !unknownPrint && pcMatch
      ? pcMatch[1].split(",").map(s => s.trim()).filter(Boolean)
      : undefined;

    items.push(makeItem(id, name, colour, fabric, pattern, sleeveLength, printColors, unknownPrint));
  }

  const { brief, temperatureC } = parseBrief(briefRaw);
  return {
    request: {
      selection: {
        occasion: "event",
        itemIds: items.map(i => i.id),
        ...(temperatureC !== undefined ? { temperatureC } : {}),
      },
      brief,
      ...(Object.keys(garmentFacts).length ? { garmentFacts } : {}),
    },
    items,
    groups,
    constraints,
  };
}

function parseSet6Look(structured: Record<string, any>): ParsedLook {
  const items: WardrobeItem[] = [];
  const garmentFacts: Record<string, CheckLookGarmentFacts> = {};
  structured.items.forEach((raw: Record<string, any>, i: number) => {
    const id = `item-${i + 1}`;
    const facts: CheckLookGarmentFacts = {};
    let sleeveLength: WardrobeItem["sleeveLength"] | undefined;
    if (raw.sleeves) {
      sleeveLength = raw.sleeves as WardrobeItem["sleeveLength"];
      facts.sleeveLength = sleeveLength;
    }
    if (raw.hem) facts.hemPosition = raw.hem;
    if (raw.back_strap) facts.backOrStrapCoverage = raw.back_strap;
    if (Object.keys(facts).length) garmentFacts[id] = facts;
    items.push(
      makeItem(
        id,
        raw.name,
        raw.colour ?? "",
        raw.fabric ?? undefined,
        raw.pattern ?? "solid",
        sleeveLength,
        Array.isArray(raw.print_colours) ? raw.print_colours : undefined,
        Boolean(raw.print_colours_unknown),
      ),
    );
  });

  const groups: GarmentGroup[] = [];
  if (Array.isArray(structured.coord_group_item_indices) && structured.coord_group_item_indices.length >= 2) {
    groups.push({
      id: "coord-1",
      relationshipType: "coordinated_set",
      confirmationStatus: "user_confirmed",
      members: structured.coord_group_item_indices.map((idx: number) => ({
        garmentId: `item-${idx + 1}`,
        role: "member",
      })),
    } as unknown as GarmentGroup);
  }

  const { brief, temperatureC } = parseBrief(structured.brief);
  return {
    request: {
      selection: {
        occasion: "event",
        itemIds: items.map(i => i.id),
        ...(temperatureC !== undefined ? { temperatureC } : {}),
      },
      brief,
      ...(Object.keys(garmentFacts).length ? { garmentFacts } : {}),
    },
    items,
    groups,
    constraints: structured.constraints ?? undefined,
  };
}

function setR60Switches(enabled: boolean): void {
  guardOverrides.coveringLayerGuard = enabled;
  guardOverrides.churchContextNarrowing = enabled;
  floorOverrides["R60-HOT-WOOL"] = enabled;
  floorOverrides["R60-OWAMBE-WHITE-SNEAKERS"] = enabled;
  floorOverrides["R60-BUSINESS-JEANS"] = enabled;
  floorOverrides["R60-WORK-JEWELLERY-COUNT"] = enabled;
  floorOverrides.churchDenominationScope = enabled;
  askOverrides.funeralNeutralMainColour = enabled;
  askOverrides.asoEbiEvidence = enabled;
}

interface EvalOutput {
  verdict: string;
  firedFloorRules: CheckLookFloorRule[];
  r40Label: string | null;
  r37Fired: boolean;
}

function evaluateRow(
  look: ParsedLook,
  modelVerdict: JudgeVerdict,
  modelMissingFact: MissingFact | null,
  options: { r60On: boolean; r40Enabled: boolean; r37Enabled: boolean },
): EvalOutput {
  setR60Switches(options.r60On);
  const guard = guardCheckLook({
    ...look.request,
    items: look.items,
    groups: look.groups,
    constraints: look.constraints,
  });

  if (options.r37Enabled) {
    const r37 = printColoursCantJudgeConditions(
      look.request as unknown as JudgeRequest,
      look.items,
      look.groups,
    );
    if (r37.length > 0) {
      return { verdict: "Can't judge", firedFloorRules: [], r40Label: null, r37Fired: true };
    }
  }

  const answer: JudgeAnswer = {
    modelVersion: "replay",
    promptHash: "replay",
    result: { verdict: modelVerdict, reason: "", missing_fact: modelMissingFact },
  };
  const floored = floorJudgeAnswer(answer, {
    request: look.request,
    items: look.items,
    guard,
    constraints: look.constraints,
  });
  let verdict: string = floored.answer.result.verdict;
  let r40Label: string | null = null;
  if (options.r40Enabled) {
    const decisive = decisiveMissingAsk(
      verdict,
      look.request.brief,
      guard.missing,
      true,
      look.items,
    );
    if (decisive) {
      verdict = "Ask";
      r40Label = decisive.label;
    }
  }
  return { verdict, firedFloorRules: floored.firedRules, r40Label, r37Fired: false };
}

function changedRuleLabel(off: EvalOutput, on: EvalOutput): string {
  if (off.verdict === on.verdict) return "";
  const newRules = on.firedFloorRules.filter(r => !off.firedFloorRules.includes(r));
  const droppedRules = off.firedFloorRules.filter(r => !on.firedFloorRules.includes(r));
  const labels: string[] = [...newRules];
  if (droppedRules.length) labels.push(...droppedRules.map(r => `-${r}`));
  if (off.r40Label && !on.r40Label) labels.push(`-R40(${off.r40Label})`);
  if (!off.r40Label && on.r40Label) labels.push(`R40(${on.r40Label})`);
  return labels.join("+") || "R60";
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function hasRuleInputs(set: string, lookId: string): boolean {
  return RULE_INPUT_LOOKS.has(`${set}|${lookId}`);
}

function ruleInputItems(look: ParsedLook, set: string, lookId: string): string {
  if (!hasRuleInputs(set, lookId)) return "";
  return JSON.stringify(look.items.map(item => ({
    fabric: item.fabric ?? "",
    subtype: item.subType,
    category: item.category,
  })));
}

function extractConstraintsFromBody(body: any): Partial<Constraints> | undefined {
  const text: string = body?.contents?.[0]?.parts?.[0]?.text ?? "";
  const match = text.match(/Coverage and never-wear constraints:\s*(\{[^\n]+\})/);
  if (!match) return undefined;
  return JSON.parse(match[1]) as Partial<Constraints>;
}

function main(): void {
  // 1. Load Set 4 payloads (both full-fact and fabric-stripped) from approved logs only.
  const set4Payloads = new Map<string, { full?: ParsedLook; stripped?: ParsedLook }>();
  const set4Sources = [
    { name: "set4a", file: AUTHORIZED_FILES.set4a },
    { name: "set4b", file: AUTHORIZED_FILES.set4b },
    { name: "set4bChurch", file: AUTHORIZED_FILES.set4bChurch },
  ];
  for (const src of set4Sources) {
    for (const row of readJsonl(src.file)) {
      if (row.type !== "call" || !row.look_id || !row.brief_json || !row.items_block) continue;
      if (src.name === "set4b" && CHURCH_OVERRIDE_IDS.has(row.look_id)) continue;
      if (src.name === "set4bChurch" && !CHURCH_OVERRIDE_IDS.has(row.look_id)) continue;
      const isFull = typeof row.condition === "string" && row.condition.startsWith("ask-allowed");
      const isStripped = typeof row.condition === "string" && row.condition.startsWith("fabric-stripped");
      if (!isFull && !isStripped) continue;
      const entry = set4Payloads.get(row.look_id) ?? {};
      const parsed = parseItemsBlock(
        row.items_block,
        JSON.parse(row.brief_json),
        extractConstraintsFromBody(row.body),
      );
      if (isFull && !entry.full) entry.full = parsed;
      if (isStripped && !entry.stripped) entry.stripped = parsed;
      set4Payloads.set(row.look_id, entry);
    }
  }

  // 2. Load Set 5 payloads from approved r35-run.jsonl (draft 2 arm = D2, print colours on).
  const set5Payloads = new Map<string, ParsedLook>();
  for (const row of readJsonl(AUTHORIZED_FILES.set5R35)) {
    if (row.type !== "call" || row.arm !== "D2" || !row.lookId || set5Payloads.has(row.lookId)) continue;
    set5Payloads.set(row.lookId, parseItemsBlock(row.itemsBlock, row.brief));
  }

  // 3. Load Set 6 payloads from structured v3 + preflight.
  const set6Structured = JSON.parse(fs.readFileSync(AUTHORIZED_FILES.set6Structured, "utf8")) as any[];
  const set6Payloads = new Map<string, ParsedLook>();
  for (const look of set6Structured) set6Payloads.set(look.id, parseSet6Look(look));

  const set6Preflight = JSON.parse(fs.readFileSync(AUTHORIZED_FILES.set6Preflight, "utf8")) as {
    rows: Array<{ id: string; arm: string; print_colours_enabled: boolean }>;
  };
  const set6PrintEnabled = new Map<string, boolean>();
  for (const r of set6Preflight.rows) set6PrintEnabled.set(`${r.id}|${r.arm}`, r.print_colours_enabled);

  // 4. Replay R-44 (Set 4 & Set 5, draft 3b).
  const mainRows: string[][] = [];
  const unresolvedRows: string[][] = [];
  const offMismatches: Array<Record<string, any>> = [];
  const changedRows: string[][] = [];
  const unchangedCounts: Record<string, number> = {};

  const r44Results = readJsonl(AUTHORIZED_FILES.r44).filter(r => r.type === "result");
  for (const row of r44Results) {
    const set = row.set as string;
    const lookId = row.look_id as string;
    const arm = "draft 3b";
    const run = row.run as number;
    const loggedVerdict = (row.floor_verdict ?? row.verdict) as string;
    const modelVerdict = row.verdict as JudgeVerdict;
    const modelMissingFact = (row.missing_fact ?? null) as MissingFact | null;

    let look: ParsedLook | undefined;
    let variantLabel: string;
    let strippedFabric = "";
    if (set === "Set4") {
      if (typeof row.stripped_fabric !== "boolean") {
        throw new Error(`Missing boolean stripped_fabric provenance for Set 4 ${lookId}`);
      }
      const variants = set4Payloads.get(lookId);
      strippedFabric = String(row.stripped_fabric);
      look = row.stripped_fabric ? variants?.stripped : variants?.full;
      variantLabel = row.stripped_fabric ? "fabric-stripped" : "full-fact";
    } else {
      look = set5Payloads.get(lookId);
      variantLabel = "draft-2";
    }
    if (!look) throw new Error(`Missing payload for ${set} ${lookId}`);

    const off = evaluateRow(look, modelVerdict, modelMissingFact, {
      r60On: false, r40Enabled: false, r37Enabled: false,
    });
    const on = evaluateRow(look, modelVerdict, modelMissingFact, {
      r60On: true, r40Enabled: false, r37Enabled: false,
    });
    if (off.verdict !== loggedVerdict) {
      offMismatches.push({ set, lookId, arm, run, variantLabel, loggedVerdict, offVerdict: off.verdict, offRules: off.firedFloorRules });
    }
    const rule = changedRuleLabel(off, on);
    const outRow = [
      set,
      lookId,
      arm,
      String(run),
      variantLabel,
      strippedFabric,
      set === "Set4" && FLAG_PROVENANCE_IDS.has(lookId) ? "flag" : "",
      "1",
      loggedVerdict,
      off.verdict,
      on.verdict,
      rule,
      ruleInputItems(look, set, lookId),
      hasRuleInputs(set, lookId) ? look.request.brief.context : "",
      hasRuleInputs(set, lookId) ? String(look.request.selection.temperatureC ?? "") : "",
    ];
    mainRows.push(outRow);
    if (off.verdict !== on.verdict) {
      changedRows.push(outRow);
    } else {
      const key = `${set}|${arm}`;
      unchangedCounts[key] = (unchangedCounts[key] ?? 0) + 1;
    }
  }

  // 5. Replay R-48b (Set 6, frozen & draft 3b).
  const r48Rows = [
    ...readJsonl(AUTHORIZED_FILES.set6Run),
    ...readJsonl(AUTHORIZED_FILES.set6Resume),
  ];
  for (const row of r48Rows) {
    const set = "Set6";
    const lookId = row.look_id as string;
    const armCode = row.arm as string;
    const arm = armCode === "F" ? "frozen" : "draft 3b";
    const run = row.run as number;
    const loggedVerdict = row.final_verdict as string;
    const modelVerdict = (row.parse_result?.verdict ?? row.raw_verdict) as JudgeVerdict;
    const modelMissingFact = (row.missing_fact ?? null) as MissingFact | null;
    const look = set6Payloads.get(lookId);
    if (!look) throw new Error(`Missing Set 6 payload for ${lookId}`);
    const r37Enabled = Boolean(set6PrintEnabled.get(`${lookId}|${armCode}`));

    const off = evaluateRow(look, modelVerdict, modelMissingFact, {
      r60On: false, r40Enabled: true, r37Enabled,
    });
    const on = evaluateRow(look, modelVerdict, modelMissingFact, {
      r60On: true, r40Enabled: true, r37Enabled,
    });
    if (off.verdict !== loggedVerdict) {
      offMismatches.push({ set, lookId, arm, run, loggedVerdict, offVerdict: off.verdict, offRules: off.firedFloorRules, r40: off.r40Label, r37: off.r37Fired });
    }
    const rule = changedRuleLabel(off, on);
    const outRow = [
      set,
      lookId,
      arm,
      String(run),
      "structured-v3",
      "",
      "",
      "1",
      loggedVerdict,
      off.verdict,
      on.verdict,
      rule,
      ruleInputItems(look, set, lookId),
      hasRuleInputs(set, lookId) ? look.request.brief.context : "",
      hasRuleInputs(set, lookId) ? String(look.request.selection.temperatureC ?? "") : "",
    ];
    mainRows.push(outRow);
    if (off.verdict !== on.verdict) {
      changedRows.push(outRow);
    } else {
      const key = `${set}|${arm}`;
      unchangedCounts[key] = (unchangedCounts[key] ?? 0) + 1;
    }
  }

  const outDir = "docs/reports/r60-replay";
  fs.mkdirSync(outDir, { recursive: true });

  const mainHeader = [
    "set", "look_id", "arm", "run", "payload_variant", "stripped_fabric",
    "provenance", "row_count", "logged_verdict", "off_verdict", "on_verdict",
    "changed_by_rule", "rule_input_items_json", "context", "temperature_c",
  ];
  fs.writeFileSync(
    path.join(outDir, "replay.csv"),
    [PROVENANCE_COMMENT, mainHeader.map(csvCell).join(","), ...mainRows.map(r => r.map(csvCell).join(","))].join("\n") + "\n",
    "utf8",
  );

  const unresolvedHeader = [
    "set", "look_id", "arm", "run", "logged_verdict",
    "full_fact_off_verdict", "full_fact_on_verdict", "full_fact_changed_by_rule",
    "fabric_stripped_off_verdict", "fabric_stripped_on_verdict", "fabric_stripped_changed_by_rule", "status",
  ];
  fs.writeFileSync(
    path.join(outDir, "replay-unresolved.csv"),
    [PROVENANCE_COMMENT, unresolvedHeader.map(csvCell).join(",")].join("\n") + "\n",
    "utf8",
  );

  console.log(JSON.stringify({
    mainRowCount: mainRows.length,
    unresolvedRowCount: unresolvedRows.length,
    offMismatchCount: offMismatches.length,
    offMismatches,
    changedCount: changedRows.length,
    changedRows,
    unchangedCounts,
    unresolvedRows,
  }, null, 2));
}

main();
