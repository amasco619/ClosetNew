# U-2 — Shared UI tokens and stitch button

## Scope and prototype review

Built the shared UI foundation and migrated standalone primary/secondary actions
without redesigning screens. No judge, guard, floor, classifier, frozen v3.7,
feature flag, database, SQL or deployment files were changed. No model
generation calls were made.

Reviewed the attached `Amodka_UI_Prototype_(U-1).html`. Its button example uses
a 56 dp, 16-radius button; a 6-on/5-off thread inset 22 dp from the edges and
11 dp from the bottom; a 5 dp label lift over 350 ms; and a 1.8-second thread
cycle. Those mechanics agree with the U-2 spec and informed `AppButton`. The
prototype's opening page uses a dark closet image, large serif headline and
stacked calls to action. U-2's explicit no-redesign rule was followed: the
existing Welcome content and layout remain, with its current two actions moved
to `AppButton`. Screens do not adopt the new serif in this task.

## Shared foundation

- `constants/uiTokens.ts` adds `UI_TOKENS` without renaming or changing any
  existing colour, theme or type export. It defines the specified 12-colour
  palette, Inter 400/500/600 UI faces, Cormorant Garamond 500 at 32 dp, a 4/8
  spacing scale, 16/20/24 radii, motion durations, easing values and type
  styles. Bronze on ivory is 5.54:1; muted on ivory is 6.15:1; muted on sand is
  5.53:1.
- `app/_layout.tsx` loads Inter and Cormorant with `expo-font`. The splash
  screen hides once fonts load or fail; a 3-second deadline prevents a font
  problem from blocking startup. `AppButton` selects native system serif/sans
  styles if Inter has not loaded. No screen uses the new display style yet.
- `components/AppButton.tsx` provides primary, primary-on-dark, secondary,
  text and destructive variants; regular 56 dp and compact 48 dp sizes;
  16-radius corners; a 48 dp minimum touch target (with hit slop for retained
  smaller layouts); light-impact press feedback; and the requested idle,
  loading, success and error lifecycle.
- Stitch visibility is delayed 250 ms and held at least 600 ms. The Reanimated
  thread uses 6/5 dashes, 22/11 dp insets and an 1.8-second cycle; the needle
  is an SVG eye and tapered shaft. Success completes the line within 250 ms.
  Errors stop the thread and shake twice by 4 dp. Reduced motion removes the
  needle, shake and label shift. Timers and animations are cancelled on
  unmount.
- Disabled primary buttons use sand with muted text. Accessibility role,
  disabled/busy state and success/error announcements are set. Destructive
  pending actions use dimmed `Deleting…` with no stitch.

## Migration and copy decisions

The full action-by-action inventory, including original dimensions and
explicitly untouched controls, is in
[`u2-remaining-cta-inventory.md`](u2-remaining-cta-inventory.md).

| Flow | Loading / success labels | Hold |
|---|---|---:|
| Sign in (email, Google, Apple) | `Signing in…` / `Welcome back` | 350 ms |
| Create account | `Creating account…` / `Account created` | 650 ms |
| Send reset link | `Sending…` / `Link sent` | 650 ms |
| Update password | `Resetting…` / `Password updated` | 650 ms |
| Check my look | `Checking…`; no success label because the result replaces the form | 0 ms |
| Add Item save | Existing stage labels: `Preparing photo…`, `Uploading photo…`, `Saving to wardrobe…` | 0 ms |
| Bulk Review saves | Existing `Saving...` wording; external busy state | 0 ms |

No Send code / Verify code flow exists in the reviewed screens. Existing
button wording was otherwise kept. `onPress` validation can return `false`
without showing success; rejected actions keep their existing inline error
copy. Auth forms route keyboard submission and inline retry through the same
button guard, so an action cannot be triggered twice around the animations.

## Files and dependencies

The implementation changes the shared component/token/font setup; Welcome,
sign-in, password recovery and onboarding; Add Item, Bulk Review and Check My
Look button JSX; and other eligible standalone actions in Wardrobe, Choose 30,
Profile preference controls, Item Detail, planners, dialogs, notices, Wear
Log, Diagnostics and Outfit Ideas. Tests and `TECHNICAL.md` were updated. The
attached prototype was read only.

Only one dependency was added: `@expo-google-fonts/cormorant-garamond@0.4.1`.
Already installed and compatible with the current Expo Go workflow were Expo
`57.0.31`, `react-native-reanimated@4.5.1`, `react-native-svg@15.15.4`,
`expo-haptics@57.0.3`, `expo-font@57.0.4` and
`@expo-google-fonts/inter@0.4.2`. No Expo SDK or installed package was
upgraded. No development build is required.

The Expo compatibility check reports existing patch-level drift for Expo and
several Expo modules. Those versions predate U-2 and were deliberately left
unchanged, as requested.

Across the U-2 baseline and this completion pass, **59 files** changed
(including this report and its Library metadata): 58 tracked files contain
1,855 insertions and 1,075 deletions; this new report adds 133 lines
(7,379 bytes). The changes cover tokens, buttons, screen integrations, tests,
dependency lock data, `TECHNICAL.md` and the two reports.

## Explicit exclusions

- All Looks-tab card controls, including Wear today/Undo, heart, overflow,
  card action sheet, pagination dots and locked-look CTA.
- Profile Premium card, its Upgrade button, Premium/account row and Premium
  sheet purchase, restore, availability and manage-subscription controls.
- Every plain Upgrade-to-Premium action or upgrade gate, regardless of label.
- Selection chips, filters, item tiles, radio choices, tabs, icon-only
  navigation/close controls, and Check My Look feedback thumbs/reason chips.
- Judge, local-check/`forceLocal`, Check My Look client or response branches;
  Check My Look changed only at its submit-button JSX and styles.

These controls and their file/line references are listed in the inventory
report. No development-build-only feature was introduced.

## Verification

- Full `npm test`: **164 passed, 0 failed** in the final clean run.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- The first full-suite attempt exposed nine stale test boundaries/expectations
  after buttons adopted the shared component. The test doubles and assertions
  were updated; no judge, styling or save logic was changed to clear them.
- `node scripts/validate-benchmark-fixtures.mjs`: passed all **53 frozen-file
  checksums**.
- `scripts/check-r22-payloads.ts --verify`: all **108 Set 4 request bodies**
  match the frozen pre-R22 baseline.
- `scripts/check-r37-payload-parity.ts`: all **108 Set 4 bodies** and **70
  Set 5 arm bodies** (35 looks × frozen/draft-2 arms) match their recorded
  baselines byte for byte. The print-colours Can't judge switch was OFF.
- The production judge prompt hashes to
  `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`, the
  expected frozen hash.
- `git diff --check`: passed.
- The Replit Expo Web preview bundled successfully and opened Welcome. The
  first screenshot caught its entrance animation mid-transition, so it did not
  verify the final button visuals. No physical device or Expo Go session was
  used. Native haptics, reduced-motion behavior on Android and mid-range
  Android frame smoothness therefore remain unverified.
- No generation calls or deployment were made.
