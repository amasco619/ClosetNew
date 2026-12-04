# R-54 vocabulary additions, classifier alignment and migration review

Completed 4 December 2026. No production migration, deployment, judge generation or Set 6 rerun.

## Result and approval boundary

The data vocabulary accepts the six approved colours, viscose and canvas. Manual colour and fabric controls have not gained chip rows: their new controls remain deferred to R-55. The classifier now uses outerwear for cardigan, hoodie and sports-hoodie.

Two migration proposals and two safe rollbacks are ready for the owner's review. Only a disposable local PostgreSQL 17 cluster was used to apply them for tests. Production has not been queried or migrated in this task. Until the owner applies the proposals, production retains the 32-fabric constraint and the original 26-colour print validator; writes using new fabric/print values will be rejected there.

The downloadable HTML review includes the exact contents of all four SQL files alongside their SHA-256 values. No SQL should be applied based on this report without the owner's approval.

## Validation

| Check | Result |
|---|---|
| Final clean full test invocation, npm test | 174 suites passed, 0 failed |
| Initial full test invocation | 169 passed, 5 failed; outdated assumptions/mocks fixed, then the entire suite was run cleanly |
| npm run typecheck | Passed |
| npm run lint | Passed |
| Disposable PostgreSQL tests | Passed: old rejection, widened acceptance, NULL, transaction rollback, invalid values, fail-safe rollbacks |
| 53 protected-file checksums | 53/53 passed |
| 108 stored Set 4 request bodies | 108/108 byte-identical |
| Set 4 body manifest SHA-256 | 24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486 |
| Backend after restart | Started cleanly on port 5000 |
| Preview screenshot | Expo Go landing page loaded; not the signed-in native forms |

The initial failures were the Add Item replacement harness missing the newly imported canonical colour list; the canonical UI harness interpreting a TypeScript assertion as JavaScript; the print-colour test treating wine as outside the canonical list; a classifier colour test pinning 26 instead of the widened data list; and the historical R-51 migration test comparing its deliberately unchanged 32-value SQL against the new 34-value vocabulary. Tests were updated, not weakened to skip these paths. The new suite still reads ordered migration definitions.

## Colour treatment

| Colour | Classifier word/synonym resolution | Nearest-RGB recovery | Print guard neutral? | Judge export | Frozen v3.7 wheel | Frozen perceptual centroid |
|---|---|---|---|---|---|---|
| ivory | ivory; ivory white maps to ivory | Dedicated server centroid | Yes | ivory, unchanged | Unlisted: neutral fallback | Unlisted: grey fallback |
| stone | stone; stone grey/gray maps to stone | Dedicated server centroid | Yes | stone, unchanged | Unlisted: neutral fallback | Unlisted: grey fallback |
| tan | tan; tan brown maps to tan | Dedicated server centroid | Yes | tan, unchanged | Unlisted: neutral fallback | Unlisted: grey fallback |
| wine | wine; wine red maps to wine | Dedicated server centroid | No | wine, unchanged | Unlisted: neutral fallback | Unlisted: grey fallback |
| emerald | emerald; emerald green maps to emerald | Dedicated server centroid | No | emerald, unchanged | Explicit hue 4, non-neutral | Explicit HSL 155/0.65/0.40 |
| royal blue | royal blue; royalblue maps to royal blue | Dedicated server centroid | No | royal blue, unchanged | Unlisted: neutral fallback | Unlisted: grey fallback |

All pre-existing classifier synonyms remain intact. Exact/case-normalised words resolve before RGB recovery. RGB recovery still uses the existing CIE76 maximum distance of 25, now comparing against all 32 server colour centroids. Synthetic tests use each new centroid to check recovery to its own token.

The six names were already accepted by the judge colour allowlist, so their exported primary colour wording is unchanged. They are removed from the judge-only exception list, not from the judge allowlist. The print guard reads the widened data vocabulary rather than the temporarily narrower manual controls. Ivory, stone and tan were already in its neutral set; wine, emerald and royal blue are non-neutral. New print-colour membership can therefore affect that existing predicate when the print switch is enabled, as requested; no guard algorithm or floor rule was changed.

