import assert from "node:assert/strict";
import { decisiveMissingAsk } from "../server/checkLookDecisiveMissingAsk";
import type { CheckLookBrief } from "../lib/checkLookGuard";

const cases: { brief: CheckLookBrief; label: string; fact: string }[] = [
  ...(["traditional-wedding", "owambe", "naming-ceremony"] as const).map(context => ({
    brief: { context, role: "guest" as const, asoEbiGroupId: "not-sure" as const },
    label: "assigned aso-ebi", fact: "assigned_set",
  })),
  {
    brief: { context: "funeral", announcedColours: { kind: "none" }, assignedGroupId: "not-sure" },
    label: "assigned funeral set", fact: "assigned_set",
  },
  ...([{ kind: "not-sure" }, { kind: "colours", values: [] }] as const).map(announcedColours => ({
    brief: { context: "funeral" as const, announcedColours: { ...announcedColours,
      ...(announcedColours.kind === "colours" ? { values: [] } : {}),
    }, assignedGroupId: "none" as const } as CheckLookBrief,
    label: "announced funeral colours", fact: "announced_colours",
  })),
];
for (const { brief, label, fact } of cases) {
  assert.deepEqual(decisiveMissingAsk("Works", brief, [label], true), { label, missingFact: fact });
  for (const verdict of ["Almost", "Rethink", "Ask"]) {
    assert.equal(decisiveMissingAsk(verdict, brief, [label], true), null);
  }
  assert.equal(decisiveMissingAsk("Works", brief, [label], false), null);
  assert.equal(decisiveMissingAsk("Works", brief, [], true), null, "the guard label is required");
}
const funeralNone: CheckLookBrief = {
  context: "funeral", announcedColours: { kind: "none" }, assignedGroupId: "none",
};
assert.equal(decisiveMissingAsk("Works", funeralNone,
  ["assigned funeral set", "announced funeral colours"], true), null);
assert.equal(decisiveMissingAsk("Works", {
  ...funeralNone, announcedColours: { kind: "colours", values: ["black"] },
}, ["announced funeral colours"], true), null);
assert.equal(decisiveMissingAsk("Works", {
  context: "owambe", role: "guest", asoEbiGroupId: "none",
}, ["assigned aso-ebi"], true), null);
assert.equal(decisiveMissingAsk("Works", {
  context: "owambe", role: "guest", asoEbiGroupId: "11111111-1111-4111-8111-111111111111",
}, ["assigned aso-ebi"], true), null, "a supplied set must not be re-asked");
for (const context of ["work", "casual", "event", "wedding", "church"] as const) {
  assert.equal(decisiveMissingAsk("Works", { context } as CheckLookBrief,
    ["assigned aso-ebi", "assigned funeral set", "announced funeral colours",
      "church denomination", "hem position", "back/strap coverage", "Pentecostal modesty",
      "sleeve length required by your coverage preference"], true), null);
}
assert.equal(decisiveMissingAsk("Works", funeralNone, ["assigned aso-ebi"], true), null);
assert.equal(decisiveMissingAsk("Works", {
  context: "owambe", role: "guest", asoEbiGroupId: "not-sure",
}, ["assigned funeral set"], true), null);
console.log("Decisive-missing Ask: contexts, answers, guard labels, verdicts and switch passed");
