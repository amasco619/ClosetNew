// Evaluation-only Set 4 replay. Production modules build every request body.
import axios from "axios";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  exportJudgeItem, exportJudgeText, judgeGuard, judgeRequestSchema,
  profileJudgeConstraints,
} from "../../../../server/checkLookJudgeInput";
import {
  buildJudgeBody, judgeModel, missingFactsFromGuard, parseJudgeResponse,
  type MissingFact,
} from "../../../../server/checkLookJudge";
import { CHECK_LOOK_PROMPT, CHECK_LOOK_PROMPT_HASH } from "../../../../server/checkLookPrompt";
import { floorJudgeAnswer } from "../../../../server/checkLookFloor";
import { isValidCheckLookSelection } from "../../../../lib/checkLook";
import type { WardrobeItem } from "../../../../constants/types";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/reports/judge-experiment/r34");
const INPUT_RUNS = [
  "set4a-run.jsonl", "set4a-r14-run.jsonl", "set4b-run.jsonl", "set4b-church-run.jsonl",
];
const EXPECTED_INPUT_MANIFEST = "24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486";
const EXPECTED_FROZEN_PROMPT = "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf";
const DRAFT_PROMPT_PATH = "attached_assets/judge-prompt-v2a-draft2_1795439742561.txt";
const EXPECTED_DRAFT_PROMPT = "bd111899e91fda0ca10182b1a1e079de0c8d20203ccec56524f8a90de9d18c7d";
const CALL_CAP = 540;
const COST_CAP_USD = 2;
const INPUT_USD_PER_MILLION = 0.75;
const OUTPUT_USD_PER_MILLION = 3.75;
const MAX_OUTPUT_TOKENS = 1024;
const DELAY_MS = 5000;
const TIMEOUT_MS = 6000;
const MODEL = judgeModel();
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const log = (value: unknown) => appendFileSync(path.join(OUT, "r34-run.jsonl"), `${JSON.stringify(value)}\n`);
const uuid = (key: string) => {
  const digest = hash(key);
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
};

type SourceLook = any;
type Prepared = {
  source: string;
  lookId: string;
  stripped: boolean;
  request: ReturnType<typeof judgeRequestSchema.parse>;
  items: WardrobeItem[];
  constraints: ReturnType<typeof profileJudgeConstraints>;
  guard: ReturnType<typeof judgeGuard>;
  missingFacts: MissingFact[];
  text: string;
  briefJson: Record<string, unknown>;
  itemsBlock: string;
  body: ReturnType<typeof buildJudgeBody>;
  audit: string[];
};

export function sourceInputs(): { file: string; looks: SourceLook[] }[] {
  const files = [...new Set(INPUT_RUNS.map(run => {
    const first = readFileSync(path.join(ROOT, "docs/reports/judge-experiment", run), "utf8")
      .split(/\r?\n/).find(line => line && JSON.parse(line).type === "manifest");
    assert.ok(first, `missing run manifest: ${run}`);
    return JSON.parse(first).input as string;
  }))];
  assert.equal(files.length, 2, "expected one Set 4A and one Set 4B source");
  return files.map(file => {
    const looks = JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
    assert.equal(looks.length, file.includes("looks4a") ? 24 : 30);
    assert.equal(new Set(looks.map((look: SourceLook) => look.look_id)).size, looks.length);
    return { file, looks };
  });
}

function briefValue(brief: any, key: string): unknown {
  if (key === "dress_code") return brief.dressCode ?? null;
  if (key === "announced_colours") return brief.announcedColours ?? null;
  if (key === "time_of_day") return brief.timeOfDay ?? null;
  if (key === "assigned_set") {
    const assigned = brief.context === "funeral" ? brief.assignedGroupId : brief.asoEbiGroupId;
    return assigned === undefined ? null : assigned === "not-sure" ? "unknown" : assigned;
  }
  return brief[key] ?? null;
}

