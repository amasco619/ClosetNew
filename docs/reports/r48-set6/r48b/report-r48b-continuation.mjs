// Reads only named, already-allowlisted experiment artifacts. No API or module imports from the app.
import fs from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const BASE = "docs/reports/r48-set6/r48b/";
const INPUTS = [
  "r48b-run.jsonl", "r48b-interrupted-attempts.json", "r48b-request-starts.jsonl",
  "r48b-resume-run.jsonl", "r48b-resume-starts.jsonl", "r48b-resume-manifest.json",
  "r48b-resume-summary.json", "r48b-preflight.json", "r48b-token-preflight.json",
  "r48b-preflight-table.csv", "r48b-fact-audit.json",
  "resume-r48b.mjs", "report-r48b-continuation.mjs",
];
console.log("EXPLICIT REPORT-ASSEMBLY READ ALLOWLIST\n" + INPUTS.map(name=>BASE+name).join("\n"));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = name => {
  if (!INPUTS.includes(name)) throw new Error("READ_BOUNDARY_STOP: " + name);
  return fs.readFileSync(BASE + name, "utf8");
};
const json = name => JSON.parse(read(name));
const lines = name => read(name).trim().split("\n").filter(Boolean).map(JSON.parse);
const resume = json("r48b-resume-manifest.json"), finish = json("r48b-resume-summary.json");
const preflight = json("r48b-preflight.json");
const first = lines("r48b-run.jsonl"), interrupted = json("r48b-interrupted-attempts.json");
const newer = lines("r48b-resume-run.jsonl");
const calls = [...first, ...interrupted, ...newer].sort((a, b) => a.sequence - b.sequence);
const responses = calls.filter(row => !row.interrupted);
const results = new Map();
for (const row of calls) results.set(`${row.arm}/${row.run}/${row.look_id}`, row);
const ordered = [];
for (const arm of ["F", "D"]) for (const run of [1, 2]) for (let i = 1; i <= 42; i++) {
  const id = `L${String(i).padStart(2, "0")}`;
  if (results.has(`${arm}/${run}/${id}`)) ordered.push(results.get(`${arm}/${run}/${id}`));
}
const starts = [...lines("r48b-request-starts.jsonl"), ...lines("r48b-resume-starts.jsonl")];
if (starts.length !== calls.length) throw new Error("Unreconciled request start: stop reporting");
if (sha(read("r48b-run.jsonl")) !== resume.original_35_response_log_sha256)
  throw new Error("Original response bytes changed");
assert.deepEqual(resume.after, resume.before, "Named input/source hashes changed");
assert.equal(first.length, 35);
assert.ok(calls.length <= 220);
assert.ok(calls.reduce((n,row)=>n+row.accounted_cost_usd,0) <= 1);
assert.equal(newer[0].sequence, 37);
assert.equal(newer[0].look_id, "L36");
assert.equal(newer[0].note, "retry after interrupted attempt, no prior response recorded");
assert.equal(newer.filter(row=>row.attempt>1).length, 1);
const expectedOrder = [];
for (const arm of ["F","D"]) for (const run of [1,2]) for (let i=1;i<=42;i++)
  expectedOrder.push(`${arm}/${run}/L${String(i).padStart(2,"0")}`);
assert.deepEqual(newer.map(row=>`${row.arm}/${row.run}/${row.look_id}`),
  expectedOrder.slice(35,35+newer.length), "Continuation order changed");
