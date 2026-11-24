# R-44 — draft 3b on Set 4 and Set 5

Draft 3b SHA-256: `a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001`. Set 5 input SHA-256: `2a5847daf4624bd6f0a7591bda50dd9dae40398f78c2e2497e9629cdaf03045b`. Frozen prompt SHA-256: `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`.
Requested model: `gemini-3.5-flash`; served model(s): gemini-3.6-flash.
Calls: 286; estimated cost (usage when reported, full reservation otherwise): $1.106819; settled reservation total: $1.106819; stop: complete.
Preflight: 108 Set 4 payloads and 35 Set 5 payloads per pass; 286 planned calls. Set 4 fact audits: 108/108 pass. Set 5 builder: 35/35 pass. All Ask schemas are gated by non-empty guard missing facts. Print-colours switch is evaluation-only ON; Can't-judge switch is OFF in the harness; no model outputs were suppressed.

| Set | Run | rows / calls | Works / Almost / Rethink / Ask | Parse fails | Request fails | Transport retries | Unsupported Ask | Floor changes | P50 / P95 ms | Input / output / thinking / total tokens | Cost | Served |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---|---:|---|
| Set4 | 1 | 108 / 108 | 56 / 26 / 22 / 4 | 0 | 0 | 0 | 0 | 0 | 1285 / 1512 | 538862 / 3731 / 0 / 542593 | $0.418138 | gemini-3.6-flash |
| Set4 | 2 | 108 / 108 | 56 / 27 / 21 / 4 | 0 | 0 | 0 | 0 | 0 | 1267 / 1558 | 538862 / 3661 / 0 / 542523 | $0.417875 | gemini-3.6-flash |
| Set5 | 1 | 35 / 35 | 21 / 14 / 0 / 0 | 0 | 0 | 0 | 0 | 0 | 1238 / 1419 | 174932 / 1135 / 0 / 176067 | $0.135455 | gemini-3.6-flash |
| Set5 | 2 | 35 / 35 | 20 / 15 / 0 / 0 | 0 | 0 | 0 | 0 | 0 | 1248 / 2096 | 174932 / 1107 / 0 / 176039 | $0.135350 | gemini-3.6-flash |

Floor replay changes: 0. Expected zero; see CSV rows for detail.
Unstable between repeated runs: 10.
- Set4 W1-B (fabric stripped): Works → Almost
- Set4 B02: Works → Almost
- Set4 B06: Almost → Works
- Set4 B08: Works → Almost
- Set4 B12: Almost → Works
- Set4 B24: Rethink → Almost
- Set4 B24 (fabric stripped): Almost → Works
- Set5 L06: Works → Almost
- Set5 L20: Works → Almost
- Set5 L21: Almost → Works

No accuracy scoring was performed.

## Settings, hashes and preflight

- The attached draft 3b was used byte for byte. Its 170 non-empty lines have exactly the same wording and multiplicity as draft 3; only their ordering and blank lines differ.
- Settings: temperature 0, minimal thinking, JSON response schema, 1,024 maximum output tokens, 6-second timeout, serial calls with at least 5 seconds between call starts. No retry was needed.
- The production builder chain was reused through the existing R-34 and R-35 preparation functions. No guard override, Can't-judge short circuit or live floor override was applied to the raw model verdicts. Floor results were computed offline for reporting.
- Set 4 source hashes: Set 4A `43571913dd3068f1ee86a0ceebd7da01e74ff02d4554f0b0cf558d54bb9e985d`; Set 4B `dc9543e535a32d6aea784db0a4ef86e30016e68c4a593bb5fefbcfc4dce460d1`.
- The 108-body baseline manifest remains `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486`.
- Set 4 comprises 54 looks, each with full-fabric and fabric-stripped payloads: 108 input variants. Set 5 comprises 35 payloads, including L34 and L35, both of which reached the model in both runs.

| Preflight | Unique payloads per run | Passed | Failed |
|---|---:|---:|---:|
| Set 4 builder and fact audit | 108 | 108 | 0 |
| Set 5 builder and fact audit | 35 | 35 | 0 |

## Parser and missing facts

All 286 calls returned HTTP 200, finish reason STOP, and parser-accepted responses. There were no rejected responses to retain.

| Set | Run | denomination | assigned_set | Other accepted missing facts |
|---|---:|---:|---:|---|
| Set 4 | 1 | 2 | 2 | None |
| Set 4 | 2 | 2 | 2 | None |
| Set 5 | 1 | 0 | 0 | None |
| Set 5 | 2 | 0 | 0 | None |

The production parser trimmed five overlong reasons and accepted their verdicts: Set 4 B01 run 1 (16 words), B20 fabric-stripped run 1 (16), B22 run 1 (17), B25 run 1 (16), and Set 5 L01 run 1 (16). Each accepted reason was reduced to 15 words. These are not parse failures. Original response text remains in the JSONL.

## Usage and price basis

- Generation calls: **286 / 300**. Additional non-generation token-count preflight requests: **143**.
- Reported input tokens: **1,427,588**.
- Reported candidate/output tokens: **9,634**. Reported thinking tokens: **0**.
- Reported total tokens: **1,437,222**.
- Estimated cost: **US$1.1068185 / US$1.30**.
- Prices reused from R-34/R-35: US$0.75 per million input tokens and US$3.75 per million output tokens, including thinking. These are the prior recorded pricing basis, not freshly verified prices or an invoice.
- A token-count-based input reservation plus all 1,024 possible output tokens was checked before each generation call. Neither cap fired.

## Verification and files

- `node scripts/validate-benchmark-fixtures.mjs`: passed, including all **53 frozen-file checksums**.
- `npx tsx scripts/check-r22-payloads.ts --verify`: passed, all **108 full model bodies** matched the baseline manifest.
- No tracked existing file changed (`git diff` and staged diff were empty). New files are confined to `docs/reports/judge-experiment/r44/`.
- No production file, prompt source, floor, classifier, v3.7, database, environment value or flag was changed. Nothing was deployed.
- Outputs: `r44.csv` (286 result rows), `r44-run.jsonl` (manifest, every raw call, every result and final summary), `r44-preflight.json`, and this report.
- No application tests, browser tests or device verification were needed or claimed for this evaluation-only run.

## Deviations

No experimental changes beyond the approved prompt ordering. The R-41 harness was reused from a temporary evaluation copy; the project harness was not edited. Pricing remains an estimate using the same recorded rates as R-41. No accuracy or gold-label scoring was performed.
