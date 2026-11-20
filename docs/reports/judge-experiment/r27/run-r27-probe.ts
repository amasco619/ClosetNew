import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import axios from "axios";
import {
  exportJudgeText, judgeGuard, judgeRequestSchema, profileJudgeConstraints, SAFE_JUDGE_SUBTYPES,
} from "../../../../server/checkLookJudgeInput";
import {
  buildJudgeBody, judgeModel, judgeSchema, missingFactsFromGuard,
  parseJudgeResponse, type MissingFact,
} from "../../../../server/checkLookJudge";
import { CHECK_LOOK_PROMPT } from "../../../../server/checkLookPrompt";
import { isValidCheckLookSelection } from "../../../../lib/checkLook";
import type { WardrobeItem } from "../../../../constants/types";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/reports/judge-experiment/r27");
const INPUT = path.join(ROOT, "attached_assets/probe-looks-structured_1795182180445.json");
const FROZEN_ATTACHMENT = path.join(ROOT, "attached_assets/judge-prompt-frozen-arm-b-v1_1795182167554.txt");
const V2A_ATTACHMENT = path.join(ROOT, "attached_assets/judge-prompt-v2a-draft1_1795182167554.txt");
const V2A_COPY = path.join(OUT, "v2a-draft1-system.txt");
const REVISED_INPUT = path.join(OUT, "probe-looks-revised.json");
const SKIRT_SUBSTITUTIONS = ["O01", "O03", "O04", "O06", "O13", "O14", "O16", "P02", "P03"] as const;
const PRINT_VARIANT_LOOKS = ["P01", "P02", "P03"] as const;
const PRINT_VARIANT_LABEL = "evaluation-only: simulates the R-29 guard";
const CSV_PATH = path.join(OUT, "r27-probe.csv");
const LOG_PATH = path.join(OUT, "r27-probe.jsonl");
const REPORT_PATH = path.join(OUT, "r27-probe-report.md");
const MODEL = judgeModel();
const EXPECTED_FROZEN_HASH = "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf";
const CAP_USD = 0.60;
const INPUT_USD_PER_MILLION = 0.75;
const OUTPUT_USD_PER_MILLION = 3.75;
const OUTPUT_RESERVE_TOKENS = 256;
const INTER_CALL_DELAY_MS = 5_000;
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const log = (value: unknown) => appendFileSync(LOG_PATH, `${JSON.stringify(value)}\n`);

type SourceItem = { name: string; colour: string; pattern: string };
type SourceLook = {
  id: string;
  brief: {
    context: string;
    dress_code: string | null;
    role: string | null;
    announced_colours: string[] | null;
    assigned_set: string | null;
    temperature_c: number | null;
    denomination: string | null;
  };
  constraints: Record<string, unknown>;
  items: SourceItem[];
};

const CATEGORY_SUBTYPE: Record<string, { category: WardrobeItem["category"]; subType: string; fabric?: string }> = {
  blouse: { category: "top", subType: "blouse" },
  shirt: { category: "top", subType: "shirt" },
  top: { category: "top", subType: "top" },
  "t-shirt": { category: "top", subType: "t-shirt" },
  skirt: { category: "bottom", subType: "skirt" },
  "midi-skirt": { category: "bottom", subType: "midi-skirt" },
  trousers: { category: "bottom", subType: "trousers" },
  jeans: { category: "bottom", subType: "jeans" },
  wrapper: { category: "bottom", subType: "wrapper" },
  dress: { category: "dress", subType: "dress" },
  gown: { category: "dress", subType: "gown" },
  "lace blouse": { category: "top", subType: "blouse", fabric: "lace" },
  "lace gown": { category: "dress", subType: "gown", fabric: "lace" },
  blazer: { category: "outerwear", subType: "blazer" },
  pumps: { category: "shoes", subType: "pumps" },
  loafers: { category: "shoes", subType: "loafers" },
  flats: { category: "shoes", subType: "flats" },
  heels: { category: "shoes", subType: "heels" },
  sneakers: { category: "shoes", subType: "sneakers" },
  sandals: { category: "shoes", subType: "sandals" },
  bag: { category: "bag", subType: "bag" },
  clutch: { category: "bag", subType: "clutch" },
  necklace: { category: "jewelry", subType: "necklace" },
  "statement-earrings": { category: "jewelry", subType: "statement-earrings" },
  bracelet: { category: "jewelry", subType: "bracelet" },
  watch: { category: "jewelry", subType: "watch" },
  earrings: { category: "jewelry", subType: "earrings" },
  gele: { category: "jewelry", subType: "gele" },
};

