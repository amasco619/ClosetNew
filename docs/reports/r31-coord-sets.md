# R-31 — confirmed co-ords in Check my look

## Built

- Automatic question: **Is this a co-ord set?** for exactly one selected top
  and one bottom with matching non-solid patterns, or matching solid,
  non-neutral colours and the same known fabric. Accessories do not prevent it.
- Neutral solid pairs never prompt. **Link as co-ord** remains available
  manually, including after a remembered No.
- Yes calls the existing `createGarmentGroup` / `create_garment_group` path
  with `coordinated_set` and `user_confirmed`. The existing RPC derives the
  owner from authentication and verifies ownership of every garment.
- No is saved in device storage per account and unordered item pair. It survives
  closing the sheet and reopening the app on that device. It is not cloud-synchronised.
- Linking is offered only to signed-in users once group membership is available.
  Pending saves prevent duplicate taps and disable checking until completion.
  Save failures show a calm retry message and never mark the group confirmed.
- The exporter replaces only a complete, confirmed, exactly two-member
  top/bottom group with one composite line. Each member retains its allowlisted
  colour, fabric, subtype, pattern, sleeve and transient coverage facts.
  Missing facts remain unknown.
- The typed guard result includes `confirmedCoOrdSet: true` only when a qualifying
  pair exists. No member or group identifiers are added to model-facing facts.
- Incomplete, unconfirmed, rejected, unrelated, layered, multi-item and larger
  groups do not collapse. Duplicate qualifying relationships cannot duplicate
  an exported item.

Example composite:

```text
Name: confirmed co-ord set; Colour: top blue, bottom blue; Fabric: top cotton, bottom cotton; Quality: unknown; Notes: top blouse (floral), bottom midi-skirt (floral), matching set confirmed
```

No print-colour field, chips, classifier output or persistence was built.
There are no print-colour facts to emit in the current item schema.

## Files and size

Product files:

| File | Change |
|---|---|
| `lib/coOrdSets.ts` | Pair eligibility, stable pair key and confirmed group matching |
| `components/CoOrdLinkControls.tsx` | Question, manual link, remembered No, loading and failure states |
| `components/CheckMyLookSheet.tsx` | Selection controls and pending-link submission barrier |
| `app/(tabs)/outfits.tsx` | Existing owned-group save and immediate membership-state update |
| `server/checkLookJudgeInput.ts` | Composite export and typed confirmed-set guard fact |

Five product files: 192 added lines, 11 removed lines; **181 net lines**.
The new test file is 163 lines.

Tests: `__tests__/coOrdSets.test.ts`, plus native mock additions in
`checkLookUi.test.ts`, `checkLookClientUi.test.ts`, `conciergeUi.test.ts`,
`traditionalStylingUi.test.ts` and `wardrobeRetryScreens.test.ts`.
Existing assertions were not removed or weakened.

Documentation: `TECHNICAL.md`, this report, `.agents/memory/MEMORY.md` and
`.agents/memory/co-ord-link-policy.md`. The memory entry records the decision
to reuse confirmed garment groups rather than add a duplicate setId.

## Verification

- New tests: 11 groups covering automatic/no prompt, neutral solids, manual Yes,
  No, remembered No after remount, account isolation, write failures, duplicate
  pending taps, composite export, unknowns and non-collapse cases.
- `npm test`: 158 test files passed initially; three older screen fixtures failed
  because their database mock lacked the new save-function import. Those mocks
  were updated and all three files passed on the targeted rerun. The final
  co-ord test rerun also passed. **All 161 test files passed across these runs.**
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `node scripts/validate-benchmark-fixtures.mjs`: passed, including all
  **53 frozen-file checksums**.
- `scripts/check-r22-payloads.ts --verify`: passed, also executed by the new
  regression test. **0 of 108 Set 4 request bodies changed.** Manifest SHA-256:
  `24794c7e9d65e9563ad0acefae4dccd40efc35d87808f368d83164ca2c246486`.
- Frozen judge prompt SHA-256 remains:
  `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`.
- No changes to the floor, classifier prompts, v3.7, frozen fixtures or settings.
- Backend restarted successfully and logs confirmed port 5000 startup.
  Metro bundled the updated app without a reported JavaScript error.

## Deviations and verification limits

- No scope deviations. No migration, setId, generation call, flag change,
  deployment or print-colour feature.
- Remembered No is account-scoped **on this device**, not shared across devices.
- Group linking reuses the existing ownership-checked RPC; no live test garment
  groups or database records were created during verification.
- Native UI behaviour was tested with mounted React Native mocks, not on a
  physical device. The unauthenticated browser capture did not reach the signed-in
  sheet, so it does not verify the new controls visually.
- No daily-engine set handling was added; this change is for Check my look only.