The frozen tables in constants/colorTheory.ts and constants/colorPerceptual.ts are read-only and unchanged. Unknown perceptual families use HSL 0/0/0.5 when no measured HSL is available. A classifier-provided measured HSL/Lab remains available independently of the frozen family table. No v3.7 compatibility alias was added.

## What the existing screens show until R-55

| Workflow | Label and selected state for a new stored/classified colour | Preservation |
|---|---|---|
| Single Add | Existing review summary shows the literal lower-case colour token, for example royal blue, beside its swatch. The unchanged 26-colour control has no chip for the new colour, so none highlights. | Prefill, classifier-response and accent-save checks use the full canonical list; an unchanged value is retained. |
| Bulk Review | The garment card shows the colour token in its existing colour label. The expanded editor has no matching new-colour chip and thus no selected colour highlight for it. | The current classification retains the value unless the user chooses a different colour. |
| Saved edit | The existing colour metadata row shows the token and swatch. Opening the colour editor shows only the original options, with none selected for the new colour. | Other corrections do not clear the stored colour. |
| Multi-item review | Existing text shows Suggested colour: followed by the token. Change colour opens the existing original-colour controls; none represents the new token. | The classified value and save construction retain it. |

No colour/fabric rows or new layout components were added. The module explicitly declares the temporary difference between the data vocabulary and manual option lists. Display swatch mappings were added without making colours selectable. The six canonical colour labels remain lower-case stored labels, not a new title-case label scheme.

Viscose/canvas are accepted by the shared Fabric type, runtime validation, single-add save, bulk save and multi-item construction. Shoes and bags can carry a visually supported fabric returned by either classifier route; they have no new fabric control. The judge emits Fabric: Viscose or Fabric: Canvas. The current shoe/bag forms do not display a fabric field, so these stored values are not visibly reviewable there until R-55; data is retained, not silently dropped. For core garments, the existing fabric controls still offer 32 values: a classified viscose/canvas value has no matching selected chip. Saved Item Detail has no general fabric editor today.

No shoes/bags photograph is present in this authorised 18-photo set; shoe/bag acceptance and export are demonstrated by synthetic production-function tests, not a photo regression or device test.

## Subtype decisions and remaining differences

- Cardigan, hoodie and sports-hoodie moved from the classifier's top list to outerwear, matching the picker and the owner's 3 December decision. Production's zero-cardigan-row fact was supplied by the owner; this task made no row migration.
- Abaya is dress and ichafu is jewelry, consistent with the existing Nigerian adapter category map. Both were already judge-safe; they now enter through the shared picker/classifier vocabulary rather than being judge-only.
- New classifier storage uses pea-coat, the picker spelling. The classifier accepts peacoat as an alias. Both remain judge-safe so historical peacoat exports do not change.
- Kitten-heels, slingbacks, sheath-dress, fitted-top and graphic-tee were added to classifier lists because they already have distinct picker tokens. Varsity-jacket now also matches the existing picker. Windbreaker is consistently outerwear in prompt and validator, resolving their previous disagreement.
- Polo remains a proposal, not a classifier addition: the picker separately offers polo and polo-shirt, so adding both as indistinguishable AI choices would preserve a confusion rather than resolve it. Polo-shirt remains the classifier token; polo remains an explicit manual-only difference.
- Bulk subtype controls now include gyale, kallabi, mayafi and hijab using the existing manual-subtype helper. They remain manual-only; no new AI subtype inference was added for them.
- When a classifier subtype does not exist in the selected category's picker, Single Add's existing initial/response checks still clear it to an empty selection; the user must choose. This behaviour was not changed. The listed top/cardigan mismatch is removed by aligning the classifier, not by loosening category validation.
- Selection limits, dress versus top-and-bottom route validation, layering/covering logic, judge prompts and floor rules were not changed. R-60 covering-layer logic remains outside this task.