const OCCASION: Record<string, string> = {
  work: "work",
  interview: "interview",
  casual: "casual",
  date: "date-dressy",
  owambe: "traditional-event",
};

function deterministicUuid(value: string): string {
  const hex = hash(value).slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function mapDressCode(value: string | null): string | undefined {
  if (!value || value === "none") return undefined;
  if (value === "smart") return "smart-casual";
  return value;
}

function mapBrief(brief: SourceLook["brief"]) {
  const mapped: Record<string, unknown> = { context: brief.context };
  const dressCode = mapDressCode(brief.dress_code);
  if (dressCode) mapped.dressCode = dressCode;
  if (brief.denomination) mapped.denomination = brief.denomination;
  if (brief.announced_colours) {
    mapped.announcedColours = { kind: "colours", values: brief.announced_colours };
  }
  if (brief.context === "owambe") {
    // The source leaves these unknown; route-required fields use its explicit unknown sentinel.
    mapped.role = brief.role ?? "not-sure";
    mapped.asoEbiGroupId = brief.assigned_set ?? "not-sure";
  } else if (brief.role) {
    mapped.role = brief.role;
  }
  if (brief.context === "funeral") {
    mapped.assignedGroupId = brief.assigned_set ?? "not-sure";
  }
  return mapped;
}

function prepare(source: SourceLook) {
  const mapped = source.items.map((sourceItem, index) => {
    const mapping = CATEGORY_SUBTYPE[sourceItem.name];
    if (!mapping) throw new Error(`${source.id}: no category/subtype mapping for ${sourceItem.name}`);
    if (typeof sourceItem.colour !== "string" || typeof sourceItem.pattern !== "string") {
      throw new Error(`${source.id}: item needs colour and pattern`);
    }
    const item: WardrobeItem = {
      id: deterministicUuid(`${source.id}/${index}`),
      photoUri: "evaluation-only://synthetic",
      category: mapping.category,
      subType: mapping.subType,
      colorFamily: sourceItem.colour,
      occasionTags: [],
      seasonTags: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      pattern: sourceItem.pattern as WardrobeItem["pattern"],
      ...(mapping.fabric ? { fabric: mapping.fabric as WardrobeItem["fabric"] } : {}),
    };
    return { sourceItem, mapping, item };
  });
  const items = mapped.map(entry => entry.item);
  const brief = mapBrief(source.brief);
  const selection = {
    itemIds: items.map(item => item.id),
    occasion: OCCASION[source.brief.context],
    ...(source.brief.temperature_c === null ? {} : { temperatureC: source.brief.temperature_c }),
  };
  if (!selection.occasion) throw new Error(`${source.id}: no selection occasion mapping`);
  const request = judgeRequestSchema.parse({ selection, brief });
  if (!isValidCheckLookSelection(items, request.selection.itemIds)) {
    throw new Error(`${source.id}: invalid production selection composition`);
  }
  const constraints = profileJudgeConstraints(source.constraints);
  const guard = judgeGuard(request, items, [], constraints);
  const text = exportJudgeText(request, items, [], constraints, guard);
  const briefLine = text.split("\n").find(line => line.startsWith("Brief: "));
  const itemsBlock = text.slice(text.indexOf("\nItems:\n") + 1);
  if (!briefLine || !itemsBlock.startsWith("Items:\n")) throw new Error(`${source.id}: exported Brief or Items missing`);
  const briefJson = JSON.parse(briefLine.slice("Brief: ".length));
  const itemLines = itemsBlock.slice("Items:\n".length).split("\n").filter(Boolean);
  const builderLosses: Array<{ sourceName: string; exportedLine: string | null; reason: string }> = [];

  if (briefJson.context !== source.brief.context) throw new Error(`${source.id}: context was not preserved`);
  if (source.brief.dress_code && source.brief.dress_code !== "none" &&
      briefJson.dress_code !== mapDressCode(source.brief.dress_code)) {
    throw new Error(`${source.id}: dress_code was not represented`);
  }
  if (source.brief.temperature_c !== null && briefJson.temperature_c !== source.brief.temperature_c) {
    throw new Error(`${source.id}: temperature was not represented`);
  }
  if (brief.context === "owambe" &&
      (briefJson.role !== "not-sure" || briefJson.assigned_set !== "unknown")) {
    throw new Error(`${source.id}: unknown Owambe role/set was not represented as unknown`);
  }
  for (const [key, value] of Object.entries(source.constraints)) {
    const exported = text.match(/^Coverage and never-wear constraints: (.+)$/m)?.[1];
    if (!exported || JSON.stringify(JSON.parse(exported)[key]) !== JSON.stringify(value)) {
      throw new Error(`${source.id}: constraint ${key} was not represented (input=${JSON.stringify(value)}, exported=${exported ?? "missing"})`);
    }
  }
  for (const { sourceItem, mapping } of mapped) {
    const subtypeAllowed = SAFE_JUDGE_SUBTYPES.some(value => value.toLowerCase() === mapping.subType.toLowerCase());
    const expectedName = subtypeAllowed ? mapping.subType : mapping.category;
    const expectedFabric = mapping.fabric ? `Fabric: ${mapping.fabric}; ` : "";
    const expectedPrefix = `Name: ${expectedName}; Colour: ${sourceItem.colour}; ${expectedFabric}`;
    const line = itemLines.find(candidate => candidate.startsWith(expectedPrefix));
    if (!line || !line.includes(`Notes: ${sourceItem.pattern}`)) {
      builderLosses.push({
        sourceName: sourceItem.name, exportedLine: line ?? null,
        reason: !line ? `expected exported prefix ${expectedPrefix}` : `pattern ${sourceItem.pattern} absent`,
      });
      continue;
    }
    const compoundFabricName = mapping.fabric && sourceItem.name === `${mapping.fabric} ${mapping.subType}`;
    if (sourceItem.name !== expectedName && !compoundFabricName) {
      builderLosses.push({
        sourceName: sourceItem.name, exportedLine: line,
        reason: `source garment label is reduced to exported Name: ${expectedName}`,
      });
    }
  }
  if (itemLines.length !== source.items.length) throw new Error(`${source.id}: an item was dropped or added`);

  return {
    id: source.id, request, items, constraints, guard,
    missingFacts: missingFactsFromGuard(guard.missing),
    text, briefJson, itemsBlock, builderLosses, mapping: mapped.map(({ sourceItem, item, mapping }) => ({
      sourceName: sourceItem.name, category: item.category, subtype: item.subType,
      extractedFabric: mapping.fabric ?? null, colour: sourceItem.colour, pattern: sourceItem.pattern,
    })),
  };
}

function evaluationSchema(missingFacts: readonly MissingFact[]) {
  const schema = judgeSchema(true, missingFacts) as any;
  schema.properties.verdict.enum = ["Works", "Almost", "Rethink", "Ask"];
  schema.properties.missing_fact = {
    type: "STRING", nullable: true,
    enum: [...new Set([...missingFacts, "print_colours"])],
  };
  return schema;
}

function parseEvaluationResponse(raw: string, missingFacts: readonly MissingFact[]) {
  let value: any;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).sort().join(",") !== "missing_fact,reason,verdict" ||
      typeof value.reason !== "string" || !value.reason.trim()) return null;
  if (value.verdict === "Ask" && value.missing_fact === "print_colours") {
    const words = value.reason.trim().split(/\s+/);
    return {
      verdict: "Ask" as const,
      reason: words.length > 15 ? words.slice(0, 15).join(" ") : value.reason.trim(),
      missing_fact: "print_colours" as const,
    };
  }
  return parseJudgeResponse(raw, true, missingFacts.includes("sleeve_length"), missingFacts);
}

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1] ?? null;
}

