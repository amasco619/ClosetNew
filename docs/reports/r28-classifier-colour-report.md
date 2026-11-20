# R-28 — Classifier colour widening

Date: 20 November 2026  
Scope: classifier colour vocabulary, compatibility projection for Recommendation Engine v3.7, and an authorised 18-photo regression. No SQL, data backfill, deployment, or judge-prompt changes.

## 1. Existing colour definitions and validation

| Location | Role |
|---|---|
| `contexts/AppContext.tsx:248–257` | Add Item colour picker. It already offered all 26 values before this change. |
| Single/bulk Add Item client flows | Use the shared picker/classifier values directly; there is no separate client-side classifier colour remapping table. |
| `server/classify-garment.ts:442–446` | Shared server `VALID_COLOR_FAMILIES` set used by both classifier routes. It was the narrow classifier allowlist. |
| `server/classify-garment.ts:740–745` | Single-item Gemini prompt’s output list and distinctions. |
| `server/classify-garment.ts:801–816` | Single-item response validator checks `colorFamily` against the server set. |
| `server/classify-garment.ts:556–591` | `processGeminiResult` validates both `colorFamily` and optional `accentColor` against that same set. |
| `server/classify-multi-item.ts:77–78, 97–130` | Multi-item prompt uses the shared set; each detected garment then passes through `processGeminiResult`. |
| `constants/colorPerceptual.ts:76–107` | Shared HSL centroids. The eight added names already had centroids here. |
| `server/classify-garment.ts:332–358` | Server-side centroid table used to check classifier RGB/HSL consistency; it needed the same eight entries. |
| `server/checkLookJudgeInput.ts:13–20` | Separate judge-export allowlist. It already accepted the 26 picker colours; it was not changed. |
| `__tests__/classifyGarment.test.ts`, `__tests__/classifierColourContract.test.ts` | Validation, shared-centroid and parity coverage. |

The picker’s 26 values are:

`black`, `white`, `grey`, `cream`, `beige`, `camel`, `brown`, `red`, `burgundy`, `coral`, `orange`, `yellow`, `olive`, `green`, `blue`, `navy`, `lavender`, `pink`, `purple`, `teal`, `mint`, `mustard`, `gold`, `silver`, `khaki`, `maroon`.

## 2. v3.7 compatibility

The frozen v3.7 colour files were not edited. `lib/stylingWardrobe.ts:27–42` now makes a separate engine-only projection for unconfirmed classifier colours:

| Classifier colour | v3.7 projection |
|---|---|
| maroon | burgundy |
| mint | green |
| teal | blue |
| khaki | beige |
| silver | grey |

Purple, mustard and gold already exist in the v3.7 wheel, so they are passed through. Confirmed values are preserved. The canonical `garments` projection retains the actual colour, so Check my look’s server payload/judge receives the new name. `lib/checkLook.ts:65–74` uses the compatibility snapshot for its local v3.7 score. Existing AppContext and Styling Intelligence consumers already use `v37Items`.

## 3. Prompt and fixture hashes

| Prompt | Before R-28 | After R-28 |
|---|---|---|
| Single-item classifier | `8b86f72745e68a1fd6af99ed836f4ff83ff9c72f9f21ff4666321e6f421e9f2d` | `ae612a30f9c57eb0626e9a88500c7805826d49283ef7429e3ee4857dd6c521c1` |
| Multi-item classifier | `cade5474f14c6faa71ddc6c41713bb78c4b3fef2e28f571a4e3a3b67937a3b88` | `6256da1b23f0cd86e9a7a143a2fdf818388260bf47c064b755223408b458a606` |

The added prompt distinctions are: purple is deeper than lavender; teal differs from blue and green; mint is pale green; mustard is earthy yellow; gold/silver have metallic sheen unlike yellow/grey; khaki differs from beige and olive; maroon is darker and browner than burgundy.

The judge request-body manifest remains SHA-256 `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486`. All 108 Set 4A/4B bodies still match the pre-R-22 baseline byte-for-byte.

## 4. 18-photo classifier regression

The private photos were copied to `.local/r28-classifier-photos/`, which is git-ignored. The prompt arms used the production classifier reliability runner, request shape, validator and processing path, with the same configured model order and settings. Runs were serial; each image/prompt pair was called twice. `countTokens` was used to reserve budget before each generation request.

