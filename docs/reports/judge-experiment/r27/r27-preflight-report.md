# R-27 preflight history

## Approved run

The user subsequently approved **132 generation calls within US$0.60**.
The revised 30-look main sweep and the separate P01/P02/P03 diagnostic variant
completed all 132 calls under that approval. The paused states below are
historical preflight findings, not the latest execution status. Final results
are in `r27-probe-report.md` in this directory.

## Update after the input decisions

The user approved an evaluation-only revised input:
`probe-looks-revised.json` in this directory. The original attachment remains
unchanged.

- Replaced `skirt` with `midi-skirt` only in O01, O03, O04, O06, O13, O14, O16,
  P02 and P03. This length is user-supplied, not inferred by the harness.
- Replaced A01's dress code `smart` with `smart-casual`, as approved.
- Revised input SHA-256:
  `c1e52aeb73aed6874ec74507a5983cf2fb8dfcd67dca5f6c754af6793d078ff9`.
- All 30 revised looks passed schema, selection and exported-fact preflight,
  with no remaining garment information loss. The generic-skirt exporter finding
  below remains unfixed in production.
- Main-run user text remains exactly the production export. The candidate and
  frozen system prompts remain byte-identical to their attachments.
- Prepared an additional variant only for P01, P02 and P03, labelled
  `evaluation-only: simulates the R-29 guard`. Its sole user-text change is the
  exported guard's `missing` array becoming `["print_colours"]`; equality checks
  prove that Items, Brief and every other line remain unchanged.
- Important: the existing `missingFactsFromGuard` does not recognise literal
  `print_colours`. Consequently the separate exported instruction still says
  "Do not answer Ask because no allowed missing facts remain; set missing_fact
  to null." This remains untouched, as requested. The synthetic variant changes
  only `missing`, not the original `pass` boolean.
- The main run requires 120 calls. Adding three looks × two prompts × two
  repeat runs requires 12 more, or 132 in total. Generation is paused pending
  explicit resolution of the original 120-call hard cap. The US$0.60 cap
  remains unchanged. Zero generation or token-counter calls have been made.
- All 53 frozen checksums passed again after preparing the revised inputs.

## Initial preflight findings (before those decisions)

No generation or token-counter calls were made. Cost: **US$0.00**.
The production files, settings and attached inputs were not changed.
All 53 frozen checksums passed before and after preflight, as did the benchmark
validator. The production prompt constant matches the frozen attachment exactly.

## Input hashes

