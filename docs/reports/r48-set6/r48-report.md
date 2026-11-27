# R-48 — Set 6 preflight stopped before generation

## Outcome

**No judge generation calls were made.** The required preflight built all 42 looks for both arms, but the production exporter omitted supplied fabric facts in 15 source-item rows per arm (16 garment-level facts per arm because L35 expands into a top and skirt). The request says to stop before generation if any fact is missing from exported text, so the run stopped here.

The full 84-row table—including the exported Items and Brief text, guard result and flags, floor rules for a model Works, R-37 and R-40 outcomes, and per-fact audit—is saved in `r48-preflight.csv` and `r48-preflight.json`.

## Hashes checked before generation

| Input | Computed SHA-256 | Expected | Result |
|---|---|---|---|
| Set 6 structured input | `e4d9c7e663cc497bf5d510fc4e91e3a3cade99e3709b9db262ea4d6761e0a748` | same | Match |
| Draft 3b | `a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001` | same | Match |
| Frozen arm-b-v1 production prompt | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` | same | Match |

No generation call occurred, so there was no post-generation hash check to perform. The files will be checked again before any later run.

## Blocking fact audit

The exported text does not carry these source fabric values. The same omissions occur in F and D:

| Look | Source item | Fabric omitted |
|---|---|---|
| L04 | dress | viscose |
| L08 | stilettos | metallic |
| L20 | heels; clutch | metallic; beaded |
| L21 | heels; clutch | metallic; beaded |
| L22 | dress | Ankara |
| L23 | flats | metallic |
| L31 | top | Ankara |
| L32 | top | Ankara |
| L33 | sneakers | canvas |
| L35 | confirmed top-and-skirt set | Ankara on both the top and midi-skirt |
| L37 | heels; clutch | metallic; metallic |
| L41 | sneakers | canvas |

This follows from the production exporter filtering fabric through `JUDGE_FABRIC_OPTIONS` (`server/checkLookJudgeInput.ts:24, 243, 268`). The current list is built from `ALL_FABRICS` and its explicit additions (`constants/fabricOptions.ts:29–34`). It has no `viscose`, `metallic`, `beaded`, or `canvas` value; `Ankara` does not match the listed `Ankara/wax print` option. I did not replace, normalize, or infer any of these facts.

## Other preflight findings

- All 42 looks built in each arm and passed selection-composition validation: 84/84 rows, zero build or selection-validation failures.
- The only unexpected audit losses were the 15 source-item fabric omissions per arm above.
- Arm F intentionally omits six print-colour answers because its print-colour switch is OFF: L22, L31, L32, L33, L34 and L35. Arm D exported those answers. These are the requested arm difference, not an exporter loss.
- The R-37 predicate fires only in Arm D for L34 (`strict_print_with_non_neutral_plain_piece`); the model call was not made or suppressed.
- R-40 would convert a model Works on L16–L19 (`assigned funeral set`) and L20 (`assigned aso-ebi`) in both arms.
- For model Works, floor IDs present in the preflight are N1, N4, N6, N8 and N9. All N1–N9 and R6 switches were verified ON.
- The guard table records 10 looks with missing facts per arm. Ask schema gating was based on the production guard and mapped missing-fact enum.

## Calls, cost and outputs

| Measure | Result |
|---|---:|
| Generation calls | 0 |
| Token-count requests | 0 |
| Retries | 0 |
| Input/output tokens | 0 / 0 |
| Estimated cost | US$0.00 |
| Requested/served model | `gemini-3.5-flash` / none |

No `r48-run.jsonl` or verdict CSV was created because there are no model responses. No ratings, expectations, gold files or rating sheets were opened or used. No project code, prompt, environment value, database, or deployment was changed.

## To resume

The omitted values need an explicit treatment before the preflight can pass. Provide corrected supported fabric values in the fixture, or approve a separately defined production-export mapping for these exact values. I did not choose substitutions. After that is resolved, rerun the full preflight and only then consider generation calls.