## Daily-engine outerwear behaviour, read-only

Weather is enabled unless profile.weatherEnabled is explicitly false. With an available forecast, the existing outerwear rule requires a layer when the daily low is below 12 Celsius; suppresses it when the low is above 18 and high above 24; otherwise leaves it optional. With weather disabled or unavailable it uses the existing optional/season-style path. Existing rain and warmth filters also apply. The frozen Just Added path can suppress an outerwear item on a hot day or reject a warmth mismatch greater than one band on a cold day. Cardigan therefore becomes subject to those existing layer/weather gates now that it is classified as outerwear.

The frozen warmth table explicitly knows cardigan as mild. It spells peacoat without a hyphen, so a newly canonical pea-coat with no explicit warmthBand uses the existing mild default, not its peacoat cold entry. This pre-existing picker/engine spelling difference is reported only; no frozen table was changed.

## Authorised classifier regression configuration

- Inputs: exactly the 18 named JPEGs in .local/private-classifier-regression/images, read-only and transmitted only to the classifier.
- Comparison: previous R-45 results.json and regression.csv; the named historical R-28 CSV was read for prior context. No other reports were searched.
- Old single-item prompt hash: ae612a30f9c57eb0626e9a88500c7805826d49283ef7429e3ee4857dd6c521c1.
- New single-item prompt hash: 604804c6d5c411fd2260973feae69ce7027d9de8d5f951134a28d3adcbfaf5a3.
- Requested model order: gemini-3.5-flash-lite, then existing gemini-3.5-flash fallback. Served model on all 18 calls: gemini-3.5-flash-lite.
- Temperature 0.1, JSON response mode, initial maxOutputTokens 512, existing production reliability/thinking settings; serial photographs. Any production reliability attempts would be logged and counted. There were none beyond the first attempt for each photograph.
- Hard limits: 60 generation calls and US$0.15. Before each generation, provider countTokens reserves the full configured output allowance using the R-45 conservative Flash price proxy: US$0.75/million input and US$3.75/million output, including thoughts. Unknown usage retains the reservation. Intent is written before network I/O; the runner refuses an existing output directory.
- Actual: 18 generation calls, 0 retries, 0 transport errors/timeouts, 0 parse/schema failures, 0 refusals. Input 67,648 tokens; output 2,172; thoughts 0. Estimated cost US$0.058881, using the conservative proxy, not a billing receipt.
- The classifier prompt was not tuned or rerun after the output. All model outputs and both attempt/intent logs are retained.

## Per-photo results versus the last R-45 result

| Photo | Category | Subtype | Colour | Fabric | Change versus R-45 |
|---|---|---|---|---|---|
| denim-jacket.jpg | outerwear | denim-jacket | blue | denim | None |
| denim-jeans.jpg | bottom | jeans | blue | denim | None |
| knit-cardigan.jpg | outerwear | cardigan | brown | knit | Expected category top to outerwear; unexpected colour red to brown |
| knit-sweater.jpg | top | sweater | cream | knit | None |
| leather-jacket.jpg | outerwear | leather-jacket | black | leather | None |
| leather-skirt.jpg | bottom | midi-skirt | brown | leather | None |
| linen-dress.jpg | dress | midi-dress | olive | linen | None |
| linen-shirt.jpg | top | button-down | beige | linen | None |
| nigerian-ankara-dress.jpg | dress | midi-dress | blue | cotton | Fabric ankara/wax print to cotton |
| nigerian-aso-oke-agbada.jpg | dress | boubou | blue | Unset | Fabric cotton to absent |
| nigerian-george-wrapper.jpg | bottom | wrapper | purple | lace | Previously refused; now classifies |
| nigerian-lace-blouse.jpg | top | blouse | royal blue | lace | Colour blue to royal blue; fabric french lace to lace |
| plain-cotton-blouse.jpg | top | button-down | blue | cotton | None |
| plain-cotton-tshirt.jpg | top | t-shirt | white | cotton | None |
| satin-shirt.jpg | top | button-down | navy | satin | None |
| satin-slip-dress.jpg | dress | slip-dress | pink | satin | None |
| silk-blouse.jpg | top | button-down | teal | satin | None |
| silk-wrap-dress.jpg | dress | wrap-dress | cream | satin | None |

