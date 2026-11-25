# R-45 — Classifier colour robustness

Date: 25 November 2026. Implemented in the development workspace only. Not deployed.

## Outcome

An off-picker primary colour no longer rejects an otherwise valid classification.
The exact R-43 response (`sage`, RGB `[112,138,120]`, bottom/trousers) now produces
an editable `green` suggestion. No classifier prompt text was changed.

Resolution order:

1. An exact picker value passes unchanged. Case/spacing variants of picker
   values are normalised to the same picker token.
2. Apply the fixed synonym table below.
3. With a valid three-integer RGB tuple, compare against the existing
   `SERVER_FAMILY_CENTROID_HSL` values, converted through the existing colour
   conversion functions to Lab. Choose the nearest picker colour only if CIE76
   distance is at most **25**, inclusive.
4. Otherwise keep the classification and return an unset primary colour.

The distance cap is an engineering safeguard, not a claim of textile colour
accuracy. There is no language-model or external-API call in this recovery.
Required category/subtype checks stay strict; existing optional enum fields
retain their allowlist sanitisation. No other validation was relaxed.

## Fixed synonym table

Defined in `server/classify-garment.ts:453`, used by both classifier routes.
Hyphens/underscores and repeated spaces are normalised for matching.

| Incoming word | Picker suggestion |
|---|---|
| sage; sage green | green |
| forest; forest green | green |
| moss; moss green | olive |
| lime; lime green | green |
| charcoal; charcoal grey | grey |
| off-white | cream |
| taupe | beige |
| rose | pink |
| blush | pink |
| peach | coral |
| burnt orange | orange |
| rust | brown |
| cobalt; cobalt blue | blue |
| turquoise | teal |
| mauve | lavender |
| plum | purple |
| aubergine | purple |
| mustard yellow | mustard |
| bronze | gold |
| rose gold | gold |

These are explicit nearest-picker approximations, not new stored colour names.
`accentColor` retains its existing allowlist handling; this recovery concerns
the primary `colorFamily`.

## UI and error handling

- Single add uses the existing editable colour chips and “Suggestions are a
  starting point. Your selections are the authority.” wording. An unset colour
  is blank, not invented. The user must choose it before the existing save path.
- Bulk review shows **Colour to review** for an unset colour, opens the existing
  editor, and requires a colour choice before saving. Removed the old fallback
  that silently saved black. The editor repeats the suggestion/authority copy.
- Multi-item review accepts an unset colour from the classifier and exposes
  colour chips before save. A suggested colour can also be changed.
- Classification does not add `colorFamily` to `confirmedFields`. Existing
  confirmation behaviour is preserved; fallback colours are suggestions.
- Malformed-response and explicit `retryable:false` failures use
  **“We couldn't read this piece automatically. Add the details yourself.”**
  Single add shows the manual form; bulk offers its existing manual-details
  hand-off. Existing photo and already-held valid fields are retained.
- Invalid required fields or malformed JSON do not become a trusted partial
  classification. There may be no valid prefill to retain in that case. A
  colour-only failure now succeeds and therefore preserves all the valid
  classified fields.
- Authentication, consent and genuine content-refusal paths retain their
  specific handling. Transient failures retain their retry action and copy.
- `ApiRequestError` now preserves the server's explicit `retryable` boolean.

## Logging and counters

`recordClassifierColorResolution` at `server/classify-garment.ts:556` emits:
`event=classifier_colour_resolution`, original colour token, resolved picker
token or `unset`, method (`synonym`, `rgb`, `unset`), per-token count, total count.
Internal resolution metadata is not returned to clients.

Only short alphabetic colour phrases are retained; URL/email-like or other
malformed values become `[invalid-colour-token]`. No image, account, garment
description or provider response is logged here. Per-token storage is bounded
(256 distinct tokens plus an overflow bucket). These are **per-process**
counters and structured logs, not durable analytics; counters reset on restart.

## Authorised 18-photo regression

One current-prompt pass, no extra matrix and no deliberate repeat calls.
The production reliability helper, primary/fallback order, request settings,
response validation and processor were reused. Images stayed in the existing
ignored private directory; none was added to Git.

