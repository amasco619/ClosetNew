import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import axios from "axios";
import type { GarmentGroup, WardrobeItem } from "../constants/types";
import { ALL_PATTERNS } from "../constants/types";
import { COLOR_FAMILY_OPTIONS } from "../constants/colorFamilyOptions";
import {
  exportJudgeText, judgeGuard, judgeRequestSchema, profileJudgeConstraints, SAFE_JUDGE_SUBTYPES,
} from "../server/checkLookJudgeInput";
import {
  buildJudgeBody, judgeModel, missingFactsFromGuard, parseJudgeResponse,
} from "../server/checkLookJudge";
import { CHECK_LOOK_PROMPT, CHECK_LOOK_PROMPT_HASH } from "../server/checkLookPrompt";
import { isValidCheckLookSelection } from "../lib/checkLook";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/reports/judge-experiment/r35");
const INPUT = path.join(ROOT, "attached_assets/set5-looks-structured-v2_1795298959991.json");
const DRAFT_PROMPT = path.join(ROOT, "attached_assets/judge-prompt-v2a-draft2_1795297656196.txt");
const EXPECTED_INPUT_HASH = "2a5847daf4624bd6f0a7591bda50dd9dae40398f78c2e2497e9629cdaf03045b";
const EXPECTED_DRAFT_HASH = "bd111899e91fda0ca10182b1a1e079de0c8d20203ccec56524f8a90de9d18c7d";
const EXPECTED_FROZEN_HASH = "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf";
const EXPECTED_SERVED_MODEL = "gemini-3.6-flash";
const CAP_USD = 0.60;
const INPUT_USD_PER_MILLION = 0.75;
const OUTPUT_USD_PER_MILLION = 3.75;
const OUTPUT_RESERVE_TOKENS = 1024;
const INTER_CALL_DELAY_MS = 5_000;
const REQUEST_TIMEOUT_MS = 6_000;

const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const appendJsonl = (file: string, value: unknown) => appendFileSync(file, `${JSON.stringify(value)}\n`);
const safeSubtypes = SAFE_JUDGE_SUBTYPES.map(value => value.toLowerCase());

type SourceItem = {
  name: string;
  colour: string;
  pattern: string;
  print_colours: string[] | null;
  print_colours_unknown: boolean;
};
type SourceLook = {
  id: string;
  brief: {
    context: string;
    denomination: string | null;
    role: string | null;
    announced_colours: string[] | null;
    assigned_set: string | null;
    temperature_c: number | null;
    dress_code?: string | null;
    time_of_day?: string | null;
  };
  constraints: Record<string, unknown>;
  items: SourceItem[];
  coord_group_item_indices: number[] | null;
};
type ItemMapping = { category: WardrobeItem["category"]; subType: string; fabric?: string };

const DIRECT: Record<string, ItemMapping> = {
  bag: { category: "bag", subType: "bag" },
  blouse: { category: "top", subType: "blouse" },
  bracelet: { category: "jewelry", subType: "bracelet" },
  clutch: { category: "bag", subType: "clutch" },
  dress: { category: "dress", subType: "dress" },
  earrings: { category: "jewelry", subType: "earrings" },
  flats: { category: "shoes", subType: "flats" },
  gele: { category: "jewelry", subType: "gele" },
  gown: { category: "dress", subType: "gown" },
  heels: { category: "shoes", subType: "heels" },
  "iro and buba": { category: "dress", subType: "iro-and-buba" },
  loafers: { category: "shoes", subType: "loafers" },
  necklace: { category: "jewelry", subType: "necklace" },
  pumps: { category: "shoes", subType: "pumps" },
  ring: { category: "jewelry", subType: "ring" },
  shirt: { category: "top", subType: "shirt" },
  skirt: { category: "bottom", subType: "midi-skirt" },
  sneakers: { category: "shoes", subType: "sneakers" },
  top: { category: "top", subType: "top" },
  tote: { category: "bag", subType: "tote" },
  trousers: { category: "bottom", subType: "trousers" },
  watch: { category: "jewelry", subType: "watch" },
};

const SET_ITEMS: Record<string, [ItemMapping, ItemMapping]> = {
  "top and trousers set": [
    { category: "top", subType: "top" },
    { category: "bottom", subType: "trousers" },
  ],
  "top and skirt set": [
    { category: "top", subType: "top" },
    { category: "bottom", subType: "midi-skirt" },
  ],
  "lace top and skirt set": [
    { category: "top", subType: "top", fabric: "lace" },
    { category: "bottom", subType: "midi-skirt", fabric: "lace" },
  ],
};

const OCCASION: Record<string, string> = {
  work: "work",
  interview: "interview",
  date: "date-dressy",
  event: "event",
  owambe: "traditional-event",
  "naming-ceremony": "traditional-event",
  "traditional-wedding": "wedding",
  casual: "casual",
};
const TRADITIONAL_CONTEXTS = new Set(["traditional-wedding", "owambe", "naming-ceremony"]);