const percentile = (values, p) => [...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1] ?? null;
const sum = (rows, key) => rows.reduce((n, row) => n + (row[key] ?? 0), 0);
const summaries = ["F", "D"].map(arm => {
  const all = calls.filter(row => row.arm === arm), rows = responses.filter(row => row.arm === arm);
  return { arm, attempts_started: all.length, responses_recorded: rows.length,
    accepted: rows.filter(row => row.parse_accepted).length,
    http_or_transport_failures: rows.filter(row => row.request_failure).length,
    parse_failures: rows.filter(row => row.parse_failure).length,
    timeouts: rows.filter(row => row.timeout).length,
    retries: rows.filter(row => row.attempt > 1).length,
    interrupted_unknown: all.filter(row => row.interrupted).length,
    p50_latency_ms: percentile(rows.map(row=>row.latency_ms), .5),
    p95_latency_ms: percentile(rows.map(row=>row.latency_ms), .95),
    input_tokens: sum(rows, "input_tokens"), candidate_tokens: sum(rows, "candidate_tokens"),
    thinking_tokens: sum(rows, "thinking_tokens"), output_tokens: sum(rows, "output_tokens"),
    usage_estimated_cost_usd: sum(rows, "usage_estimated_cost_usd"),
    accounted_cost_usd: sum(all, "accounted_cost_usd"),
    served_models: [...new Set(rows.map(row=>row.served_model).filter(Boolean))] };
});
const unstable = [], unassessable = [];
for (const arm of ["F", "D"]) for (let i = 1; i <= 42; i++) {
  const id = `L${String(i).padStart(2, "0")}`;
  const a = results.get(`${arm}/1/${id}`), b = results.get(`${arm}/2/${id}`);
  if (!a?.raw_verdict || !b?.raw_verdict) unassessable.push({ arm, look_id: id });
  else if (a.raw_verdict !== b.raw_verdict)
    unstable.push({ arm, look_id: id, run1: a.raw_verdict, run2: b.raw_verdict });
}
const changes = ordered.filter(row=>row.floor_changed || row.r40_fired ||
  row.r37_fired && row.final_verdict !== row.verdict_after_r40).map(row => ({
  arm: row.arm, run: row.run, look_id: row.look_id, raw: row.raw_verdict,
  after_floor: row.verdict_after_floor, floor_ids: row.floor_rule_ids_fired,
  floor_changed: row.floor_changed, r40_fired: row.r40_fired, r40_label: row.r40_label,
  after_r40: row.verdict_after_r40, r37_fired: row.r37_fired,
  final: row.final_verdict, parse_accepted: row.parse_accepted,
}));
const frequencies = key => Object.fromEntries([...new Set(responses.map(row=>String(row[key] ?? "null")))]
  .map(value=>[value,responses.filter(row=>String(row[key] ?? "null")===value).length]));
const summary = {
  complete: finish.completed, stop_reason: finish.stop_reason,
  attempts_started: calls.length, recorded_responses: responses.length, logical_results: ordered.length,
  accepted_responses: responses.filter(row=>row.parse_accepted).length,
  http_or_transport_failures: responses.filter(row=>row.request_failure).length,
  parse_failures: responses.filter(row=>row.parse_failure).length,
  timeouts: responses.filter(row=>row.timeout).length, retries: responses.filter(row=>row.attempt>1).length,
  interrupted_unknown: interrupted.length, r46_fills: responses.filter(row=>row.r46_filled).length,
  usage_estimated_cost_usd: sum(responses,"usage_estimated_cost_usd"),
  unknown_usage_reserve_usd: sum(calls.filter(row=>row.usage_estimated_cost_usd == null),"accounted_cost_usd"),
  accounted_cost_usd: sum(calls,"accounted_cost_usd"),
  summaries, unstable, unassessable_pairs: unassessable, rule_changes: changes,
  raw_missing_fact_counts: frequencies("raw_missing_fact"), parsed_missing_fact_counts: frequencies("missing_fact"),
  minimum_start_spacing_ms: Math.min(...starts.slice(1).map((s,i)=>
    Date.parse(s.started_at)-Date.parse(starts[i].started_at))),
  hashes_before: resume.before.prompt_fixture_hashes, hashes_after: resume.after?.prompt_fixture_hashes,
  original_35_response_log_unchanged: true,
  historical_read_boundary_incident: "Earlier broad integrity scan may have opened prohibited files; continuation does not undo that incident. No ratings were used or searched for.",
  continuation_read_boundary: "Named experiment/source/artifact reads, checked local module imports, and frozen named installed-runtime read list. No directory enumeration or globbing.",
  no_accuracy_scoring: true,
};
const saved = {};
const write = (name, content) => {
  fs.writeFileSync(BASE + name, content);
  saved[name] = sha(content);
};
const save = (name, obj) => write(name, JSON.stringify(obj, null, 2) + "\n");
write("r48b-complete-all-attempts.jsonl", calls.map(row=>JSON.stringify(row)).join("\n")+"\n");
save("r48b-complete-results.json", ordered);
save("r48b-complete-summary.json", summary);
const columns = ["look_id", "arm", "run", "sequence", "attempt", "note", "raw_verdict", "final_verdict",
  "raw_missing_fact", "missing_fact", "r46_filled", "parse_accepted", "reason",
  "floor_rule_ids_fired", "floor_changed", "r40_fired", "r40_label", "r37_fired",
  "http_status", "finish_reason", "served_model", "latency_ms", "input_tokens", "output_tokens",
  "transport_error", "timeout", "accounted_cost_usd"];
const cell = value => `"${String(value && typeof value==="object" ? JSON.stringify(value) : value ?? "").replaceAll('"','""')}"`;
write("r48b-complete-verdicts.csv",
  [columns.join(","),...ordered.map(row=>columns.map(key=>cell(row[key])).join(","))].join("\n")+"\n");
