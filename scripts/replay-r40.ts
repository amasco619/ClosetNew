// Stored outputs only: no provider, database or environment writes.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { decisiveMissingAsk } from "../server/checkLookDecisiveMissingAsk";
import type { CheckLookBrief } from "../lib/checkLookGuard";

const root = "docs/reports/judge-experiment/";
function rows(file: string): any[] {
  return readFileSync(root + file, "utf8").trim().split("\n").map(line => JSON.parse(line));
}
function briefFromExport(brief: any): CheckLookBrief {
  // The existing exported brief writes a not-sure set answer as "unknown".
  const set = brief.assigned_set === "unknown" ? "not-sure" : brief.assigned_set;
  if (brief.context === "funeral") return {
    context: "funeral", announcedColours: brief.announced_colours, assignedGroupId: set,
  };
  if (["traditional-wedding", "owambe", "naming-ceremony"].includes(brief.context)) return {
    context: brief.context, role: brief.role, asoEbiGroupId: set,
  };
  return { context: brief.context } as CheckLookBrief;
}
const r34 = rows("r34/r34-run.jsonl");
const calls = new Map(r34.filter(row => row.type === "call").map(row => [
  JSON.stringify([row.arm, row.run, row.look_id, row.strippedFabric]), row,
]));
const results = r34.filter(row => row.type === "result");
const r35 = rows("r35/r35-run.jsonl").filter(row => row.type === "call");
assert.equal(results.length, 324);
assert.equal(r35.length, 140);
const output: (string | number | boolean | null)[][] = [];
for (const row of results) {
  const call = calls.get(JSON.stringify([row.arm, row.run, row.look_id, row.stripped_fabric]));
  assert.ok(call, `Missing stored request for ${row.look_id}`);
  const before = row.floored_verdict;
  const policy = decisiveMissingAsk(before, briefFromExport(call.briefJson), call.guard.missing, true);
  output.push(["R34", row.look_id, row.arm, row.run, row.stripped_fabric,
    before, policy ? "Ask" : before, policy?.label ?? ""]);
}
for (const row of r35) {
  const before = row.parsedVerdict;
  // All R35 guard.missing lists are empty; the policy is independent of floor outcomes.
  assert.deepEqual(row.guard.missing, []);
  const policy = decisiveMissingAsk(before, briefFromExport(row.brief), row.guard.missing, true);
  output.push(["R35", row.lookId, row.arm, row.run, false,
    before, policy ? "Ask" : before, policy?.label ?? ""]);
}
const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const path = root + "r40-decisive-missing-replay.csv";
writeFileSync(path, [
  "source,look_id,arm,run,fabric_stripped,before,after,label",
  ...output.map(row => row.map(escape).join(",")),
].join("\n") + "\n");
for (const source of ["R34", "R35"]) {
  const subset = output.filter(row => row[0] === source);
  const changed = subset.filter(row => row[5] !== row[6]);
  console.log(JSON.stringify({ source, rows: subset.length, changed: changed.length,
    unacceptedStoredOutputs: subset.filter(row => !row[5]).length,
    changes: changed.map(row => ({
      look: row[1], arm: row[2], run: row[3], fabricStripped: row[4],
      before: row[5], after: row[6], label: row[7],
    })),
  }));
}
console.log(`Offline CSV: ${path}`);