function deterministicUuid(value: string): string {
  const hex = hash(value).slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function makeItem(source: SourceItem, id: string, mapping: ItemMapping): WardrobeItem {
  if (!(ALL_PATTERNS as readonly string[]).includes(source.pattern)) {
    throw new Error(`Unrepresentable pattern: ${source.pattern}`);
  }
  const printColors = source.print_colours;
  if (printColors && (printColors.length > 3 || new Set(printColors).size !== printColors.length ||
      printColors.some(colour => !(COLOR_FAMILY_OPTIONS as readonly string[]).includes(colour)))) {
    throw new Error(`Invalid print_colours for item ${source.name}`);
  }
  const confirmed = printColors !== null || source.print_colours_unknown;
  return {
    id,
    photoUri: `evaluation-only://set5/${id}`,
    category: mapping.category,
    subType: mapping.subType,
    colorFamily: source.colour,
    occasionTags: [],
    seasonTags: [],
    createdAt: "2026-11-21T00:00:00.000Z",
    pattern: source.pattern as WardrobeItem["pattern"],
    ...(mapping.fabric ? { fabric: mapping.fabric as WardrobeItem["fabric"] } : {}),
    ...(confirmed ? {
      printColors: printColors ?? [],
      confirmedFields: ["printColors"],
    } : {}),
  };
}

function mapBrief(source: SourceLook["brief"]): Record<string, unknown> {
  const brief: Record<string, unknown> = { context: source.context };
  if (source.dress_code && source.dress_code !== "none") brief.dressCode = source.dress_code;
  if (source.denomination) brief.denomination = source.denomination;
  if (source.announced_colours) {
    brief.announcedColours = { kind: "colours", values: source.announced_colours };
  }
  if (source.time_of_day) brief.timeOfDay = source.time_of_day;
  if (TRADITIONAL_CONTEXTS.has(source.context)) {
    brief.role = source.role ?? "not-sure";
    brief.asoEbiGroupId = source.assigned_set ?? "not-sure";
  } else if (source.role) {
    brief.role = source.role;
  }
  return brief;
}

function makeGroup(lookId: string, members: [WardrobeItem, WardrobeItem]): GarmentGroup {
  const id = deterministicUuid(`${lookId}/confirmed-coord-group`);
  const userId = deterministicUuid(`${lookId}/synthetic-owner`);
  const createdAt = "2026-11-21T00:00:00.000Z";
  assert.equal(members[0].category, "top");
  assert.equal(members[1].category, "bottom");
  return {
    id,
    userId,
    relationshipType: "coordinated_set",
    confirmationStatus: "user_confirmed",
    sharedAttributes: {},
    createdAt,
    updatedAt: createdAt,
    members: members.map(item => ({ userId, groupId: id, garmentId: item.id, createdAt })),
  };
}

export function prepare(source: SourceLook, printColoursEnabled: boolean) {
  const items: WardrobeItem[] = [];
  const sourceItems = new Map<number, WardrobeItem[]>();
  for (const [sourceIndex, sourceItem] of source.items.entries()) {
    const mappings = SET_ITEMS[sourceItem.name]
      ?? (DIRECT[sourceItem.name] ? [DIRECT[sourceItem.name]] : null);
    if (!mappings) throw new Error(`${source.id}: no exact app mapping for ${sourceItem.name}`);
    const expanded = mappings.map((mapping, componentIndex) => makeItem(
      sourceItem,
      deterministicUuid(`${source.id}/${sourceIndex}/${componentIndex}`),
      mapping,
    ));
    sourceItems.set(sourceIndex, expanded);
    items.push(...expanded);
  }
  if (items.length > 12) throw new Error(`${source.id}: expanded selection exceeds 12 items`);

  const groups: GarmentGroup[] = [];
  if (source.coord_group_item_indices !== null) {
    const indices = source.coord_group_item_indices;
    if (!indices.length || indices.some(index => !sourceItems.has(index))) {
      throw new Error(`${source.id}: co-ord indices do not map to source items`);
    }
    const members = indices.flatMap(index => sourceItems.get(index) ?? []);
    const top = members.filter(item => item.category === "top");
    const bottom = members.filter(item => item.category === "bottom");
    if (members.length !== 2 || top.length !== 1 || bottom.length !== 1) {
      throw new Error(`${source.id}: declared co-ord does not resolve to exactly one top and one bottom`);
    }
    groups.push(makeGroup(source.id, [top[0], bottom[0]]));
  } else if (source.items.some(item => Object.hasOwn(SET_ITEMS, item.name))) {
    throw new Error(`${source.id}: set garment must have a confirmed co-ord group index`);
  }

  const brief = mapBrief(source.brief);
  const request = judgeRequestSchema.parse({
    selection: {
      itemIds: items.map(item => item.id),
      occasion: OCCASION[source.brief.context],
      ...(source.brief.temperature_c === null ? {} : { temperatureC: source.brief.temperature_c }),
    },
    brief,
  });
  if (!request.selection.occasion) throw new Error(`${source.id}: missing occasion mapping`);
  if (!isValidCheckLookSelection(items, request.selection.itemIds)) {
    throw new Error(`${source.id}: production selection composition rejected`);
  }
  const constraints = profileJudgeConstraints(source.constraints);
  const guard = judgeGuard(request, items, groups, constraints, printColoursEnabled);
  const text = exportJudgeText(request, items, groups, constraints, guard, printColoursEnabled);
  const briefLine = text.split("\n").find(line => line.startsWith("Brief: "));
  const itemsBlock = text.slice(text.indexOf("\nItems:\n") + 1);
  if (!briefLine || !itemsBlock.startsWith("Items:\n")) {
    throw new Error(`${source.id}: production exporter omitted Brief or Items`);
  }
  const missingFacts = missingFactsFromGuard(guard.missing);
  const allowAsk = guard.missing.length > 0;
  if (allowAsk !== (missingFacts.length > 0)) {
    throw new Error(`${source.id}: guard missing facts do not map into the Ask enum`);
  }
  const briefJson = JSON.parse(briefLine.slice("Brief: ".length));
  const itemLines = itemsBlock.slice("Items:\n".length).split("\n").filter(Boolean);

  // Fail preflight if any source clothing fact was lost. Print colours are
  // intentionally absent from Arm F because the shipped switch is OFF.
  const losses: string[] = [];
  for (const [sourceIndex, sourceItem] of source.items.entries()) {
    const expanded = sourceItems.get(sourceIndex)!;
    if (SET_ITEMS[sourceItem.name]) {
      const composite = itemLines.find(line => line.startsWith("Name: confirmed co-ord set;"));
      if (!composite || expanded.some(item =>
        !composite.includes(item.subType) ||
        !composite.includes(`Colour: top ${sourceItem.colour}, bottom ${sourceItem.colour}`) &&
          !composite.includes(`Colour: top ${sourceItem.colour}`) ||
        !composite.includes(sourceItem.pattern))) {
        losses.push(`${sourceItem.name}: composite line does not preserve its garment facts`);
      }
      if (sourceItem.name === "lace top and skirt set" &&
          !composite?.includes("Fabric: top lace, bottom lace")) {
        losses.push("lace top and skirt set: fabric lace is missing from the composite line");
      }
      if (printColoursEnabled && sourceItem.print_colours &&
          !composite?.includes(`Print colours: ${sourceItem.print_colours.join(", ")}`)) {
        losses.push(`${sourceItem.name}: confirmed print colours are absent from the composite line`);
      }
      if (printColoursEnabled && sourceItem.print_colours_unknown &&
          !composite?.includes("Print colours: not sure")) {
        losses.push(`${sourceItem.name}: confirmed not-sure print answer is absent from the composite line`);
      }
    } else {
      const item = expanded[0];
      const expectedName = safeSubtypes.includes(item.subType.toLowerCase()) ? item.subType : item.category;
      const line = itemLines.find(candidate => candidate.startsWith(
        `Name: ${expectedName}; Colour: ${sourceItem.colour};`,
      ));
      if (!line || !line.includes(`Notes: ${sourceItem.pattern}`)) {
        losses.push(`${sourceItem.name}: name, colour or pattern missing from Items line`);
      }
      if (printColoursEnabled && sourceItem.print_colours &&
          !line?.includes(`Print colours: ${sourceItem.print_colours.join(", ")}`)) {
        losses.push(`${sourceItem.name}: confirmed print colours are absent`);
      }
      if (printColoursEnabled && sourceItem.print_colours_unknown &&
          !line?.includes("Print colours: not sure")) {
        losses.push(`${sourceItem.name}: confirmed not-sure print answer is absent`);
      }
    }
  }
  if (itemLines.length !== items.length - groups.length) {
    losses.push(`exported ${itemLines.length} lines for ${items.length} items and ${groups.length} confirmed groups`);
  }
  if (losses.length) throw new Error(`${source.id}: ${losses.join("; ")}`);
  return {
    id: source.id, request, items, groups, constraints, guard, missingFacts, allowAsk,
    text, briefJson, itemsBlock,
  };
}

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1] ?? null;
}