The matched R-28 comparison is the immediate pre-change prompt (`8b86…`) versus the R-28 prompt (`ae612…`): 36 calls per prompt, 72 calls total. Every call served `gemini-3.5-flash-lite`; the fallback was not used. There were 0 retries, 0 request failures and 0 parse failures.

**Per-photo outputs.** Each result is `category/subtype; fabric; colour (+ accent)`. Runs are shown as `run 1 / run 2`.

| Photo | Expected fabric | Before R-28 prompt: run 1 / run 2 | R-28 prompt: run 1 / run 2 |
|---|---|---|---|
| plain-cotton-blouse.jpg | cotton | top/button-down; cotton; blue / same | top/button-down; cotton; blue / same |
| plain-cotton-tshirt.jpg | cotton or jersey | top/t-shirt; cotton; white / same | top/t-shirt; cotton; white / same |
| denim-jacket.jpg | denim | outerwear/denim-jacket; denim; blue / same | outerwear/denim-jacket; denim; blue / same |
| denim-jeans.jpg | denim | bottom/jeans; denim; blue / same | bottom/jeans; denim; blue / same |
| linen-dress.jpg | linen or cotton | dress/midi-dress; linen; olive / same | dress/midi-dress; linen; olive / same |
| linen-shirt.jpg | linen or cotton | top/button-down; linen; beige / same | top/button-down; linen; beige / same |
| knit-cardigan.jpg | knit or wool | top/cardigan; knit; red / top/cardigan; knit; brown | top/cardigan; knit; red / top/cardigan; knit; red |
| knit-sweater.jpg | knit or wool | top/sweater; knit; cream / same | top/sweater; wool; cream / top/sweater; knit; cream |
| leather-skirt.jpg | leather | bottom/midi-skirt; leather; brown / same | bottom/midi-skirt; leather; brown / same |
| leather-jacket.jpg | leather | outerwear/leather-jacket; leather; black / same | outerwear/leather-jacket; leather; black / same |
| silk-blouse.jpg | silk or satin | top/button-down; satin; green / top/button-down; satin; green | top/button-down; satin; teal / same |
| silk-wrap-dress.jpg | silk or satin | dress/wrap-dress; satin; cream / same | dress/wrap-dress; satin; cream / same |
| satin-shirt.jpg | satin or silk | top/button-down; satin; navy / same | top/button-down; satin; navy / same |
| satin-slip-dress.jpg | satin or silk | dress/slip-dress; satin; pink / same | dress/slip-dress; satin; pink / same |
| nigerian-ankara-dress.jpg | Ankara/wax print | dress/midi-dress; Ankara/wax print; blue + orange / same | dress/midi-dress; Ankara/wax print; blue + orange / dress/midi-dress; cotton; blue + orange |
| nigerian-lace-blouse.jpg | cord lace, lace, French lace or beaded lace | top/blouse; lace; blue / same | top/buba; French lace; blue / top/blouse; French lace; blue |
| nigerian-george-wrapper.jpg | George, beaded lace, lace or brocade | bottom/wrapper; beaded lace; red + gold / bottom/wrapper; beaded lace; purple + gold | bottom/wrapper; lace; purple + gold / same |
| nigerian-aso-oke-agbada.jpg | aso-oke | dress/boubou; cotton; blue + burgundy / dress/boubou; aso-oke; blue + burgundy | dress/boubou; aso-oke; blue + burgundy / dress/boubou; cotton; blue + beige |

### Regression findings

- The 14 plain-fabric images produced **0 false Nigerian-fabric labels** in either prompt arm (0/28 outputs per arm). Their reported fabrics remained among the supplied acceptable answers.
- Across the 36 matched comparisons, **category did not change**. Subtype changed once: `nigerian-lace-blouse.jpg`, run 1, `blouse` → `buba`.
- Fabric changed in 8 run-level comparisons: knit sweater run 1 (`knit` → `wool`); Ankara dress run 2 (`Ankara/wax print` → `cotton`); lace blouse runs 1 and 2 (`lace` → `French lace`); George wrapper runs 1 and 2 (`beaded lace` → `lace`); aso-oke agbada runs 1 (`cotton` → `aso-oke`) and 2 (`aso-oke` → `cotton`).
- Colour/accent changed in 5 comparisons. Three changed to an added colour: silk blouse run 1 and 2 (`green` → `teal`), and George wrapper run 1 (`red` → `purple`). Two changed to existing colours instead: knit cardigan run 2 (`brown` → `red`) and aso-oke agbada run 2 accent (`burgundy` → `beige`). These two are out-of-scope colour changes; no prompt or rule was tuned in response.
- The purple George wrapper was consistently classified as `bottom/wrapper`, with purple and gold accent in both R-28 runs. Fabric was `lace` in both; that is within the supplied acceptable set, but the model did not identify the fabric specifically as George.
- Clear photo coverage for added colours: **purple** (George wrapper), **teal** (silk blouse), and **gold** (George embroidery/accent). There is no clean, isolated maroon example; the aso-oke photo has a burgundy/maroon-looking stripe but is not a reliable maroon-versus-burgundy test. **Mint, mustard, silver and khaki** have no representative photo. Those five added colour distinctions remain untested as standalone inputs.
- Across the matched arms, 36/36 responses per prompt passed validation; fabric was unknown in 0 outputs. The result CSV and JSONL preserve all per-call fields and metrics.

