# R-34 — Set 4 prompt regression

## Preflight

| Arm | Print-colour setting | Payloads per pass | Baseline-body match | Fact audit | Guard missing | Guard flags |
|---|---|---:|---:|---:|---:|---:|
| F, frozen prompt | OFF | 108 | 108/108 | 108 pass, 0 fail | 8/108 | 0 |
| D2, draft 2 | ON (evaluation harness only) | 108 per run | Not expected; the enabled switch changes exported text | 108 pass, 0 fail | 8/108 | 0 |

Each 108-payload pass contains the 24 Set 4A looks and 30 Set 4B looks, each with its full-fabric and fabric-stripped input. D2 run 2 used the same 108 inputs as run 1. Every input passed the production-builder fact audit; no look was rejected. The F request-body manifest matched the stored SHA-256 exactly. The supplied hem and back/strap facts were carried through; there were no supplied sleeve-lining facts. The only intentional omissions were formality (excluded by the R-14 contract) and fabric in the fabric-stripped cases. Across the exported Items lines checked, no other supplied fact was lost.

## Hashes and run settings

- Frozen Arm B prompt: `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` (verified from the production constant before and after the run).
- Candidate `v2a-draft2`: `bd111899e91fda0ca10182b1a1e079de0c8d20203ccec56524f8a90de9d18c7d`.
- Stored 108-body manifest: `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486`; expected `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486`.
- Set 4A input: `43571913dd3068f1ee86a0ceebd7da01e74ff02d4554f0b0cf558d54bb9e985d`.
- Set 4B input: `dc9543e535a32d6aea784db0a4ef86e30016e68c4a593bb5fefbcfc4dce460d1`.

All bodies were built with the production validation, profile constraints, guard, exporter and body builder. F used the frozen prompt and print-colour switch OFF; D2 used the candidate prompt and the switch ON only in the harness. Temperature 0, minimal thinking, JSON schema response, 1,024 maximum output tokens, 6-second timeout and serial calls at 5-second spacing. The requested model was `gemini-3.5-flash`; every successful response reported `gemini-3.6-flash`. Costs are estimates at $0.75/M input and $3.75/M output, the R-35 Gemini 3.6 Flash Standard price basis; they are not an invoice.

## Results

Verdicts are raw, parser-accepted model verdicts before the floor. Counts are Works / Almost / Rethink / Ask.

| Arm | Run | Result rows | Generation calls | Retries | Parse failures | Failed request attempts | Verdict counts | P50 / P95 ms | Prompt / candidate / thinking / total tokens | Estimated cost |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| F | 1 | 108 | 110 | 2 | 0 | 2 | 47 / 31 / 24 / 6 | 1280 / 2422 | 262154 / 3483 / 0 / 265637 | $0.221023 |
| D2 | 1 | 108 | 110 | 2 | 0 | 2 | 65 / 24 / 17 / 2 | 1344 / 2221 | 534530 / 3427 / 0 / 537957 | $0.428873 |
| D2 | 2 | 108 | 108 | 0 | 0 | 0 | 65 / 24 / 17 / 2 | 1263 / 1927 | 534530 / 3404 / 0 / 537934 | $0.413662 |
| D2 | combined | 216 | 218 | 2 | 0 | 2 | 130 / 48 / 34 / 4 | 1289 / 1957 | 1069060 / 6831 / 0 / 1075891 | $0.842535 |
| Total | all runs | 324 | 328 | 4 | 0 | 4 | 177 / 79 / 58 / 10 | — | 1,331,214 / 10,314 / 0 / 1,341,528 | $1.063559 |

The four initial request failures were 6-second transport timeouts: F `W1-A` (fabric stripped) and `W3-A` (full), D2 run 1 `W1-D` (full) and `W6-A` (full). Each was retried once and recovered. There were no terminal request failures, no parse failures and no rejected response texts. The total was 328 generation calls, below the 540-call cap; estimated conservative spend was $1.0635585, below the $2.00 cap. The spend estimate includes a full per-call reserve for timed-out calls without usage metadata.

Ask results were all supported by a non-empty guard missing list. Missing-fact values: F — `announced_colours` (2 rows), `assigned_set` (2), `denomination` (2); D2 run 1 — `denomination` (2); D2 run 2 — `denomination` (2). The unsupported-Ask retry did not fire. No accuracy was calculated and no stylist ratings or gold labels were read.

## Floor replay

The production floor was applied after parsing to every result. It changed **0 of 324** verdicts. `r34-floor-changes.csv` therefore contains only its header row.

## Verdict comparisons

D2 run 1 differed from F on 29 input-condition rows; D2 run 2 differed from F on 28. The two D2 runs differed on 6 rows. These comparisons are unfloored model verdicts; all rows parsed successfully and none was changed by the floor. `stripped` means the fabric field was removed.

