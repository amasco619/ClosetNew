# R-27: frozen Arm B versus v2a-draft1

## Outcome

- Completed **132/132** authorised calls: 120 main comparisons and 12 separately labelled guard-simulation comparisons.
- Requested model: **gemini-3.5-flash**. Served model(s): **gemini-3.6-flash**; retained per call.
- Estimated cost from reported tokens: **US$0.343643**. Conservative total including full reservations for unreported calls: **US$0.389315**, below the **US$0.60** cap.
- 4 request failure(s); 4 parse failure(s). No retries or replacement calls were made.
- No floor, guard verdict override, unsupported-Ask conversion, response cache or accuracy scoring was used.
- The main CSV retains the raw model verdict, reason and missing_fact even when the response fails parsing. Request failures have REQUEST_FAILED and blank token cells, not invented verdicts or usage. Parser acceptance is in the separate parser-status CSV.

## Hashes and settings

| Input | SHA-256 |
|---|---|
| Frozen prompt, identical to production constant | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` |
| v2a-draft1 | `f88df75a358f60eb07bf9cd259280725ed5d9e7326fcf88060e19921c9e64d04` |
| Original structured input | `af06604a03ce7598abe687217df55499518685d4299e72f248d1cccfd5a1e276` |
| Approved revised input | `c1e52aeb73aed6874ec74507a5983cf2fb8dfcd67dca5f6c754af6793d078ff9` |

- Generation: temperature 0, thinkingLevel minimal, maxOutputTokens 1,024, responseMimeType application/json. Production buildJudgeBody constructs every body. Each paired request is verified identical apart from system text.
- Evaluation schema extends the guard-scoped missing_fact enum with print_colours and permits Ask; production schema and user text remain unchanged.
- Serial requests, 5-second start spacing, production 6-second request deadline. Each look is called once per prompt/run/variant; there are no parse retries.
- Main production exporter output is unchanged. For only P01/P02/P03 in the additional variant, only the exported guard missing array is replaced with ["print_colours"]. The label is **evaluation-only: simulates the R-29 guard**.
- The separate production no-Ask instruction remains unchanged in that variant, and pass remains the original guard boolean. This is the requested diagnostic simulation, not a fully implemented future guard.

## Cost and latency

Standard prices verified on 20 November 2026: US$0.75/M input and US$3.75/M output, including thinking. Source: https://ai.google.dev/gemini-api/docs/pricing#gemini-3.6-flash . These are served-version estimates, not an invoice.
Token-counter requests: **66** (not generation). Before each generation call the harness reserved its counted input plus 1,024 input-buffer tokens and 2,048 output/thinking tokens. Missing usage retains that entire reservation.
P50/P95 use nearest-rank across all attempted calls, including request failures. Means below divide reported cost by attempts; when usage is absent, the conservative bound is also shown.

| Variant | Prompt | Calls | Raw verdicts | Parser accepted | Parse failures | Request failures | Input tokens | Output incl. thinking | P50 ms | P95 ms | Mean reported cost/call | Reported cost | Conservative bound |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| main | frozen | 60 | 59 | 55 | 4 | 1 | 142641 | 1800 | 1323 | 3161 | $0.001896 | $0.113731 | $0.123998 |
| main | v2a-draft1 | 60 | 57 | 57 | 0 | 3 | 254896 | 1701 | 1355 | 5306 | $0.003293 | $0.197551 | $0.232954 |
| evaluation-only: simulates the R-29 guard | frozen | 6 | 6 | 6 | 0 | 0 | 14500 | 195 | 1116 | 1609 | $0.001934 | $0.011606 | $0.011606 |
| evaluation-only: simulates the R-29 guard | v2a-draft1 | 6 | 6 | 6 | 0 | 0 | 26824 | 170 | 1190 | 2145 | $0.003459 | $0.020755 | $0.020755 |

## Repeat-run verdict differences

Computed from the raw returned verdicts, including Ask responses rejected for missing_fact. Not accuracy or a comparison to expectations.
- **main, frozen:** O02, O06. Pairs without two readable model verdicts: O17.
- **main, v2a-draft1:** O06, O09. Pairs without two readable model verdicts: O13, O19, P01.
- **evaluation-only: simulates the R-29 guard, frozen:** none. Pairs without two readable model verdicts: none.
- **evaluation-only: simulates the R-29 guard, v2a-draft1:** none. Pairs without two readable model verdicts: none.

## Failures

- main; frozen; O06; run 2: Ask requires an allowed, non-null missing_fact; model returned null. Raw text retained in r27-parse-failures.json and the full JSONL.
- main; frozen; R01; run 1: Ask requires an allowed, non-null missing_fact; model returned null. Raw text retained in r27-parse-failures.json and the full JSONL.
- main; frozen; R01; run 2: Ask requires an allowed, non-null missing_fact; model returned null. Raw text retained in r27-parse-failures.json and the full JSONL.
- main; frozen; R04; run 1: Ask requires an allowed, non-null missing_fact; model returned null. Raw text retained in r27-parse-failures.json and the full JSONL.
- Request failure: main; frozen; O17; run 1; HTTP unavailable; Request failed or exceeded the production 6-second budget. Usage unreported: the full $0.010268 reservation remains charged against the cap.
- Request failure: main; v2a-draft1; O13; run 2; HTTP unavailable; Request failed or exceeded the production 6-second budget. Usage unreported: the full $0.011798 reservation remains charged against the cap.
- Request failure: main; v2a-draft1; O19; run 1; HTTP unavailable; Request failed or exceeded the production 6-second budget. Usage unreported: the full $0.011810 reservation remains charged against the cap.
- Request failure: main; v2a-draft1; P01; run 2; HTTP unavailable; Request failed or exceeded the production 6-second budget. Usage unreported: the full $0.011796 reservation remains charged against the cap.

## Input conversion and guard findings

- **No builder rejection or remaining input-fact loss** after the approved corrections. All 30 selections, briefs and constraints used judgeRequestSchema, production selection validation, profileJudgeConstraints, judgeGuard, exportJudgeText and buildJudgeBody.
- User-approved skirt → midi-skirt substitutions only for O01, O03, O04, O06, O13, O14, O16, P02, P03. Production finding, not fixed: a generic skirt exports as **Name: bottom**.
- A01 smart → smart-casual, explicitly approved. No smart enum was added to production.
- The attachment has no item category field. Exact-name mapping assigns real app categories: pumps/loafers/flats/heels/sneakers/sandals → shoes; bag/clutch → bag; necklace/earrings/statement-earrings/bracelet/watch/gele → jewelry; blouse/shirt/top/t-shirt → top; midi-skirt/trousers/jeans/wrapper → bottom; gown/dress → dress; blazer → outerwear.
- lace blouse and lace gown split into blouse/gown plus Fabric: lace, preserving the stated material without inferring a lace type or quality.
- Null optional brief fields are omitted in the route request, then exported as null. Owambe requires role and aso-ebi choices: source null uses not-sure, exported as role not-sure and assigned_set unknown, never invented guest/none.
- Selection occasion maps work/interview/casual/date/owambe to work/interview/casual/date-dressy/traditional-event; the actual brief context is preserved.
- **R01–R05:** guard missing contains your role at this occasion and assigned aso-ebi. **S01:** guard failure is A selected piece uses a colour the client never wears. All other 24 main guards pass; no flags were raised.

## Verification and scope

- Ten isolated evaluation-harness tests passed, including exact approved input revisions, fact preservation, unchanged production text, simulation isolation, extended schema/parser and budget boundaries.
- Four existing test files passed: checkLookJudge, checkLookJudgePayloadMatrix, checkLookGuard and checkLookFloor. These use mocks; no extra generation calls.
- Typecheck and targeted lint passed. git diff --check passed.
- All 53 frozen checksums passed before and after. Byte hashes of **1155 tracked files outside the evaluation folder** are unchanged; no added/modified/deleted files outside that folder appear in Git status.
- Frozen prompt, guard, floor, classifier, Recommendation Engine v3.7 and all production files are unchanged. No environment value, feature flag, database, migration or deployment was changed.

## Outputs

- Main: docs/reports/judge-experiment/r27-probe.csv
- Additional simulation: docs/reports/judge-experiment/r27-probe-r29-guard.csv
- Exact system text, per-look bodies, responses, guard output, usage and reservations: r27/r27-probe.jsonl
- Parser diagnostics: r27/r27-parser-status.csv and r27/r27-parse-failures.json
- Machine-readable statistics and verification: r27/r27-statistics.json and r27/r27-final-verification.json

## Deviations

- The user approved increasing the original 120-call limit to 132, with the US$0.60 limit retained.
- The user approved the nine midi-skirt substitutions, A01 dress-code conversion, and the precisely scoped three-look guard simulation. The original attachments remain unchanged.
- Schema extension and raw print_colours Ask parsing are evaluation-only. No other production behaviour was changed.
- Invalid responses were not silently replaced, retried or scored. Raw verdicts and parser acceptance are reported separately.
- No physical-device verification or accuracy claim is made.