| Photo | Category / subtype | Fabric | Primary colour | Colour fallback |
|---|---|---|---|---|
| denim-jacket.jpg | outerwear / denim-jacket | denim | blue | none |
| denim-jeans.jpg | bottom / jeans | denim | blue | none |
| knit-cardigan.jpg | top / cardigan | knit | red | none |
| knit-sweater.jpg | top / sweater | knit | cream | none |
| leather-jacket.jpg | outerwear / leather-jacket | leather | black | none |
| leather-skirt.jpg | bottom / midi-skirt | leather | brown | none |
| linen-dress.jpg | dress / midi-dress | linen | olive | none |
| linen-shirt.jpg | top / button-down | linen | beige | none |
| nigerian-ankara-dress.jpg | dress / midi-dress | ankara/wax print | blue | none |
| nigerian-aso-oke-agbada.jpg | dress / boubou | cotton | blue | none |
| nigerian-george-wrapper.jpg | refused | — | — | not applicable |
| nigerian-lace-blouse.jpg | top / blouse | french lace | blue | none |
| plain-cotton-blouse.jpg | top / button-down | cotton | blue | none |
| plain-cotton-tshirt.jpg | top / t-shirt | cotton | white | none |
| satin-shirt.jpg | top / button-down | satin | navy | none |
| satin-slip-dress.jpg | dress / slip-dress | satin | pink | none |
| silk-blouse.jpg | top / button-down | satin | teal | none |
| silk-wrap-dress.jpg | dress / wrap-dress | satin | cream | none |

**17 classifications, one content refusal, zero transport/schema failures,
zero colour resolutions in the 17 successful live outputs.** Alias/RGB/unset
paths are therefore evidenced by deterministic tests, not by this live sample.

Comparison is against the two stored current-prompt R-28 runs:

- No category change among the 17 comparable classifications.
- Lace blouse is `blouse`: different from R-28 run 1 (`buba`), identical to
  R-28 run 2 (`blouse`). This variability occurred with unchanged prompt text.
- The George wrapper was bottom/wrapper in both earlier runs but was refused
  in this run (`CONTENT_GUARDRAIL`, HTTP 200 provider response, STOP). No current
  category/subtype was returned, so this is not counted as category stability.
  It was not retried or “fixed” by weakening the content guardrail.
- The aso-oke garment returned `cotton`; the photo run does not establish
  reliable textile identification. No prompt or fabric tuning was attempted.

Files:

- `docs/reports/r45-classifier-regression/regression.csv`
- `docs/reports/r45-classifier-regression/results.json`
- `docs/reports/r45-classifier-regression/attempts.jsonl`
- Reproducible, guarded harness: `scripts/run-r45-classifier-regression.ts`.
  It refuses to overwrite an existing run.

The CSV's blank George-wrapper fields mean refusal, **not** an accepted unknown
classification; consult `decision` and `outcomeCode` in results.json.

### Calls, tokens and cost

| Metric | Result |
|---|---:|
| Generation calls | 18 / 60 |
| Automatic retries or fallback generation calls | 0 |
| countTokens preflight calls | 18, separate from generation |
| Input tokens | 63,976 |
| Candidate output tokens | 2,114 |
| Thinking tokens | 0 |
| Requested model | gemini-3.5-flash-lite |
| Served model | gemini-3.5-flash-lite, all 18 |
| Conservative estimated cost charged to cap | **US$0.0559095 / $0.10** |

Before each generation, provider countTokens plus that request's maximum output
tokens reserved the worst-case cost. All attempts used the higher Flash proxy
from R-28: $0.75/million input and $3.75/million output, rather than assuming the
cheaper Lite tier. This is conservative estimated spend, not an invoice.
At the R-28 Lite price proxy ($0.30/$2.50), the same usage estimates $0.0244778.
Unreported-usage failures would retain the whole reservation. There were none.
No secret values or image contents appear in the attempt log.

## Gemini response-schema assessment — report only

Neither single-item nor multi-item classification currently sends a
`responseSchema`. They request JSON using `responseMimeType:
"application/json"`; the 26 colours are specified in prompt text and validated
afterwards. See the request construction in `server/classify-garment.ts`
and `server/classify-multi-item.ts`.