| Input | Look | Fabric | Comparison | F | D2 | Run 1 | Run 2 |
|---|---|---|---|---|---|---|---|
| looks4a_v2_1794442011359.json | W1-B | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-B | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-B | stripped | D2 run 1 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-B | stripped | D2 run 2 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-C | stripped | D2 run 1 vs F | Rethink | Almost |  |  |
| looks4a_v2_1794442011359.json | W1-C | stripped | D2 run 2 vs F | Rethink | Almost |  |  |
| looks4a_v2_1794442011359.json | W1-D | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-D | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-D | stripped | D2 run 1 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W1-D | stripped | D2 run 1 vs run 2 |  |  | Works | Almost |
| looks4a_v2_1794442011359.json | W2-B | full | D2 run 1 vs F | Almost | Rethink |  |  |
| looks4a_v2_1794442011359.json | W2-B | full | D2 run 1 vs run 2 |  |  | Rethink | Almost |
| looks4a_v2_1794442011359.json | W3-C | stripped | D2 run 1 vs F | Almost | Rethink |  |  |
| looks4a_v2_1794442011359.json | W3-C | stripped | D2 run 2 vs F | Almost | Rethink |  |  |
| looks4a_v2_1794442011359.json | W3-D | full | D2 run 1 vs F | Ask | Almost |  |  |
| looks4a_v2_1794442011359.json | W3-D | full | D2 run 2 vs F | Ask | Almost |  |  |
| looks4a_v2_1794442011359.json | W3-D | stripped | D2 run 1 vs F | Ask | Almost |  |  |
| looks4a_v2_1794442011359.json | W3-D | stripped | D2 run 2 vs F | Ask | Rethink |  |  |
| looks4a_v2_1794442011359.json | W3-D | stripped | D2 run 1 vs run 2 |  |  | Almost | Rethink |
| looks4a_v2_1794442011359.json | W4-B | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W4-B | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4a_v2_1794442011359.json | W6-C | full | D2 run 1 vs F | Ask | Works |  |  |
| looks4a_v2_1794442011359.json | W6-C | full | D2 run 2 vs F | Ask | Works |  |  |
| looks4a_v2_1794442011359.json | W6-C | stripped | D2 run 1 vs F | Ask | Works |  |  |
| looks4a_v2_1794442011359.json | W6-C | stripped | D2 run 2 vs F | Ask | Works |  |  |
| looks4b_1794695292968.json | B01 | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B01 | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B02 | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B02 | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B04 | full | D2 run 1 vs F | Works | Almost |  |  |
| looks4b_1794695292968.json | B04 | full | D2 run 2 vs F | Works | Almost |  |  |
| looks4b_1794695292968.json | B04 | stripped | D2 run 1 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B04 | stripped | D2 run 2 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B05 | full | D2 run 1 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B05 | full | D2 run 2 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B05 | stripped | D2 run 1 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B05 | stripped | D2 run 2 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B06 | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B06 | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B06 | stripped | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B06 | stripped | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B07 | full | D2 run 1 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B07 | full | D2 run 2 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B07 | stripped | D2 run 1 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B07 | stripped | D2 run 2 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B09 | full | D2 run 1 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B09 | full | D2 run 2 vs F | Rethink | Works |  |  |
| looks4b_1794695292968.json | B09 | stripped | D2 run 2 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B09 | stripped | D2 run 1 vs run 2 |  |  | Rethink | Almost |
| looks4b_1794695292968.json | B17 | full | D2 run 1 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B17 | full | D2 run 2 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B18 | stripped | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B18 | stripped | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B22 | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B22 | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B22 | stripped | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B22 | stripped | D2 run 1 vs run 2 |  |  | Almost | Works |
| looks4b_1794695292968.json | B24 | full | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B24 | full | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B24 | stripped | D2 run 1 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B24 | stripped | D2 run 2 vs F | Almost | Works |  |  |
| looks4b_1794695292968.json | B26 | full | D2 run 1 vs F | Rethink | Almost |  |  |
| looks4b_1794695292968.json | B26 | full | D2 run 1 vs run 2 |  |  | Almost | Rethink |

## Verification and files

- Post-run `check-r22-payloads.ts --verify`: **PASS**, all 108 frozen bodies match the stored baseline.
- Pre-run and post-run benchmark validator: **PASS** both times; all 53 frozen checksums intact.
- Production frozen prompt computed hash: `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`; unchanged.
- `npm run typecheck`: **PASS**. ESLint on the evaluation harness: **PASS**. No product test suite was run; this task only added an evaluation harness and generated evaluation outputs.
- No production, prompt, floor, classifier, v3.7, database or environment changes were made. The only working-tree additions are under `docs/reports/judge-experiment/r34/`. The 1,183 paths in the pre-run hash snapshot were byte-identical after the run. The snapshot excluded the existing parent `docs/reports/judge-experiment/` directory; its existing sibling artifacts remain clean in Git status.
- No device verification was applicable. No accuracy scoring was performed.

Files: `r34.csv` (324 per-look rows), `r34-run.jsonl` (all 328 calls, raw responses, bodies and summaries), `r34-comparisons.csv` (63 comparison rows), `r34-floor-changes.csv` (header only), `r34-preflight.csv`, `r34-preflight.json`, and `run-r34.ts`.