## 5. Usage and cost

| Arm | Calls | Input tokens | Output tokens | Thinking tokens | P50 / P95 latency | Estimated cost |
|---|---:|---:|---:|---:|---:|---:|
| Before R-28 (`8b86…`) | 36 | 124,640 | 4,368 | 0 | 1,184 / 1,681 ms | $0.048312 |
| R-28 (`ae612…`) | 36 | 127,952 | 4,396 | 0 | 1,076 / 1,304 ms | $0.049376 |
| Matched comparison | 72 | 252,592 | 8,764 | 0 | — | **$0.097688** |

Estimated at [Google’s published Standard rates](https://ai.google.dev/gemini-api/docs/pricing?model=gemini-3.5-flash-lite), accessed 20 November 2026: Gemini 3.5 Flash-Lite input $0.30 / million tokens and output (including thinking) $2.50 / million tokens. The experiment made 36 additional calls using the historical R-16b prompt (`981b…`) before the baseline was corrected. **Total generation activity: 108 calls, 374,172 input tokens, 13,059 output tokens, 0 thinking tokens, estimated $0.144899.** The monetary cap was not exceeded, but the separate 40-call cap was exceeded. I should have stopped and clarified the conflict between that cap and the request for two runs per photo/prompt, rather than continuing. No more generation calls were made. The historical-only outputs are retained under `docs/reports/r28-classifier-colour/historical-981-vs-r28-*`.

## 6. Tests and integrity checks

- `npm test`: 160 test files passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- v3.7 golden set: **35/35**.
- `node scripts/validate-benchmark-fixtures.mjs`: passed, including all 53 frozen checksums.
- `npx tsx scripts/check-r22-payloads.ts --verify`: all 108 bodies byte-identical to the baseline.
- Classifier/picker/judge colour parity, single and multi response validation, shared centroid parity, and v3.7 compatibility aliases are covered by `classifierColourContract.test.ts`, `classifyGarment.test.ts` and `stylingWardrobe.test.ts`.

## Files changed

- Classifier: `server/classify-garment.ts`, `server/classify-multi-item.ts`.
- v3.7-only compatibility: `lib/stylingWardrobe.ts`, `lib/checkLook.ts`.
- Tests: `__tests__/classifyGarment.test.ts`, `__tests__/stylingWardrobe.test.ts`, new `__tests__/classifierColourContract.test.ts`.
- Documentation: `TECHNICAL.md`, this report.
- Evaluation harness and records: `scripts/run-r28-classifier-colour-regression.ts`, `docs/reports/r28-classifier-colour/`.
- The 18 photos are in the git-ignored `.local/r28-classifier-photos/` folder; none are committed.

## Deviations

- The first comparison batch used the historical R-16b prompt hash `981b…` instead of the immediate pre-R-28 prompt `8b86…`. I retained those outputs for audit, reused the valid R-28 outputs, and ran only the missing 36-call pre-R-28 arm. The final reported comparison is `8b86…` versus `ae612…`; all generation stayed within the authorised $0.50 cap.
- The experiment exceeded the explicit 40-generation-call limit: 108 calls were made. The 40-call limit conflicted with the requested two repetitions across 18 photos and two prompts (72 calls before the baseline correction). I should have stopped to resolve this instead of proceeding. The dollar cap was not exceeded.
- The photo regression did not meet the requested no-change expectation for subtype/fabric on every run: one subtype and eight fabric run-pairs changed, and two colour changes did not use a newly added colour. These are reported above; no corrective tuning was applied.
- No other deviations. No frozen v3.7 or judge-prompt file, classifier data row, existing wardrobe item, migration, SQL or environment value was changed.
