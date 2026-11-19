# Public Privacy and Terms Page Update Checklist

These pages are draft product disclosures, not approved legal documents. Review the page copy and this checklist whenever the relevant data flow or provider changes. Keep the in-app and public pages in sync.

| Data flow | Current status and source of truth | Update the pages when |
|---|---|---|
| Garment classification | Live. Authenticated classification routes call the configured classifier and require recorded AI-processing permission. Sources: `server/routes.ts`, `server/classify-garment.ts`, `server/classify-multi-item.ts`. | The image, prompt, metadata, provider, identity fields, permission requirement, storage, or retention changes. |
| PhotoRoom background removal | Live as an optional processing path. The server receives a garment image and calls PhotoRoom; the route requires recorded AI-processing permission. Sources: `server/routes.ts`, `server/remove-background.ts`. | The provider, inputs, outputs, optional/automatic behaviour, storage, or retention changes. |
| Gemini wardrobe-text judge | **MODEL NOT YET LIVE; CLIENT ROUTE WIRED.** The flag remains off. The client sends selected owned item IDs, occasion/temperature, the transient brief and chip-derived garmentFacts to the authenticated server route; never the tier, profile, images or provider request. These answers are not persisted or logged by the client. The disabled directive is held in memory for 15 foreground minutes; provider-unavailable is a one-check local fallback. 401/consent-required quietly use local rules without changing consent. No model call occurs with the flag off. Sources: `hooks/useCheckLookReview.ts`, `lib/checkLookClient.ts`, `components/CheckMyLookSheet.tsx`, `server/checkLookJudgeRoute.ts`, `server/checkLookJudgeInput.ts`. | Before enabling the judge, obtain legal review of the allowlisted garment text, transient brief/coverage facts, provider, purpose, provider retention and controls. Review the 60-second owner-scoped memory cache, daily operational quota keys and deletion cleanup. Never add photos, URLs, personal names, custom descriptions or the full profile without a new disclosure review. Reassess if these transient values are persisted, logged or sent to a provider. |
| Weather and location | Live. The app tries foreground GPS, may fall back to IP-based approximate location, requests Open-Meteo forecast data, and caches the snapshot on-device for six hours. Source: `constants/weather.ts`. | The permission, fallback, provider, fields sent, cache/retention period, or server transmission changes. |
| Account deletion | Live. The server removes the defined account-owned records and storage objects before deleting the auth user; the client clears local app data after confirmed server deletion. Sources: `server/accountDeletionInventory.ts`, `server/routes.ts`, `app/(tabs)/profile.tsx`. | Any new account-owned table, bucket, provider-side data, retained record, deletion stage, failure behaviour, or local key is introduced or changed. |
| Shortest-sleeve preference | Optional standing profile setting, persisted only on edit in existing constraints JSON and device profile. Legacy noSleeveless is interpreted at read time, not backfilled. Local judge guard reads it; server adapter can export it but judge remains disabled. Covered by user_profiles deletion. Sources: `shared/sleevePreference.ts`, `app/refinements.tsx`, `lib/checkLookGuard.ts`, `server/checkLookJudgeInput.ts`. | Storage, legacy fallback, coverage use, deletion or provider transmission changes. Before enabling the judge, disclose this preference alongside the wardrobe text; distinguish it from transient brief and garment-coverage chips. |

## Release review

- [ ] The daily 12-month purge job is installed and its boundary/repeat-run
  checks passed. Confirm the first scheduled run succeeds before public launch.
- [ ] Review judge receipts and thumbs disclosures before closed-test rollout:
  exact exported outfit text, brief and profile constraints; model/final verdicts;
  optional fixed-choice feedback, account deletion, and restricted review exports.
  Kept while the account exists and deleted with it; purged daily after 12 months
  from `created_at`.

- [ ] Confirm every statement against the current code and provider configuration.
- [ ] Resolve the legal identity, contact, retention, provider-contract and transfer details marked for review in the source documents.
- [ ] Obtain legal review of the final Privacy Policy and Terms of Service.
- [ ] Update the version, effective date and change log in `constants/complianceDocumentMeta.ts`.
- [ ] Confirm both public URLs and the in-app pages show the same version and document text.
- [ ] Remove the visible draft banner only after the final text is approved for publication.