export function prepare(sourceFile: string, look: SourceLook, stripped: boolean, printColoursEnabled: boolean): Prepared {
  const items = look.items.map((sourceItem: any, index: number) => ({
    id: uuid(`${look.look_id}/${index}`),
    category: sourceItem.category,
    subType: sourceItem.subtype,
    colorFamily: sourceItem.colour,
    ...(sourceItem.fabric != null && !stripped ? { fabric: sourceItem.fabric } : {}),
    ...(sourceItem.sleeveLength != null ? { sleeveLength: sourceItem.sleeveLength } : {}),
    ...(sourceItem.fit != null ? { fit: sourceItem.fit } : {}),
    ...(sourceItem.neckline != null ? { neckline: sourceItem.neckline } : {}),
    ...(sourceItem.formality != null ? { formalityLevel: sourceItem.formality } : {}),
    ...(sourceItem.pattern != null ? { pattern: sourceItem.pattern } : {}),
  })) as WardrobeItem[];
  const garmentFacts = Object.fromEntries(
    Object.entries(look.garmentFactsByItemIndex ?? {}).map(([rawIndex, facts]) => {
      const item = items[Number(rawIndex)];
      if (!item) throw new Error(`${look.look_id}: garmentFactsByItemIndex references missing item ${rawIndex}`);
      return [item.id, facts];
    }),
  );
  const request = judgeRequestSchema.parse({
    selection: { ...look.selection, itemIds: items.map(item => item.id) },
    brief: look.brief,
    ...(Object.keys(garmentFacts).length ? { garmentFacts } : {}),
  });
  if (!isValidCheckLookSelection(items, request.selection.itemIds)) {
    throw new Error(`${look.look_id}: production selection validation failed`);
  }
  const constraints = profileJudgeConstraints(look.profile);
  const guard = judgeGuard(request, items, [], constraints, printColoursEnabled);
  const missingFacts = missingFactsFromGuard(guard.missing);
  const text = exportJudgeText(request, items, [], constraints, guard, printColoursEnabled);
  const briefLine = text.split("\n").find(line => line.startsWith("Brief: "));
  assert.ok(briefLine, `${look.look_id}: exported Brief missing`);
  const briefJson = JSON.parse(briefLine.slice("Brief: ".length));
  const itemsBlock = text.slice(text.indexOf("\nItems:\n") + 1);
  assert.ok(itemsBlock.startsWith("Items:\n"), `${look.look_id}: exported Items missing`);
  const itemLines = itemsBlock.slice("Items:\n".length).split("\n").filter(Boolean);
  const expectedLines = request.selection.itemIds.map((id: string) => {
    const item = items.find(value => value.id === id)!;
    return exportJudgeItem(item, request.garmentFacts?.[id], printColoursEnabled);
  });
  const audit: string[] = [];
  if (JSON.stringify([...itemLines].sort()) !== JSON.stringify([...expectedLines].sort())) {
    audit.push("exported item lines differ from production item facts");
  }
  const checkBrief = [
    "context", "venue", "dress_code", "denomination", "role", "announced_colours",
    "time_of_day", "assigned_set", "temperature_c",
  ];
  for (const key of checkBrief) {
    const expected = key === "temperature_c" ? request.selection.temperatureC ?? null : briefValue(request.brief, key);
    if (JSON.stringify(briefJson[key] ?? null) !== JSON.stringify(expected)) {
      audit.push(`brief field ${key} not preserved`);
    }
  }
  const constraintsLine = text.match(/^Coverage and never-wear constraints: (.+)$/m)?.[1];
  if (!constraintsLine || JSON.stringify(JSON.parse(constraintsLine)) !== JSON.stringify(constraints)) {
    audit.push("profile constraints not preserved");
  }
  const guardLine = text.match(/^Deterministic guard facts: (.+)$/m)?.[1];
  if (!guardLine || JSON.stringify(JSON.parse(guardLine)) !== JSON.stringify(guard)) {
    audit.push("guard facts not preserved");
  }
  for (const [rawIndex, rawFacts] of Object.entries(look.garmentFactsByItemIndex ?? {})) {
    const item = items[Number(rawIndex)];
    const line = expectedLines[Number(rawIndex)];
    for (const [fact, value] of Object.entries(rawFacts as Record<string, unknown>)) {
      const phrase = fact === "hemPosition" ? `hem ${value}`
        : fact === "backOrStrapCoverage" ? `back/strap coverage ${value}`
        : fact === "sleeveLining" ? `sleeve lining ${value === "not-sure" ? "unknown" : value}`
        : null;
      const copiedFacts = request.garmentFacts?.[item.id] as Record<string, unknown> | undefined;
      if (!phrase || !line.includes(phrase) || copiedFacts?.[fact] !== value) {
        audit.push(`garment fact ${fact} for item ${rawIndex} not represented`);
      }
    }
  }
  const body = buildJudgeBody(text, true, missingFacts);
  return {
    source: sourceFile, lookId: look.look_id, stripped, request, items, constraints,
    guard, missingFacts, text, briefJson, itemsBlock, body, audit,
  };
}

