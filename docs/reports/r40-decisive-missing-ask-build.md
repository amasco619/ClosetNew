# R-40: decisive missing facts — implementation report

## Scope and switch

`CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED` defaults to OFF. The current process
configuration resolves it to `false`; no environment value was changed.
No generation calls, deployment, migration or database writes were made for
this task. The backend was restarted after the code change.

The response policy runs after the existing floor, before receipt creation
and client projection, on fresh answers and cache hits. It only converts a
surviving Works to Ask. Almost, Rethink and existing Ask results are unchanged.
Cached raw model answers are never rewritten. The guard, all N1–N9/R6 floor
switches and their logic, and the exported model text are unchanged.

## Conditions as built

Both the matching guard label and the explicit unresolved answer are required.
There is no inference from garment text or missing optional fields.

| Guard missing label | Context | Required unresolved answer | Result missing_fact |
|---|---|---|---|
| `assigned aso-ebi` | `traditional-wedding`, `owambe`, `naming-ceremony` | `asoEbiGroupId: "not-sure"` | `assigned_set` |
| `assigned funeral set` | `funeral` | `assignedGroupId: "not-sure"` | `assigned_set` |
| `announced funeral colours` | `funeral` | `announcedColours.kind: "not-sure"` or `kind: "colours", values: []` | `announced_colours` |

Explicit `none`, known colours and an actual selected group are answered.
Church questions remain under N9. Role, Pentecostal modesty, item colour,
garment type and profile-constraint missing facts are not added.
When both funeral labels are unresolved, assigned set is asked first.

## Delivery, cache, receipts and logging

Premium receives Ask, reason **“An occasion detail needs confirmation.”**,
no swap, and one existing question:

- `assigned_set`: “Has a particular set been assigned for this occasion?”
- `announced_colours`: “Has the family announced any colours?”

Free receives exactly `{"verdict":"Almost"}`: no question, reason, swap or
feedback request ID. This preserves the existing Free projection.

Showing **Can't judge** to Free instead would require an explicit
response/client projection change using the R-37 result variant, plus tests
for its reason, feedback and UI behaviour. That change was not built.
No new judge input field or prompt change would be needed for that projection.

Receipts preserve `model_verdict: "Works"` and store `final_verdict: "Ask"`.
No policy ID is added to `floor_rules`; existing floor IDs are preserved.
The structured firing log has only:

```json
{"event":"check_look_decisive_missing_ask","label":"assigned aso-ebi","context":"owambe"}
```

There is no outfit text, account ID or other personal data in that event.

## Offline replay

Command: `npx tsx scripts/replay-r40.ts`.
The replay uses the stored R-34 post-floor verdict and its matching stored
brief/guard. Exported set value `unknown` is decoded as the original
`not-sure` answer for this offline replay only.

**R-34: 4 of 324 rows change, all W6-C.**

| Look | Arm | Run | Fabric | Before | After |
|---|---|---:|---|---|---|
| W6-C | D2 | 1 | full | Works | Ask |
| W6-C | D2 | 1 | stripped | Works | Ask |
| W6-C | D2 | 2 | full | Works | Ask |
| W6-C | D2 | 2 | stripped | Works | Ask |

W3-D does not change. Its stored Almost/Rethink/Ask outcomes are outside
the Works-only policy. No accuracy was computed.

**R-35: 0 of 140 rows change.** All 140 stored guard missing lists are empty,
so the policy cannot fire regardless of any preceding floor outcome.
Both replay sets contain accepted stored verdicts for every counted row.

Full 464-row replay:
`docs/reports/judge-experiment/r40-decisive-missing-replay.csv`.

## Verification

| Check | Result |
|---|---|
| One uninterrupted `npm test` | **163 test files passed, 0 failed** |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS |
| `node scripts/validate-benchmark-fixtures.mjs` | PASS, including all **53 frozen checksums** |
| `npx tsx scripts/check-r22-payloads.ts --verify` | PASS, all **108 complete request bodies** byte-identical |
| Body manifest SHA-256 | `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486` |
| Frozen production prompt SHA-256 | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` |
| Backend restart | Serving on port 5000; startup log contains no code crash |

Tests cover every permitted label/context, the switch OFF path, Works-only
conversion, all other verdicts, none versus not-sure, known answers,
empty funeral colours, wrong contexts/labels, cache delivery without another
provider call, preservation of the raw cached Works, receipt fields without
a new floor ID, Free/Premium projections and unchanged N9 church handling.
All provider responses in route tests are mocked.

## Files changed

- `server/checkLookDecisiveMissingAsk.ts` — switch and pure response policy.
- `server/checkLookJudgeRoute.ts` — post-floor delivery conversion, fixed
  reason, structured firing event and suppression of swaps for this Ask.
- `__tests__/checkLookDecisiveMissingAsk.test.ts` — policy test matrix.
- `__tests__/checkLookJudge.test.ts` — route/cache/receipt/projection tests.
- `scripts/replay-r40.ts` — read-only replay of stored evaluations.
- `docs/reports/judge-experiment/r40-decisive-missing-replay.csv` — replay output.
- `TECHNICAL.md` — delivery semantics and Free projection.
- `docs/reports/r40-decisive-missing-ask-build.md` — this report.

## Not verified on a device

No physical-device or Expo Go interaction was performed. No live provider
generation, live receipt insert or enabled-switch production behaviour was
tested. The switch remains OFF.

## Deviations

None. No changes were made to the guard, floor, prompts, classifier, v3.7,
frozen fixtures, judge input contract, environment values or database schema.