function reviseApprovedInput(original: SourceLook[]): SourceLook[] {
  const revised = structuredClone(original);
  for (const id of SKIRT_SUBSTITUTIONS) {
    const look = revised.find(entry => entry.id === id);
    const skirts = look?.items.filter(item => item.name === "skirt") ?? [];
    if (skirts.length !== 1) throw new Error(`${id}: expected exactly one generic skirt to substitute`);
    skirts[0].name = "midi-skirt";
  }
  const a01 = revised.find(look => look.id === "A01");
  if (a01?.brief.dress_code !== "smart") throw new Error("A01: expected smart before approved conversion");
  a01.brief.dress_code = "smart-casual";
  return revised;
}

function preparePrintVariant(look: ReturnType<typeof prepare>) {
  if (!(PRINT_VARIANT_LOOKS as readonly string[]).includes(look.id)) {
    throw new Error(`${look.id}: print-colour variant is not authorised`);
  }
  const guard = { ...look.guard, missing: ["print_colours"] };
  const text = exportJudgeText(look.request, look.items, [], look.constraints, guard);
  const expected = look.text.replace(
    `Deterministic guard facts: ${JSON.stringify(look.guard)}`,
    `Deterministic guard facts: ${JSON.stringify(guard)}`,
  );
  if (text !== expected) throw new Error(`${look.id}: variant altered text outside exported guard facts`);
  return { ...look, guard, text, variant: PRINT_VARIANT_LABEL };
}

