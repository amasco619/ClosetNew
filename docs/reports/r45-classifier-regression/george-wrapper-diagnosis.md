# R-45 George wrapper refusal diagnosis

## Finding

This was a model-declared refusal, not a transport failure or a local
classification-validator rejection. The R-45 attempt has HTTP 200, a normal
`STOP` finish, and `CONTENT_GUARDRAIL`; the classifier assigns that outcome
when the parsed model response contains `refused: true`. The run retained no
response text or refusal reason, so the precise trigger cannot be proven from
the logs.

The strongest explanation is an intermittent false positive on the image's
presentation: it shows one purple, embroidered lower wrapper clipped to a
hanger, not worn on a person. That makes the object read as a loose textile
even though the single-item lower-garment interpretation is supported. The
current guidance explicitly maps an individual wrapped lower garment to
`bottom/wrapper`, but its nearby instruction to refuse “loose/non-wearable
textiles” does not explicitly exempt a wearable wrapper shown hanging for a
photo. The model may have over-applied that textile refusal or the general
“no clothing item visible” guardrail.

This is not evidence of a prompt regression: R-45 records prompt hash
`ae612a30f9c57eb0626e9a88500c7805826d49283ef7429e3ee4857dd6c521c1`, the same
hash used by R-28. With that prompt and model, both stored R-28 runs classified
this image as `bottom/wrapper`; both newer-prompt results were purple with a
gold accent. The two pre-R-28 runs also classified it as `bottom/wrapper`.
Thus, the observed behavior is inconsistent across runs with unchanged
guidance, rather than a newly introduced category or validator restriction.

## Smallest fix proposal

If a prompt change is approved, clarify the existing wrapper instruction with
one exception: an identifiable single wrapper/iro remains a wearable garment
when clipped or hung for the photo; reserve loose/non-wearable textile refusal
for cases where no supported wearable item can be identified. Keep the
existing refusal for bare/decorative textiles when classifying a stole.

This is a targeted clarification, not a general weakening of content
guardrails. No prompt, validator, or frozen file was changed for this
investigation. Do not validate this proposal with generation until a fresh
budget is approved.

## Evidence and limits

- `docs/reports/r45-classifier-regression/results.json`: one attempt; decision
  `refused`, outcome `CONTENT_GUARDRAIL`, provider status 200, finish `STOP`.
- `docs/reports/r45-classifier-regression/attempts.jsonl`: records 46 candidate
  tokens for this response but no text or refusal reason.
- `docs/reports/r28-classifier-colour/r28-new-prompt-results.jsonl`: two
  successful `bottom/wrapper` classifications under the same prompt hash.
- `docs/reports/r28-classifier-colour/pre-r28-old-results.jsonl`: two
  additional successful `bottom/wrapper` classifications under the preceding
  prompt.
- `server/classify-garment.ts`: explicitly supports individual `iro` or
  `wrapper`; its separate stole guidance says to refuse loose textiles.
- The attached image shows one visibly garment-shaped embroidered wrapper
  hanging from clips. That visual reading supports the false-positive
  hypothesis but cannot establish what the model internally considered.

No further provider calls were made.