function percentile(values: number[], p: number): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
}

function rawResponseText(data: any): string {
  return data.candidates?.[0]?.content?.parts
    ?.filter((part: any) => !part.thought).map((part: any) => part.text ?? "").join("") ?? "";
}

function getRawVerdict(raw: string): string | null {
  try {
    const value = JSON.parse(raw);
    return typeof value?.verdict === "string" ? value.verdict : null;
  } catch { return null; }
}

function unsupportedAsk(raw: string, missingFacts: readonly MissingFact[]): boolean {
  const verdict = getRawVerdict(raw);
  if (verdict !== "Ask") return false;
  try { return !missingFacts.includes(JSON.parse(raw).missing_fact); } catch { return true; }
}

function makeCsv(rows: any[], columns: string[]): string {
  return `${columns.join(",")}\n${rows.map(row => columns.map(key => csvCell(
    Array.isArray(row[key]) || (row[key] && typeof row[key] === "object") ? JSON.stringify(row[key]) : row[key],
  )).join(",")).join("\n")}\n`;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  assert.equal(hash(CHECK_LOOK_PROMPT), EXPECTED_FROZEN_PROMPT, "production prompt content hash mismatch");
  assert.equal(CHECK_LOOK_PROMPT_HASH, EXPECTED_FROZEN_PROMPT, "production prompt declaration mismatch");
  const draftPrompt = readFileSync(path.join(ROOT, DRAFT_PROMPT_PATH), "utf8");
  assert.equal(hash(draftPrompt), EXPECTED_DRAFT_PROMPT, "attached draft 2 prompt hash mismatch");

  const baselineManifest = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "scripts/check-r22-payloads.ts"], {
    cwd: ROOT, encoding: "utf8",
  }));
  assert.equal(hash(`${JSON.stringify(baselineManifest, null, 2)}\n`), EXPECTED_INPUT_MANIFEST,
    "stored Set 4 body-input manifest mismatch; stop before generation");

  const prepared: Prepared[] = [];
  for (const { file, looks } of sourceInputs()) {
    for (const look of looks) {
      for (const stripped of [false, true]) {
        const value = prepare(file, look, stripped, false);
        const key = `${file}/${look.look_id}/${stripped ? "stripped" : "full"}`;
        const exactFrozenBody = buildJudgeBody(value.text, true, value.missingFacts);
        const bodyDigest = hash(JSON.stringify(exactFrozenBody));
        if (baselineManifest[key] !== bodyDigest) value.audit.push("frozen request body differs from stored 108-body manifest");
        prepared.push(value);
      }
    }
  }
  assert.equal(prepared.length, 108, "expected 108 source payloads");
  for (const value of prepared) {
    const enabled = prepare(
      value.source,
      JSON.parse(readFileSync(path.join(ROOT, value.source), "utf8"))
        .find((look: SourceLook) => look.look_id === value.lookId),
      value.stripped,
      true,
    );
    value.audit.push(...enabled.audit.filter(entry => !value.audit.includes(entry)));
    // Facts not part of the frozen v1 model contract remain intentionally omitted.
    const sourceLook = JSON.parse(readFileSync(path.join(ROOT, value.source), "utf8"))
      .find((look: SourceLook) => look.look_id === value.lookId);
    if (sourceLook.items.some((item: any) => item.formality != null)) {
      // R-14 explicitly removed formality from judge Items; do not reintroduce it here.
    }
  }

  const preflightRows = prepared.map(value => ({
    source: value.source, look_id: value.lookId, fabric: value.stripped ? "stripped" : "full",
    item_count: value.items.length, guard_missing: value.guard.missing, guard_flags: value.guard.flags,
    prompt_ask_enabled: value.missingFacts.length > 0,
    r22_body_match: !value.audit.includes("frozen request body differs from stored 108-body manifest"),
    fact_audit: value.audit.length ? "FAIL" : "PASS", problems: value.audit,
  }));
  writeFileSync(path.join(OUT, "r34-preflight.csv"), makeCsv(preflightRows,
    ["source", "look_id", "fabric", "item_count", "guard_missing", "guard_flags", "prompt_ask_enabled", "r22_body_match", "fact_audit", "problems"]));
  const preflight = {
    frozenPromptHash: hash(CHECK_LOOK_PROMPT), draftPromptHash: hash(draftPrompt),
    expectedAndComputed108BodyManifestHash: hash(`${JSON.stringify(baselineManifest, null, 2)}\n`),
    sourceInputs: prepared.length, frozenArmBodiesMatchingStoredManifest: preflightRows.filter(row => row.r22_body_match).length,
    factAuditPass: preflightRows.filter(row => row.fact_audit === "PASS").length,
    factAuditFail: preflightRows.filter(row => row.fact_audit === "FAIL").length,
    guardMissingCount: prepared.filter(row => row.guard.missing.length > 0).length,
    guardFlagCount: prepared.filter(row => row.guard.flags.length > 0).length,
    itemsWithSuppliedHem: prepared.filter(row => row.request.garmentFacts &&
      Object.values(row.request.garmentFacts).some((facts: any) => facts.hemPosition !== undefined)).length,
    itemsWithSuppliedBackOrStrap: prepared.filter(row => row.request.garmentFacts &&
      Object.values(row.request.garmentFacts).some((facts: any) => facts.backOrStrapCoverage !== undefined)).length,
    itemsWithSuppliedSleeveLining: prepared.filter(row => row.request.garmentFacts &&
      Object.values(row.request.garmentFacts).some((facts: any) => facts.sleeveLining !== undefined)).length,
    intentionalFixtureFieldOmissions: ["formality (not exported per R-14)", "fabric in the fabric-stripped sensitivity inputs"],
    problems: preflightRows.filter(row => row.fact_audit === "FAIL"),
  };
  writeFileSync(path.join(OUT, "r34-preflight.json"), `${JSON.stringify(preflight, null, 2)}\n`);
  console.log(JSON.stringify(preflight, null, 2));
  if (process.argv.includes("--preflight-only")) return;
  assert.equal(preflight.factAuditFail, 0, "preflight fact loss: stop before generation");
  assert.equal(preflight.frozenArmBodiesMatchingStoredManifest, 108, "frozen stored bodies mismatch: stop");
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is required; no generation sent");

  const csvRows: any[] = [];
  const floorRows: any[] = [];
  const summaries: any[] = [];
  const totalStartedAt = new Date().toISOString();
  let calls = 0;
  let budgetReservedUsd = 0;
  let reportedActualCostUsd = 0;
  let stopReason: string | null = null;
  let lastStart = 0;
  const batches = [
    { arm: "F", run: 1, printColoursEnabled: false, prompt: CHECK_LOOK_PROMPT, values: prepared },
    { arm: "D2", run: 1, printColoursEnabled: true, prompt: draftPrompt, values: null as Prepared[] | null },
    { arm: "D2", run: 2, printColoursEnabled: true, prompt: draftPrompt, values: null as Prepared[] | null },
  ];
  for (const batch of batches.slice(1)) {
    batch.values = prepared.map(value => prepare(
      value.source,
      JSON.parse(readFileSync(path.join(ROOT, value.source), "utf8"))
        .find((look: SourceLook) => look.look_id === value.lookId),
      value.stripped,
      batch.printColoursEnabled,
    ));
  }
  writeFileSync(path.join(OUT, "r34-run.jsonl"), "");
  log({
    type: "manifest", modelRequested: MODEL, frozenPromptHash: hash(CHECK_LOOK_PROMPT),
    draftPromptHash: hash(draftPrompt), inputBodyManifestHash: hash(`${JSON.stringify(baselineManifest, null, 2)}\n`),
    expectedInputBodyManifestHash: EXPECTED_INPUT_MANIFEST, inputPayloads: prepared.length,
    callPlan: "F x 108 once; D2 x 108 twice; failed calls may be repeated once",
    callCap: CALL_CAP, costCapUsd: COST_CAP_USD, timeoutMs: TIMEOUT_MS, spacingMs: DELAY_MS,
    inputUsdPerMillion: INPUT_USD_PER_MILLION, outputUsdPerMillion: OUTPUT_USD_PER_MILLION,
    priceBasis: "Gemini 3.6 Flash Standard rates recorded in the R-35 report; estimate, not an invoice",
    settings: batches[0].values![0].body.generationConfig, startedAt: totalStartedAt,
  });

  for (const batch of batches) {
    const batchCalls: any[] = [];
    const batchRows: any[] = [];
    for (const value of batch.values!) {
      if (stopReason) break;
      let allowAsk = value.missingFacts.length > 0;
      const attempts: any[] = [];
      let accepted: any = null;
      let finalRaw = "";
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (calls >= CALL_CAP) { stopReason = "540-call hard cap"; break; }
        const body = buildJudgeBody(value.text + (allowAsk ? "" :
          "\nJudge the stated facts with your best non-Ask verdict; missing_fact must be null."),
        allowAsk, value.missingFacts);
        body.systemInstruction.parts[0].text = batch.prompt;
        const baseUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}`;
        const counter = await axios.post(`${baseUrl}:countTokens`, { contents: [
          { role: "user", parts: body.systemInstruction.parts }, ...body.contents,
        ] }, { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY! },
          timeout: 30_000, validateStatus: () => true });
        if (counter.status !== 200 || !Number.isInteger(counter.data.totalTokens)) {
          stopReason = `countTokens unavailable (HTTP ${counter.status})`;
          log({ type: "stopped", stopReason, arm: batch.arm, run: batch.run, lookId: value.lookId });
          break;
        }
        const inputTokens = counter.data.totalTokens as number;
        const reservationUsd = (inputTokens * INPUT_USD_PER_MILLION +
          MAX_OUTPUT_TOKENS * OUTPUT_USD_PER_MILLION) / 1_000_000;
        if (budgetReservedUsd + reservationUsd > COST_CAP_USD) {
          stopReason = "US$2.00 maximum-output reservation would be exceeded";
          log({ type: "stopped", stopReason, arm: batch.arm, run: batch.run, lookId: value.lookId,
            inputTokens, reservationUsd, reservedUsd: budgetReservedUsd });
          break;
        }
        budgetReservedUsd += reservationUsd;
        await sleep(Math.max(0, DELAY_MS - (Date.now() - lastStart)));
        const started = Date.now();
        lastStart = started;
        calls++;
        let response: any;
        try {
          response = await axios.post(`${baseUrl}:generateContent`, body, {
            headers: { "x-goog-api-key": process.env.GEMINI_API_KEY! },
            timeout: TIMEOUT_MS, validateStatus: () => true,
          });
        } catch {
          response = { status: null, data: {}, timeoutOrTransportFailure: true };
        }
        const latencyMs = Date.now() - started;
        const data = response.data ?? {};
        const candidate = data.candidates?.[0];
        finalRaw = rawResponseText(data);
        const usage = data.usageMetadata;
        const outputTokens = Number(usage?.candidatesTokenCount ?? 0) + Number(usage?.thoughtsTokenCount ?? 0);
        const actualCostUsd = Number.isInteger(usage?.promptTokenCount)
          ? (usage.promptTokenCount * INPUT_USD_PER_MILLION + outputTokens * OUTPUT_USD_PER_MILLION) / 1_000_000
          : reservationUsd;
        reportedActualCostUsd += actualCostUsd;
        budgetReservedUsd = Math.max(0, budgetReservedUsd - reservationUsd + actualCostUsd);
        if (budgetReservedUsd > COST_CAP_USD + 1e-12) {
          stopReason = "reported usage exceeded the reserved US$2.00 cap";
        }
        const answer = response.status === 200 && candidate?.finishReason === "STOP" &&
          typeof data.modelVersion === "string" && /^[A-Za-z0-9.-]{1,100}$/.test(data.modelVersion)
          ? parseJudgeResponse(finalRaw, allowAsk, value.missingFacts.includes("sleeve_length"), value.missingFacts)
          : null;
        const rejectedAsk = unsupportedAsk(finalRaw, value.missingFacts);
        const call = {
          type: "call", arm: batch.arm, run: batch.run, source: value.source, look_id: value.lookId,
          strippedFabric: value.stripped, attempt, allowAsk, requestedModel: MODEL,
          servedModel: data.modelVersion ?? null, httpStatus: response.status,
          timeoutOrTransportFailure: !!response.timeoutOrTransportFailure,
          finishReason: candidate?.finishReason ?? null, latencyMs,
          rawResponse: finalRaw || null, rawVerdict: getRawVerdict(finalRaw), acceptedAnswer: answer,
          parseAccepted: !!answer, parseFailure: response.status === 200 && !answer,
          unsupportedAsk: rejectedAsk, guard: value.guard, briefJson: value.briefJson,
          itemsBlock: value.itemsBlock, exportedText: value.text, body,
          promptHash: hash(batch.prompt), bodyHash: hash(JSON.stringify(body)),
          promptTokensReported: usage?.promptTokenCount ?? null, candidateTokens: usage?.candidatesTokenCount ?? null,
          thinkingTokens: usage?.thoughtsTokenCount ?? null, totalTokens: usage?.totalTokenCount ?? null,
          costUsd: actualCostUsd, reservationUsd, cumulativeReservedUsd: budgetReservedUsd,
        };
        attempts.push(call); batchCalls.push(call); log(call);
        if (response.status === 200 && answer) {
          accepted = answer;
          break;
        }
        if (attempt === 1 && rejectedAsk) allowAsk = false;
        if (stopReason) break;
      }
      const finalCall = attempts.at(-1);
      const row: any = {
        source: value.source, look_id: value.lookId, arm: batch.arm, run: batch.run,
        stripped_fabric: value.stripped, request_attempts: attempts.length,
        http_status: finalCall?.httpStatus ?? null, request_failure: finalCall ? finalCall.httpStatus !== 200 : null,
        parse_accepted: !!accepted, raw_verdict: getRawVerdict(finalCall?.rawResponse ?? ""),
        model_verdict: accepted?.verdict ?? null, reason: accepted?.reason ?? null,
        missing_fact: accepted?.missing_fact ?? null, requested_model: MODEL,
        served_model: finalCall?.servedModel ?? null, latency_ms: finalCall?.latencyMs ?? null,
        retry_used: attempts.length > 1, guard_pass: value.guard.pass,
        guard_failures: value.guard.failures, guard_missing: value.guard.missing, guard_flags: value.guard.flags,
      };
      if (accepted && finalCall?.servedModel) {
        const floored = floorJudgeAnswer({
          result: accepted, modelVersion: finalCall.servedModel, promptHash: hash(batch.prompt),
        }, { request: value.request, items: value.items, guard: value.guard, constraints: value.constraints });
        row.floored_verdict = floored.answer.result.verdict;
        row.floor_rules = floored.firedRules;
        row.floor_changed = floored.answer.result.verdict !== accepted.verdict;
        if (row.floor_changed) floorRows.push({
          source: value.source, look_id: value.lookId, arm: batch.arm, run: batch.run,
          stripped_fabric: value.stripped, model_verdict: accepted.verdict,
          floored_verdict: floored.answer.result.verdict, floor_rules: floored.firedRules,
          model_reason: accepted.reason, floor_reason: floored.answer.result.reason,
        });
      } else {
        row.floored_verdict = null; row.floor_rules = []; row.floor_changed = false;
      }
      row.attempts_detail = attempts.map(call => ({
        attempt: call.attempt, httpStatus: call.httpStatus, rawVerdict: call.rawVerdict,
        parseAccepted: call.parseAccepted, latencyMs: call.latencyMs, servedModel: call.servedModel,
      }));
      batchRows.push(row); csvRows.push(row); log({ type: "result", ...row });
      if (stopReason) break;
    }
    const validCalls = batchCalls.filter(call => typeof call.latencyMs === "number");
    const summary = {
      type: "arm_summary", arm: batch.arm, run: batch.run,
      plannedRows: 108, resultRows: batchRows.length, calls: batchCalls.length,
      parseFailures: batchCalls.filter(call => call.parseFailure).length,
      requestFailures: batchCalls.filter(call => call.httpStatus !== 200).length,
      retries: batchRows.filter(row => row.retry_used).length,
      rawVerdicts: Object.fromEntries(["Works", "Almost", "Rethink", "Ask"].map(verdict =>
        [verdict, batchRows.filter(row => row.raw_verdict === verdict).length])),
      acceptedVerdicts: Object.fromEntries(["Works", "Almost", "Rethink", "Ask"].map(verdict =>
        [verdict, batchRows.filter(row => row.model_verdict === verdict).length])),
      floorChangedRows: batchRows.filter(row => row.floor_changed).length,
      promptTokens: batchCalls.reduce((sum, call) => sum + (call.promptTokensReported ?? 0), 0),
      candidateTokens: batchCalls.reduce((sum, call) => sum + (call.candidateTokens ?? 0), 0),
      thinkingTokens: batchCalls.reduce((sum, call) => sum + (call.thinkingTokens ?? 0), 0),
      reportedTokens: batchCalls.reduce((sum, call) => sum + (call.totalTokens ?? 0), 0),
      estimatedCostUsd: batchCalls.reduce((sum, call) => sum + call.costUsd, 0),
      p50LatencyMs: percentile(validCalls.map(call => call.latencyMs), 0.5),
      p95LatencyMs: percentile(validCalls.map(call => call.latencyMs), 0.95),
      servedModels: [...new Set(batchCalls.map(call => call.servedModel).filter(Boolean))],
    };
    summaries.push(summary); log(summary);
    if (stopReason) break;
  }
  const compareRows: any[] = [];
  const byKey = new Map(csvRows.map(row => [`${row.source}/${row.look_id}/${row.stripped_fabric}/${row.arm}/${row.run}`, row]));
  for (const value of prepared) {
    const key = `${value.source}/${value.lookId}/${value.stripped}`;
    const f = byKey.get(`${key}/F/1`);
    const d1 = byKey.get(`${key}/D2/1`);
    const d2 = byKey.get(`${key}/D2/2`);
    if (d1 && f && d1.model_verdict !== f.model_verdict) compareRows.push({
      source: value.source, look_id: value.lookId, stripped_fabric: value.stripped,
      comparison: "D2 run 1 vs F", frozen: f.model_verdict, draft2: d1.model_verdict,
    });
    if (d2 && f && d2.model_verdict !== f.model_verdict) compareRows.push({
      source: value.source, look_id: value.lookId, stripped_fabric: value.stripped,
      comparison: "D2 run 2 vs F", frozen: f.model_verdict, draft2: d2.model_verdict,
    });
    if (d1 && d2 && d1.model_verdict !== d2.model_verdict) compareRows.push({
      source: value.source, look_id: value.lookId, stripped_fabric: value.stripped,
      comparison: "D2 run 1 vs run 2", run1: d1.model_verdict, run2: d2.model_verdict,
    });
  }
  const columns = [
    "source", "look_id", "arm", "run", "stripped_fabric", "request_attempts", "http_status",
    "request_failure", "parse_accepted", "raw_verdict", "model_verdict", "reason", "missing_fact",
    "requested_model", "served_model", "latency_ms", "retry_used", "guard_pass",
    "guard_failures", "guard_missing", "guard_flags", "floored_verdict", "floor_rules", "floor_changed",
  ];
  writeFileSync(path.join(OUT, "r34.csv"), makeCsv(csvRows, columns));
  writeFileSync(path.join(OUT, "r34-floor-changes.csv"), makeCsv(floorRows,
    ["source", "look_id", "arm", "run", "stripped_fabric", "model_verdict", "floored_verdict",
      "floor_rules", "model_reason", "floor_reason"]));
  writeFileSync(path.join(OUT, "r34-comparisons.csv"), makeCsv(compareRows,
    ["source", "look_id", "stripped_fabric", "comparison", "frozen", "draft2", "run1", "run2"]));
  const final = {
    type: "final_summary", startedAt: totalStartedAt, endedAt: new Date().toISOString(),
    requestedModel: MODEL, servedModels: [...new Set(batchRowsModel(csvRows))],
    generationCalls: calls, callCap: CALL_CAP, costCapUsd: COST_CAP_USD,
    conservativeBudgetReservedUsd: budgetReservedUsd, estimatedReportedCostUsd: reportedActualCostUsd,
    stopReason, summaries, floorChangedRows: floorRows.length, comparisons: compareRows.length,
  };
  log(final);
  console.log(JSON.stringify(final, null, 2));
}

function batchRowsModel(rows: any[]): string[] {
  return rows.map(row => row.served_model).filter((value): value is string => typeof value === "string");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    // Avoid echoing provider URLs or request headers in evaluation logs.
    console.error(error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[provider URL]") : "R-34 failed");
    process.exitCode = 1;
  });
}