Adding a schema would require a separate request-behaviour change: declare the
entire accepted object shape, refusal alternative and colour enum, maintain the
multi-item envelope schema, and run a new regression. It is not implemented here.

An enum constrains the allowed output strings; a literal free-text fallback
token such as `other` is still just that token, not permission for arbitrary
colour words. To preserve arbitrary suggestions one would need another
schema field or a deliberately unconstrained branch, weakening the enum's
benefit. Structured output is intended to conform to the schema but does not
prove visual correctness: a forced picker choice can still be wrong.

Recommendation: keep this deterministic recovery now; evaluate a schema
separately against the garment/refusal cases before changing production
request behaviour. Do not assume an enum solves colour recognition.

## Files changed

| Area | Files |
|---|---|
| Primary resolution, logging and route response | `server/classify-garment.ts` |
| Multi-item colour recovery and safe response | `server/classify-multi-item.ts` |
| Error propagation and shared copy | `lib/query-client.ts`, `lib/classificationRefusal.ts` |
| Bulk/multi-item data handling | `lib/bulkClassifyCore.ts`, `lib/multiItemConstruction.ts` |
| Upload/review UI | `app/add-item.tsx`, `app/bulk-review.tsx`, `app/multi-item-review.tsx`, `components/BulkItemEditPanel.tsx` |
| Tests | `__tests__/classifierColourContract.test.ts`, `__tests__/classifyGarment.test.ts`, `__tests__/classifyGarmentIntegration.test.ts`, `__tests__/classifyMultiItem.test.ts`, `__tests__/classifierRefusal.test.ts`, `__tests__/classificationFailureCopy.test.ts`, `__tests__/queryClientClassificationRefresh.test.ts` |
| Evaluation and documentation | `scripts/run-r45-classifier-regression.ts`, this report, the three result files above, `TECHNICAL.md` |

## Verification

- Final uninterrupted **full `npm test`: 163 test files passed, 0 failed**.
  This is one complete run, not a total assembled from targeted runs.
  An earlier complete run found the old shared-colour rejection expectation;
  the test now asserts safe omission and still rejects a contradictory
  recognised shared colour. The clean final run covers that update.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `node scripts/validate-benchmark-fixtures.mjs`: passed, including all
  **53 frozen-file checksums**.
- `npx tsx scripts/check-r22-payloads.ts --verify`: all **108** bodies unchanged.
  Manifest SHA-256:
  `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486`.
- Tests cover all 26 canonical colours; all fixed aliases; RGB within/outside
  the cap and unset; exact R-43 response; invalid category/subtype rejection;
  single/multi-item recovery; telemetry; retryability propagation; mounted
  upload failure-copy branches; and bulk/multi-item blank-colour review.
- Backend and Expo workflows restarted successfully. A stale project Metro
  listener was terminated to let the existing frontend workflow restart.
- A web preview capture did not establish the upload-screen layout (it
  captured a blank initial viewport). Mounted tests are not device evidence.
  **Not verified on an iOS/Android device or Expo Go**: actual chip interactions,
  manual-entry navigation and saving a colour-corrected garment.

### Unchanged prompt hashes

Compared with the pre-task source, both prompt literals are byte-identical.

| Prompt | SHA-256 before and after |
|---|---|
| Single classifier | `ae612a30f9c57eb0626e9a88500c7805826d49283ef7429e3ee4857dd6c521c1` |
| Multi-item classifier | `6256da1b23f0cd86e9a7a143a2fdf818388260bf47c064b755223408b458a606` |
| Frozen judge | `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf` |

## Deviations and limitations

- No deployment, migration, flag/environment change, prompt/schema change,
  engine change, judge/floor change or photo commit.
- Multi-item review needed a small colour-choice UI extension so accepting a
  blank colour would not merely fail later during item construction/save.
- Price accounting intentionally uses the conservative higher-tier proxy.
- No live off-palette output occurred in the 18-photo sample. RGB threshold
  quality and uncommon aliases are not validated by this small photo set.
- The George-wrapper refusal is a remaining classification issue, not a colour
  recovery failure. No further generation or prompt change was made.
