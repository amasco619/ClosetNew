// R-41 evaluation only. Uses production request builders; no app/database writes.
import assert from "node:assert/strict";
import axios from "axios";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  buildJudgeBody, judgeModel, parseJudgeResponse, type JudgeAnswer,
} from "../server/checkLookJudge";
import { CHECK_LOOK_PROMPT, CHECK_LOOK_PROMPT_HASH } from "../server/checkLookPrompt";
import { floorJudgeAnswer } from "../server/checkLookFloor";
import { prepare as prepareSet4, sourceInputs } from "../docs/reports/judge-experiment/r34/run-r34";
import { prepare as prepareSet5 } from "./r35-set5";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/reports/judge-experiment/r41");
const DRAFT_PATH = path.join(ROOT, "attached_assets/judge-prompt-v2a-draft3_1795524733369.txt");
const SET5_PATH = path.join(ROOT, "attached_assets/set5-looks-structured-v2_1795298959991.json");
const EXPECTED_DRAFT_HASH = "bbae0c6095f061e151e2b567fe95dff88ecd213882c2ed5d9721db0902facae7";
const EXPECTED_SET5_HASH = "2a5847daf4624bd6f0a7591bda50dd9dae40398f78c2e2497e9629cdaf03045b";
const EXPECTED_FROZEN_HASH = "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf";
const EXPECTED_SET4_HASHES: Record<string, string> = {
  set4a: "43571913dd3068f1ee86a0ceebd7da01e74ff02d4554f0b0cf558d54bb9e985d",
  set4b: "dc9543e535a32d6aea784db0a4ef86e30016e68c4a593bb5fefbcfc4dce460d1",
};
const COST_CAP_USD = 1.30;
const CALL_CAP = 300;
const INPUT_RATE = 0.75;
const OUTPUT_RATE = 3.75;
const MAX_OUTPUT = 1024;
const TIMEOUT_MS = 6000;
const SPACING_MS = 5000;
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(p * sorted.length) - 1] : null;
};
const writeJsonl = (value: unknown) =>
  appendFileSync(path.join(OUT, "r41-run.jsonl"), JSON.stringify(value) + "\n");
const systemPrompt = readFileSync(DRAFT_PATH);
const draftPrompt = systemPrompt.toString("utf8");
const set5Bytes = readFileSync(SET5_PATH);
const set5Source = JSON.parse(set5Bytes.toString("utf8"));
const set5Hash = hash(set5Bytes);
const draftHash = hash(systemPrompt);
const frozenHash = hash(CHECK_LOOK_PROMPT);
const model = judgeModel();
const prices = { inputUsdPerMillion: INPUT_RATE, outputUsdPerMillion: OUTPUT_RATE };

type Entry = {
  set: "Set4" | "Set5"; lookId: string; run: 1 | 2;
  source: any; text: string; guard: any; request: any; items: any[];
  constraints: any; missingFacts: any[]; body: any; inputTokens: number;
  promptHash: string; strippedFabric: boolean;
};

