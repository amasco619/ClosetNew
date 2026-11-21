import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import axios from "axios";
import type { GarmentGroup, WardrobeItem } from "../../../../constants/types";
import {
  exportJudgeText, judgeGuard, judgeRequestSchema, profileJudgeConstraints,
} from "../../../../server/checkLookJudgeInput";
import {
  buildJudgeBody, judgeModel, missingFactsFromGuard, parseJudgeResponse, type MissingFact,
} from "../../../../server/checkLookJudge";
import { isValidCheckLookSelection } from "../../../../lib/checkLook";
import { prepare, evaluationSchema, parseEvaluationResponse } from "../r27/run-r27-probe";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/reports/judge-experiment/r33");
const INPUT = path.join(ROOT, "docs/reports/judge-experiment/r27/probe-looks-revised.json");
const PROMPT = path.join(ROOT, "attached_assets/judge-prompt-v2a-draft2_1795219395022.txt");
const CSV = path.join(OUT, "r33-v2a-draft2.csv");
const JSONL = path.join(OUT, "r33-v2a-draft2-run.jsonl");
const REPORT = path.join(OUT, "r33-v2a-draft2-report.md");
const EXPECTED_PROMPT_HASH = "bd111899e91fda0ca10182b1a1e079de0c8d20203ccec56524f8a90de9d18c7d";
const EXPECTED_MODEL_VERSION = "gemini-3.6-flash";
const COST_CAP_USD = 0.40;
const INPUT_USD_PER_MILLION = 0.75;
const OUTPUT_USD_PER_MILLION = 3.75;
const OUTPUT_RESERVE_TOKENS = 1024;
const INPUT_RESERVE_BUFFER = 512;
const INTER_CALL_DELAY_MS = 5_000;
const REQUEST_TIMEOUT_MS = 6_000;
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const csv = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const appendJsonl = (value: unknown) => appendFileSync(JSONL, `${JSON.stringify(value)}\n`);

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
  items: Array<{ name: string; colour: string; pattern: string }>;
};

function makeGroup(items: WardrobeItem[], top: WardrobeItem, bottom: WardrobeItem): GarmentGroup {
  const groupId = "a33e0000-0000-4000-8000-000000000001";
  const userId = "a33e0000-0000-4000-8000-000000000099";
  const createdAt = "2026-11-21T00:00:00.000Z";
  assert.equal(top.category, "top");
  assert.equal(bottom.category, "bottom");
  assert(items.some(item => item.id === top.id));
  assert(items.some(item => item.id === bottom.id));
  return {
    id: groupId, userId, relationshipType: "coordinated_set", confirmationStatus: "user_confirmed",
    sharedAttributes: {}, createdAt, updatedAt: createdAt,
    members: [top, bottom].map(item => ({ userId, groupId, garmentId: item.id, createdAt })),
  };
}

function exportPreparedWithBrief(prepared: ReturnType<typeof prepare>, briefPatch: Record<string, unknown>) {
  const request = judgeRequestSchema.parse({
    ...prepared.request,
    brief: { ...prepared.request.brief, ...briefPatch },
  });
  if (!isValidCheckLookSelection(prepared.items, request.selection.itemIds)) {
    throw new Error(`${prepared.id}: production selection validation rejected the corrected brief`);
  }
  const guard = judgeGuard(request, prepared.items, [], prepared.constraints);
  const text = exportJudgeText(request, prepared.items, [], prepared.constraints, guard);
  const briefLine = text.split("\n").find(line => line.startsWith("Brief: "));
  const itemsBlock = text.slice(text.indexOf("\nItems:\n") + 1);
  if (!briefLine || !itemsBlock.startsWith("Items:\n")) throw new Error(`${prepared.id}: corrected export omitted Brief or Items`);
  return {
    ...prepared, request, guard, text, briefJson: JSON.parse(briefLine.slice("Brief: ".length)),
    itemsBlock, missingFacts: missingFactsFromGuard(guard.missing),
  };
}

