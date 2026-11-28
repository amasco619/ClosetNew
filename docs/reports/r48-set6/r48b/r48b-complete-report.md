# R-48b — continuation results

**Run completed**. 169 attempts including the earlier interrupted request; 168 recorded responses; 168 accepted. Stop reason: none.

## Scope and historical incident

The original 35 F run 1 responses are byte-identical. Sequence 36 (L36 F run 1) remains an unknown provider outcome, with its full reserve counted. Sequence 37 is the single expressly authorised retry, labelled **retry after interrupted attempt, no prior response recorded**. No other call was retried, including timeouts or rejected null-Ask responses.

The earlier whole-repository hashing incident remains disclosed. Its reads cannot be certified compliant with the original no-open rule. The owner authorised continuation with named-file restrictions; that does not retroactively remove the incident. No ratings were searched for, read for analysis, scored against, or sent to the model.

## Configuration and integrity

Order: F run 1 L36 retry then L37–L42; F run 2 L01–L42; D run 1 L01–L42; D run 2 L01–L42. Requested gemini-3.5-flash, temperature 0, minimal thinking, JSON schema, max 1,024 output tokens, 6-second timeout, minimum 5-second start spacing, no cache. Served model is checked against gemini-3.6-flash after every successful call; any change or missing served model stops further calls.

Production request schema, profile constraints, guard, exporter and body builder are used. Guard-gated Ask; production R-46 parser; floor N1–N9/R6 all ON; R-40 ON after floor; R-37 only D and only offline (every look is still sent). No application/prompt/exporter/allowlist changes, database writes, persistent environment changes or deployment.