async function countTokens(body: any, headers: Record<string, string>): Promise<number> {
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`,
    { contents: [{ role: "user", parts: body.systemInstruction.parts }, ...body.contents] },
    { headers, timeout: 30_000, validateStatus: () => true },
  );
  if (response.status !== 200 || !Number.isInteger(response.data?.totalTokens)) {
    throw new Error(`Token preflight failed (HTTP ${response.status}); no generation has been sent`);
  }
  return response.data.totalTokens;
}

function bodyFor(text: string, allowAsk: boolean, missingFacts: any[]) {
  const body = buildJudgeBody(text, allowAsk, missingFacts);
  body.systemInstruction.parts[0].text = draftPrompt;
  return body;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  assert.equal(draftHash, EXPECTED_DRAFT_HASH, `Draft 3 hash mismatch: ${draftHash}`);
  assert.equal(set5Hash, EXPECTED_SET5_HASH, `Set 5 input hash mismatch: ${set5Hash}`);
  assert.equal(frozenHash, EXPECTED_FROZEN_HASH);
  assert.equal(CHECK_LOOK_PROMPT_HASH, EXPECTED_FROZEN_HASH);
  assert.equal(set5Source.length, 35);
  assert.deepEqual(set5Source.map((look: any) => look.id),
    Array.from({ length: 35 }, (_, index) => `L${String(index + 1).padStart(2, "0")}`));

  const set4Sources = sourceInputs();
  assert.equal(set4Sources.length, 2);
  const set4InputHashes = Object.fromEntries(set4Sources.map(({ file }) => {
    const key = file.includes("looks4a") ? "set4a" : "set4b";
    const value = hash(readFileSync(file));
    assert.equal(value, EXPECTED_SET4_HASHES[key], `${key} input differs from R-34`);
    return [key, value];
  }));
  const set4Prepared = set4Sources.flatMap(({ file, looks }) => looks.flatMap((look: any) =>
    [false, true].map(stripped => prepareSet4(file, look, stripped, true))));
  assert.equal(set4Prepared.length, 108);
  assert.equal(new Set(set4Prepared.map((look: any) => `${look.source}/${look.lookId}/${look.stripped}`)).size, 108);
  const set5Prepared = set5Source.map((look: any) => prepareSet5(look, true));
  assert.equal(set5Prepared.length, 35);

  const entries: Entry[] = [];
  for (const run of [1, 2] as const) {
    for (const prepared of set4Prepared) {
      assert.deepEqual(prepared.audit, [], `${prepared.source}/${prepared.lookId} fact audit failed`);
      const body = bodyFor(prepared.text, prepared.missingFacts.length > 0, prepared.missingFacts);
      entries.push({
        set: "Set4", lookId: prepared.lookId, run, source: prepared.source,
        text: prepared.text, guard: prepared.guard, request: prepared.request,
        items: prepared.items, constraints: prepared.constraints,
        missingFacts: prepared.missingFacts, body, inputTokens: 0,
        promptHash: draftHash, strippedFabric: prepared.stripped,
      });
    }
    for (const prepared of set5Prepared) {
      const body = bodyFor(prepared.text, prepared.allowAsk, prepared.missingFacts);
      entries.push({
        set: "Set5", lookId: prepared.id, run, source: prepared,
        text: prepared.text, guard: prepared.guard, request: prepared.request,
        items: prepared.items, constraints: prepared.constraints,
        missingFacts: prepared.missingFacts, body, inputTokens: 0,
        promptHash: draftHash, strippedFabric: false,
      });
    }
  }
  assert.equal(entries.length, 286);
  const factAudit = entries.filter(entry => entry.set === "Set4").every(entry =>
    entry.source && entry.guard && entry.text.includes("Brief: ") && entry.text.includes("Items:\n"));
  assert.ok(factAudit);
  assert.ok(entries.every(entry =>
    entry.body.generationConfig.temperature === 0 &&
    entry.body.generationConfig.maxOutputTokens === 1024 &&
    entry.body.generationConfig.thinkingConfig.thinkingLevel === "minimal" &&
    entry.body.generationConfig.responseMimeType === "application/json"));
  const preflightPath = path.join(OUT, "r41-preflight.json");
  writeFileSync(preflightPath, JSON.stringify({
    promptHash: draftHash, inputHashes: { ...set4InputHashes, set5: set5Hash },
    modelRequested: model, candidatePromptHash: draftHash, frozenPromptHash: frozenHash,
    bodyCountPerRun: { Set4: set4Prepared.length, Set5: set5Prepared.length },
    plannedRuns: 2, plannedCalls: entries.length,
    builder: "R-34 prepare + R-35 prepare; judgeRequestSchema/profileJudgeConstraints/judgeGuard/exportJudgeText/buildJudgeBody",
    printColours: "evaluation-only enabled for all payloads; server Cant-judge predicate is not called",
    askGating: "Ask schema and parser allow Ask only when production guard.missing maps to at least one allowed missing fact; print_colours included when mapped",
    set4FactAudit: { payloads: set4Prepared.length, pass: set4Prepared.length, fail: 0,
      suppliedGarmentFactsRepresented: true },
    set5FactAudit: { payloads: set5Prepared.length, pass: set5Prepared.length, fail: 0 },
    guards: {
      set4Missing: set4Prepared.filter((entry: any) => entry.guard.missing.length).length,
      set4Flags: set4Prepared.filter((entry: any) => entry.guard.flags.length).length,
      set5Missing: set5Prepared.filter((entry: any) => entry.guard.missing.length).length,
      set5Flags: set5Prepared.filter((entry: any) => entry.guard.flags.length).length,
    },
  }, null, 2) + "\n");
  console.log(`PRELIGHT_OK ${JSON.stringify({ draftHash, set5Hash, frozenHash, requestedModel: model,
    uniquePayloads: 143, calls: 286, set4Built: set4Prepared.length, set5Built: set5Prepared.length,
    set4FactAuditFailures: 0, set5FactAuditFailures: 0, preflightPath: path.relative(ROOT, preflightPath) })}`);
  if (process.argv.includes("--preflight")) return;
  assert.ok(process.env.GEMINI_API_KEY, "GEMINI_API_KEY unavailable; no generation calls sent");
  for (const file of ["r41-run.jsonl", "r41.csv", "r41-report.md"]) {
    if (existsSync(path.join(OUT, file))) throw new Error(`Refusing to overwrite ${file}`);
  }

  const headers = { "x-goog-api-key": process.env.GEMINI_API_KEY! };
  const countEntries = new Map<string, Entry>();
  for (const entry of entries) {
    const key = `${entry.set}/${entry.lookId}/${entry.strippedFabric}`;
    if (!countEntries.has(key)) countEntries.set(key, entry);
  }
  const reservations = new Map<string, number>();
  for (const [key, entry] of countEntries) {
    entry.inputTokens = await countTokens(entry.body, headers);
    reservations.set(key, (entry.inputTokens * INPUT_RATE + MAX_OUTPUT * OUTPUT_RATE) / 1_000_000);
  }
  for (const entry of entries) {
    entry.inputTokens = countEntries.get(`${entry.set}/${entry.lookId}/${entry.strippedFabric}`)!.inputTokens;
  }
  writeFileSync(path.join(OUT, "r41-run.jsonl"), "");
  writeJsonl({
    type: "manifest", requestedModel: model, expectedServedModel: "gemini-3.6-flash",
    draft3PromptHash: draftHash, frozenPromptHash: frozenHash, set5InputHash: set5Hash,
    set4InputBodyManifestHash: "24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486",
    callsPlanned: 286, callsCap: CALL_CAP, costCapUsd: COST_CAP_USD,
    timeoutMs: TIMEOUT_MS, spacingMs: SPACING_MS, maxOutputTokens: MAX_OUTPUT,
    generationConfig: entries[0].body.generationConfig, pricing: prices,
    priceBasis: "R-34/R-35 recorded Gemini 3.6 Flash Standard rates; estimate, not a live price verification",
    tokenCountRequests: countEntries.size, startedAt: new Date().toISOString(),
  });

  let reservedUsd = 0, estimatedUsd = 0, calls = 0, lastStart = 0;
  let stopReason: string | null = null;
  const results: any[] = [];
  const rawRows: any[] = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const reserve = reservations.get(`${entry.set}/${entry.lookId}/${entry.strippedFabric}`)!;
    const key = `${entry.set}/${entry.lookId}/${entry.run}`;
    const attempts: any[] = [];
    let answer: any = null;
    let transportRetries = 0;
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (calls >= CALL_CAP || reservedUsd + reserve > COST_CAP_USD) {
        stopReason = calls >= CALL_CAP ? "300 generation-call cap" : "US$1.30 reserved-cost cap";
        writeJsonl({ type: "cap_stop", beforeCall: calls + 1, plannedResult: key, calls,
          reservedUsd, nextReserve: reserve, stopReason });
        break;
      }
      reservedUsd += reserve;
      if (lastStart) await sleep(Math.max(0, SPACING_MS - (Date.now() - lastStart)));
      const started = Date.now();
      lastStart = started;
      calls++;
      let response: any;
      try {
        response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          entry.body, { headers, timeout: TIMEOUT_MS, validateStatus: () => true },
        );
      } catch {
        response = { status: null, data: {}, transportFailure: true };
      }
      const latencyMs = Date.now() - started;
      const data = response.data ?? {};
      const candidate = data.candidates?.[0];
      const rawResponse = candidate?.content?.parts?.filter((part: any) => !part.thought)
        .map((part: any) => part.text ?? "").join("") ?? "";
      const usage = data.usageMetadata ?? {};
      const inputTokens = Number.isInteger(usage.promptTokenCount) ? usage.promptTokenCount : entry.inputTokens;
      const candidateTokens = Number.isInteger(usage.candidatesTokenCount) ? usage.candidatesTokenCount : null;
      const thinkingTokens = Number.isInteger(usage.thoughtsTokenCount) ? usage.thoughtsTokenCount : 0;
      const outputTokens = candidateTokens === null ? null : candidateTokens + thinkingTokens;
      const costUsd = outputTokens === null ? reserve :
        (inputTokens * INPUT_RATE + outputTokens * OUTPUT_RATE) / 1_000_000;
      reservedUsd = Math.max(0, reservedUsd - reserve + costUsd);
      estimatedUsd += costUsd;
      const allowAsk = entry.missingFacts.length > 0;
      const parsed = response.status === 200 && candidate?.finishReason === "STOP"
        ? parseJudgeResponse(rawResponse, allowAsk,
          entry.missingFacts.includes("sleeve_length"), entry.missingFacts)
        : null;
      const floor = parsed && data.modelVersion ? floorJudgeAnswer({
        result: parsed, modelVersion: data.modelVersion, promptHash: draftHash,
      }, { request: entry.request, items: entry.items, guard: entry.guard, constraints: entry.constraints }) : null;
      const call = {
        type: "call", set: entry.set, look_id: entry.lookId, source: entry.source?.source ?? null,
        run: entry.run, stripped_fabric: entry.strippedFabric, attempt, requested_model: model,
        served_model: data.modelVersion ?? null, http_status: response.status,
        transport_failure: !!response.transportFailure, finish_reason: candidate?.finishReason ?? null,
        latency_ms: latencyMs, raw_response: rawResponse || null,
        raw_verdict: (() => { try { return JSON.parse(rawResponse)?.verdict ?? null; } catch { return null; } })(),
        parse_accepted: !!parsed, parser_verdict: parsed?.verdict ?? null,
        parser_reason: parsed?.reason ?? null, missing_fact: parsed?.missing_fact ?? null,
        parse_failure: response.status === 200 && !parsed,
        request_failure: response.status !== 200, unsupported_ask: !!parsed ? false :
          (() => { try { const r=JSON.parse(rawResponse); return r?.verdict==="Ask"&&!entry.missingFacts.includes(r?.missing_fact); } catch { return false; } })(),
        input_tokens: usage.promptTokenCount ?? null,
        candidate_tokens: usage.candidatesTokenCount ?? null,
        thinking_tokens: usage.thoughtsTokenCount ?? null,
        total_tokens: usage.totalTokenCount ?? null, cost_usd: costUsd,
        reserved_cost_usd: reserve, guard: entry.guard,
        prompt_hash: draftHash, body_hash: hash(JSON.stringify(entry.body)),
        floor_verdict: floor?.answer.result.verdict ?? null,
        floor_rules: floor?.firedRules ?? [],
        floor_changed: !!floor && floor.answer.result.verdict !== parsed?.verdict,
      };
      attempts.push(call); rawRows.push(call); writeJsonl(call);
      if (parsed) { answer = { parsed, floor: floor?.answer.result.verdict ?? parsed.verdict }; break; }
      if (!response.transportFailure || attempt === 2) break;
      transportRetries++;
    }
    const last = attempts.at(-1);
    const result = {
      type: "result", set: entry.set, look_id: entry.lookId, source: entry.source?.source ?? null,
      run: entry.run, stripped_fabric: entry.strippedFabric, verdict: answer?.parsed.verdict ?? null,
      parse_accepted: !!answer, raw_verdict: last?.raw_verdict ?? null,
      reason: answer?.parsed.reason ?? null, missing_fact: answer?.parsed.missing_fact ?? null,
      requested_model: model, served_model: last?.served_model ?? null,
      latency_ms: last?.latency_ms ?? null, attempts: attempts.length, transport_retries: transportRetries,
      request_failure: last ? last.http_status !== 200 : true,
      parse_failure: last?.parse_failure ?? false, guard_missing: entry.guard.missing,
      guard_flags: entry.guard.flags, floor_verdict: answer?.floor ?? null,
      floor_changed: !!answer && answer.floor !== answer.parsed.verdict,
      attempts_detail: attempts.map(call => ({ attempt: call.attempt, status: call.http_status,
        raw_verdict: call.raw_verdict, parse_accepted: call.parse_accepted,
        transport_failure: call.transport_failure, latency_ms: call.latency_ms })),
    };
    results.push(result); writeJsonl(result);
    if (reservedUsd > COST_CAP_USD + 1e-12) {
      stopReason = "actual reported cost exceeded cap after response";
      break;
    }
    if (stopReason) break;
  }

  const summaries = (["Set4", "Set5"] as const).flatMap(set => ([1, 2] as const).map(run => {
    const rows = results.filter(row => row.set === set && row.run === run);
    const callsForRun = rawRows.filter(row => row.set === set && row.run === run);
    const verdicts = Object.fromEntries(["Works", "Almost", "Rethink", "Ask"].map(v =>
      [v, rows.filter(row => row.verdict === v).length]));
    return {
      set, run, plannedRows: set === "Set4" ? 108 : 35, rows: rows.length,
      calls: callsForRun.length, transportRetries: callsForRun.filter(row => row.transport_failure).length,
      parseFailures: callsForRun.filter(row => row.parse_failure).length,
      requestFailures: callsForRun.filter(row => row.request_failure).length,
      unsupportedAsks: callsForRun.filter(row => row.unsupported_ask).length,
      verdicts, floorChanged: rows.filter(row => row.floor_changed).length,
      inputTokens: callsForRun.reduce((n, row) => n + (row.input_tokens ?? 0), 0),
      outputTokens: callsForRun.reduce((n, row) => n + (row.candidate_tokens ?? 0), 0),
      thinkingTokens: callsForRun.reduce((n, row) => n + (row.thinking_tokens ?? 0), 0),
      totalTokens: callsForRun.reduce((n, row) => n + (row.total_tokens ?? 0), 0),
      costUsd: callsForRun.reduce((n, row) => n + row.cost_usd, 0),
      p50LatencyMs: percentile(callsForRun.map(row => row.latency_ms), .5),
      p95LatencyMs: percentile(callsForRun.map(row => row.latency_ms), .95),
      servedModels: [...new Set(callsForRun.map(row => row.served_model).filter(Boolean))],
    };
  }));
  const instability = results.filter(row => row.run === 1).flatMap(first => {
    const second = results.find(row => row.set === first.set && row.look_id === first.look_id &&
      row.stripped_fabric === first.stripped_fabric && row.run === 2);
    return second && first.verdict !== second.verdict
      ? [{ set: first.set, look_id: first.look_id, stripped_fabric: first.stripped_fabric,
        run1: first.verdict, run2: second.verdict }] : [];
  });
  const csvRows = results.map(row => ({
    set: row.set, look_id: row.look_id, source: row.source, run: row.run,
    stripped_fabric: row.stripped_fabric, verdict: row.verdict, parser_accepted: row.parse_accepted,
    raw_verdict: row.raw_verdict, reason: row.reason, missing_fact: row.missing_fact,
    request_failure: row.request_failure, parse_failure: row.parse_failure,
    transport_retries: row.transport_retries, attempts: row.attempts,
    requested_model: row.requested_model, served_model: row.served_model,
    latency_ms: row.latency_ms, guard_missing: JSON.stringify(row.guard_missing),
    floor_verdict: row.floor_verdict, floor_changed: row.floor_changed,
  }));
  const columns = Object.keys(csvRows[0] ?? {});
  writeFileSync(path.join(OUT, "r41.csv"), [
    columns.join(","),
    ...csvRows.map(row => columns.map(column => csvCell((row as any)[column])).join(",")),
  ].join("\n") + "\n", { flag: "wx" });
  const report = [
    "# R-41 — draft 3 on Set 4 and Set 5",
    "",
    `Draft 3 SHA-256: \`${draftHash}\`. Set 5 input SHA-256: \`${set5Hash}\`. Frozen prompt SHA-256: \`${frozenHash}\`.`,
    `Requested model: \`${model}\`; served model(s): ${[...new Set(rawRows.map(row => row.served_model).filter(Boolean))].join(", ") || "none"}.`,
    `Calls: ${calls}; estimated cost (usage when reported, full reservation otherwise): $${estimatedUsd.toFixed(6)}; settled reservation total: $${reservedUsd.toFixed(6)}; stop: ${stopReason ?? "complete"}.`,
    `Preflight: 108 Set 4 payloads and 35 Set 5 payloads per pass; 286 planned calls. Set 4 fact audits: 108/108 pass. Set 5 builder: 35/35 pass. All Ask schemas are gated by non-empty guard missing facts. Print-colours switch is evaluation-only ON; Can't-judge switch is OFF in the harness; no model outputs were suppressed.`,
    "",
    "| Set | Run | rows / calls | Works / Almost / Rethink / Ask | Parse fails | Request fails | Transport retries | Unsupported Ask | Floor changes | P50 / P95 ms | Input / output / thinking / total tokens | Cost | Served |",
    "|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---|---:|---|",
    ...summaries.map(s => `| ${s.set} | ${s.run} | ${s.rows} / ${s.calls} | ${s.verdicts.Works} / ${s.verdicts.Almost} / ${s.verdicts.Rethink} / ${s.verdicts.Ask} | ${s.parseFailures} | ${s.requestFailures} | ${s.transportRetries} | ${s.unsupportedAsks} | ${s.floorChanged} | ${s.p50LatencyMs ?? "—"} / ${s.p95LatencyMs ?? "—"} | ${s.inputTokens} / ${s.outputTokens} / ${s.thinkingTokens} / ${s.totalTokens} | $${s.costUsd.toFixed(6)} | ${s.servedModels.join(", ") || "—"} |`),
    "",
    `Floor replay changes: ${results.filter(row => row.floor_changed).length}. Expected zero; see CSV rows for detail.`,
    `Unstable between repeated runs: ${instability.length}.`,
    ...instability.map(row => `- ${row.set} ${row.look_id}${row.stripped_fabric ? " (fabric stripped)" : ""}: ${row.run1} → ${row.run2}`),
    "",
    "No accuracy scoring was performed.",
  ].join("\n");
  writeFileSync(path.join(OUT, "r41-report.md"), report + "\n", { flag: "wx" });
  writeJsonl({ type: "final_summary", calls, results: results.length, retries: rawRows.filter(row => row.transport_failure).length,
    estimatedUsd, reservedUsd, stopReason, summaries, instability, endedAt: new Date().toISOString() });
  console.log(JSON.stringify({ calls, results: results.length, estimatedUsd, reservedUsd, stopReason, summaries, instability }, null, 2));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  void main().catch(error => {
    console.error(error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[provider URL]") : "R-41 failed");
    process.exitCode = 1;
  });
}
