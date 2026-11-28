// Report-only continuation. No repository walk, glob, database or persistent flag writes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire, Module, syncBuiltinESMExports } from "node:module";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd(), BASE = "docs/reports/r48-set6/r48b/";
const require = createRequire(path.join(ROOT, "package.json"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
// Named experiment inputs and the complete local source import closure.
const SOURCE_FILES = [
  "attached_assets/set6-looks-structured-v3_1795891790866.json",
  "attached_assets/judge-prompt-v2a-draft3b_1795556324918.txt",
  "server/checkLookPrompt.ts", "server/checkLookJudgeInput.ts", "server/checkLookJudge.ts",
  "server/checkLookFloor.ts", "server/checkLookDecisiveMissingAsk.ts",
  "server/checkLookPrintColoursCantJudge.ts", "lib/checkLook.ts",
  "constants/types.ts", "constants/blueprintSlots.ts", "constants/manualSubtypeOptions.ts",
  "constants/fabricOptions.ts", "constants/colorFamilyOptions.ts", "lib/coOrdSets.ts",
  "lib/checkLookGuard.ts", "shared/sleevePreference.ts", "constants/outfitScoring.ts",
  "lib/stylingRelationships.ts", "lib/stylingWardrobe.ts", "constants/weatherPure.ts",
  "lib/lookCardPresentation.ts", "lib/wardrobeSemantics.ts", "constants/colorTheory.ts",
  "constants/colorPerceptual.ts", "constants/wardrobeLabels.ts",
];
const ARTIFACT_FILES = [
  "resume-r48b.mjs", "run-r48b.mjs", "r48b-preflight.json", "r48b-token-preflight.json",
  "r48b-run.jsonl", "r48b-request-starts.jsonl", "r48b-interrupted-attempts.json",
  "r48b-resume-run.jsonl", "r48b-resume-starts.jsonl", "r48b-resume-manifest.json",
  "r48b-resume-summary.json",
].map(file => BASE + file);
const ALLOWLIST = [...SOURCE_FILES, ...ARTIFACT_FILES];
const allowed = new Set(ALLOWLIST.map(file => path.join(ROOT, file)));
const rawRead = fs.readFileSync.bind(fs);
const read = file => {
  const absolute = path.resolve(ROOT, file);
  if (!allowed.has(absolute)) throw new Error(`READ_BOUNDARY_STOP: ${file}`);
  return rawRead(absolute);
};
const json = file => JSON.parse(read(BASE + file));
const lines = file => read(BASE + file).toString().trim().split("\n").filter(Boolean).map(JSON.parse);
const save = (file, value) => fs.writeFileSync(BASE + file, JSON.stringify(value, null, 2) + "\n");
const append = (file, value) => fs.appendFileSync(BASE + file, JSON.stringify(value) + "\n");
console.log("EXPLICIT EXPERIMENT/SOURCE/ARTIFACT READ ALLOWLIST\n" + ALLOWLIST.join("\n"));
// Module resolution may load installed Node/tsx/axios/zod runtime packages, never other project sources.
// Those package internals are runtime code, not experiment data or integrity-scan targets.
const originalLoad = Module._load;
Module._load = function(specifier, parent, isMain) {
  const resolved = Module._resolveFilename(specifier, parent, isMain);
  if (typeof resolved === "string" && resolved.startsWith(ROOT + "/") &&
      !resolved.includes("/node_modules/") && !allowed.has(resolved)) {
    console.error(`READ_BOUNDARY_STOP: unlisted local import ${resolved}`);
    process.exit(71);
  }
  return originalLoad.call(this, specifier, parent, isMain);
};
const axios = require("axios").default;
const inputApi = require(path.join(ROOT, "server/checkLookJudgeInput.ts"));
const judgeApi = require(path.join(ROOT, "server/checkLookJudge.ts"));
const promptApi = require(path.join(ROOT, "server/checkLookPrompt.ts"));
const floorApi = require(path.join(ROOT, "server/checkLookFloor.ts"));
const decisiveApi = require(path.join(ROOT, "server/checkLookDecisiveMissingAsk.ts"));
const printApi = require(path.join(ROOT, "server/checkLookPrintColoursCantJudge.ts"));
const { isValidCheckLookSelection, CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON } =
  require(path.join(ROOT, "lib/checkLook.ts"));
// Freeze the installed runtime's already-loaded named files too; no directory access.
const runtimeFiles = Object.keys(require.cache).filter(file => file.includes("/node_modules/"));
for (const file of runtimeFiles) allowed.add(file);
for (const method of ["readFileSync", "readFile", "openSync", "open", "createReadStream"]) {
  const original = fs[method].bind(fs);
  fs[method] = function(file, ...args) {
    if (typeof file !== "number" && !allowed.has(path.resolve(String(file)))) {
      console.error("READ_BOUNDARY_STOP: " + String(file));
      process.exit(71); // No more provider calls, even if a dependency catches exceptions.
    }
    return original(file, ...args);
  };
}
for (const method of ["readFile", "open"]) {
  const original = fs.promises[method].bind(fs.promises);
  fs.promises[method] = function(file, ...args) {
    if (!allowed.has(path.resolve(String(file)))) {
      console.error("READ_BOUNDARY_STOP: " + String(file));
      process.exit(71);
    }
    return original(file, ...args);
  };
}
syncBuiltinESMExports();
// All harness-owned filesystem reads go through read(); imports are checked above.
const EXPECTED = {
  fixture: "b8c2390322bc7f6f168ca075583df50f6608af54dea0f2f8c2bff5a28506879c",
  draft: "a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001",
  frozen: "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf",
};
function integrity() {
  const actual = { fixture: hash(read(SOURCE_FILES[0])), draft: hash(read(SOURCE_FILES[1])),
    frozen: hash(promptApi.CHECK_LOOK_PROMPT) };
  assert.deepEqual(actual, EXPECTED);
  return { prompt_fixture_hashes: actual,
    source_sha256: Object.fromEntries(SOURCE_FILES.map(file => [file, hash(read(file))])) };
}
const before = integrity();
const initialResponsesBytes = read(BASE + "r48b-run.jsonl");
const previous = lines("r48b-run.jsonl");
const unknown = json("r48b-interrupted-attempts.json");
assert.equal(previous.length, 35);
assert.equal(unknown.length, 1);
assert.equal(lines("r48b-request-starts.jsonl").length, 36);
assert.equal(unknown[0].look_id, "L36");
assert.ok(previous.every(row => row.served_model === "gemini-3.6-flash"));
assert.equal(fs.existsSync(BASE + "r48b-resume-starts.jsonl"), false, "Refuse repeat execution");
const source = JSON.parse(read(SOURCE_FILES[0]));
const draft = read(SOURCE_FILES[1]).toString();
const preflight = json("r48b-preflight.json");
const tokens = new Map(json("r48b-token-preflight.json").counts.map(row => [`${row.arm}/${row.id}`, row]));
// Use the exact already-audited production request construction, without executing
// any of the old runner's I/O, integrity scan, retry loop or generation code.
const old = read(BASE + "run-r48b.mjs").toString();
const mappingText = old.slice(old.indexOf("const MAPPING ="), old.indexOf("const source ="));
const prepareText = old.slice(old.indexOf("function prepare(row)"), old.indexOf("const prepared ="));
const prepare = new Function("assert", "source", "inputApi", "judgeApi", "draft", "hash", "tokenMap",
  "isValidCheckLookSelection", "uuid",
  mappingText + prepareText + "; return prepare;"
)(assert, source, inputApi, judgeApi, draft, hash, tokens, isValidCheckLookSelection,
  // Preserve the original synthetic group IDs exactly.
  text => {
    const h = hash(text).slice(0, 32);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  });
const prepared = preflight.rows.map(prepare);
const plan = [];
for (const arm of ["F", "D"]) for (const run of [1, 2])
  for (const entry of prepared.filter(row => row.arm === arm)) plan.push({ entry, run });
const continuation = plan.slice(35);
assert.equal(continuation.length, 133);
assert.equal(continuation[0].entry.id, "L36");
const calls = [...previous, ...unknown];
let spent = calls.reduce((n, row) => n + row.accounted_cost_usd, 0);
assert.ok(spent >= 0.074);
let lastStart = 0, stopReason = null;
const manifest = {
  explicit_read_allowlist: ALLOWLIST,
  installed_runtime_named_files: runtimeFiles,
  integrity_allowlist: SOURCE_FILES,
  module_loading: "Only the named local source import closure plus installed Node/tsx/axios/zod runtime packages. No repository enumeration. Harness data reads use the exact allowlist.",
  before, original_35_response_log_sha256: hash(initialResponsesBytes),
  carried_forward_attempts: 36, carried_forward_accounted_usd: spent,
  maximum_calls_including_earlier: 220, maximum_accounted_usd: 1,
  expected_served_model: "gemini-3.6-flash",
  retry_policy: "L36 F run 1 exactly once, labelled retry after interrupted attempt, no prior response recorded; no other retries, including timeout/null-Ask.",
  planned_new_calls: 133, planned_total_attempts: 169,
  settings: { requested_model: "gemini-3.5-flash", temperature: 0, thinkingLevel: "minimal",
    maxOutputTokens: 1024, timeout_ms: 6000, minimum_start_spacing_ms: 5000 },
  pricing_estimate: { input_usd_per_million: 0.75, output_usd_per_million: 3.75,
    basis: "Historical R-44 estimate, not an invoice or verified current tariff" },
};
save("r48b-resume-manifest.json", manifest);
console.log(JSON.stringify({ type: "RESUME_PREFLIGHT_PASSED", ...manifest }));
assert.ok(process.env.GEMINI_API_KEY);
if (process.argv.includes("--preflight-only")) process.exit(0);
for (const { entry, run } of continuation) {
  const retry = entry.arm === "F" && run === 1 && entry.id === "L36";
  const reserve = ((tokens.get(`${entry.arm}/${entry.id}`).input_tokens + 512) * 0.75 + 1024 * 3.75) / 1e6;
  if (calls.length >= 220 || spent + reserve > 1) {
    stopReason = calls.length >= 220 ? "call_cap" : "next_full_reservation_exceeds_cost_cap";
    break;
  }
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 5000 - (Date.now() - lastStart))));
  const started = Date.now();
  lastStart = started;
  const sequence = calls.length + 1;
  const note = retry ? "retry after interrupted attempt, no prior response recorded" : null;
  append("r48b-resume-starts.jsonl", { sequence, id: entry.id, arm: entry.arm, run,
    attempt: retry ? 2 : 1, note, started_at: new Date(started).toISOString(),
    reserved_usd: reserve, spend_before_usd: spent });
  let status = null, data = {}, transportError = null, timeout = false;
  try {
    const response = await axios.post(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent",
      entry.body, { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY },
        timeout: 6000, validateStatus: () => true });
    status = response.status; data = response.data ?? {};
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "TRANSPORT_ERROR";
    timeout = code === "ECONNABORTED" || code === "ETIMEDOUT";
    transportError = timeout ? "transport_timeout" : code;
  }
  const latency = Date.now() - started, candidate = data?.candidates?.[0];
  const raw = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? "").join("") ?? "";
  let rawParsed = null;
  try { rawParsed = JSON.parse(raw); } catch { /* preserve rejected response */ }
  const parsed = status === 200 && candidate?.finishReason === "STOP"
    ? judgeApi.parseJudgeResponse(raw, entry.missingFacts.length > 0,
      entry.missingFacts.includes("sleeve_length"), entry.missingFacts, entry.request.brief.context) : null;
  const floor = parsed ? floorApi.floorJudgeAnswer(
    { result: parsed, modelVersion: data.modelVersion ?? "", promptHash: entry.prompt_hash },
    { request: entry.request, items: entry.items, constraints: entry.constraints, guard: entry.guard }) : null;
  const decisive = floor ? decisiveApi.decisiveMissingAsk(
    floor.answer.result.verdict, entry.request.brief, entry.guard.missing, true) : null;
  const afterR40 = decisive ? { verdict: "Ask", missing_fact: decisive.missingFact,
    reason: decisiveApi.DECISIVE_MISSING_ASK_REASON } : floor?.answer.result ?? null;
  const r37 = entry.arm === "D" ? printApi.printColoursCantJudgeConditions(entry.request, entry.items, entry.groups) : [];
  const final = r37.length ? { verdict: "Can't judge", reason: CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON } : afterR40;
  const usage = data.usageMetadata ?? {};
  const inputTokens = Number.isInteger(usage.promptTokenCount) ? usage.promptTokenCount : null;
  const candidateTokens = Number.isInteger(usage.candidatesTokenCount) ? usage.candidatesTokenCount : null;
  const thinkingTokens = Number.isInteger(usage.thoughtsTokenCount) ? usage.thoughtsTokenCount : 0;
  const outputTokens = candidateTokens === null ? null : candidateTokens + thinkingTokens;
  const usageCost = inputTokens !== null && outputTokens !== null
    ? (inputTokens * 0.75 + outputTokens * 3.75) / 1e6 : null;
  const accounted = usageCost ?? reserve;
  spent += accounted;
  const row = {
    sequence, look_id: entry.id, arm: entry.arm, run, attempt: retry ? 2 : 1, note,
    prompt_hash: entry.prompt_hash, requested_model: "gemini-3.5-flash", served_model: data.modelVersion ?? null,
    body_hash: hash(JSON.stringify(entry.body)), allow_ask: entry.missingFacts.length > 0,
    http_status: status, finish_reason: candidate?.finishReason ?? null, prompt_feedback: data.promptFeedback ?? null,
    raw_model_json_text: raw, raw_verdict: rawParsed?.verdict ?? null,
    raw_missing_fact: rawParsed?.missing_fact ?? null, raw_reason: rawParsed?.reason ?? null,
    parse_accepted: !!parsed, parse_result: parsed, missing_fact: parsed?.missing_fact ?? null,
    r46_filled: !!parsed && rawParsed?.verdict === "Ask" &&
      (rawParsed.missing_fact === null || rawParsed.missing_fact === "") && parsed.missing_fact !== rawParsed.missing_fact,
    reason: parsed?.reason ?? null, floor_rule_ids_fired: floor?.firedRules ?? [],
    floor_changed: !!floor?.floored, verdict_after_floor: floor?.answer.result.verdict ?? null,
    r40_fired: !!decisive, r40_label: decisive?.label ?? null, verdict_after_r40: afterR40?.verdict ?? null,
    r37_fired: r37.length > 0, r37_conditions: r37, final_verdict: final?.verdict ?? null,
    final_reason: final?.reason ?? null, latency_ms: latency, input_tokens: inputTokens,
    candidate_tokens: candidateTokens, thinking_tokens: thinkingTokens, output_tokens: outputTokens,
    total_tokens: usage.totalTokenCount ?? null, transport_error: transportError, timeout,
    request_failure: status !== 200, parse_failure: status === 200 && !parsed,
    usage_estimated_cost_usd: usageCost, accounted_cost_usd: accounted, full_reservation_usd: reserve,
    cumulative_accounted_usd: spent,
  };
  calls.push(row); append("r48b-resume-run.jsonl", row);
  console.log(JSON.stringify({ sequence, arm: entry.arm, run, id: entry.id, served_model: row.served_model,
    status, parse_accepted: !!parsed, accounted_usd: spent }));
  if (status === 200 && row.served_model !== manifest.expected_served_model) {
    stopReason = "served_model_changed_or_missing"; break;
  }
}
const after = integrity();
assert.deepEqual(after, before, "Named source/input integrity changed");
assert.equal(hash(read(BASE + "r48b-run.jsonl")), manifest.original_35_response_log_sha256,
  "Original 35 response bytes changed");
manifest.after = after;
manifest.original_35_response_log_unchanged = true;
manifest.stop_reason = stopReason;
manifest.total_attempts = calls.length;
manifest.accounted_usd = spent;
save("r48b-resume-manifest.json", manifest);
save("r48b-resume-summary.json", { stop_reason: stopReason, total_attempts: calls.length,
  new_responses: calls.length - 36, accounted_usd: spent,
  completed: calls.length === 169 && !stopReason, explicit_read_allowlist: ALLOWLIST });
console.log(JSON.stringify({ type: "RESUME_FINISHED", stopReason, attempts: calls.length, spent }));