| Input | Before / after SHA-256 (identical) |
|---|---|
| fixture | `b8c2390322bc7f6f168ca075583df50f6608af54dea0f2f8c2bff5a28506879c` |
| draft | `a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001` |
| frozen | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` |

The complete named integrity/read allowlists and the frozen names of already-loaded installed runtime modules are in r48b-resume-manifest.json and copied into r48b-complete-manifest.json. The continuation makes no directory enumeration or glob queries. Explicit filesystem read checks stop the process on an unlisted read.

## Preflight

84/84 production-chain builds passed, with the saved full per-look Items/brief/guard/flags/floor/R-37/R-40 table and per-fact audit in r48b-preflight.json and r48b-preflight-table.csv. Fixture differences from the previous hash are exactly four fabric spellings: L22 dress, L31 top, L32 top, L35 top-and-skirt set, Ankara → Ankara/wax print. No other fixture field changed.

**Facts the production exporter cannot carry (outside the app fabric vocabulary)** — same 11 in each arm:
- L04 dress viscose
- L08 stilettos metallic
- L20 clutch beaded
- L20 heels metallic
- L21 clutch beaded
- L21 heels metallic
- L23 flats metallic
- L33 sneakers canvas
- L37 clutch metallic
- L37 heels metallic
- L41 sneakers canvas

Arm F intentionally does not export the print-colour extension; Arm D exports it. All other required source facts, including Ankara/wax print fabric and both L35 coordinated members, passed the saved audit.

## Counts, latency and usage

| Arm | Starts | Responses | Accepted | HTTP/transport failures | Parse failures | Timeouts | Retries | Interrupted unknown | P50 / P95 ms | Input / output tokens | Accounted USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| F | 85 | 84 | 84 | 0 | 0 | 0 | 1 | 1 | 1290 / 2052 | 204326 / 2590 | 0.16899600 |
| D | 84 | 84 | 84 | 0 | 0 | 0 | 0 | 0 | 1281 / 1627 | 421224 / 2727 | 0.32614425 |

Total accounted: **US$0.49514025 / US$1.00**; calls **169 / 220**. Reported usage estimate US$0.48910125; unknown-usage reserves US$0.00603900. Input 625550, candidate 5317, thinking 0, billed-output estimate 5317 tokens. R-46 fills: 0. Minimum observed start spacing: 5000 ms.

Cost uses the historical R-44 estimate of US$0.75/million input and US$3.75/million output, not an invoice or newly verified current tariff. Before every call the harness reserves counted input plus 512 input tokens and the full 1,024-token output limit; unknown usage consumes the full reservation. Eighty-four countTokens preflight requests preceded generation; none were repeated during continuation.

Requested model: gemini-3.5-flash. Served model(s): gemini-3.6-flash.

## Missing facts

Raw missing_fact counts: {"null":146,"sleeve_length":2,"denomination":4,"assigned_set":12,"announced_colours":4}.
Accepted/parser missing_fact counts (null includes rejected/unavailable): {"null":146,"sleeve_length":2,"denomination":4,"assigned_set":12,"announced_colours":4}.

## Unstable raw verdicts between runs

| Arm | Look | Run 1 | Run 2 |
|---|---|---|---|
| F | L12 | Ask | Rethink |
| F | L13 | Almost | Rethink |
| F | L26 | Almost | Rethink |
| F | L37 | Almost | Works |
| D | L12 | Almost | Ask |
Unassessable pairs: none.

## Offline rules that changed a verdict

| Arm | Run | Look | Raw | After floor | Floor IDs | R-40 | R-37 | Final |
|---|---:|---|---|---|---|---|---|---|
| D | 1 | L34 | Almost | Almost | — | — | true | Can't judge |
| D | 2 | L34 | Almost | Almost | — | — | true | Can't judge |

## All raw and final verdicts

| Look | F run 1 raw → final | F run 2 raw → final | D run 1 raw → final | D run 2 raw → final |
|---|---|---|---|---|
| L01 | Works → Works | Works → Works | Works → Works | Works → Works |
| L02 | Almost → Almost | Almost → Almost | Works → Works | Works → Works |
| L03 | Works → Works | Works → Works | Works → Works | Works → Works |
| L04 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L05 | Works → Works | Works → Works | Works → Works | Works → Works |
| L06 | Works → Works | Works → Works | Works → Works | Works → Works |
| L07 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L08 | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink |
| L09 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L10 | Works → Works | Works → Works | Works → Works | Works → Works |
| L11 | Works → Works | Works → Works | Works → Works | Works → Works |
| L12 | Ask → Ask | Rethink → Rethink | Almost → Almost | Ask → Ask |
| L13 | Almost → Almost | Rethink → Rethink | Almost → Almost | Almost → Almost |
| L14 | Ask → Ask | Ask → Ask | Ask → Ask | Ask → Ask |
| L15 | Almost → Almost | Almost → Almost | Works → Works | Works → Works |
| L16 | Ask → Ask | Ask → Ask | Ask → Ask | Ask → Ask |
| L17 | Ask → Ask | Ask → Ask | Ask → Ask | Ask → Ask |
| L18 | Ask → Ask | Ask → Ask | Ask → Ask | Ask → Ask |
| L19 | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink |
| L20 | Ask → Ask | Ask → Ask | Ask → Ask | Ask → Ask |
| L21 | Works → Works | Works → Works | Works → Works | Works → Works |
| L22 | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink |
| L23 | Works → Works | Works → Works | Works → Works | Works → Works |
| L24 | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink | Rethink → Rethink |
| L25 | Works → Works | Works → Works | Almost → Almost | Almost → Almost |
| L26 | Almost → Almost | Rethink → Rethink | Almost → Almost | Almost → Almost |
| L27 | Works → Works | Works → Works | Almost → Almost | Almost → Almost |
| L28 | Works → Works | Works → Works | Works → Works | Works → Works |
| L29 | Works → Works | Works → Works | Works → Works | Works → Works |
| L30 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L31 | Works → Works | Works → Works | Almost → Almost | Almost → Almost |
| L32 | Rethink → Rethink | Rethink → Rethink | Almost → Almost | Almost → Almost |
| L33 | Works → Works | Works → Works | Works → Works | Works → Works |
| L34 | Works → Works | Works → Works | Almost → Can't judge | Almost → Can't judge |
| L35 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L36 | Works → Works | Works → Works | Almost → Almost | Almost → Almost |
| L37 | Almost → Almost | Works → Works | Works → Works | Works → Works |
| L38 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L39 | Almost → Almost | Almost → Almost | Almost → Almost | Almost → Almost |
| L40 | Works → Works | Works → Works | Works → Works | Works → Works |
| L41 | Works → Works | Works → Works | Works → Works | Works → Works |
| L42 | Works → Works | Works → Works | Works → Works | Works → Works |

## Failure records

- Sequence 36: F run 1 L36; status unknown; transport operator_stopped_process_no_response_recorded; parser not accepted; served unknown.

No accuracy scoring, stylist interpretation, tuning, filtering, or post-output reruns were performed.