All 17 photographs that classified successfully in R-45 still classify; the previously refused George wrapper also classifies, giving 18/18. This is classification availability, not a claim that every material suggestion is accurate.

No plain garment gained a Nigerian-specific fabric label. Both named plain cotton controls stayed cotton. Royal blue on the lace blouse is visually plausible on inspection of its saturated blue photograph. The cardigan photograph is visibly red/rust-toned; brown is an unexpected, questionable change relative to R-45, independent of the expected category correction. The Ankara dress lost the more specific fabric label; the lace blouse became less specific; the agbada's fabric became unknown. The wrapper's lace result does not establish its textile identity as George. None of these findings was tuned or silently rerun.

Wine, emerald, ivory, stone and tan were not emitted as primary colours in this photo set. Their word/alias/RGB, neutral-policy, export and storage acceptance are covered by synthetic tests, but sensible use on real photographs of those five colours is not established by this run. No more photographs or calls were added.

## Migration files and immutable review hashes

| File | SHA-256 |
|---|---|
| supabase/migrations/20261203120000_expand_print_colours_validator.sql | 08d56f7909e6903246db9aa804c9c390f61079051e8266e57d87bfcb0dcea03c |
| supabase/rollback/20261203120000_expand_print_colours_validator.rollback.sql | e9bdcffea8998463faaa790e9c68e2d1c09e8cff37adeebcb018b4d9d46a7e41 |
| supabase/migrations/20261203120100_expand_wardrobe_fabric_check.sql | 2601a230a06cb4cf15f10ae19fcc3dacb27bef990ec78cb0face0bc19561f554 |
| supabase/rollback/20261203120100_expand_wardrobe_fabric_check.rollback.sql | 67a2f216fc30bb2ef3e8ca544aba7ad0631258e952abf7e43e390f754d00ba67 |

The print migration replaces only the existing semantics-validator function, preserving all other branches, security search path and limits. The fabric proposal is one atomic ALTER statement with DROP and ADD in the same statement; NULL remains permitted by SQL CHECK semantics. Each rollback takes an exclusive wardrobe-table lock inside a transaction and refuses to narrow the vocabulary while a row uses an added value. This avoids a concurrent write racing the preflight. Even after removing the explicit guard, the fabric CHECK would reject incompatible existing data; the explicit guard gives a clearer failure.

Local tests insert every current fabric and colour, test the new values against the old definitions, test NULL, invalid fabric, invalid/duplicate/overlong print arrays, and both safe rollback refusal and successful restoration. Transactional acceptance probes leave no rows. No migration has been applied to production; a live read-only verification is deferred until the owner applies them.

## Contract changes and tests

New tests:

- __tests__/r54Vocabulary.test.ts: exact and alias colour resolution; each new nearest-RGB centroid; neutral/non-neutral print-guard behaviour; new colour/print semantic preservation and judge exports; unchanged manual option counts; outerwear-only subtype validation; peacoat canonicalisation and historical export; new subtype acceptance; manual bulk coverings; shoe/bag viscose/canvas processing, multi-item validation and title-case judge fabric export.
- __tests__/r54VocabularyMigrations.test.ts: disposable PostgreSQL acceptance, old rejection, NULL, invalid input and safe forward/rollback tests.

Updated tests:

