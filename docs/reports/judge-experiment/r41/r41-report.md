# R-41 — draft 3 on Set 4 and Set 5

Draft 3 SHA-256: `bbae0c6095f061e151e2b567fe95dff88ecd213882c2ed5d9721db0902facae7`. Set 5 input SHA-256: `2a5847daf4624bd6f0a7591bda50dd9dae40398f78c2e2497e9629cdaf03045b`. Frozen prompt SHA-256: `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`.
Requested model: `gemini-3.5-flash`; served model(s): gemini-3.6-flash.
Calls: 286; estimated cost (usage when reported, full reservation otherwise): $1.104580; settled reservation total: $1.104580; stop: complete.
Preflight: 108 Set 4 payloads and 35 Set 5 payloads per pass; 286 planned calls. Set 4 fact audits: 108/108 pass. Set 5 builder: 35/35 pass. All Ask schemas are gated by non-empty guard missing facts. Print-colours switch is evaluation-only ON; Can't-judge switch is OFF in the harness; no model outputs were suppressed.

| Set | Run | rows / calls | Works / Almost / Rethink / Ask | Parse fails | Request fails | Transport retries | Unsupported Ask | Floor changes | P50 / P95 ms | Input / output / thinking / total tokens | Cost | Served |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---|---:|---|
| Set4 | 1 | 108 / 108 | 59 / 26 / 18 / 5 | 0 | 0 | 0 | 0 | 0 | 1299 / 2023 | 538862 / 3435 / 0 / 542297 | $0.417028 | gemini-3.6-flash |
| Set4 | 2 | 108 / 108 | 59 / 26 / 18 / 4 | 1 | 0 | 0 | 1 | 0 | 1282 / 1818 | 538862 / 3423 / 0 / 542285 | $0.416983 | gemini-3.6-flash |
| Set5 | 1 | 35 / 35 | 19 / 16 / 0 / 0 | 0 | 0 | 0 | 0 | 0 | 1267 / 1505 | 174932 / 1100 / 0 / 176032 | $0.135324 | gemini-3.6-flash |
| Set5 | 2 | 35 / 35 | 18 / 17 / 0 / 0 | 0 | 0 | 0 | 0 | 0 | 1292 / 2281 | 174932 / 1079 / 0 / 176011 | $0.135245 | gemini-3.6-flash |

## Missing facts and parser notes

Accepted `missing_fact` values:

| Set | Run | `denomination` | `assigned_set` | `announced_colours` | Other |
|---|---:|---:|---:|---:|---|
| Set4 | 1 | 2 | 2 | 1 | None |
| Set4 | 2 | 2 | 1 | 1 | None |
| Set5 | 1 | 0 | 0 | 0 | None |
| Set5 | 2 | 0 | 0 | 0 | None |

There was **one parse failure**, Set4 W6-C run 2. It returned Ask with
`missing_fact: null` despite the guard missing `assigned aso-ebi`; the
production parser rejected it. It was not retried because retries were
authorised only for transport timeouts. No HTTP/request failures or transport
timeouts occurred.

The production parser trimmed four 16-word reasons to 15 words and accepted
all four responses: Set4 B28 run 1, Set4 W2-C run 2, and Set5 L04 and L13
run 2. This is not counted as a parse failure.

Floor replay changes: 0. Expected zero; see CSV rows for detail.
Unstable between repeated runs: 4.
- Set4 W1-B: Works → Almost
- Set4 W6-C: Ask → null
- Set4 B06 (fabric stripped): Almost → Works
- Set5 L03: Works → Almost

No accuracy scoring was performed.
