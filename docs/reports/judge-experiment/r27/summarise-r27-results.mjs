// Offline reporting only. Preserve raw verdicts even when missing_fact fails parsing.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const OUT = "docs/reports/judge-experiment/r27";
const ROOT = "docs/reports/judge-experiment";
const records = readFileSync(`${OUT}/r27-probe.jsonl`, "utf8").trim().split("\n").map(JSON.parse);
const manifest = records.find(row => row.type === "manifest");
const final = records.find(row => row.type === "summary");
assert.ok(final, "refuse to report a run that has not finished");
const calls = records.filter(row => row.type === "call");
const bands = ["Works", "Almost", "Rethink", "Ask"];
const parseRaw = call => {
  try { return JSON.parse(call.rawResponse); } catch { return null; }
};
const rawCalls = calls.map(call => ({ ...call, raw: parseRaw(call) }));
const quote = value => `"${String(value ?? "").replace(/"/g, '""')}"`;
const percentile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
};
const makeCsv = (rows, columns) =>
  [columns.join(","), ...rows.map(row => columns.map(key => quote(row[key])).join(","))].join("\n") + "\n";

const columns = ["look_id", "prompt", "run", "verdict", "reason", "missing_fact",
  "input tokens", "output tokens", "latency ms", "served model"];
const csvRows = rawCalls.map(call => ({
  look_id: call.look_id, prompt: call.prompt, run: call.run, variant: call.variant,
  verdict: bands.includes(call.raw?.verdict) ? call.raw.verdict : call.verdict,
  reason: typeof call.raw?.reason === "string" ? call.raw.reason : call.reason,
  missing_fact: call.raw?.missing_fact ?? null,
  "input tokens": call.usageReported ? call.inputTokens : null,
  "output tokens": call.usageReported ? call.outputTokens : null,
  "latency ms": call.latencyMs, "served model": call.servedModel,
}));
writeFileSync(`${ROOT}/r27-probe.csv`, makeCsv(csvRows.filter(row => row.variant === "main"), columns));
writeFileSync(`${ROOT}/r27-probe-r29-guard.csv`,
  makeCsv(csvRows.filter(row => row.variant !== "main"), ["variant", ...columns]));

const failures = rawCalls.filter(call => call.parseFailure).map(call => ({
  look_id: call.look_id, prompt: call.prompt, run: call.run, variant: call.variant,
  rawResponse: call.rawResponse, finishReason: call.finishReason,
  cause: call.raw?.verdict === "Ask" && call.raw?.missing_fact == null
    ? "Ask requires an allowed, non-null missing_fact; model returned null"
    : call.rejectionReason,
}));
writeFileSync(`${OUT}/r27-parse-failures.json`, JSON.stringify(failures, null, 2) + "\n");
writeFileSync(`${OUT}/r27-parser-status.csv`, makeCsv(rawCalls.map(call => ({
  look_id: call.look_id, prompt: call.prompt, run: call.run, variant: call.variant,
  http_status: call.status, parsed_verdict: call.verdict,
  raw_verdict: call.raw?.verdict, parse_ok: !call.parseFailure && call.status === 200,
  rejection_reason: failures.find(failure => failure.look_id === call.look_id && failure.prompt === call.prompt &&
    failure.run === call.run && failure.variant === call.variant)?.cause ?? call.rejectionReason,
})), ["look_id", "prompt", "run", "variant", "http_status", "raw_verdict", "parsed_verdict", "parse_ok", "rejection_reason"]));

const statistics = ["main", "evaluation-only: simulates the R-29 guard"].flatMap(variant =>
  ["frozen", "v2a-draft1"].map(prompt => {
    const subset = rawCalls.filter(call => call.variant === variant && call.prompt === prompt);
    const ids = [...new Set(subset.map(call => call.look_id))];
    const differences = [];
    const incomparable = [];
    for (const id of ids) {
      const first = subset.find(call => call.look_id === id && call.run === 1);
      const second = subset.find(call => call.look_id === id && call.run === 2);
      if (!bands.includes(first?.raw?.verdict) || !bands.includes(second?.raw?.verdict)) incomparable.push(id);
      else if (first.raw.verdict !== second.raw.verdict) differences.push(id);
    }
    const cost = subset.reduce((sum, call) => sum + (call.costUsd ?? 0), 0);
    return {
      variant, prompt, calls: subset.length, rawVerdicts: subset.filter(call => bands.includes(call.raw?.verdict)).length,
      parserAccepted: subset.filter(call => call.status === 200 && !call.parseFailure).length,
      parseFailures: subset.filter(call => call.parseFailure).length,
      requestFailures: subset.filter(call => call.status !== 200).length,
      inputTokens: subset.reduce((sum, call) => sum + (call.inputTokens ?? 0), 0),
      candidateTokens: subset.reduce((sum, call) => sum + call.candidateTokens, 0),
      thinkingTokens: subset.reduce((sum, call) => sum + call.thinkingTokens, 0),
      outputTokens: subset.reduce((sum, call) => sum + call.outputTokens, 0),
      p50Ms: percentile(subset.map(call => call.latencyMs), 0.5),
      p95Ms: percentile(subset.map(call => call.latencyMs), 0.95),
      reportedCostUsd: cost, meanReportedCostPerCallUsd: cost / subset.length,
      conservativeCostBoundUsd: subset.reduce((sum, call) => sum + (call.costUsd ?? call.reservedUsd), 0),
      repeatDifferences: differences, repeatIncomparable: incomparable,
    };
  }));
