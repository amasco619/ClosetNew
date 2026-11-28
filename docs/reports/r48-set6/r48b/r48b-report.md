# R-48b — stopped run and complete preflight report

## Status and read-boundary incident

**This is not a completed or fully compliant Set 6 judge run.** The agent stopped the process after identifying that its integrity helper, projectSnapshot(), enumerated tracked files with git ls-files and read their bytes for SHA-256. It should have restricted reads to approved sources. This may have opened files covered by the user's explicit prohibition.

The file bytes read for hashing were not displayed to the agent or sent to the judge, and no ratings were used to score or tune the run. Nevertheless, the agent cannot certify that prohibited files were never opened. It did not search for such files to investigate. The second whole-repository snapshot did not run. Further generation requires the user's approval.

Started attempts: 36; completed response records: 35; interrupted request with unknown provider outcome: 1. No further calls or silent retries were made after stopping.

## Preflight

84/84 builds passed through the production request schema, profile constraints, guard, exporter and request-body builder. The only missing facts are exactly the 11 approved fabric facts, in both arms. All corrected Ankara/wax print values export, including both members of L35's confirmed co-ord. The other 38 looks' Items exports and every look's brief/guard/flags/floor/R-37/R-40 preflight results match the previous R-48 preflight.

The four fixture differences are exactly L22.items[0].fabric, L31.items[0].fabric, L32.items[0].fabric and L35.items[0].fabric, each Ankara → Ankara/wax print. No other fixture field differs.

The 84-row table is saved as r48b-preflight.json and r48b-preflight-table.csv; the per-fact audit is r48b-fact-audit.json. Original R-48 outputs were kept.

## SHA-256 verification

| Input | Before and after stopping |
|---|---|
| Corrected fixture | `b8c2390322bc7f6f168ca075583df50f6608af54dea0f2f8c2bff5a28506879c` |
| Draft 3b | `a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001` |
| Frozen arm-b-v1 | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` |

All three match the required hashes and the before-run hashes. Previous fixture SHA-256: e4d9c7e663cc497bf5d510fc4e91e3a3cade99e3709b9db262ea4d6761e0a748.

## Configuration

Declared order: F run 1 L01–L42, F run 2 L01–L42, D run 1 L01–L42, D run 2 L01–L42. Requested model gemini-3.5-flash, temperature 0, minimal thinking, JSON schema, max output 1,024 tokens, 6-second timeout, 5-second minimum spacing. Ask is guard-gated. The production R-46 parser and floor N1–N9/R6 replay run on each recorded response; R-40 follows the floor; R-37 is evaluated only for D and never suppresses an experimental model call. No cache.

Preflight R-40 marks a candidate for a hypothetical Works independently. Actual replay calls R-40 after the floor; it may not fire if a floor already changed Works.

## Partial counts and usage

| Arm | Started | Responses | Accepted | Request failures | Parse failures | Timeouts | Retries | Interrupted/unknown | P50 / P95 ms | Input / output tokens | Accounted cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| F | 36 | 35 | 35 | 0 | 0 | 0 | 0 | 1 | 1271 / 2052 | 85207 / 1096 | $0.074054 |
| D | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — / — | 0 / 0 | $0.000000 |

Recorded-response usage estimate: US$0.06801525. Full reservation for the interrupted request: US$0.006039. Total accounted against the cap: US$0.07405425. This uses the historical R-44 estimate of US$0.75/million input and US$3.75/million output tokens, not an invoice or newly verified tariff. Eighty-four separate countTokens requests completed before generation.
Served model(s) from completed responses: gemini-3.6-flash.

The interrupted L36 attempt remains unknown: it may have completed at the provider after the process stopped. It must count against calls and budget and must not be silently retried.

## Raw-verdict instability

Not assessable: neither arm has two completed runs. No accuracy interpretation was made.

## Offline rule changes among completed responses

| Arm | Look | Run | Raw | After floor | Floor IDs | R-40 | R-37 | Final |
|---|---|---:|---|---|---|---|---|---|

## All 42 looks — recorded raw → final verdicts

| Look | F run 1 | F run 2 | D run 1 | D run 2 |
|---|---|---|---|---|
| L01 | Works → Works | not run | not run | not run |
| L02 | Almost → Almost | not run | not run | not run |
| L03 | Works → Works | not run | not run | not run |
| L04 | Almost → Almost | not run | not run | not run |
| L05 | Works → Works | not run | not run | not run |
| L06 | Works → Works | not run | not run | not run |
| L07 | Almost → Almost | not run | not run | not run |
| L08 | Rethink → Rethink | not run | not run | not run |
| L09 | Almost → Almost | not run | not run | not run |
| L10 | Works → Works | not run | not run | not run |
| L11 | Works → Works | not run | not run | not run |
| L12 | Ask → Ask | not run | not run | not run |
| L13 | Almost → Almost | not run | not run | not run |
| L14 | Ask → Ask | not run | not run | not run |
| L15 | Almost → Almost | not run | not run | not run |
| L16 | Ask → Ask | not run | not run | not run |
| L17 | Ask → Ask | not run | not run | not run |
| L18 | Ask → Ask | not run | not run | not run |
| L19 | Rethink → Rethink | not run | not run | not run |
| L20 | Ask → Ask | not run | not run | not run |
| L21 | Works → Works | not run | not run | not run |
| L22 | Rethink → Rethink | not run | not run | not run |
| L23 | Works → Works | not run | not run | not run |
| L24 | Rethink → Rethink | not run | not run | not run |
| L25 | Works → Works | not run | not run | not run |
| L26 | Almost → Almost | not run | not run | not run |
| L27 | Works → Works | not run | not run | not run |
| L28 | Works → Works | not run | not run | not run |
| L29 | Works → Works | not run | not run | not run |
| L30 | Almost → Almost | not run | not run | not run |
| L31 | Works → Works | not run | not run | not run |
| L32 | Rethink → Rethink | not run | not run | not run |
| L33 | Works → Works | not run | not run | not run |
| L34 | Works → Works | not run | not run | not run |
| L35 | Almost → Almost | not run | not run | not run |
| L36 | interrupted; unknown | not run | not run | not run |
| L37 | not run | not run | not run | not run |
| L38 | not run | not run | not run | not run |
| L39 | not run | not run | not run | not run |
| L40 | not run | not run | not run | not run |
| L41 | not run | not run | not run | not run |
| L42 | not run | not run | not run | not run |

## Artifacts and scope

r48b-run.jsonl is the untouched live response log. r48b-all-attempts.jsonl contains one line per started attempt, including the interrupted attempt with explicit unknown fields. r48b-request-starts.jsonl is the original durable start ledger. r48b-results.json, r48b-verdicts.csv and r48b-summary.json preserve the partial results. manifest.json hashes every saved file except itself.

The archived run-r48b.mjs contains the unsafe integrity helper and must not be reused as-is. No application source, exporter/allowlist, prompt, frozen file, persistent environment value, database or deployment was changed. No completion or benchmark conclusion is claimed.