function prepareCoOrd(source: SourceLook, id: string, context: "casual" | "interview", strictInterview = false) {
  const converted: SourceLook = structuredClone(source);
  converted.id = id;
  converted.brief.context = context;
  converted.brief.role = null;
  converted.brief.assigned_set = null;
  converted.brief.dress_code = strictInterview ? "conservative" : source.brief.dress_code;
  const prepared = prepare(converted);
  const top = prepared.items.find(item => item.category === "top");
  const bottom = prepared.items.find(item => item.category === "bottom");
  if (!top || !bottom) throw new Error(`${id}: P03 top/bottom pair not found`);
  const groups = id === "K03" ? [] : [makeGroup(prepared.items, top, bottom)];
  const request = judgeRequestSchema.parse(prepared.request);
  if (!isValidCheckLookSelection(prepared.items, request.selection.itemIds)) {
    throw new Error(`${id}: production selection validation rejected the fixture`);
  }
  const constraints = profileJudgeConstraints(converted.constraints);
  const guard = judgeGuard(request, prepared.items, groups, constraints);
  const text = exportJudgeText(request, prepared.items, groups, constraints, guard);
  const briefLine = text.split("\n").find(line => line.startsWith("Brief: "));
  const itemsBlock = text.slice(text.indexOf("\nItems:\n") + 1);
  if (!briefLine || !itemsBlock.startsWith("Items:\n")) throw new Error(`${id}: production export omitted Brief or Items`);
  const exportedItemLines = itemsBlock.slice("Items:\n".length).split("\n").filter(Boolean);
  if (id !== "K03" && !text.includes("Name: confirmed co-ord set;")) {
    throw new Error(`${id}: confirmed R-31 set was not collapsed by the production exporter`);
  }
  if (id === "K03" && text.includes("Name: confirmed co-ord set;")) {
    throw new Error("K03: no-group baseline unexpectedly collapsed");
  }
  if (id !== "K03" && exportedItemLines.length !== prepared.items.length - 1) {
    throw new Error(`${id}: expected the confirmed pair to collapse to one exported line`);
  }
  if (id === "K03" && exportedItemLines.length !== prepared.items.length) {
    throw new Error("K03: ungrouped baseline should retain separate item lines");
  }
  return {
    ...prepared, id, request, groups, constraints, guard, text,
    missingFacts: missingFactsFromGuard(guard.missing),
    briefJson: JSON.parse(briefLine.slice("Brief: ".length)),
    itemsBlock, exportedItemLines,
  };
}

