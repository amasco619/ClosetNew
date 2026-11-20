// Offline verification only. This command never contacts a provider.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  prepare, preparePrintVariant, reviseApprovedInput, evaluationSchema,
} from "./run-r27-probe";
import { buildJudgeBody } from "../../../../server/checkLookJudge";
import { CHECK_LOOK_PROMPT } from "../../../../server/checkLookPrompt";

const OUT = "docs/reports/judge-experiment/r27";
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const records = readFileSync(`${OUT}/r27-probe.jsonl`, "utf8").trim().split("\n").map(line => JSON.parse(line));
const manifest = records.find(row => row.type === "manifest");
const calls = records.filter(row => row.type === "call");
const summary = records.find(row => row.type === "summary");
assert.ok(manifest && summary, "run must have both a manifest and a final summary");
assert.equal(calls.length, 132);
assert.equal(calls.filter(row => row.variant === "main").length, 120);
assert.equal(calls.filter(row => row.variant !== "main").length, 12);
assert.equal(summary.capHit, false);
assert.equal(summary.stopReason, null);
assert.ok(summary.budgetUsed <= 0.60);
assert.equal(manifest.callCap, 132);
const reservations = records.filter(row => row.type === "reservation");
assert.equal(reservations.length, calls.length);
assert.ok(reservations.every(row => row.budgetUsed <= 0.60));

const original = JSON.parse(readFileSync("attached_assets/probe-looks-structured_1795182180445.json", "utf8"));
const revised = reviseApprovedInput(original);
const prepared = revised.map(prepare);
assert.deepEqual(JSON.parse(readFileSync(`${OUT}/probe-looks-revised.json`, "utf8")), revised);
const variantLabel = "evaluation-only: simulates the R-29 guard";
const candidate = readFileSync(`${OUT}/v2a-draft1-system.txt`, "utf8");
const combinations = new Set<string>();
for (const call of calls) {
  const key = JSON.stringify([call.look_id, call.prompt, call.variant, call.run]);
  assert.ok(!combinations.has(key), `duplicate request combination: ${key}`);
  combinations.add(key);
  assert.ok(["frozen", "v2a-draft1"].includes(call.prompt));
  assert.ok(call.run === 1 || call.run === 2);
  assert.equal(call.requestedModel, manifest.requestedModel);
  if (call.status === 200) assert.equal(call.servedModel, "gemini-3.6-flash");
  const look = prepared.find(look => look.id === call.look_id)!;
  assert.ok(look, `look exists: ${call.look_id}`);
  const actualLook = call.variant === "main" ? look : preparePrintVariant(look);
  assert.ok(call.variant === "main" || call.variant === variantLabel);
  assert.deepEqual(call.guard, actualLook.guard);
  const logged = manifest.payloads.find((entry: any) =>
    entry.lookId === call.look_id && entry.prompt === call.prompt && entry.variant === call.variant);
  assert.ok(logged, `exact payload retained: ${key}`);
  const expected = buildJudgeBody(actualLook.text, true, actualLook.missingFacts);
  expected.systemInstruction.parts[0].text = call.prompt === "frozen" ? CHECK_LOOK_PROMPT : candidate;
  expected.generationConfig.responseSchema = evaluationSchema(actualLook.missingFacts);
  assert.deepEqual(logged.body, expected, `exact production-built body: ${key}`);
  assert.equal(call.payloadHash, hash(JSON.stringify(expected)));
  assert.equal(call.promptHash, hash(expected.systemInstruction.parts[0].text));
  assert.equal(typeof call.rawResponse, "string", "raw responses retained, including all failures");
}

for (let index = 1; index < calls.length; index++) {
  const previous = records.findIndex(row => row === calls[index - 1]);
  const current = records.findIndex(row => row === calls[index]);
  assert.ok(current > previous);
}
assert.ok(manifest.payloads.every((entry: any) =>
  entry.body.generationConfig.temperature === 0 &&
  entry.body.generationConfig.maxOutputTokens === 1024 &&
  entry.body.generationConfig.thinkingConfig.thinkingLevel === "minimal"));

const baseline = JSON.parse(readFileSync(`${OUT}/r27-outside-evaluation-before.json`, "utf8"));
const changedFiles = Object.entries(baseline).filter(([file, before]) => {
  const after = existsSync(file) ? hash(readFileSync(file)) : null;
  return after !== before;
}).map(([file]) => file);
const outsideChanges = execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" })
  .split("\n").filter(line => line && !line.slice(3).startsWith("docs/reports/judge-experiment/"));
assert.deepEqual(changedFiles, [], "tracked files outside evaluation are byte-identical");
assert.deepEqual(outsideChanges, [], "no added, changed or deleted file outside evaluation");
const validator = execFileSync(process.execPath, ["scripts/validate-benchmark-fixtures.mjs"], { encoding: "utf8" });
assert.match(validator, /53 frozen-file checksums/);
assert.equal(hash(CHECK_LOOK_PROMPT), "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf");
const result = {
  generationCalls: calls.length, mainCalls: 120, guardSimulationCalls: 12,
  reportedCostUsd: summary.actualCostUsd, chargedOrReservedUsd: summary.budgetUsed,
  trackedFilesOutsideEvaluationCompared: Object.keys(baseline).length,
  outsideEvaluationChanges: changedFiles, frozenValidator: validator.trim(),
  exactRequestBodiesVerified: true, onlyApprovedInputRevisions: true,
  verifiedAt: new Date().toISOString(),
};
writeFileSync(`${OUT}/r27-final-verification.json`, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