| Input | SHA-256 |
|---|---|
| Frozen prompt / production constant | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` |
| v2a-draft1 attachment | `f88df75a358f60eb07bf9cd259280725ed5d9e7326fcf88060e19921c9e64d04` |
| Structured 30-look input | `af06604a03ce7598abe687217df55499518685d4299e72f248d1cccfd5a1e276` |

## Real builder preflight

The evaluation harness imports the production request schema, constraint parser,
selection validator, guard, exporter and body builder. The preflight does not
invoke a route, database or model. It validates the schema and selection, then
checks exported garment labels, colours, patterns, explicit fabric modifiers,
brief values and profile constraints.

All 30 selections are structurally valid. With the provisional conversions below,
all 30 requests pass the request schema. However, nine fail the stricter
fact-preservation check. Those are **not schema rejections**.

### 1. Generic `skirt` loses information

`server/checkLookJudgeInput.ts:227–229` exports an allowlisted subtype, otherwise
the item's category. The safe-subtype list does not contain generic `skirt`.
Therefore each of these becomes `Name: bottom`:

| Look | Source garment | Exported line |
|---|---|---|
| O01 | skirt | `Name: bottom; Colour: pink; Quality: unknown; Notes: solid` |
| O03 | skirt | `Name: bottom; Colour: purple; Quality: unknown; Notes: solid` |
| O04 | skirt | `Name: bottom; Colour: burgundy; Quality: unknown; Notes: solid` |
| O06 | skirt | `Name: bottom; Colour: pink; Quality: unknown; Notes: solid` |
| O13 | skirt | `Name: bottom; Colour: red; Quality: unknown; Notes: solid` |
| O14 | skirt | `Name: bottom; Colour: orange; Quality: unknown; Notes: solid` |
| O16 | skirt | `Name: bottom; Colour: lavender; Quality: unknown; Notes: solid` |
| P02 | skirt | `Name: bottom; Colour: navy; Quality: unknown; Notes: solid` |
| P03 | skirt | `Name: bottom; Colour: green; Quality: unknown; Notes: wax-print` |

An evaluation harness cannot fix the real exporter's omission while preserving
both the exact production path and all stated facts. Choosing `mini-skirt`,
`midi-skirt` or `maxi-skirt` would invent a length.

### 2. `smart` is not an accepted route dress code

A01 contains `dress_code: "smart"`. The route accepts:

`casual`, `smart-casual`, `business`, `conservative`, `formal`, `black-tie`,
`traditional`, `other`, `not-sure`.

Source: `server/checkLookJudgeInput.ts:34–37`.

The provisional harness converts `smart` to `smart-casual`. This needs approval
before generation because the conversion is not semantically exact.

### 3. Ask schema versus production user text

The requested evaluation schema can add `print_colours` without changing
production code. However, `exportJudgeText` also exports this instruction when
the guard has no recognised missing facts:

> Do not answer Ask because no allowed missing facts remain; set missing_fact to null.

Source: `server/checkLookJudgeInput.ts:308–313`.

For P01, P02 and P03, the guard has no missing facts, so the actual production
user text forbids the print-colour questions described by the candidate system
prompt. Extending only the schema does not remove this conflict.
The harness has not modified that instruction.

## Guard results

| Looks | pass | failures | missing | flags |
|---|---|---|---|---|
| R01, R02, R03, R04, R05 | false | none | `your role at this occasion`; `assigned aso-ebi` | none |
| S01 | false | `A selected piece uses a colour the client never wears.` | none | none |
| All other 24 looks | true | none | none | none |

Owambe requires role and aso-ebi answers
(`server/checkLookJudgeInput.ts:55–59`). The input leaves both null.
Preflight uses `not-sure` for each, preserving unknown rather than inventing
guest/none. Exported values are `role: "not-sure"` and `assigned_set: "unknown"`.

S01 explicitly has an orange aversion and an orange blouse. The production
guard therefore reports a failure; it was not overridden. The request's
expectation that no guard would flag anything is not met by this input.
No model verdict or accuracy has been produced.

## Other conversions checked

- Synthetic item UUIDs are deterministic and exist only in the harness.
- The attached item objects contain name, colour and pattern, not a category.
  Exact-name mappings assign tops, bottoms, dresses, outerwear, shoes and bags;
  necklaces, earrings, bracelets, watches and gele map to `jewelry`.
- `lace blouse` becomes subtype `blouse`, fabric `lace`; `lace gown` becomes
  subtype `gown`, fabric `lace`. This preserves the stated material without
  inferring a lace type or quality.
- Brief `dress_code` maps to `dressCode`; null optional values are omitted.
- Selection occasion maps work/interview/casual/date/owambe to
  work/interview/casual/date-dressy/traditional-event respectively. Brief context
  is preserved.
- No colour or pattern was lost. No item was dropped.
- Parsed constraints additionally include the existing derived
  `minimumSleeveLength: "none"`. All supplied constraint values are preserved.

## Status and deviations

- Evaluation only: harness and exact candidate-prompt copy are under this
  evaluation directory. No file outside the evaluation directory was changed
  for R-27.
- Requested model resolved through `judgeModel()` to `gemini-3.5-flash`.
  No served model is available because no calls were sent.
- No production prompt, guard, floor, classifier, engine, contract or environment
  value was changed.
- The 120-call sweep, CSV and latency/cost results are pending resolution of the
  fact-preservation and Ask-instruction conflicts. No expectations were scored.
