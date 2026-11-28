# U-6 — Check my look verdict sheet

## Part G — existing result fields and occasion

The UI consumes the existing result object; it does not generate reasons,
questions, swaps or messages.

| Result branch | `verdict` | `reason` | `swapSuggestion` | `question` / `missingFact` | `message` | `feedbackRequestId` | `tier` / `source` |
|---|---|---|---|---|---|---|---|
| Judge Premium: Works / Almost / Rethink | Present | Required | Nullable; both wardrobe items must resolve before the card appears | — | — | Optional | `premium` / `judge` |
| Judge Premium: Ask | `Ask` | — | — | Both present | — | — | `premium` / `judge` |
| Judge Premium: Can't judge | Can't judge | Required | — | — | — | — | `premium` / `judge` |
| Judge Free: Works / Almost / Rethink | Present | Not projected | Not projected | — | — | Optional | `free` / omitted |
| Judge Free: Can't judge | Can't judge | Not projected | — | — | — | — | `free` / `judge` |
| Local Not judged | Not judged | — | — | — | Existing local message | Not produced | Free or Premium / omitted |
| Local Free: Works / Almost / Rethink | Present | — | — | — | — | Not produced | `free` / omitted |
| Local Premium: Works / Almost / Rethink | Present | — | — | — | — | Not produced | `premium` / omitted |

The local Premium branch additionally carries its existing `working`, `clashes`,
`swaps` and `notes` arrays; the verdict view displays every non-empty list.
Daily-limit and request-error states are passed separately as allowance/error
props, not as result objects. The field contracts are defined by
`lib/checkLookClient.ts:14–24` and `lib/checkLook.ts:21–32`; the client
projection is at `lib/checkLookClient.ts:171–199`.

The occasion line is available when a result arrives. `submit()` saves the
complete request into `lastRequest` before calling `onCheck`
(`components/CheckMyLookSheet.tsx:951–957`). The view reads its brief context,
optional dress code and date-time selection (`:367–390`). It falls back to the
current form context if no submitted request exists. No guard or payload change
was needed.

## Result-view behavior

- The allowed result replaces the visible form with the full-height view. The
  form stays mounted and is hidden from accessibility traversal so Edit returns
  to its existing selections and answers.
- The view uses the existing `OutfitBoard` read-only mode. Verdict icons and
  words are both shown; the word stays ink and the icon carries the verdict
  colour. The header receives a polite accessibility announcement and a focus
  request when it appears.
- Premium reasons and valid wardrobe swaps are shown from the result object.
  “Try this swap” changes the local selection only; it never starts another
  check. The user taps Check this look again.
- Free results omit reasons and swaps. They show one requested Premium card,
  except Not judged, which has no upsell. Free Can't judge uses the dedicated
  “Premium can ask the one question that settles it.” copy.
- Ask keeps its existing question, answer controls and save/recheck behavior.
  Async confirm/save controls use the existing AppButton busy/stitch state.
- Not judged and Can't judge use calm muted text. “Check another look” clears
  the selection and brief; Edit preserves them. If the allowance is exhausted,
  the existing daily-limit card replaces Check another look.
- Feedback remains available only for Works, Almost and Rethink when a request
  ID exists. Existing feedback handlers and test IDs are unchanged.
- The Premium CTA calls `onUpgrade` directly. The mounted Looks screen remains
  responsible for closing before navigating.

## Verdict colours and contrast

Measured with WCAG relative luminance against Ivory `#F6F2EA`. Verdict words
use Ink `#0E1116`; all five verdict-mark colours meet the requested 4.5:1
minimum.

| Verdict | Mark colour | Contrast on Ivory |
|---|---:|---:|
| Works | Deep green `#2F5D46` | 6.78:1 |
| Almost | Bronze `#7A5C2E` | 5.54:1 |
| Rethink | Bordeaux `#6E2433` | 9.58:1 |
| Ask | Navy `#101A2B` | 15.61:1 |
| Not judged / Can't judge | Muted `#5E5A52` | 6.15:1 |
| Verdict word, all branches | Ink `#0E1116` | 16.94:1 |

## Files changed

- `components/CheckMyLookSheet.tsx` — result view, presentation, actions and
  async Ask controls.
- `__tests__/checkLookUi.test.ts` — mounted result branches, Ask facts, privacy,
  feedback, swaps, edit/reset, motion, focus and contrast.
- `__tests__/checkLookClientUi.test.ts` — exercises the Edit step between
  fallback results now that results replace the form; updates swap-card copy
  assertions.
- `__tests__/conciergeUi.test.ts` — mounted Free verdict Premium hand-off
  through the real Looks screen.
- `__tests__/lookCardTextLayout.test.ts` — source assertion for the 44 pt
  verdict and 28 pt Ask heading.
- `TECHNICAL.md` — U-6 implementation and test notes.

No judge, quota, brief-builder, request-body, prompt, guard, floor, database,
environment, feature-flag, classifier or v3.7 files were changed.

## Verification

- `npm test`: **170 passed, 0 failed** in the final full run.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- Frozen benchmark validator: passed, including all **53 frozen-file checksums**.
- `npx tsx scripts/check-r22-payloads.ts --verify`: all **108 Set 4** bodies
  remained byte-identical.
- `__tests__/checkLookPayloadParity.test.ts` in the full suite: all **108 Set 4**
  and **35 Set 5** bodies remained byte-identical.
- Frozen prompt SHA-256 recomputed as
  `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`;
  it matches the recorded hash.
- `git diff --check`: passed.
- No judge/classifier generation calls were made. Nothing was deployed.

## Not verified on a device

This change was not checked on a physical Android phone or Expo Go. The result
transition timing/appearance, screen-reader focus and announcements, large-font
scaling, and small-screen fit still need device verification.