const table = [
  "| Look | F run 1 raw → final | F run 2 raw → final | D run 1 raw → final | D run 2 raw → final |",
  "|---|---|---|---|---|",
  ...Array.from({length:42},(_,i)=>{
    const id=`L${String(i+1).padStart(2,"0")}`;
    return `| ${id} | `+[["F",1],["F",2],["D",1],["D",2]].map(([arm,run])=>{
      const row=results.get(`${arm}/${run}/${id}`);
      return !row?"not run":row.interrupted?"unknown":`${row.raw_verdict??"unparsed"} → ${row.final_verdict??"unavailable"}`;
    }).join(" | ")+" |";
  }),
].join("\n");
const report = [
  "# R-48b — continuation results", "",
  `**${summary.complete ? "Run completed" : "Run stopped/incomplete"}**. ${calls.length} attempts including the earlier interrupted request; ${responses.length} recorded responses; ${summary.accepted_responses} accepted. Stop reason: ${summary.stop_reason ?? "none"}.`,
  "",
  "## Scope and historical incident", "",
  "The original 35 F run 1 responses are byte-identical. Sequence 36 (L36 F run 1) remains an unknown provider outcome, with its full reserve counted. Sequence 37 is the single expressly authorised retry, labelled **retry after interrupted attempt, no prior response recorded**. No other call was retried, including timeouts or rejected null-Ask responses.",
  "",
  "The earlier whole-repository hashing incident remains disclosed. Its reads cannot be certified compliant with the original no-open rule. The owner authorised continuation with named-file restrictions; that does not retroactively remove the incident. No ratings were searched for, read for analysis, scored against, or sent to the model.",
  "",
  "## Configuration and integrity", "",
  "Order: F run 1 L36 retry then L37–L42; F run 2 L01–L42; D run 1 L01–L42; D run 2 L01–L42. Requested gemini-3.5-flash, temperature 0, minimal thinking, JSON schema, max 1,024 output tokens, 6-second timeout, minimum 5-second start spacing, no cache. Served model is checked against gemini-3.6-flash after every successful call; any change or missing served model stops further calls.",
  "",
  "Production request schema, profile constraints, guard, exporter and body builder are used. Guard-gated Ask; production R-46 parser; floor N1–N9/R6 all ON; R-40 ON after floor; R-37 only D and only offline (every look is still sent). No application/prompt/exporter/allowlist changes, database writes, persistent environment changes or deployment.",
  "",
  "| Input | Before / after SHA-256 (identical) |", "|---|---|",
  ...Object.entries(summary.hashes_before).map(([key,value])=>`| ${key} | \`${value}\` |`),
  "",
  "The complete named integrity/read allowlists and the frozen names of already-loaded installed runtime modules are in r48b-resume-manifest.json and copied into r48b-complete-manifest.json. The continuation makes no directory enumeration or glob queries. Explicit filesystem read checks stop the process on an unlisted read.",
  "",
  "## Preflight", "",
  "84/84 production-chain builds passed, with the saved full per-look Items/brief/guard/flags/floor/R-37/R-40 table and per-fact audit in r48b-preflight.json and r48b-preflight-table.csv. Fixture differences from the previous hash are exactly four fabric spellings: L22 dress, L31 top, L32 top, L35 top-and-skirt set, Ankara → Ankara/wax print. No other fixture field changed.",
  "",
  "**Facts the production exporter cannot carry (outside the app fabric vocabulary)** — same 11 in each arm:",
  ...preflight.preflight.accepted_missing_facts.map(fact=>"- "+fact),
  "",
  "Arm F intentionally does not export the print-colour extension; Arm D exports it. All other required source facts, including Ankara/wax print fabric and both L35 coordinated members, passed the saved audit.",
  "",
  "## Counts, latency and usage", "",
  "| Arm | Starts | Responses | Accepted | HTTP/transport failures | Parse failures | Timeouts | Retries | Interrupted unknown | P50 / P95 ms | Input / output tokens | Accounted USD |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...summaries.map(s=>`| ${s.arm} | ${s.attempts_started} | ${s.responses_recorded} | ${s.accepted} | ${s.http_or_transport_failures} | ${s.parse_failures} | ${s.timeouts} | ${s.retries} | ${s.interrupted_unknown} | ${s.p50_latency_ms} / ${s.p95_latency_ms} | ${s.input_tokens} / ${s.output_tokens} | ${s.accounted_cost_usd.toFixed(8)} |`),
  "",
  `Total accounted: **US$${summary.accounted_cost_usd.toFixed(8)} / US$1.00**; calls **${calls.length} / 220**. Reported usage estimate US$${summary.usage_estimated_cost_usd.toFixed(8)}; unknown-usage reserves US$${summary.unknown_usage_reserve_usd.toFixed(8)}. Input ${sum(responses,"input_tokens")}, candidate ${sum(responses,"candidate_tokens")}, thinking ${sum(responses,"thinking_tokens")}, billed-output estimate ${sum(responses,"output_tokens")} tokens. R-46 fills: ${summary.r46_fills}. Minimum observed start spacing: ${summary.minimum_start_spacing_ms} ms.`,
  "",
  "Cost uses the historical R-44 estimate of US$0.75/million input and US$3.75/million output, not an invoice or newly verified current tariff. Before every call the harness reserves counted input plus 512 input tokens and the full 1,024-token output limit; unknown usage consumes the full reservation. Eighty-four countTokens preflight requests preceded generation; none were repeated during continuation.",
  "",
  `Requested model: gemini-3.5-flash. Served model(s): ${[...new Set(responses.map(r=>r.served_model).filter(Boolean))].join(", ")}.`,
  "",
  "## Missing facts", "",
  `Raw missing_fact counts: ${JSON.stringify(summary.raw_missing_fact_counts)}.`,
  `Accepted/parser missing_fact counts (null includes rejected/unavailable): ${JSON.stringify(summary.parsed_missing_fact_counts)}.`,
  "",
  "## Unstable raw verdicts between runs", "",
  "| Arm | Look | Run 1 | Run 2 |", "|---|---|---|---|",
  ...unstable.map(row=>`| ${row.arm} | ${row.look_id} | ${row.run1} | ${row.run2} |`),
  ...(unstable.length?[]:["No differing paired raw verdicts."]),
  `Unassessable pairs: ${unassessable.length ? JSON.stringify(unassessable) : "none"}.`,
  "",
  "## Offline rules that changed a verdict", "",
  "| Arm | Run | Look | Raw | After floor | Floor IDs | R-40 | R-37 | Final |",
  "|---|---:|---|---|---|---|---|---|---|",
  ...changes.map(r=>`| ${r.arm} | ${r.run} | ${r.look_id} | ${r.raw} | ${r.after_floor} | ${r.floor_ids?.join(", ")||"—"} | ${r.r40_fired?r.r40_label:"—"} | ${r.r37_fired} | ${r.final} |`),
  ...(changes.length?[]:["No recorded model verdict changed."]),
  "",
  "## All raw and final verdicts", "", table, "",
  "## Failure records", "",
  ...calls.filter(r=>r.interrupted||r.request_failure||r.parse_failure).map(r=>
    `- Sequence ${r.sequence}: ${r.arm} run ${r.run} ${r.look_id}; status ${r.http_status??"unknown"}; transport ${r.transport_error??"none"}; parser ${r.parse_accepted?"accepted":"not accepted"}; served ${r.served_model??"unknown"}.`),
  "",
  "No accuracy scoring, stylist interpretation, tuning, filtering, or post-output reruns were performed.",
].join("\n");
write("r48b-complete-report.md", report);
write("r48b-continuation-README.md", [
  "# R-48b artifact guide", "", "Read r48b-complete-report.md for the final continuation outcome.",
  "The earlier stopped report/manifest are historical snapshots, preserved rather than overwritten.",
  "r48b-run.jsonl preserves the original 35 responses; r48b-resume-run.jsonl contains only continuation responses.",
  "r48b-complete-all-attempts.jsonl combines both logs plus the unknown interrupted attempt.",
  "r48b-complete-results.json and r48b-complete-verdicts.csv contain the last attempt per look/arm/run.",
  "r48b-preflight.json and r48b-preflight-table.csv contain the 84-row full preflight.",
  "r48b-complete-manifest.json contains named input/output SHA-256 hashes and the explicit read allowlist.",
  "Raw model text and served model are retained on every recorded provider response; the interrupted provider outcome is unknown.",
  "", "## Facts the production exporter cannot carry (outside the app fabric vocabulary)",
  ...preflight.preflight.accepted_missing_facts.map(fact=>"- "+fact), "",
  "Configuration, historical incident, authorised retry, costs and cap accounting are documented in the complete report.",
  "No app or prompt edits, database or environment changes, deployment, scoring or tuning.",
].join("\n")+"\n");
const inputHashes = Object.fromEntries(INPUTS.map(name=>[name,sha(read(name))]));
save("r48b-complete-manifest.json", {
  explicit_read_allowlist: [...new Set([...resume.explicit_read_allowlist, ...INPUTS.map(name=>BASE+name)])],
  installed_runtime_named_files: resume.installed_runtime_named_files,
  integrity_allowlist: resume.integrity_allowlist, before: resume.before, after: resume.after,
  input_artifact_sha256: inputHashes, output_artifact_sha256: { ...saved },
  original_35_response_log_sha256: resume.original_35_response_log_sha256,
  note: "Named files only; no directory enumeration. This manifest excludes its own hash. Older manifests remain historical snapshots.",
});
console.log(JSON.stringify(summary, null, 2));