function parseRaw(raw: string): { verdict: unknown; reason: unknown; missingFact: unknown } {
  try {
    const value = JSON.parse(raw);
    return {
      verdict: value?.verdict ?? null,
      reason: value?.reason ?? null,
      missingFact: value?.missing_fact ?? null,
    };
  } catch {
    return { verdict: null, reason: null, missingFact: null };
  }
}

function buildPreflight(source: SourceLook[], inputHash: string, draftHash: string) {
  const looks = source.map(look => {
    let frozen: ReturnType<typeof prepare> | null = null;
    let draft2: ReturnType<typeof prepare> | null = null;
    const errors: { arm: "F" | "D2"; message: string }[] = [];
    try { frozen = prepare(look, false); }
    catch (error) { errors.push({ arm: "F", message: error instanceof Error ? error.message : "build failed" }); }
    try { draft2 = prepare(look, true); }
    catch (error) { errors.push({ arm: "D2", message: error instanceof Error ? error.message : "build failed" }); }
    return { id: look.id, frozen, draft2, errors };
  });
  return { inputHash, draftHash, frozenHash: hash(CHECK_LOOK_PROMPT), looks };
}

async function countTokens(model: string, body: unknown, headers: Record<string, string>): Promise<number> {
  const typed = body as any;
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`,
    { contents: [{ role: "user", parts: typed.systemInstruction.parts }, ...typed.contents] },
    { headers, timeout: 30_000, validateStatus: () => true },
  );
  if (response.status !== 200 || !Number.isInteger(response.data?.totalTokens)) {
    throw new Error(`Token count unavailable (HTTP ${response.status}); no generation calls sent`);
  }
  return response.data.totalTokens;
}

function bodyFor(look: ReturnType<typeof prepare>, prompt: string) {
  const body = buildJudgeBody(look.text, look.allowAsk, look.missingFacts);
  body.systemInstruction.parts[0].text = prompt;
  return body;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const inputBytes = readFileSync(INPUT);
  const inputText = inputBytes.toString("utf8");
  const inputHash = hash(inputBytes);
  const draftBytes = readFileSync(DRAFT_PROMPT);
  const draftPrompt = draftBytes.toString("utf8");
  const draftHash = hash(draftBytes);
  const frozenHash = hash(CHECK_LOOK_PROMPT);
  if (inputHash !== EXPECTED_INPUT_HASH) throw new Error(`Input SHA-256 mismatch: ${inputHash}`);
  if (draftHash !== EXPECTED_DRAFT_HASH) throw new Error(`Draft prompt SHA-256 mismatch: ${draftHash}`);
  if (frozenHash !== EXPECTED_FROZEN_HASH || CHECK_LOOK_PROMPT_HASH !== EXPECTED_FROZEN_HASH) {
    throw new Error(`Frozen prompt mismatch: ${frozenHash}`);
  }
  const source = JSON.parse(inputText) as SourceLook[];
  assert.equal(source.length, 35, "expected 35 Set 5 looks");
  assert.deepEqual(source.map(look => look.id), Array.from({ length: 35 }, (_, i) => `L${String(i + 1).padStart(2, "0")}`));
  const preflight = buildPreflight(source, inputHash, draftHash);
  const preflightJson = path.join(OUT, "r35-preflight.json");
  const preflightMd = path.join(OUT, "r35-preflight.md");
  const preflightErrors = preflight.looks.flatMap(({ id, errors }) =>
    errors.map(error => ({ lookId: id, ...error })));
  writeFileSync(preflightJson, `${JSON.stringify({
    inputHash, frozenHash, draftHash,
    requestedModel: judgeModel(),
    conversionNotes: [
      "Context-to-selection mapping follows the Check my look sheet: date→date-dressy; Owambe and naming ceremony→traditional-event; traditional wedding→wedding; remaining contexts map directly.",
      "Null required role/set fields for traditional contexts are represented with the route's not-sure sentinel; explicit none remains none.",
      "Generic skirt maps to midi-skirt. Iro and buba maps to the classifier's app shape: dress / iro-and-buba.",
      "Aggregate coordinated-set entries split into top plus bottom, then receive a synthetic user_confirmed coordinated_set group.",
      "print_colours arrays and explicit unknown answers are confirmed only in the evaluation fixture. The Arm F exporter remains OFF; Arm D2 is explicitly ON through the builder's test parameter.",
    ],
    looks: preflight.looks.map(({ id, frozen, draft2 }) => ({
      id,
      armF: frozen ? { itemsBlock: frozen.itemsBlock, missing: frozen.guard.missing, flags: frozen.guard.flags, guard: frozen.guard } : null,
      armD2: draft2 ? { itemsBlock: draft2.itemsBlock, missing: draft2.guard.missing, flags: draft2.guard.flags, guard: draft2.guard } : null,
      errors: preflight.looks.find(look => look.id === id)?.errors ?? [],
    })),
  }, null, 2)}\n`);
  const preflightTable = [
    "# R-35 preflight",
    "",
    `Input SHA-256: \`${inputHash}\`; frozen prompt: \`${frozenHash}\`; candidate prompt: \`${draftHash}\`.`,
    "",
    "| Look | Arm F Items | Arm F missing / flags | Arm D2 Items | Arm D2 missing / flags |",
    "|---|---|---|---|---|",
    ...preflight.looks.map(({ id, frozen, draft2, errors }) =>
      `| ${id} | ${frozen?.itemsBlock.replace(/\n/g, "<br>") ?? `BLOCKED: ${errors.find(error => error.arm === "F")?.message ?? "not built"}`} | ${frozen ? `missing=${JSON.stringify(frozen.guard.missing)}; flags=${JSON.stringify(frozen.guard.flags)}` : "—"} | ${draft2?.itemsBlock.replace(/\n/g, "<br>") ?? `BLOCKED: ${errors.find(error => error.arm === "D2")?.message ?? "not built"}`} | ${draft2 ? `missing=${JSON.stringify(draft2.guard.missing)}; flags=${JSON.stringify(draft2.guard.flags)}` : "—"} |`),
    "",
    preflightErrors.length ? `Blocked looks: ${JSON.stringify(preflightErrors)}. No generation calls were made.` : "All looks built successfully. No generation calls are made by the preflight command.",
    "",
  ].join("\n");
  writeFileSync(preflightMd, preflightTable);
  if (process.argv.includes("--preflight")) {
    console.log(JSON.stringify({
      inputHash, frozenHash, draftHash, looks: preflight.looks.length,
      allBuilt: preflightErrors.length === 0, errors: preflightErrors, output: path.relative(ROOT, preflightMd),
      iroAndBubaMapping: "category=dress, subtype=iro-and-buba; exported name=iro-and-buba",
      guardFlaggedF: preflight.looks.filter(({ frozen }) =>
        frozen && (!frozen.guard.pass || frozen.guard.failures.length || frozen.guard.missing.length || frozen.guard.flags.length))
        .map(({ id, frozen }) => ({ id, missing: frozen!.guard.missing, flags: frozen!.guard.flags })),
      guardFlaggedD2: preflight.looks.filter(({ draft2 }) =>
        draft2 && (!draft2.guard.pass || draft2.guard.failures.length || draft2.guard.missing.length || draft2.guard.flags.length))
        .map(({ id, draft2 }) => ({ id, missing: draft2!.guard.missing, flags: draft2!.guard.flags })),
    }, null, 2));
    return;
  }
  if (!process.argv.includes("--run")) throw new Error("Pass --preflight or --run");
  if (preflightErrors.length) {
    throw new Error(`Preflight blocked; no generation calls sent: ${JSON.stringify(preflightErrors)}`);
  }
  const readyLooks = preflight.looks as {
    id: string; frozen: ReturnType<typeof prepare>; draft2: ReturnType<typeof prepare>;
    errors: { arm: "F" | "D2"; message: string }[];
  }[];
  if ([path.join(OUT, "r35.csv"), path.join(OUT, "r35-run.jsonl"), path.join(OUT, "r35-report.md")].some(existsSync)) {
    throw new Error("R-35 result files already exist; refusing to overwrite");
  }
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY unavailable; no generation calls sent");

  const model = judgeModel();
  const headers = { "x-goog-api-key": process.env.GEMINI_API_KEY };
  const arms = [
    { name: "F", prompt: CHECK_LOOK_PROMPT, promptHash: frozenHash, printColoursEnabled: false },
    { name: "D2", prompt: draftPrompt, promptHash: draftHash, printColoursEnabled: true },
  ] as const;
  const plan: {
    lookId: string; arm: typeof arms[number]; run: 1 | 2;
    prepared: ReturnType<typeof prepare>; body: ReturnType<typeof buildJudgeBody>; inputTokens: number;
  }[] = [];
  let tokenCountRequests = 0;
  for (const look of readyLooks) {
    for (const arm of arms) {
      const prepared = arm.name === "F" ? look.frozen : look.draft2;
      const body = bodyFor(prepared, arm.prompt);
      const inputTokens = await countTokens(model, body, headers);
      tokenCountRequests++;
      plan.push({ lookId: look.id, arm, run: 1, prepared, body, inputTokens });
      plan.push({
        lookId: look.id, arm, run: 2, prepared, body: structuredClone(body), inputTokens,
      });
    }
  }
  assert.equal(plan.length, 140);
  if (process.argv.includes("--prepare-only")) {
    console.log(JSON.stringify({
      plannedGenerationCalls: plan.length, tokenCountRequests,
      maxCostIfEveryCallUses1024OutputTokens: plan.reduce((sum, entry) => sum +
        ((entry.inputTokens * INPUT_USD_PER_MILLION +
          OUTPUT_RESERVE_TOKENS * OUTPUT_USD_PER_MILLION) / 1_000_000), 0),
      capUsd: CAP_USD,
    }, null, 2));
    return;
  }

  const csvPath = path.join(OUT, "r35.csv");
  const jsonlPath = path.join(OUT, "r35-run.jsonl");
  const reportPath = path.join(OUT, "r35-report.md");
  writeFileSync(jsonlPath, "", { flag: "wx" });
  appendJsonl(jsonlPath, {
    type: "manifest", inputHash, frozenPromptHash: frozenHash, draftPromptHash: draftHash,
    requestedModel: model, expectedServedModel: EXPECTED_SERVED_MODEL,
    plannedCalls: plan.length, tokenCountRequests, spacingMs: INTER_CALL_DELAY_MS,
    timeoutMs: REQUEST_TIMEOUT_MS, retries: 0, capUsd: CAP_USD,
    pricing: { inputUsdPerMillion: INPUT_USD_PER_MILLION, outputUsdPerMillion: OUTPUT_USD_PER_MILLION },
    generationConfig: plan[0].body.generationConfig,
    conversionNotes: [
      "Aggregate co-ord source items were expanded into two selected wardrobe items and grouped through a synthetic user_confirmed coordinated_set GarmentGroup.",
      "Iro and buba uses app category dress, subtype iro-and-buba, matching the classifier vocabulary; exporter Name is iro-and-buba.",
      "Explicit print-colour lists and explicit Not sure answers were marked confirmed in synthetic fixtures only.",
      "Arm F passed printColoursEnabled=false; Arm D2 passed true. No environment variable or product flag was changed.",
    ],
    preflight: readyLooks.map(({ id, frozen, draft2 }) => ({
      lookId: id,
      F: { itemsBlock: frozen.itemsBlock, missing: frozen.guard.missing, flags: frozen.guard.flags },
      D2: { itemsBlock: draft2.itemsBlock, missing: draft2.guard.missing, flags: draft2.guard.flags },
    })),
    startedAt: new Date().toISOString(),
  });

  const rows: any[] = [];
  let trackedUsd = 0;
  let actualUsd = 0;
  let lastCallStart = 0;
  let stopReason: string | null = null;
  for (let index = 0; index < plan.length; index++) {
    const entry = plan[index];
    const maxCost = (entry.inputTokens * INPUT_USD_PER_MILLION +
      OUTPUT_RESERVE_TOKENS * OUTPUT_USD_PER_MILLION) / 1_000_000;
    if (trackedUsd + maxCost > CAP_USD) {
      stopReason = `Next call reserve $${maxCost.toFixed(6)} would exceed the $${CAP_USD.toFixed(2)} cap.`;
      appendJsonl(jsonlPath, { type: "cap_stop", beforeCall: index + 1, trackedUsd, reserveUsd: maxCost });
      break;
    }
    const delay = lastCallStart ? Math.max(0, INTER_CALL_DELAY_MS - (Date.now() - lastCallStart)) : 0;
    if (delay) await sleep(delay);
    const started = Date.now();
    lastCallStart = started;
    let response: any;
    try {
      response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        entry.body,
        { headers, timeout: REQUEST_TIMEOUT_MS, validateStatus: () => true },
      );
    } catch (error) {
      response = {
        status: null, data: {},
        networkError: error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[URL]") : "request failed or timed out",
      };
    }
    const latencyMs = Date.now() - started;
    const data = response.data ?? {};
    const candidate = data.candidates?.[0];
    const rawResponse = candidate?.content?.parts?.filter((part: any) => !part.thought)
      .map((part: any) => part.text ?? "").join("") ?? "";
    const raw = parseRaw(rawResponse);
    const usage = data.usageMetadata ?? {};
    const usageReported = Number.isInteger(usage.promptTokenCount) &&
      Number.isInteger(usage.candidatesTokenCount);
    const inputTokens = Number.isInteger(usage.promptTokenCount) ? usage.promptTokenCount : entry.inputTokens;
    const outputTokens = Number.isInteger(usage.candidatesTokenCount)
      ? usage.candidatesTokenCount + (Number.isInteger(usage.thoughtsTokenCount) ? usage.thoughtsTokenCount : 0)
      : null;
    const callCost = usageReported && outputTokens !== null
      ? (inputTokens * INPUT_USD_PER_MILLION + outputTokens * OUTPUT_USD_PER_MILLION) / 1_000_000
      : maxCost;
    trackedUsd += callCost;
    if (usageReported) actualUsd += callCost;
    const parsed = response.status === 200 && candidate?.finishReason === "STOP"
      ? parseJudgeResponse(rawResponse, entry.prepared.allowAsk,
        entry.prepared.missingFacts.includes("sleeve_length"), entry.prepared.missingFacts)
      : null;
    const call = {
      type: "call", sequence: index + 1, lookId: entry.lookId, arm: entry.arm.name, run: entry.run,
      requestedModel: model, servedModel: data.modelVersion ?? null,
      httpStatus: response.status, finishReason: candidate?.finishReason ?? null,
      rawVerdict: raw.verdict, rawReason: raw.reason, rawMissingFact: raw.missingFact,
      parserAccepted: !!parsed, parsedVerdict: parsed?.verdict ?? null,
      parsedReason: parsed?.reason ?? null, missingFact: parsed?.missing_fact ?? null,
      inputTokens, outputTokens, totalTokens: usage.totalTokenCount ?? null, latencyMs,
      usageReported, costUsd: usageReported ? callCost : null, costReservedOrChargedUsd: callCost,
      cumulativeTrackedUsd: trackedUsd,
      requestFailure: response.status !== 200,
      parseFailure: response.status === 200 && !parsed,
      error: response.networkError ?? (response.status !== 200 ? `HTTP ${response.status}` : null),
      rawResponse, guard: entry.prepared.guard, brief: entry.prepared.briefJson,
      itemsBlock: entry.prepared.itemsBlock, promptHash: entry.arm.promptHash,
      payloadHash: hash(JSON.stringify(entry.body)),
    };
    rows.push(call);
    appendJsonl(jsonlPath, call);
    console.log(`${call.sequence}/${plan.length} ${call.arm} ${call.lookId} run=${call.run} HTTP=${call.httpStatus} accepted=${call.parserAccepted} tracked=$${trackedUsd.toFixed(5)}`);
    if (trackedUsd > CAP_USD) {
      stopReason = "Provider-reported usage exceeded the cost cap; stopped immediately.";
      appendJsonl(jsonlPath, { type: "cap_hit", afterCall: index + 1, trackedUsd });
      break;
    }
    if (data.modelVersion && data.modelVersion !== EXPECTED_SERVED_MODEL) {
      stopReason = `Unexpected served model ${data.modelVersion}; stopped to avoid assuming its price.`;
      appendJsonl(jsonlPath, { type: "unexpected_served_model", sequence: index + 1, servedModel: data.modelVersion });
      break;
    }
  }

  const columns = [
    "look_id", "arm", "run", "requested_model", "served_model", "http_status",
    "raw_verdict", "raw_reason", "raw_missing_fact", "parser_accepted", "parsed_verdict",
    "parsed_reason", "missing_fact", "input_tokens", "output_tokens", "latency_ms",
    "request_failure", "parse_failure", "cost_usd", "cost_reserved_or_charged_usd",
  ];
  writeFileSync(csvPath, [
    columns.join(","),
    ...rows.map(row => [
      row.lookId, row.arm, row.run, row.requestedModel, row.servedModel, row.httpStatus,
      row.rawVerdict, row.rawReason, row.rawMissingFact, row.parserAccepted, row.parsedVerdict,
      row.parsedReason, row.missingFact, row.inputTokens, row.outputTokens, row.latencyMs,
      row.requestFailure, row.parseFailure, row.costUsd, row.costReservedOrChargedUsd,
    ].map(csvCell).join(",")),
  ].join("\n") + "\n", { flag: "wx" });

  const summary = arms.map(arm => {
    const calls = rows.filter(row => row.arm === arm.name);
    const latencies = calls.map(row => row.latencyMs);
    return {
      arm: arm.name, promptHash: arm.promptHash, printColoursEnabled: arm.printColoursEnabled,
      calls: calls.length, accepted: calls.filter(row => row.parserAccepted).length,
      parseFailures: calls.filter(row => row.parseFailure).length,
      requestFailures: calls.filter(row => row.requestFailure).length,
      rawVerdicts: Object.fromEntries(["Works", "Almost", "Rethink", "Ask"].map(verdict => [
        verdict, calls.filter(row => row.rawVerdict === verdict).length,
      ])),
      parsedVerdicts: Object.fromEntries(["Works", "Almost", "Rethink", "Ask", null].map(verdict => [
        verdict ?? "no parsed verdict", calls.filter(row => row.parsedVerdict === verdict).length,
      ])),
      missingFacts: Object.fromEntries([...new Set(calls.map(row => row.missingFact).filter(Boolean))].map(fact => [
        fact, calls.filter(row => row.missingFact === fact).length,
      ])),
      inputTokens: calls.reduce((sum, row) => sum + row.inputTokens, 0),
      outputTokens: calls.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0),
      p50LatencyMs: percentile(latencies, 0.5), p95LatencyMs: percentile(latencies, 0.95),
      usageReportedCostUsd: calls.reduce((sum, row) => sum + (row.costUsd ?? 0), 0),
      chargedOrReservedUsd: calls.reduce((sum, row) => sum + row.costReservedOrChargedUsd, 0),
      servedModels: [...new Set(calls.map(row => row.servedModel).filter(Boolean))],
    };
  });
  const allResultRows = rows.map(row =>
    `| ${row.lookId} | ${row.arm} | ${row.run} | ${row.rawVerdict ?? "—"} | ${row.parserAccepted ? "yes" : "no"} | ${row.missingFact ?? "—"} | ${String(row.rawReason ?? row.error ?? "").replace(/\|/g, "\\|")} | ${row.servedModel ?? "—"} | ${row.latencyMs} |`);
  const report = [
    "# R-35 Set 5 evaluation",
    "",
    "## Preflight (before generation)",
    "",
    `- Set 5 input SHA-256: \`${inputHash}\`.`,
    `- Frozen prompt SHA-256: \`${frozenHash}\`; candidate v2a-draft2 SHA-256: \`${draftHash}\`.`,
    "- Iro and buba mapping: app category `dress`, subtype `iro-and-buba`; the exporter writes `Name: iro-and-buba`.",
    "- Co-ord source entries were split into two selected items and a synthetic `user_confirmed` `coordinated_set` group. Lace top-and-skirt carries `Fabric: lace` on both members.",
    "- Null required role/set values in traditional contexts use the route's `not-sure` sentinel; explicit `none` remains unchanged. No other input substitutions were made.",
    "- Arm F explicitly used `printColoursEnabled=false`; Arm D2 explicitly used `true`. No environment value or product flag was changed.",
    "",
    "| Look | Arm F Items | Arm F missing / flags | Arm D2 Items | Arm D2 missing / flags |",
    "|---|---|---|---|---|",
    ...readyLooks.map(({ id, frozen, draft2 }) =>
      `| ${id} | ${frozen.itemsBlock.replace(/\n/g, "<br>")} | missing=${JSON.stringify(frozen.guard.missing)}; flags=${JSON.stringify(frozen.guard.flags)} | ${draft2.itemsBlock.replace(/\n/g, "<br>")} | missing=${JSON.stringify(draft2.guard.missing)}; flags=${JSON.stringify(draft2.guard.flags)} |`),
    "",
    "## Results",
    "",
    `- Requested model: \`${model}\`; expected served model: \`${EXPECTED_SERVED_MODEL}\`; observed: ${[...new Set(rows.map(row => row.servedModel).filter(Boolean))].map(value => `\`${value}\``).join(", ") || "none"}.`,
    `- Planned calls: 140; completed: ${rows.length}; token-count requests: ${tokenCountRequests}; retries: 0.`,
    `- Calls with usage-reported charge: US$${actualUsd.toFixed(6)}; conservative charged-or-reserved total: US$${trackedUsd.toFixed(6)} of US$${CAP_USD.toFixed(2)}.`,
    `- Stop: ${stopReason ?? "All planned calls completed."}`,
    "- Pricing estimate uses the recorded Gemini 3.6 Flash Standard basis: US$0.75/M input and US$3.75/M output. Calls without usage metadata are charged at the full pre-call reserve. This is an estimate, not an invoice.",
    "",
    "| Arm | Prompt hash | Calls | Accepted | Parse failures | Request failures | Raw verdicts | Parsed verdicts | Missing facts | Input / output tokens | P50 / P95 ms | Reported cost | Charged / reserved | Served model |",
    "|---|---|---:|---:|---:|---:|---|---|---|---:|---:|---:|---:|---|",
    ...summary.map(entry =>
      `| ${entry.arm} | \`${entry.promptHash}\` | ${entry.calls} | ${entry.accepted} | ${entry.parseFailures} | ${entry.requestFailures} | ${JSON.stringify(entry.rawVerdicts)} | ${JSON.stringify(entry.parsedVerdicts)} | ${JSON.stringify(entry.missingFacts)} | ${entry.inputTokens} / ${entry.outputTokens} | ${entry.p50LatencyMs ?? "—"} / ${entry.p95LatencyMs ?? "—"} | $${entry.usageReportedCostUsd.toFixed(6)} | $${entry.chargedOrReservedUsd.toFixed(6)} | ${entry.servedModels.join(", ") || "—"} |`),
    "",
    "| Look | Arm | Run | Raw verdict | Parser accepted | missing_fact | Raw reason or request error | Served model | Latency ms |",
    "|---|---|---:|---|---|---|---|---|---:|",
    ...allResultRows,
    "",
    "## Deviations",
    "",
    "- No accuracy scoring was performed.",
    "- No generation request was retried.",
    "- No production code, prompt, flag, floor, classifier, v3.7 file, database value or environment value was changed.",
    "",
  ].join("\n");
  writeFileSync(reportPath, report, { flag: "wx" });
  appendJsonl(jsonlPath, { type: "summary", completedCalls: rows.length, tokenCountRequests, trackedUsd, actualUsd,
    capUsd: CAP_USD, stopReason: stopReason ?? "completed", summaries: summary, endedAt: new Date().toISOString() });
  console.log(JSON.stringify({ completedCalls: rows.length, tokenCountRequests, actualUsd, trackedUsd, stopReason, summary }, null, 2));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  void main().catch(error => {
    console.error(error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[URL]") : "R-35 evaluation failed");
    process.exitCode = 1;
  });
}