- __tests__/vocabularyContract.test.ts: widened module/ordered SQL contract; declared pre-R55 manual-list differences; classifier/picker alignment; remove resolved fixture exceptions without modifying fixtures.
- __tests__/classifierColourContract.test.ts: canonical 32-colour data list versus temporary 26-colour manual list; preserve existing synonym and colour-distinction coverage.
- __tests__/fabricConstraintMigration.test.ts: keep R-51's historical 32-value acceptance test while checking the latest migration against the current vocabulary.
- __tests__/checkLookJudge.test.ts: wine is now canonical/non-neutral; champagne remains outside the wardrobe palette.
- __tests__/addItemReplacementContract.test.ts and __tests__/canonicalWardrobeUi.test.ts: use the actual imported canonical palette in the real-callback test harnesses, and compile TypeScript before VM evaluation.

Resolved/declarative disagreements: six formerly judge-only colours now canonical; viscose/canvas now canonical; abaya/ichafu now picker/classifier entries; the three layer subtypes now outerwear; missing safe classifier subtype entries added; windbreaker prompt/validator placement aligned; pea-coat canonical storage with historical peacoat judge compatibility; covering values added to bulk via the manual-only helper. Polo stays explicitly manual-only. Existing round neckline, wide-leg fit, manual-only covering, deferred colour and unsupported finish exceptions remain. The Set 6 fabric exceptions drop from 11 to 8 facts because viscose (one) and canvas (two) are now valid; metallic/beaded remain outside the fabric vocabulary.

## Files changed or added

- shared/garmentVocabulary.ts
- constants/colorFamilyOptions.ts
- constants/fabricOptions.ts
- app/add-item.tsx
- components/BulkItemEditPanel.tsx
- server/classify-garment.ts
- server/classify-multi-item.ts
- server/checkLookPrintColoursCantJudge.ts
- server/README.md
- scripts/run-r54-classifier-regression.ts
- supabase/migrations/20261203120000_expand_print_colours_validator.sql
- supabase/migrations/20261203120100_expand_wardrobe_fabric_check.sql
- supabase/rollback/20261203120000_expand_print_colours_validator.rollback.sql
- supabase/rollback/20261203120100_expand_wardrobe_fabric_check.rollback.sql
- __tests__/r54Vocabulary.test.ts
- __tests__/r54VocabularyMigrations.test.ts
- __tests__/vocabularyContract.test.ts
- __tests__/classifierColourContract.test.ts
- __tests__/fabricConstraintMigration.test.ts
- __tests__/checkLookJudge.test.ts
- __tests__/addItemReplacementContract.test.ts
- __tests__/canonicalWardrobeUi.test.ts
- TECHNICAL.md
- docs/reports/r54-classifier-regression/README.md
- docs/reports/r54-classifier-regression/report.html
- docs/reports/r54-classifier-regression/results.json
- docs/reports/r54-classifier-regression/regression.csv
- docs/reports/r54-classifier-regression/attempts.jsonl
- docs/reports/r54-classifier-regression/call-starts.jsonl
- docs/reports/r54-classifier-regression/manifest.json

## Restrictions, other findings and verification limits

No manual search or file open of ratings, gold, reviewer-vote or stylist-score data occurred in this continuation. Searches were confined to source directories and explicitly named files. The prescribed hash-only integrity commands and the required full test suite were run; existing contract tests consumed their named description-only fixtures and printed exception diagnostics. No fixture, frozen prompt or protected engine file was edited. The prohibited release-readiness script was not run. The body verifier also checked the specified manifest hash.

The browser smoke screenshot reached the Expo Go landing page, not an authenticated mobile screen. It recorded a 404 resource warning; that was not investigated or changed because it is outside this data-layer task. Native form rendering, physical Android scrolling/touches, reinstall/reload and live production persistence were not verified. There was no automated native/browser interaction run and no claim that synthetic tests prove physical-device behaviour.

The request already schedules R-55 for manual selection controls. The five unrepresented new colours need real-photo coverage before claiming perceptual accuracy. The unexpected cardigan colour, less specific fabric suggestions, existing silk-photo satin suggestions and frozen pea-coat/peacoat warmth spelling are report-only findings; no extra model calls, vocabulary additions or engine fixes were made.