writeFileSync(`${OUT}/r27-statistics.json`, JSON.stringify(statistics, null, 2) + "\n");
const verification = JSON.parse(readFileSync(`${OUT}/r27-final-verification.json`, "utf8"));
const lines = [
  "# R-27: frozen Arm B versus v2a-draft1",
  "",
  "## Outcome",
  "",
  `- Completed **${calls.length}/132** authorised calls: 120 main comparisons and 12 separately labelled guard-simulation comparisons.`,
  `- Requested model: **${manifest.requestedModel}**. Served model(s): **${[...new Set(calls.map(call => call.servedModel).filter(Boolean))].join(", ")}**; retained per call.`,
  `- Estimated cost from reported tokens: **US$${final.actualCostUsd.toFixed(6)}**. Conservative total including full reservations for unreported calls: **US$${final.budgetUsed.toFixed(6)}**, below the **US$0.60** cap.`,
  `- ${calls.filter(call => call.status !== 200).length} request failure(s); ${failures.length} parse failure(s). No retries or replacement calls were made.`,
  "- No floor, guard verdict override, unsupported-Ask conversion, response cache or accuracy scoring was used.",
  "- The main CSV retains the raw model verdict, reason and missing_fact even when the response fails parsing. Request failures have REQUEST_FAILED and blank token cells, not invented verdicts or usage. Parser acceptance is in the separate parser-status CSV.",
  "",
  "## Hashes and settings",
  "",
  "| Input | SHA-256 |",
  "|---|---|",
  `| Frozen prompt, identical to production constant | \`${manifest.frozenPromptHash}\` |`,
  `| v2a-draft1 | \`${manifest.candidatePromptHash}\` |`,
  `| Original structured input | \`${manifest.inputHash}\` |`,
  `| Approved revised input | \`${manifest.revisedInputHash}\` |`,
  "",
  "- Generation: temperature 0, thinkingLevel minimal, maxOutputTokens 1,024, responseMimeType application/json. Production buildJudgeBody constructs every body. Each paired request is verified identical apart from system text.",
  "- Evaluation schema extends the guard-scoped missing_fact enum with print_colours and permits Ask; production schema and user text remain unchanged.",
  "- Serial requests, 5-second start spacing, production 6-second request deadline. Each look is called once per prompt/run/variant; there are no parse retries.",
  "- Main production exporter output is unchanged. For only P01/P02/P03 in the additional variant, only the exported guard missing array is replaced with [\"print_colours\"]. The label is **evaluation-only: simulates the R-29 guard**.",
  "- The separate production no-Ask instruction remains unchanged in that variant, and pass remains the original guard boolean. This is the requested diagnostic simulation, not a fully implemented future guard.",
  "",
  "## Cost and latency",
  "",
  "Standard prices verified on 20 November 2026: US$0.75/M input and US$3.75/M output, including thinking. Source: https://ai.google.dev/gemini-api/docs/pricing#gemini-3.6-flash . These are served-version estimates, not an invoice.",
  `Token-counter requests: **${manifest.tokenCounterRequests}** (not generation). Before each generation call the harness reserved its counted input plus 1,024 input-buffer tokens and 2,048 output/thinking tokens. Missing usage retains that entire reservation.`,
  "P50/P95 use nearest-rank across all attempted calls, including request failures. Means below divide reported cost by attempts; when usage is absent, the conservative bound is also shown.",
  "",
  "| Variant | Prompt | Calls | Raw verdicts | Parser accepted | Parse failures | Request failures | Input tokens | Output incl. thinking | P50 ms | P95 ms | Mean reported cost/call | Reported cost | Conservative bound |",
  "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...statistics.map(s => `| ${s.variant} | ${s.prompt} | ${s.calls} | ${s.rawVerdicts} | ${s.parserAccepted} | ${s.parseFailures} | ${s.requestFailures} | ${s.inputTokens} | ${s.outputTokens} | ${s.p50Ms} | ${s.p95Ms} | $${s.meanReportedCostPerCallUsd.toFixed(6)} | $${s.reportedCostUsd.toFixed(6)} | $${s.conservativeCostBoundUsd.toFixed(6)} |`),
  "",
  "## Repeat-run verdict differences",
  "",
  "Computed from the raw returned verdicts, including Ask responses rejected for missing_fact. Not accuracy or a comparison to expectations.",
  ...statistics.map(s => `- **${s.variant}, ${s.prompt}:** ${s.repeatDifferences.join(", ") || "none"}. Pairs without two readable model verdicts: ${s.repeatIncomparable.join(", ") || "none"}.`),
  "",
  "## Failures",
  "",
  ...failures.map(failure => `- ${failure.variant}; ${failure.prompt}; ${failure.look_id}; run ${failure.run}: ${failure.cause}. Raw text retained in r27-parse-failures.json and the full JSONL.`),
  ...calls.filter(call => call.status !== 200).map(call => `- Request failure: ${call.variant}; ${call.prompt}; ${call.look_id}; run ${call.run}; HTTP ${call.status ?? "unavailable"}; ${call.error}. Usage unreported: the full $${call.reservedUsd.toFixed(6)} reservation remains charged against the cap.`),
  "",
  "## Input conversion and guard findings",
  "",
  "- **No builder rejection or remaining input-fact loss** after the approved corrections. All 30 selections, briefs and constraints used judgeRequestSchema, production selection validation, profileJudgeConstraints, judgeGuard, exportJudgeText and buildJudgeBody.",
  "- User-approved skirt → midi-skirt substitutions only for O01, O03, O04, O06, O13, O14, O16, P02, P03. Production finding, not fixed: a generic skirt exports as **Name: bottom**.",
  "- A01 smart → smart-casual, explicitly approved. No smart enum was added to production.",
  "- The attachment has no item category field. Exact-name mapping assigns real app categories: pumps/loafers/flats/heels/sneakers/sandals → shoes; bag/clutch → bag; necklace/earrings/statement-earrings/bracelet/watch/gele → jewelry; blouse/shirt/top/t-shirt → top; midi-skirt/trousers/jeans/wrapper → bottom; gown/dress → dress; blazer → outerwear.",
  "- lace blouse and lace gown split into blouse/gown plus Fabric: lace, preserving the stated material without inferring a lace type or quality.",
  "- Null optional brief fields are omitted in the route request, then exported as null. Owambe requires role and aso-ebi choices: source null uses not-sure, exported as role not-sure and assigned_set unknown, never invented guest/none.",
  "- Selection occasion maps work/interview/casual/date/owambe to work/interview/casual/date-dressy/traditional-event; the actual brief context is preserved.",
  "- **R01–R05:** guard missing contains your role at this occasion and assigned aso-ebi. **S01:** guard failure is A selected piece uses a colour the client never wears. All other 24 main guards pass; no flags were raised.",
  "",
  "## Verification and scope",
  "",
  "- Ten isolated evaluation-harness tests passed, including exact approved input revisions, fact preservation, unchanged production text, simulation isolation, extended schema/parser and budget boundaries.",
  "- Four existing test files passed: checkLookJudge, checkLookJudgePayloadMatrix, checkLookGuard and checkLookFloor. These use mocks; no extra generation calls.",
  "- Typecheck and targeted lint passed. git diff --check passed.",
  `- All 53 frozen checksums passed before and after. Byte hashes of **${verification.trackedFilesOutsideEvaluationCompared} tracked files outside the evaluation folder** are unchanged; no added/modified/deleted files outside that folder appear in Git status.`,
  "- Frozen prompt, guard, floor, classifier, Recommendation Engine v3.7 and all production files are unchanged. No environment value, feature flag, database, migration or deployment was changed.",
  "",
  "## Outputs",
  "",
  "- Main: docs/reports/judge-experiment/r27-probe.csv",
  "- Additional simulation: docs/reports/judge-experiment/r27-probe-r29-guard.csv",
  "- Exact system text, per-look bodies, responses, guard output, usage and reservations: r27/r27-probe.jsonl",
  "- Parser diagnostics: r27/r27-parser-status.csv and r27/r27-parse-failures.json",
  "- Machine-readable statistics and verification: r27/r27-statistics.json and r27/r27-final-verification.json",
  "",
  "## Deviations",
  "",
  "- The user approved increasing the original 120-call limit to 132, with the US$0.60 limit retained.",
  "- The user approved the nine midi-skirt substitutions, A01 dress-code conversion, and the precisely scoped three-look guard simulation. The original attachments remain unchanged.",
  "- Schema extension and raw print_colours Ask parsing are evaluation-only. No other production behaviour was changed.",
  "- Invalid responses were not silently replaced, retried or scored. Raw verdicts and parser acceptance are reported separately.",
  "- No physical-device verification or accuracy claim is made.",
];
writeFileSync(`${OUT}/r27-probe-report.md`, lines.join("\n") + "\n");
console.log(JSON.stringify({statistics, calls: calls.length, reportedCostUsd: final.actualCostUsd, conservativeBoundUsd: final.budgetUsed}, null, 2));