async function countPromptTokens(body: any, headers: Record<string, string>): Promise<number> {
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:countTokens`,
    { contents: [{ role: "user", parts: body.systemInstruction.parts }, ...body.contents] },
    { headers, timeout: 30_000, validateStatus: () => true },
  );
  if (response.status !== 200 || !Number.isInteger(response.data?.totalTokens)) {
    throw new Error(`Token preflight failed (HTTP ${response.status}); no generation calls sent`);
  }
  return response.data.totalTokens;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const inputText = readFileSync(INPUT, "utf8");
  const source = reviseApprovedInput(JSON.parse(inputText) as SourceLook[]);
  const revisedInputText = `${JSON.stringify(source, null, 2)}\n`;
  writeFileSync(REVISED_INPUT, revisedInputText);
  const frozenAttachment = readFileSync(FROZEN_ATTACHMENT, "utf8");
  const frozenHash = hash(frozenAttachment);
  if (frozenHash !== EXPECTED_FROZEN_HASH ||
      hash(CHECK_LOOK_PROMPT) !== EXPECTED_FROZEN_HASH ||
      frozenAttachment !== CHECK_LOOK_PROMPT) {
    throw new Error("Frozen attached prompt does not match the production prompt constant");
  }
  const candidatePrompt = readFileSync(V2A_ATTACHMENT, "utf8");
  const candidateHash = hash(candidatePrompt);
  if (existsSync(V2A_COPY)) {
    if (hash(readFileSync(V2A_COPY, "utf8")) !== candidateHash) {
      throw new Error("Evaluation-folder v2a prompt differs from the attached candidate");
    }
  } else {
    writeFileSync(V2A_COPY, candidatePrompt, { flag: "wx" });
  }
  if (source.length !== 30 || new Set(source.map(look => look.id)).size !== 30) {
    throw new Error("Expected 30 unique structured looks");
  }
  const prepared = source.map(prepare);
  const printVariants = prepared.filter(look =>
    (PRINT_VARIANT_LOOKS as readonly string[]).includes(look.id)).map(preparePrintVariant);
  const prompts = [
    { name: "frozen", text: CHECK_LOOK_PROMPT, hash: frozenHash },
    { name: "v2a-draft1", text: candidatePrompt, hash: candidateHash },
  ] as const;
  const csvColumns = [
    "look_id", "prompt", "run", "verdict", "reason", "missing_fact",
    "input tokens", "output tokens", "latency ms", "served model",
  ];
  const mappings = prepared.map(look => ({
    id: look.id, mapping: look.mapping, brief: look.briefJson, items: look.itemsBlock,
    guard: look.guard,
  }));
  const preflight = {
    inputHash: hash(inputText), revisedInputHash: hash(revisedInputText),
    approvedSubstitutions: { skirtToMidiSkirt: SKIRT_SUBSTITUTIONS, smartToSmartCasual: "A01" },
    frozenHash, candidateHash, requestedModel: MODEL,
    lookCount: prepared.length, generationCallsPlanned: 120,
    additionalVariantCallsPlanned: printVariants.length * prompts.length * 2,
    printVariantLabel: PRINT_VARIANT_LABEL,
    printVariants: printVariants.map(look => ({
      id: look.id, guard: look.guard, text: look.text,
      onlyExportedGuardFactsChanged: true,
    })),
    builderRejects: prepared.filter(look => look.builderLosses.length).length,
    builderLosses: prepared.flatMap(look => look.builderLosses.map(loss => ({ id: look.id, ...loss }))),
    guardFlagged: prepared.filter(look =>
      !look.guard.pass || look.guard.failures.length || look.guard.missing.length || look.guard.flags.length).map(look => ({
      id: look.id, pass: look.guard.pass, failures: look.guard.failures,
      missing: look.guard.missing, flags: look.guard.flags,
    })),
    mappings,
  };
  if (process.argv.includes("--validate-only")) {
    console.log(JSON.stringify(preflight, null, 2));
    return;
  }
  if (!process.argv.includes("--run")) throw new Error("Pass --validate-only or --run");
  if (preflight.builderRejects) throw new Error(`${preflight.builderRejects} exported garment labels are lossy; no generation calls sent`);
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is unavailable; no calls sent");
  if (existsSync(LOG_PATH) || existsSync(CSV_PATH) || existsSync(REPORT_PATH)) {
    throw new Error("R-27 outputs already exist; refusing to overwrite");
  }

  const headers = { "x-goog-api-key": process.env.GEMINI_API_KEY };
  const requestPlan: Array<{
    look: typeof prepared[number]; prompt: typeof prompts[number]; run: 1 | 2;
    body: any; inputTokens: number; reserveUsd: number;
  }> = [];
  for (const prompt of prompts) {
    for (const look of prepared) {
      const body = buildJudgeBody(look.text, true, look.missingFacts);
      body.systemInstruction.parts[0].text = prompt.text;
      body.generationConfig.responseSchema = evaluationSchema(look.missingFacts);
      const inputTokens = await countPromptTokens(body, headers);
      const reserveUsd = inputTokens * INPUT_USD_PER_MILLION / 1_000_000 +
        OUTPUT_RESERVE_TOKENS * OUTPUT_USD_PER_MILLION / 1_000_000;
      requestPlan.push({ look, prompt, run: 1, body, inputTokens, reserveUsd });
      requestPlan.push({ look, prompt, run: 2, body: structuredClone(body), inputTokens, reserveUsd });
    }
  }
  const fullReserve = requestPlan.reduce((sum, entry) => sum + entry.reserveUsd, 0);
  if (fullReserve > CAP_USD) {
    throw new Error(`Cost reservation $${fullReserve.toFixed(4)} exceeds $${CAP_USD.toFixed(2)}; no generation calls sent`);
  }

  writeFileSync(LOG_PATH, "");
  log({
    type: "manifest", input: "attached_assets/probe-looks-structured_1795182180445.json",
    inputHash: hash(inputText), frozenPromptHash: frozenHash, candidatePromptHash: candidateHash,
    requestedModel: MODEL, expectedServedModel: "gemini-3.6-flash",
    generationCallsPlanned: requestPlan.length, tokenCounterRequests: prompts.length * prepared.length,
    settings: requestPlan[0].body.generationConfig,
    inputRatePerMillionUsd: INPUT_USD_PER_MILLION,
    outputRatePerMillionUsd: OUTPUT_USD_PER_MILLION,
    outputReserveTokensPerCall: OUTPUT_RESERVE_TOKENS,
    reservedMaxEstimatedCostUsd: fullReserve, hardCostCapUsd: CAP_USD,
    mappingNotes: [
      "Source context remains in brief; selection occasion maps work/interview/casual/date/owambe to work/interview/casual/date-dressy/traditional-event.",
      "The source's null Owambe role and assigned_set become route-required not-sure sentinels, exported as role not-sure and assigned_set unknown.",
      "The source label smart maps to the closest supported dressCode smart-casual; none/null is omitted.",
      "lace blouse and lace gown split into the stated garment subtype plus Fabric: lace; all other source item names map through the explicit category/subtype table.",
      "No category field is present in the attached records; categories are assigned by the explicit exact-name mapping table.",
    ],
    guardFlagged: preflight.guardFlagged,
    startedAt: new Date().toISOString(),
  });

  const rows: any[] = [];
  const callMetrics: any[] = [];
  let actualCost = 0;
  let remainingReserved = fullReserve;
  let lastStart = 0;
  let capHit = false;
  for (let index = 0; index < requestPlan.length; index++) {
    const planned = requestPlan[index];
    remainingReserved -= planned.reserveUsd;
    if (actualCost + planned.reserveUsd + remainingReserved > CAP_USD + 1e-12) {
      capHit = true;
      log({ type: "cap_hit", beforeCall: index + 1, actualCost, thisCallReserve: planned.reserveUsd, remainingReserved });
      break;
    }
    const waitMs = Math.max(0, INTER_CALL_DELAY_MS - (Date.now() - lastStart));
    if (lastStart) await sleep(waitMs);
    const started = Date.now();
    lastStart = started;
    let response: any;
    try {
      response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
        planned.body,
        { headers, timeout: 30_000, validateStatus: () => true },
      );
    } catch (error) {
      response = { status: null, data: {}, networkError: (error as Error).message };
    }
    const latencyMs = Date.now() - started;
    const data = response.data ?? {};
    const candidate = data.candidates?.[0];
    const raw = candidate?.content?.parts?.filter((part: any) => !part.thought)
      .map((part: any) => part.text ?? "").join("") ?? "";
    const usage = data.usageMetadata ?? {};
    const promptTokens = Number.isInteger(usage.promptTokenCount) ? usage.promptTokenCount : planned.inputTokens;
    const outputTokens = (Number.isInteger(usage.candidatesTokenCount) ? usage.candidatesTokenCount : 0) +
      (Number.isInteger(usage.thoughtsTokenCount) ? usage.thoughtsTokenCount : 0);
    const inputCost = promptTokens * INPUT_USD_PER_MILLION / 1_000_000;
    const outputCost = outputTokens * OUTPUT_USD_PER_MILLION / 1_000_000;
    const callCost = inputCost + outputCost;
    actualCost += callCost;
    const parsed = response.status === 200 && candidate?.finishReason === "STOP"
      ? parseEvaluationResponse(raw, planned.look.missingFacts) : null;
    const call = {
      type: "call", prompt: planned.prompt.name, promptHash: planned.prompt.hash,
      run: planned.run, look_id: planned.look.id, requestedModel: MODEL,
      servedModel: data.modelVersion ?? null, status: response.status,
      finishReason: candidate?.finishReason ?? null, latencyMs,
      verdict: parsed?.verdict ?? "PARSE_FAILED",
      reason: parsed?.reason ?? null, missingFact: parsed?.missing_fact ?? null,
      inputTokens: promptTokens, candidateTokens: usage.candidatesTokenCount ?? 0,
      thinkingTokens: usage.thoughtsTokenCount ?? 0, outputTokens, totalTokens: usage.totalTokenCount ?? null,
      costUsd: callCost, guard: planned.look.guard, rawResponse: parsed ? null : raw,
      error: response.networkError ?? (response.status !== 200 ? `HTTP ${response.status}` : null),
      payloadHash: hash(JSON.stringify(planned.body)),
    };
    log(call);
    const row = {
      look_id: planned.look.id, prompt: planned.prompt.name, run: planned.run,
      verdict: call.verdict, reason: call.reason, missing_fact: call.missingFact,
      inputTokens: promptTokens, outputTokens, latencyMs, servedModel: data.modelVersion ?? "",
    };
    rows.push(row);
    callMetrics.push(call);
    console.log(`${call.prompt} run=${call.run} ${call.look_id} HTTP=${call.status} verdict=${call.verdict} cost=$${call.costUsd.toFixed(5)}`);
    if (actualCost + remainingReserved > CAP_USD + 1e-12) {
      capHit = true;
      log({ type: "cap_hit", afterCall: index + 1, actualCost, remainingReserved });
      break;
    }
  }

  const csvText = [
    csvColumns.join(","),
    ...rows.map(row => [
      row.look_id, row.prompt, row.run, row.verdict, row.reason, row.missing_fact,
      row.inputTokens, row.outputTokens, row.latencyMs, row.servedModel,
    ].map(csvCell).join(",")),
  ].join("\n") + "\n";
  writeFileSync(CSV_PATH, csvText, { flag: "wx" });

  const summaries = prompts.map(prompt => {
    const calls = callMetrics.filter(call => call.prompt === prompt.name);
    const latencies = calls.map(call => call.latencyMs);
    const promptTokens = calls.reduce((sum, call) => sum + call.inputTokens, 0);
    const outputTokens = calls.reduce((sum, call) => sum + call.outputTokens, 0);
    return {
      prompt: prompt.name, promptHash: prompt.hash,
      calls: calls.length, valid: calls.filter(call => call.verdict !== "PARSE_FAILED").length,
      parseFailures: calls.filter(call => call.verdict === "PARSE_FAILED").length,
      inputTokens: promptTokens, outputTokens,
      p50LatencyMs: percentile(latencies, 0.5), p95LatencyMs: percentile(latencies, 0.95),
      meanCostPerCallUsd: calls.length ? calls.reduce((sum, call) => sum + call.costUsd, 0) / calls.length : 0,
      costUsd: calls.reduce((sum, call) => sum + call.costUsd, 0),
      servedModels: [...new Set(calls.map(call => call.servedModel).filter(Boolean))],
      repeatDisagreements: prepared.map(look => {
        const first = calls.find(call => call.look_id === look.id && call.run === 1);
        const second = calls.find(call => call.look_id === look.id && call.run === 2);
        return first && second && first.verdict !== second.verdict ? look.id : null;
      }).filter(Boolean),
    };
  });
  const report = [
    "# R-27 Gemini judge-prompt probe",
    "",
    `- Structured input SHA-256: \`${hash(inputText)}\``,
    `- Frozen prompt SHA-256: \`${frozenHash}\` (verified byte-identical to the production constant).`,
    `- Candidate v2a-draft1 SHA-256: \`${candidateHash}\`; evaluation copy: \`docs/reports/judge-experiment/r27/v2a-draft1-system.txt\`.`,
    `- Requested model: \`${MODEL}\`; served model(s): ${[...new Set(callMetrics.map(call => call.servedModel).filter(Boolean))].map(value => `\`${value}\``).join(", ") || "none"}.`,
    "- Settings: temperature 0, minimal thinking, 1,024 output tokens, JSON schema; schema adds `print_colours` for this probe only.",
    "- Cost basis: $0.75/M input tokens and $3.75/M output tokens, matching the prior recorded Gemini 3.6 Flash Standard estimate; cost is estimated from provider-reported usage.",
    `- Calls completed: ${callMetrics.length}/120 generation calls; token-counter requests: ${prompts.length * prepared.length}; builder rejections: 0.`,
    `- Estimated total cost: $${actualCost.toFixed(6)} of $${CAP_USD.toFixed(2)} cap; cap hit: ${capHit}.`,
    `- Parse failures: ${callMetrics.filter(call => call.verdict === "PARSE_FAILED").length}; rejected raw response text is retained in the JSONL.`,
    `- Guard flagged looks: ${preflight.guardFlagged.map(entry => entry.id).join(", ") || "none"}. No guard/floor verdict override was applied.`,
    "",
    "| Prompt | Hash | Calls | Valid | Parse failures | Input tokens | Output tokens | P50 ms | P95 ms | Mean cost/call | Total cost | Served model | Repeat verdict differences |",
    "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|",
    ...summaries.map(summary =>
      `| ${summary.prompt} | \`${summary.promptHash}\` | ${summary.calls} | ${summary.valid} | ${summary.parseFailures} | ${summary.inputTokens} | ${summary.outputTokens} | ${summary.p50LatencyMs ?? "—"} | ${summary.p95LatencyMs ?? "—"} | $${summary.meanCostPerCallUsd.toFixed(6)} | $${summary.costUsd.toFixed(6)} | ${summary.servedModels.join(", ") || "—"} | ${summary.repeatDisagreements.join(", ") || "none"} |`),
    "",
    "## Structured conversion",
    "",
    "- Source context remains the route brief context; selection occasion maps work/interview/casual/date/owambe to work/interview/casual/date-dressy/traditional-event.",
    "- The source has no category property. Item categories and subtypes use the exact-name mapping table in the harness; `lace blouse` and `lace gown` become their base subtype plus the explicitly stated `lace` fabric.",
    "- Owambe's null role and assigned-set values use the route's `not-sure` sentinels, exported as unknown rather than an inferred guest/no-set value.",
    "- `smart` maps to supported `smart-casual`; `none`/null dress code is omitted. This is the only dress-code normalization.",
    "- Payload preflight asserted every item's name semantics, colour, fabric modifier and pattern, all provided brief values, and every provided profile constraint survived export.",
    "",
    `- Detailed calls and exact guard/payload records: \`docs/reports/judge-experiment/r27/r27-probe.jsonl\`.`,
    `- CSV: \`docs/reports/judge-experiment/r27/r27-probe.csv\`.`,
  ].join("\n") + "\n";
  writeFileSync(REPORT_PATH, report, { flag: "wx" });
  log({ type: "summary", completedCalls: callMetrics.length, actualCostUsd: actualCost, capUsd: CAP_USD, capHit, summaries,
    endedAt: new Date().toISOString() });
  console.log(JSON.stringify({ completedCalls: callMetrics.length, actualCostUsd: actualCost, capHit, summaries }));
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[URL]") : "R-27 failed");
  process.exitCode = 1;
});