async function countPromptTokens(body: unknown, headers: Record<string, string>, model: string): Promise<number> {
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`,
    { contents: [{ role: "user", parts: (body as any).systemInstruction.parts }, ...(body as any).contents] },
    { headers, timeout: 30_000, validateStatus: () => true },
  );
  if (response.status !== 200 || !Number.isInteger(response.data?.totalTokens)) {
    throw new Error(`Token preflight failed (HTTP ${response.status}); no generation calls sent`);
  }
  return response.data.totalTokens;
}

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1] ?? null;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  for (const output of [CSV, JSONL, REPORT]) {
    if (existsSync(output)) throw new Error(`Refusing to overwrite existing output: ${path.basename(output)}`);
  }
  const promptBytes = readFileSync(PROMPT);
  const promptText = promptBytes.toString("utf8");
  const promptHash = sha256(promptBytes);
  if (promptHash !== EXPECTED_PROMPT_HASH) throw new Error(`Prompt SHA mismatch: ${promptHash}`);

  const sourceText = readFileSync(INPUT, "utf8");
  const source = JSON.parse(sourceText) as SourceLook[];
  assert.equal(source.length, 30);
  const correctedIds = new Set(["R01", "R02", "R03", "R04", "R05"]);
  const preparedMain = source.map(look => {
    const prepared = prepare(look);
    if (!correctedIds.has(look.id)) return prepared;
    if (look.brief.context !== "owambe") throw new Error(`${look.id}: expected an Owambe input`);
    return exportPreparedWithBrief(prepared, { role: "guest", asoEbiGroupId: "none" });
  });
  for (const look of preparedMain.filter(item => /^R0[1-5]$/.test(item.id))) {
    assert.equal(look.briefJson.role, "guest", `${look.id}: role correction was not exported`);
    assert.equal(look.briefJson.assigned_set, "none", `${look.id}: no-set correction was not exported`);
  }

  const p03 = source.find(item => item.id === "P03");
  if (!p03) throw new Error("R-27 P03 look not present");
  const coOrdLooks = [
    prepareCoOrd(p03, "K01", "casual"),
    prepareCoOrd(p03, "K02", "interview", true),
    prepareCoOrd(p03, "K03", "casual"),
  ];
  const prepared = [...preparedMain, ...coOrdLooks];
  const model = judgeModel();
  const mainCases = preparedMain.flatMap(look => [
    { look, run: 1 }, { look, run: 2 },
  ]);
  const coordCases = coOrdLooks.map(look => ({ look, run: 1 }));
  const callPlan = [...mainCases, ...coordCases].map(({ look, run }) => {
    const body = buildJudgeBody(look.text, true, look.missingFacts);
    body.systemInstruction.parts[0].text = promptText;
    body.generationConfig.responseSchema = evaluationSchema(look.missingFacts);
    return { look, run, body };
  });
  assert.equal(callPlan.length, 63);

  const headers = { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" };
  if (!headers["x-goog-api-key"]) throw new Error("GEMINI_API_KEY unavailable; no generation calls sent");
  const tokenCounts = new Map<string, number>();
  for (const entry of callPlan) {
    if (!tokenCounts.has(entry.look.id)) {
      tokenCounts.set(entry.look.id, await countPromptTokens(entry.body, headers, model));
    }
  }
  const payloads = prepared.map(look => ({
    lookId: look.id,
    case: look.id.startsWith("K") ? "co-ord" : "R-27",
    brief: look.briefJson,
    itemsBlock: look.itemsBlock,
    guard: look.guard,
    selection: look.request.selection,
    itemIds: look.items.map(item => item.id),
    groups: "groups" in look ? look.groups : [],
    builderLosses: look.builderLosses,
  }));
  if (process.argv.includes("--prepare-only")) {
    console.log(JSON.stringify({
      promptHash, requestedModel: model, plannedCalls: callPlan.length,
      lookTokenCounts: Object.fromEntries(tokenCounts),
      plannedFullRunMaximumUsd: callPlan.reduce((sum, entry) => sum +
        (((tokenCounts.get(entry.look.id)! + INPUT_RESERVE_BUFFER) * INPUT_USD_PER_MILLION +
          OUTPUT_RESERVE_TOKENS * OUTPUT_USD_PER_MILLION) / 1_000_000), 0),
      payloadChecks: payloads.map(p => ({
        lookId: p.lookId, exportedLines: p.itemsBlock.split("\n").filter(Boolean).length,
        guard: p.guard, builderLosses: p.builderLosses,
      })),
    }, null, 2));
    return;
  }

  writeFileSync(JSONL, "", { flag: "wx" });
  appendJsonl({
    type: "manifest", promptFile: path.relative(ROOT, PROMPT), promptSha256: promptHash,
    promptText, r27InputFile: path.relative(ROOT, INPUT), r27InputSha256: sha256(sourceText),
    requestedModel: model, expectedServedModel: EXPECTED_MODEL_VERSION,
    plannedGenerationCalls: callPlan.length, tokenCounterRequests: tokenCounts.size,
    settings: callPlan[0].body.generationConfig, delayBetweenCallStartsMs: INTER_CALL_DELAY_MS,
    timeoutMs: REQUEST_TIMEOUT_MS, noRetries: true, costCapUsd: COST_CAP_USD,
    pricing: { inputUsdPerMillion: INPUT_USD_PER_MILLION, outputUsdPerMillion: OUTPUT_USD_PER_MILLION },
    costReservation: { inputBufferTokens: INPUT_RESERVE_BUFFER, outputMaxTokens: OUTPUT_RESERVE_TOKENS },
    roleAndSetCorrection: Object.fromEntries(["R01", "R02", "R03", "R04", "R05"].map(id => [id, {
      before: { role: null, assigned_set: null }, after: { role: "guest", assigned_set: "none" },
    }])),
    coOrdCaseDesign: {
      K01: "P03 complete selected look; casual context; confirmed two-member top/bottom group.",
      K02: "Same P03 selected items; interview context; conservative dress code; confirmed two-member group.",
      K03: "Same P03 selected items and casual context; no group baseline.",
    },
    payloads,
    startedAt: new Date().toISOString(),
  });

  const callRows: any[] = [];
  let actualCostUsd = 0;
  let budgetChargedUsd = 0;
  let lastCallStart = 0;
  let stopReason: string | null = null;
  const candidateColumns = [
    "look_id", "case", "run", "requested_model", "served_model", "http_status",
    "raw_verdict", "raw_reason", "raw_missing_fact", "parsed_verdict", "parser_accepted",
    "parsed_reason", "parsed_missing_fact",
    "input_tokens", "output_tokens", "latency_ms", "request_failure", "parse_failure",
  ];

  for (let index = 0; index < callPlan.length; index++) {
    const planned = callPlan[index];
    const inputTokensCounted = tokenCounts.get(planned.look.id)!;
    const maxCallReserve = ((inputTokensCounted + INPUT_RESERVE_BUFFER) * INPUT_USD_PER_MILLION +
      OUTPUT_RESERVE_TOKENS * OUTPUT_USD_PER_MILLION) / 1_000_000;
    if (actualCostUsd + maxCallReserve > COST_CAP_USD) {
      stopReason = "The next call's maximum output reservation would exceed the US$0.40 cap.";
      appendJsonl({ type: "cap_stop", beforeCall: index + 1, actualCostUsd, reserveUsd: maxCallReserve });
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
        planned.body,
        { headers, timeout: REQUEST_TIMEOUT_MS, validateStatus: () => true },
      );
    } catch {
      response = { status: null, data: {}, networkError: "Request failed or exceeded the production 6-second budget" };
    }
    const latencyMs = Date.now() - started;
    const data = response.data ?? {};
    const candidate = data.candidates?.[0];
    const rawResponse = candidate?.content?.parts?.filter((part: any) => !part.thought)
      .map((part: any) => part.text ?? "").join("") ?? "";
    const usage = data.usageMetadata ?? {};
    const hasReportedUsage = Number.isInteger(usage.promptTokenCount) &&
      (Number.isInteger(usage.candidatesTokenCount) || Number.isInteger(usage.totalTokenCount));
    const inputTokens = Number.isInteger(usage.promptTokenCount) ? usage.promptTokenCount : null;
    const outputTokens = Number.isInteger(usage.candidatesTokenCount)
      ? usage.candidatesTokenCount + (usage.thoughtsTokenCount ?? 0)
      : Number.isInteger(usage.totalTokenCount) && Number.isInteger(usage.promptTokenCount)
        ? Math.max(0, usage.totalTokenCount - usage.promptTokenCount) : null;
    const callCostUsd = hasReportedUsage && inputTokens !== null && outputTokens !== null
      ? (inputTokens * INPUT_USD_PER_MILLION + outputTokens * OUTPUT_USD_PER_MILLION) / 1_000_000
      : maxCallReserve;
    actualCostUsd += callCostUsd;
    budgetChargedUsd += callCostUsd;
    let rawVerdict: unknown = null;
    let rawReason: unknown = null;
    let rawMissingFact: unknown = null;
    try {
      const rawObject = JSON.parse(rawResponse);
      rawVerdict = rawObject?.verdict ?? null;
      rawReason = rawObject?.reason ?? null;
      rawMissingFact = rawObject?.missing_fact ?? null;
    } catch { /* preserve the raw response below */ }
    const parsed = response.status === 200 && candidate?.finishReason === "STOP"
      ? parseEvaluationResponse(rawResponse, planned.look.missingFacts) : null;
    const requestFailure = response.status !== 200;
    const parseFailure = !requestFailure && !parsed;
    const record = {
      type: "call", sequence: index + 1, case: planned.look.id.startsWith("K") ? "co-ord" : "R-27",
      lookId: planned.look.id, run: planned.run,
      requestedModel: model, servedModel: data.modelVersion ?? null, promptHash,
      httpStatus: response.status, finishReason: candidate?.finishReason ?? null,
      rawVerdict, rawReason, rawMissingFact, parserAccepted: !!parsed, parsedVerdict: parsed?.verdict ?? null,
      reason: parsed?.reason ?? null, missingFact: parsed?.missing_fact ?? null,
      inputTokens, outputTokens, latencyMs, usageReported: hasReportedUsage,
      callCostUsd, cumulativeCostUsd: actualCostUsd, reservedMaximumUsd: maxCallReserve,
      requestFailure, parseFailure,
      rejectionReason: parsed ? null : requestFailure
        ? `HTTP ${response.status ?? "unavailable"}`
        : candidate?.finishReason !== "STOP" ? `finishReason ${candidate?.finishReason ?? "absent"}`
        : "Production evaluation parser rejected the response",
      networkError: response.networkError ?? null,
      rawResponse,
      payload: {
        brief: planned.look.briefJson,
        itemsBlock: planned.look.itemsBlock,
        guard: planned.look.guard,
        groups: "groups" in planned.look ? planned.look.groups : [],
        bodyHash: sha256(JSON.stringify(planned.body)),
      },
    };
    appendJsonl(record);
    callRows.push(record);
    console.log(`${index + 1}/${callPlan.length} ${record.lookId} run=${record.run} HTTP=${record.httpStatus} verdict=${record.rawVerdict ?? "—"} parser=${record.parserAccepted} cost=$${record.callCostUsd.toFixed(5)}`);
    if (actualCostUsd > COST_CAP_USD) {
      stopReason = "Provider-reported usage exceeded the cap after the call; stopped immediately.";
      appendJsonl({ type: "cap_hit", afterCall: index + 1, actualCostUsd });
      break;
    }
    if (data.modelVersion && data.modelVersion !== EXPECTED_MODEL_VERSION) {
      stopReason = `Unexpected served model ${data.modelVersion}; stopped to avoid assuming its pricing.`;
      appendJsonl({ type: "unexpected_served_model", sequence: index + 1, servedModel: data.modelVersion });
      break;
    }
  }

  writeFileSync(CSV, [
    candidateColumns.join(","),
    ...callRows.map(row => [
      row.lookId, row.case, row.run, row.requestedModel, row.servedModel, row.httpStatus,
      row.rawVerdict, row.rawReason, row.rawMissingFact, row.parsedVerdict, row.parserAccepted,
      row.reason, row.missingFact,
      row.inputTokens, row.outputTokens, row.latencyMs, row.requestFailure, row.parseFailure,
    ].map(csv).join(",")),
  ].join("\n") + "\n", { flag: "wx" });

  const latencies = callRows.map(row => row.latencyMs);
  const verdicts = ["Works", "Almost", "Rethink", "Ask", null].map(verdict => ({
    verdict: verdict ?? "no parsed verdict",
    count: callRows.filter(row => row.parsedVerdict === verdict).length,
  }));
  const summary = {
    plannedCalls: callPlan.length, completedCalls: callRows.length,
    requestedModels: [...new Set(callRows.map(row => row.requestedModel))],
    servedModels: [...new Set(callRows.map(row => row.servedModel).filter(Boolean))],
    requestFailures: callRows.filter(row => row.requestFailure).length,
    parseFailures: callRows.filter(row => row.parseFailure).length,
    parserAccepted: callRows.filter(row => row.parserAccepted).length,
    rawVerdicts: Object.fromEntries(["Works", "Almost", "Rethink", "Ask"].map(verdict => [
      verdict, callRows.filter(row => row.rawVerdict === verdict).length,
    ])),
    parsedVerdicts: verdicts,
    inputTokens: callRows.reduce((sum, row) => sum + (row.inputTokens ?? 0), 0),
    outputTokens: callRows.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0),
    p50LatencyMs: percentile(latencies, 0.5), p95LatencyMs: percentile(latencies, 0.95),
    estimatedCostUsd: actualCostUsd, chargedOrReservedUsd: budgetChargedUsd,
    capUsd: COST_CAP_USD, capStopReason: stopReason ?? "Completed all planned calls.",
  };
  appendJsonl({ type: "summary", ...summary, endedAt: new Date().toISOString() });
  writeFileSync(REPORT, [
    "# R-33: v2a-draft2 evaluation",
    "",
    `- Candidate prompt SHA-256: \`${promptHash}\` (verified against the required digest).`,
    `- Requested model: \`${model}\`; served: ${summary.servedModels.map(value => `\`${value}\``).join(", ") || "none"}.`,
    "- Settings: temperature 0, minimal thinking, 1,024 max output tokens, JSON response schema, 5-second serial spacing, 6-second request timeout.",
    "- The evaluation schema and parser are the R-27 evaluation-only versions; the production prompt, response schema, flag, and server were not changed.",
    "- Input source: the revised R-27 30-look file. R01–R05 were corrected in-memory from null role/set to role `guest` and assigned set `none`; the source file was not edited.",
    "- Co-ord cases use the complete R-27 P03 selected look (blouse, midi-skirt, sandals, bag). K01 uses casual with a confirmed two-member top/bottom group; K02 uses interview with conservative dress code and the same confirmed group; K03 uses casual with no group.",
    `- Calls: ${summary.completedCalls}/${summary.plannedCalls}; retries: 0; request failures: ${summary.requestFailures}; parser rejections: ${summary.parseFailures}.`,
    `- Raw verdict counts: ${JSON.stringify(summary.rawVerdicts)}. Parsed verdict counts: ${JSON.stringify(Object.fromEntries(verdicts.map(entry => [entry.verdict, entry.count])))}.`,
    `- Tokens: ${summary.inputTokens} input, ${summary.outputTokens} output (reported usage only).`,
    `- Latency: P50 ${summary.p50LatencyMs ?? "—"} ms; P95 ${summary.p95LatencyMs ?? "—"} ms.`,
    `- Estimated provider cost: US$${summary.estimatedCostUsd.toFixed(6)} (US$${INPUT_USD_PER_MILLION}/M input and US$${OUTPUT_USD_PER_MILLION}/M output, using the R-27 served-model price basis); cap US$${COST_CAP_USD.toFixed(2)}.`,
    `- Stop status: ${summary.capStopReason}`,
    "",
    "## Raw model verdicts and parser acceptance",
    "",
    "| Look | Run | Raw verdict | Parser accepted | Parsed verdict | Raw reason | HTTP |",
    "|---|---:|---|---|---|---|---:|",
    ...callRows.map(row =>
      `| ${row.lookId} | ${row.run} | ${row.rawVerdict ?? "—"} | ${row.parserAccepted ? "yes" : "no"} | ${row.parsedVerdict ?? "—"} | ${String(row.rawReason ?? row.rejectionReason ?? "").replace(/\|/g, "\\|")} | ${row.httpStatus ?? "—"} |`),
    "",
    "## Deviations",
    "",
    "- No accuracy comparison was performed.",
    "- No failed generation request was retried.",
  ].join("\n") + "\n", { flag: "wx" });
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  void main().catch(error => {
    console.error(error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[URL]") : "R-33 evaluation failed");
    process.exitCode = 1;
  });
}
