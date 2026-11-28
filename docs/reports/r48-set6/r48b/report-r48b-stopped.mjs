// Reports the stopped attempt from its existing logs. No provider or database access.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
const ROOT = process.cwd(), OUT = path.join(ROOT, "docs/reports/r48-set6/r48b");
const require = createRequire(path.join(ROOT, "package.json"));
const { CHECK_LOOK_PROMPT } = require(path.join(ROOT, "server/checkLookPrompt.ts"));
const hash = value => createHash("sha256").update(value).digest("hex");
const read = file => JSON.parse(readFileSync(path.join(OUT, file), "utf8"));
const save = (file, value) => writeFileSync(path.join(OUT, file), JSON.stringify(value, null, 2) + "\n");
const lines = file => readFileSync(path.join(OUT, file), "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
const cell = value => `"${String(typeof value === "object" && value !== null ? JSON.stringify(value) : value ?? "").replaceAll('"', '""')}"`;
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null;
const calls = lines("r48b-run.jsonl"), starts = lines("r48b-request-starts.jsonl");
const preflight = read("r48b-preflight.json"), config = read("r48b-run-configuration.json");
const unanswered = starts.filter(start => !calls.some(call => call.sequence === start.sequence));
const stoppedRecords = unanswered.map(start => ({
  sequence: start.sequence, look_id: start.id, arm: start.arm, run: start.run, attempt: start.attempt,
  requested_model: "gemini-3.5-flash", served_model: null,
  prompt_hash: preflight.rows.find(row => row.arm === start.arm && row.id === start.id).prompt_hash,
  raw_model_json_text: null, raw_verdict: null, raw_missing_fact: null, raw_reason: null,
  parse_accepted: false, parse_result: null, missing_fact: null, r46_filled: false, reason: null,
  final_verdict: null, floor_rule_ids_fired: [], floor_changed: false,
  r40_fired: false, r37_fired: false, latency_ms: null, input_tokens: null, output_tokens: null,
  http_status: null, transport_error: "operator_stopped_process_no_response_recorded",
  timeout: false, request_failure: null, parse_failure: false, interrupted: true,
  usage_estimated_cost_usd: null, accounted_cost_usd: start.reserved_usd,
  note: "Request start was durably recorded, but the process was stopped before a response was recorded. Provider completion and charge are unknown; count this attempt and its full reservation. Do not silently retry it.",
}));
// Keep the live JSONL exactly as recorded. The reconciled file adds interrupted attempts.
const all = [...calls, ...stoppedRecords].sort((a, b) => a.sequence - b.sequence);
writeFileSync(path.join(OUT, "r48b-all-attempts.jsonl"), all.map(row => JSON.stringify(row)).join("\n") + "\n");
save("r48b-interrupted-attempts.json", stoppedRecords);
const results = all;
save("r48b-results.json", results);
const afterHashes = {
  fixture: hash(readFileSync(path.join(ROOT, "attached_assets/set6-looks-structured-v3_1795891790866.json"))),
  draft: hash(readFileSync(path.join(ROOT, "attached_assets/judge-prompt-v2a-draft3b_1795556324918.txt"))),
  frozen: hash(CHECK_LOOK_PROMPT),
};
const summaries = ["F", "D"].map(arm => {
  const rows = calls.filter(row => row.arm === arm), attempts = all.filter(row => row.arm === arm);
  return {
    arm, attempts_started: attempts.length, responses_recorded: rows.length,
    accepted_responses: rows.filter(row => row.parse_accepted).length,
    request_failures: rows.filter(row => row.request_failure).length,
    parse_failures: rows.filter(row => row.parse_failure).length,
    timeouts: rows.filter(row => row.timeout).length, retries: rows.filter(row => row.attempt > 1).length,
    interrupted_unknown: attempts.filter(row => row.interrupted).length,
    p50_latency_ms: percentile(rows.map(row => row.latency_ms), 0.5),
    p95_latency_ms: percentile(rows.map(row => row.latency_ms), 0.95),
    input_tokens: rows.reduce((n, row) => n + (row.input_tokens ?? 0), 0),
    candidate_tokens: rows.reduce((n, row) => n + (row.candidate_tokens ?? 0), 0),
    thinking_tokens: rows.reduce((n, row) => n + (row.thinking_tokens ?? 0), 0),
    output_tokens: rows.reduce((n, row) => n + (row.output_tokens ?? 0), 0),
    usage_estimated_cost_usd: rows.reduce((n, row) => n + (row.usage_estimated_cost_usd ?? 0), 0),
    accounted_cost_usd: attempts.reduce((n, row) => n + row.accounted_cost_usd, 0),
    served_models: [...new Set(rows.map(row => row.served_model).filter(Boolean))],
  };
});
const changes = calls.filter(row => row.floor_changed || row.r40_fired ||
  row.r37_fired && row.final_verdict !== row.verdict_after_r40);
const summary = {
  status: "stopped_incomplete_read_boundary_incident", completed: false, stopped_at: new Date().toISOString(),
  planned_calls: 168, generation_attempts_started: starts.length, responses_recorded: calls.length,
  interrupted_unknown_outcome: unanswered.length, summaries,
  accounted_cost_usd: all.reduce((n, row) => n + row.accounted_cost_usd, 0),
  usage_reported_estimated_cost_usd: calls.reduce((n, row) => n + (row.usage_estimated_cost_usd ?? 0), 0),
  unknown_request_full_reservation_usd: stoppedRecords.reduce((n, row) => n + row.accounted_cost_usd, 0),
  token_count_requests: 84, hashes_before: config.hashes_before, hashes_after_stop: afterHashes,
  raw_instability: { assessed: false, reason: "No look has two completed runs in either arm." },
  rule_changes: changes.map(row => ({
    arm: row.arm, look_id: row.look_id, run: row.run, raw: row.raw_verdict,
    after_floor: row.verdict_after_floor, floor_rules: row.floor_rule_ids_fired,
    floor_changed: row.floor_changed, r40_fired: row.r40_fired, r40_label: row.r40_label,
    after_r40: row.verdict_after_r40, r37_fired: row.r37_fired, final: row.final_verdict,
  })),
  read_boundary_incident: {
    cause: "projectSnapshot used git ls-files and readFileSync over tracked files rather than a limited approved-source allowlist.",
    known: "This check read file bytes for SHA-256 before generation. Those bytes were not displayed or included in judge requests.",
    uncertainty: "The procedure cannot be certified to have avoided prohibited ratings/gold/expectations/sheet-order/rating-sheet files. No search for those files was performed to investigate.",
    action: "Stopped the generation process. Did not run the second repository snapshot or resume generation.",
    approval_required_before_further_calls: true,
  },
};
save("r48b-summary.json", summary);
const cols = ["look_id", "arm", "run", "raw_verdict", "final_verdict", "missing_fact", "r46_filled",
  "parse_accepted", "reason", "floor_rule_ids_fired", "floor_changed", "r40_fired", "r40_label",
  "r37_fired", "http_status", "served_model", "latency_ms", "input_tokens", "output_tokens",
  "accounted_cost_usd", "interrupted"];
writeFileSync(path.join(OUT, "r48b-verdicts.csv"), [
  cols.join(","), ...results.map(row => cols.map(key => cell(row[key])).join(",")),
].join("\n") + "\n");
const preflightCols = ["arm", "id", "exported_items_text", "brief_text", "constraints_json", "guard",
  "guard_flags", "floor_rule_ids_if_model_works", "r37_fired", "r37_conditions",
  "r40_would_convert_model_works", "r40_label", "fact_audit"];
writeFileSync(path.join(OUT, "r48b-preflight-table.csv"), [
  preflightCols.join(","), ...preflight.rows.map(row => preflightCols.map(key => cell(row[key])).join(",")),
].join("\n") + "\n");
save("r48b-fact-audit.json", {
  status: "passed", missing_facts_per_arm: preflight.preflight.accepted_missing_facts,
  rows: preflight.rows.map(row => ({ arm: row.arm, id: row.id, ...row.fact_audit })),
});
const report = [
  "# R-48b — stopped run and complete preflight report", "",
  "## Status and read-boundary incident", "",
  "**This is not a completed or fully compliant Set 6 judge run.** The agent stopped the process after identifying that its integrity helper, projectSnapshot(), enumerated tracked files with git ls-files and read their bytes for SHA-256. It should have restricted reads to approved sources. This may have opened files covered by the user's explicit prohibition.", "",
  "The file bytes read for hashing were not displayed to the agent or sent to the judge, and no ratings were used to score or tune the run. Nevertheless, the agent cannot certify that prohibited files were never opened. It did not search for such files to investigate. The second whole-repository snapshot did not run. Further generation requires the user's approval.", "",
  `Started attempts: ${starts.length}; completed response records: ${calls.length}; interrupted request with unknown provider outcome: ${unanswered.length}. No further calls or silent retries were made after stopping.`, "",
  "## Preflight", "",
  "84/84 builds passed through the production request schema, profile constraints, guard, exporter and request-body builder. The only missing facts are exactly the 11 approved fabric facts, in both arms. All corrected Ankara/wax print values export, including both members of L35's confirmed co-ord. The other 38 looks' Items exports and every look's brief/guard/flags/floor/R-37/R-40 preflight results match the previous R-48 preflight.", "",
  "The four fixture differences are exactly L22.items[0].fabric, L31.items[0].fabric, L32.items[0].fabric and L35.items[0].fabric, each Ankara → Ankara/wax print. No other fixture field differs.", "",
  "The 84-row table is saved as r48b-preflight.json and r48b-preflight-table.csv; the per-fact audit is r48b-fact-audit.json. Original R-48 outputs were kept.", "",
  "## SHA-256 verification", "",
  "| Input | Before and after stopping |",
  "|---|---|",
  `| Corrected fixture | \`${afterHashes.fixture}\` |`,
  `| Draft 3b | \`${afterHashes.draft}\` |`,
  `| Frozen arm-b-v1 | \`${afterHashes.frozen}\` |`, "",
  "All three match the required hashes and the before-run hashes. Previous fixture SHA-256: e4d9c7e663cc497bf5d510fc4e91e3a3cade99e3709b9db262ea4d6761e0a748.", "",
  "## Configuration", "",
  "Declared order: F run 1 L01–L42, F run 2 L01–L42, D run 1 L01–L42, D run 2 L01–L42. Requested model gemini-3.5-flash, temperature 0, minimal thinking, JSON schema, max output 1,024 tokens, 6-second timeout, 5-second minimum spacing. Ask is guard-gated. The production R-46 parser and floor N1–N9/R6 replay run on each recorded response; R-40 follows the floor; R-37 is evaluated only for D and never suppresses an experimental model call. No cache.", "",
  "Preflight R-40 marks a candidate for a hypothetical Works independently. Actual replay calls R-40 after the floor; it may not fire if a floor already changed Works.", "",
  "## Partial counts and usage", "",
  "| Arm | Started | Responses | Accepted | Request failures | Parse failures | Timeouts | Retries | Interrupted/unknown | P50 / P95 ms | Input / output tokens | Accounted cost |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...summaries.map(row => `| ${row.arm} | ${row.attempts_started} | ${row.responses_recorded} | ${row.accepted_responses} | ${row.request_failures} | ${row.parse_failures} | ${row.timeouts} | ${row.retries} | ${row.interrupted_unknown} | ${row.p50_latency_ms ?? "—"} / ${row.p95_latency_ms ?? "—"} | ${row.input_tokens} / ${row.output_tokens} | $${row.accounted_cost_usd.toFixed(6)} |`),
  "",
  `Recorded-response usage estimate: US$${summary.usage_reported_estimated_cost_usd.toFixed(8)}. Full reservation for the interrupted request: US$${summary.unknown_request_full_reservation_usd.toFixed(6)}. Total accounted against the cap: US$${summary.accounted_cost_usd.toFixed(8)}. This uses the historical R-44 estimate of US$0.75/million input and US$3.75/million output tokens, not an invoice or newly verified tariff. Eighty-four separate countTokens requests completed before generation.`,
  `Served model(s) from completed responses: ${[...new Set(calls.map(row => row.served_model).filter(Boolean))].join(", ") || "none"}.`, "",
  "The interrupted L36 attempt remains unknown: it may have completed at the provider after the process stopped. It must count against calls and budget and must not be silently retried.", "",
  "## Raw-verdict instability", "",
  "Not assessable: neither arm has two completed runs. No accuracy interpretation was made.", "",
  "## Offline rule changes among completed responses", "",
  "| Arm | Look | Run | Raw | After floor | Floor IDs | R-40 | R-37 | Final |",
  "|---|---|---:|---|---|---|---|---|---|",
  ...summary.rule_changes.map(row => `| ${row.arm} | ${row.look_id} | ${row.run} | ${row.raw} | ${row.after_floor} | ${row.floor_rules.join(", ") || "—"} | ${row.r40_fired ? row.r40_label : "—"} | ${row.r37_fired} | ${row.final} |`),
  "",
  "## All 42 looks — recorded raw → final verdicts", "",
  "| Look | F run 1 | F run 2 | D run 1 | D run 2 |",
  "|---|---|---|---|---|",
  ...Array.from({ length: 42 }, (_, index) => {
    const id = `L${String(index + 1).padStart(2, "0")}`;
    const values = [["F", 1], ["F", 2], ["D", 1], ["D", 2]].map(([arm, run]) => {
      const row = results.find(row => row.look_id === id && row.arm === arm && row.run === run);
      return !row ? "not run" : row.interrupted ? "interrupted; unknown" : `${row.raw_verdict ?? "—"} → ${row.final_verdict ?? "—"}`;
    });
    return `| ${id} | ${values.join(" | ")} |`;
  }), "",
  "## Artifacts and scope", "",
  "r48b-run.jsonl is the untouched live response log. r48b-all-attempts.jsonl contains one line per started attempt, including the interrupted attempt with explicit unknown fields. r48b-request-starts.jsonl is the original durable start ledger. r48b-results.json, r48b-verdicts.csv and r48b-summary.json preserve the partial results. manifest.json hashes every saved file except itself.", "",
  "The archived run-r48b.mjs contains the unsafe integrity helper and must not be reused as-is. No application source, exporter/allowlist, prompt, frozen file, persistent environment value, database or deployment was changed. No completion or benchmark conclusion is claimed.", "",
].join("\n");
writeFileSync(path.join(OUT, "r48b-report.md"), report);
const readmePath = path.join(OUT, "README.md");
let readme = readFileSync(readmePath, "utf8");
readme = readme.replace(/Preflight status:[^\n]*/, `Preflight passed; **run stopped incomplete after a read-boundary incident**. ${starts.length} requests started, ${calls.length} responses recorded, ${unanswered.length} request outcome unknown. See r48b-report.md before using these results.`);
readme = readme.replace(
  "- No database writes, persistent environment edits, prompts or application files changed; no ratings/gold/expectations/sheet-order/rating-sheet files opened.",
  "- No database writes, persistent environment edits, prompt or application edits. A whole-repository SHA-256 integrity check may have opened prohibited files; the run was stopped, and compliance with the no-open restriction cannot be certified. No rating text was displayed or sent in judge requests.",
);
writeFileSync(readmePath, readme);
const hashes = {};
for (const file of readdirSync(OUT).sort()) {
  if (file === "manifest.json" || !statSync(path.join(OUT, file)).isFile()) continue;
  hashes[file] = hash(readFileSync(path.join(OUT, file)));
}
save("manifest.json", {
  sha256: hashes,
  note: "All saved R-48b files except this self-referential manifest. The initial preflight-manifest is a historical snapshot; use this manifest for current artifact hashes.",
});
console.log(JSON.stringify(summary, null, 2));
