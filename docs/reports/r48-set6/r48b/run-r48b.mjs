// R-48b evaluation harness only. No application, database or persistent flag writes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/reports/r48-set6/r48b");
const require = createRequire(path.join(ROOT, "package.json"));
const axios = require("axios").default;
const inputApi = require(path.join(ROOT, "server/checkLookJudgeInput.ts"));
const judgeApi = require(path.join(ROOT, "server/checkLookJudge.ts"));
const promptApi = require(path.join(ROOT, "server/checkLookPrompt.ts"));
const floorApi = require(path.join(ROOT, "server/checkLookFloor.ts"));
const decisiveApi = require(path.join(ROOT, "server/checkLookDecisiveMissingAsk.ts"));
const printApi = require(path.join(ROOT, "server/checkLookPrintColoursCantJudge.ts"));
const { isValidCheckLookSelection, CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON } =
  require(path.join(ROOT, "lib/checkLook.ts"));
const hash = value => createHash("sha256").update(value).digest("hex");
const readJson = file => JSON.parse(readFileSync(path.join(OUT, file), "utf8"));
const writeJson = (file, value) => writeFileSync(path.join(OUT, file), JSON.stringify(value, null, 2) + "\n");
const append = (file, value) => appendFileSync(path.join(OUT, file), JSON.stringify(value) + "\n");
const sleep = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
const csv = value => `"${String(typeof value === "object" && value !== null ? JSON.stringify(value) : value ?? "").replaceAll('"', '""')}"`;
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null;
const MODEL = "gemini-3.5-flash";
const CALL_CAP = 220, COST_CAP = 1, INPUT_RATE = 0.75, OUTPUT_RATE = 3.75;
const TIMEOUT_MS = 6000, SPACING_MS = 5000, MAX_OUTPUT = 1024;
const INPUT_PATH = "attached_assets/set6-looks-structured-v3_1795891790866.json";
const DRAFT_PATH = "attached_assets/judge-prompt-v2a-draft3b_1795556324918.txt";
const EXPECTED = {
  fixture: "b8c2390322bc7f6f168ca075583df50f6608af54dea0f2f8c2bff5a28506879c",
  draft: "a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001",
  frozen: "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf",
};
function verifyHashes() {
  const actual = {
    fixture: hash(readFileSync(path.join(ROOT, INPUT_PATH))),
    draft: hash(readFileSync(path.join(ROOT, DRAFT_PATH))),
    frozen: hash(promptApi.CHECK_LOOK_PROMPT),
  };
  assert.deepEqual(actual, EXPECTED);
  assert.equal(promptApi.CHECK_LOOK_PROMPT_HASH, EXPECTED.frozen);
  return actual;
}
function projectSnapshot() {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString().split("\0").filter(Boolean);
  return Object.fromEntries(files.filter(file => !file.startsWith("docs/reports/r48-set6/r48b/"))
    .map(file => [file, existsSync(path.join(ROOT, file)) ? hash(readFileSync(path.join(ROOT, file))) : null]));
}
const uuid = text => {
  const h = hash(text).slice(0, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const MAPPING = {
  bag: ["bag", "bag"], blazer: ["outerwear", "blazer"], boots: ["shoes", "boots"],
  blouse: ["top", "blouse"], coat: ["outerwear", "coat"], clutch: ["bag", "clutch"],
  dress: ["dress", "dress"], flats: ["shoes", "flats"], gele: ["jewelry", "gele"],
  gown: ["dress", "gown"], heels: ["shoes", "heels"], "iro and buba": ["dress", "iro-and-buba"],
  jeans: ["bottom", "jeans"], loafers: ["shoes", "loafers"], necklace: ["jewelry", "necklace"],
  pumps: ["shoes", "pumps"], sandals: ["shoes", "sandals"], shirt: ["top", "shirt"],
  skirt: ["bottom", "midi-skirt"], sneakers: ["shoes", "sneakers"], stilettos: ["shoes", "stilettos"],
  sweater: ["top", "sweater"], "t-shirt": ["top", "t-shirt"], top: ["top", "top"],
  tote: ["bag", "tote"], trousers: ["bottom", "trousers"],
};
const source = JSON.parse(readFileSync(path.join(ROOT, INPUT_PATH), "utf8"));
const draft = readFileSync(path.join(ROOT, DRAFT_PATH), "utf8");
const preflight = readJson("r48b-preflight.json");
const tokenPreflight = readJson("r48b-token-preflight.json");
const tokenMap = new Map(tokenPreflight.counts.map(row => [`${row.arm}/${row.id}`, row]));
function prepare(row) {
  const look = source.find(look => look.id === row.id);
  const items = [], bySourceIndex = new Map(), garmentFacts = {};
  let cursor = 0;
  for (const [index, item] of look.items.entries()) {
    const mappings = item.name === "top and skirt set" ? [["top", "top"], ["bottom", "midi-skirt"]] : [MAPPING[item.name]];
    assert.ok(mappings.every(Boolean), `${look.id}: unmapped garment`);
    const expanded = mappings.map(([category, subType]) => {
      const id = row.selection.itemIds[cursor++];
      const confirmed = item.print_colours !== null || item.print_colours_unknown;
      const result = {
        id, category, subType, photoUri: "evaluation-only://set6", colorFamily: item.colour,
        occasionTags: [], seasonTags: [], createdAt: "2026-11-21T00:00:00.000Z", pattern: item.pattern,
        ...(item.fabric ? { fabric: item.fabric } : {}),
        ...(confirmed ? { printColors: item.print_colours ?? [], confirmedFields: ["printColors"] } : {}),
      };
      const facts = {};
      if (item.sleeves !== undefined) facts.sleeveLength = item.sleeves;
      if (item.hem !== undefined) facts.hemPosition = item.hem;
      if (item.back_strap !== undefined) facts.backOrStrapCoverage = item.back_strap;
      if (Object.keys(facts).length) garmentFacts[id] = facts;
      items.push(result);
      return result;
    });
    bySourceIndex.set(index, expanded);
  }
  const groups = [];
  if (look.coord_group_item_indices !== null) {
    const members = look.coord_group_item_indices.flatMap(index => bySourceIndex.get(index));
    assert.equal(members.length, 2);
    assert.deepEqual(members.map(item => item.category), ["top", "bottom"]);
    const id = uuid(`${look.id}/confirmed-coord-group`), userId = uuid(`${look.id}/synthetic-owner`);
    groups.push({
      id, userId, relationshipType: "coordinated_set", confirmationStatus: "user_confirmed",
      sharedAttributes: {}, createdAt: "2026-11-21T00:00:00.000Z", updatedAt: "2026-11-21T00:00:00.000Z",
      members: members.map(item => ({ userId, groupId: id, garmentId: item.id, createdAt: "2026-11-21T00:00:00.000Z" })),
    });
  }
  const b = look.brief, brief = { context: b.context };
  for (const [sourceKey, target] of [["venue", "venue"], ["dress_code", "dressCode"], ["denomination", "denomination"],
    ["role", "role"], ["time_of_day", "timeOfDay"]]) if (b[sourceKey] !== null) brief[target] = b[sourceKey];
  if (b.context === "funeral") {
    brief.assignedGroupId = b.assigned_set ?? "not-sure";
    brief.announcedColours = b.announced_colours;
  } else if (["traditional-wedding", "owambe", "naming-ceremony"].includes(b.context)) {
    brief.asoEbiGroupId = b.assigned_set ?? "not-sure";
  }
  const request = inputApi.judgeRequestSchema.parse({
    selection: row.selection, brief, ...(Object.keys(garmentFacts).length ? { garmentFacts } : {}),
  });
  assert.ok(isValidCheckLookSelection(items, request.selection.itemIds));
  const constraints = inputApi.profileJudgeConstraints(look.constraints);
  const printOn = row.arm === "D";
  const guard = inputApi.judgeGuard(request, items, groups, constraints, printOn);
  const text = inputApi.exportJudgeText(request, items, groups, constraints, guard, printOn);
  assert.equal(text.slice(text.indexOf("Items:\n")), row.exported_items_text);
  const missingFacts = judgeApi.missingFactsFromGuard(guard.missing);
  const body = judgeApi.buildJudgeBody(text, missingFacts.length > 0, missingFacts);
  if (printOn) body.systemInstruction.parts[0].text = draft;
  assert.equal(hash(JSON.stringify(body)), row.body_hash);
  assert.equal(tokenMap.get(`${row.arm}/${row.id}`).body_hash, row.body_hash);
  return { ...row, request, items, groups, constraints, guard, missingFacts, body, text };
}
const prepared = preflight.rows.map(prepare);
const plan = [];
for (const arm of ["F", "D"]) for (const run of [1, 2]) for (const entry of prepared.filter(row => row.arm === arm)) {
  plan.push({ entry, run });
}
assert.equal(plan.length, 168);
for (const rule of floorApi.CHECK_LOOK_FLOOR_RULES) assert.equal(floorApi[`CHECK_LOOK_FLOOR_${rule}_ENABLED`], true);
for (const arm of ["F", "D"]) {
  const omissions = prepared.filter(row => row.arm === arm).flatMap(row => row.fact_audit.missing_source_facts).sort();
  assert.deepEqual(omissions, [...preflight.preflight.accepted_missing_facts].sort());
}
for (const file of ["r48b-run.jsonl", "r48b-results.json", "r48b-summary.json"]) {
  assert.equal(existsSync(path.join(OUT, file)), false, `Refusing to overwrite ${file}`);
}
const hashesBefore = verifyHashes();
const snapshotBefore = projectSnapshot();
writeJson("r48b-project-before.json", snapshotBefore);
const runConfig = {
  started_at: new Date().toISOString(), requested_model: MODEL, planned_calls: 168,
  order: "F run 1 L01-L42, F run 2 L01-L42, D run 1 L01-L42, D run 2 L01-L42",
  caps: { generation_calls: CALL_CAP, estimated_usd: COST_CAP },
  settings: { temperature: 0, thinkingLevel: "minimal", maxOutputTokens: MAX_OUTPUT, timeout_ms: TIMEOUT_MS, spacing_ms: SPACING_MS },
  pricing: { input_usd_per_million: INPUT_RATE, output_usd_per_million: OUTPUT_RATE,
    basis: "Historical standard-rate estimate used in R-44; not a provider invoice or newly verified model-specific price." },
  retries: "At most one per logical request, transport timeout or rejected null/empty Ask only; no retry for another verdict, HTTP error, other transport error or other parse failure.",
  retry_null_ask: "Production parser R-46 first; when unresolved, retry with Ask disabled and the production non-Ask instruction.",
  cap_enforcement: "Before every call, spend so far plus counted input (512-token retry buffer) and full 1,024 output-token reserve must remain <= US$1.00. Unknown usage consumes the full reservation.",
  hashes_before: hashesBefore, token_count_requests: tokenPreflight.token_count_requests,
};
writeJson("r48b-run-configuration.json", runConfig);
const calls = [], results = [];
let spent = 0, lastStart = 0, stopReason = null;
assert.ok(process.env.GEMINI_API_KEY, "API key unavailable");
for (const { entry, run } of plan) {
  let allowAsk = entry.missingFacts.length > 0;
  const attempts = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const countedInput = tokenMap.get(`${entry.arm}/${entry.id}`).input_tokens + 512;
    const reserve = (countedInput * INPUT_RATE + MAX_OUTPUT * OUTPUT_RATE) / 1e6;
    if (calls.length >= CALL_CAP || spent + reserve > COST_CAP) {
      stopReason = calls.length >= CALL_CAP ? "generation_call_cap" : "next_call_full_reservation_would_exceed_cost_cap";
      break;
    }
    await sleep(SPACING_MS - (Date.now() - lastStart));
    const body = attempt === 1 ? entry.body : judgeApi.buildJudgeBody(
      entry.text + (allowAsk ? "" : "\nJudge the stated facts with your best non-Ask verdict; missing_fact must be null."),
      allowAsk, entry.missingFacts,
    );
    if (entry.arm === "D") body.systemInstruction.parts[0].text = draft;
    let status = null, data = {}, transportError = null, timeout = false;
    const started = Date.now();
    lastStart = started;
    const requestSequence = calls.length + 1;
    append("r48b-request-starts.jsonl", {
      sequence: requestSequence, id: entry.id, arm: entry.arm, run, attempt,
      started_at: new Date(started).toISOString(), reserved_usd: reserve, spend_before_usd: spent,
    });
    try {
      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, body,
        { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY }, timeout: TIMEOUT_MS, validateStatus: () => true },
      );
      status = response.status;
      data = response.data ?? {};
    } catch (error) {
      const code = typeof error?.code === "string" ? error.code : "TRANSPORT_ERROR";
      timeout = code === "ECONNABORTED" || code === "ETIMEDOUT";
      transportError = timeout ? "transport_timeout" : code;
    }
    const latency = Date.now() - started;
    const candidate = data?.candidates?.[0];
    const raw = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? "").join("") ?? "";
    let rawParsed = null;
    try { rawParsed = JSON.parse(raw); } catch { /* retain raw and parser failure */ }
    const parsed = status === 200 && candidate?.finishReason === "STOP"
      ? judgeApi.parseJudgeResponse(raw, allowAsk, entry.missingFacts.includes("sleeve_length"), entry.missingFacts, entry.request.brief.context) : null;
    const filled = !!parsed && rawParsed?.verdict === "Ask" &&
      (rawParsed.missing_fact === null || typeof rawParsed.missing_fact === "string" && rawParsed.missing_fact.trim() === "") &&
      parsed.missing_fact !== rawParsed.missing_fact;
    const floor = parsed ? floorApi.floorJudgeAnswer(
      { result: parsed, modelVersion: data.modelVersion ?? "", promptHash: entry.prompt_hash },
      { request: entry.request, items: entry.items, constraints: entry.constraints, guard: entry.guard },
    ) : null;
    const decisive = floor ? decisiveApi.decisiveMissingAsk(
      floor.answer.result.verdict, entry.request.brief, entry.guard.missing, true,
    ) : null;
    const afterR40 = decisive ? {
      verdict: "Ask", missing_fact: decisive.missingFact, reason: decisiveApi.DECISIVE_MISSING_ASK_REASON,
    } : floor?.answer.result ?? null;
    const r37 = entry.arm === "D" ? printApi.printColoursCantJudgeConditions(entry.request, entry.items, entry.groups) : [];
    const final = r37.length ? { verdict: "Can't judge", reason: CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON } : afterR40;
    const usage = data.usageMetadata ?? {};
    const inputTokens = Number.isInteger(usage.promptTokenCount) ? usage.promptTokenCount : null;
    const candidateTokens = Number.isInteger(usage.candidatesTokenCount) ? usage.candidatesTokenCount : null;
    const thinkingTokens = Number.isInteger(usage.thoughtsTokenCount) ? usage.thoughtsTokenCount : 0;
    const outputTokens = candidateTokens === null ? null : candidateTokens + thinkingTokens;
    const usageCost = inputTokens !== null && outputTokens !== null ? (inputTokens * INPUT_RATE + outputTokens * OUTPUT_RATE) / 1e6 : null;
    const accountedCost = usageCost ?? reserve;
    spent += accountedCost;
    const call = {
      sequence: requestSequence, look_id: entry.id, arm: entry.arm, run, attempt,
      prompt_hash: entry.prompt_hash, requested_model: MODEL, served_model: data.modelVersion ?? null,
      body_hash: hash(JSON.stringify(body)), allow_ask: allowAsk,
      http_status: status, finish_reason: candidate?.finishReason ?? null,
      prompt_feedback: data.promptFeedback ?? null, raw_model_json_text: raw,
      raw_verdict: rawParsed?.verdict ?? null, raw_missing_fact: rawParsed?.missing_fact ?? null,
      raw_reason: rawParsed?.reason ?? null,
      parse_accepted: !!parsed, parse_result: parsed, missing_fact: parsed?.missing_fact ?? null,
      r46_filled: filled, reason: parsed?.reason ?? null,
      floor_rule_ids_fired: floor?.firedRules ?? [], floor_changed: !!floor?.floored,
      verdict_after_floor: floor?.answer.result.verdict ?? null,
      r40_fired: !!decisive, r40_label: decisive?.label ?? null,
      verdict_after_r40: afterR40?.verdict ?? null,
      r37_fired: r37.length > 0, r37_conditions: r37,
      final_verdict: final?.verdict ?? null, final_reason: final?.reason ?? null,
      latency_ms: latency, input_tokens: inputTokens, candidate_tokens: candidateTokens,
      thinking_tokens: thinkingTokens, output_tokens: outputTokens, total_tokens: usage.totalTokenCount ?? null,
      transport_error: transportError, timeout, request_failure: status !== 200,
      parse_failure: status === 200 && !parsed, usage_estimated_cost_usd: usageCost,
      accounted_cost_usd: accountedCost, full_reservation_usd: reserve, cumulative_accounted_usd: spent,
    };
    calls.push(call); attempts.push(call); append("r48b-run.jsonl", call);
    console.log(JSON.stringify({ sequence: calls.length, arm: entry.arm, run, id: entry.id, attempt,
      status, parse_accepted: !!parsed, latency_ms: latency, accounted_usd: Number(spent.toFixed(6)) }));
    if (spent >= COST_CAP) { stopReason = "estimated_cost_cap"; break; }
    if (parsed || attempt === 2) break;
    const unresolvedNullAsk = rawParsed?.verdict === "Ask" && (
      rawParsed.missing_fact === null || typeof rawParsed.missing_fact === "string" && rawParsed.missing_fact.trim() === ""
    );
    if (!timeout && !unresolvedNullAsk) break;
    if (unresolvedNullAsk) allowAsk = false;
  }
  if (attempts.length) {
    const last = attempts.at(-1);
    results.push({ ...last, attempts: attempts.length, retried: attempts.length > 1 });
  }
  if (stopReason) break;
}
const hashesAfter = verifyHashes();
const snapshotAfter = projectSnapshot();
const projectChanges = Object.keys(snapshotBefore).filter(file => snapshotBefore[file] !== snapshotAfter[file]);
const summaries = ["F", "D"].map(arm => {
  const rows = calls.filter(row => row.arm === arm), finalRows = results.filter(row => row.arm === arm);
  return {
    arm, calls: rows.length, logical_results: finalRows.length,
    accepted_calls: rows.filter(row => row.parse_accepted).length,
    request_failures: rows.filter(row => row.request_failure).length,
    parse_failures: rows.filter(row => row.parse_failure).length,
    timeouts: rows.filter(row => row.timeout).length, retries: rows.filter(row => row.attempt > 1).length,
    p50_latency_ms: percentile(rows.map(row => row.latency_ms), 0.5),
    p95_latency_ms: percentile(rows.map(row => row.latency_ms), 0.95),
    input_tokens: rows.reduce((n, row) => n + (row.input_tokens ?? 0), 0),
    candidate_tokens: rows.reduce((n, row) => n + (row.candidate_tokens ?? 0), 0),
    thinking_tokens: rows.reduce((n, row) => n + row.thinking_tokens, 0),
    output_tokens: rows.reduce((n, row) => n + (row.output_tokens ?? 0), 0),
    accounted_cost_usd: rows.reduce((n, row) => n + row.accounted_cost_usd, 0),
    served_models: [...new Set(rows.map(row => row.served_model).filter(Boolean))],
  };
});
const instability = results.filter(row => row.run === 1).flatMap(first => {
  const second = results.find(row => row.arm === first.arm && row.look_id === first.look_id && row.run === 2);
  return second && first.raw_verdict !== second.raw_verdict
    ? [{ arm: first.arm, look_id: first.look_id, run1: first.raw_verdict, run2: second.raw_verdict }] : [];
});
const changes = results.filter(row =>
  row.floor_changed || row.r40_fired || row.r37_fired && row.final_verdict !== row.verdict_after_r40,
).map(row => ({
  arm: row.arm, look_id: row.look_id, run: row.run, raw: row.raw_verdict,
  after_floor: row.verdict_after_floor, floor_rules: row.floor_rule_ids_fired, floor_changed: row.floor_changed,
  after_r40: row.verdict_after_r40, r40_fired: row.r40_fired, r40_label: row.r40_label,
  final: row.final_verdict, r37_fired: row.r37_fired,
}));
const summary = {
  finished_at: new Date().toISOString(), planned_calls: 168, calls: calls.length,
  logical_results: results.length, stop_reason: stopReason, completed: results.length === 168,
  request_failures: calls.filter(row => row.request_failure).length,
  parse_failures: calls.filter(row => row.parse_failure).length, timeouts: calls.filter(row => row.timeout).length,
  retries: calls.filter(row => row.attempt > 1).length, r46_fills: calls.filter(row => row.r46_filled).length,
  accounted_cost_usd: spent, summaries, instability, rule_changes: changes,
  hashes_before: hashesBefore, hashes_after: hashesAfter,
  tracked_project_files_changed: projectChanges, token_count_requests: tokenPreflight.token_count_requests,
  no_accuracy_scoring: true,
};
writeJson("r48b-results.json", results);
writeJson("r48b-summary.json", summary);
const columns = ["look_id", "arm", "run", "raw_verdict", "final_verdict", "raw_missing_fact", "missing_fact", "r46_filled",
  "parse_accepted", "reason", "floor_rule_ids_fired", "floor_changed", "r40_fired", "r40_label", "r37_fired",
  "http_status", "served_model", "latency_ms", "input_tokens", "output_tokens", "accounted_cost_usd", "attempts"];
writeFileSync(path.join(OUT, "r48b-verdicts.csv"), [
  columns.join(","), ...results.map(row => columns.map(key => csv(row[key])).join(",")),
].join("\n") + "\n");
console.log(JSON.stringify({ type: "FINAL_SUMMARY", ...summary }, null, 2));
