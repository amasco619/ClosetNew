# U-9 — Profile Premium card and Premium screen

## Scope and outcome

Implemented the approved Profile card, dark atelier Premium presentation,
comparison, plan selector, sticky purchase footer and Diagnostics discovery/gate.
No generation calls, deployment, package upgrades, flag/environment changes,
SQL, production database changes or RevenueCat setup changes were made.
Judge/guard/floor/classifier/v3.7 and server billing code were not changed.
The Looks tab and other Premium entry points were not changed.

Purchase, restore, readiness, identity checks and authoritative reconciliation
remain the existing paths. The purchase handler now returns `false` on
cancel/failure/pending/identity changes and `true` only on verified access,
solely to satisfy AppButton's success-animation contract.

## Files changed

| File | Purpose |
|---|---|
| `app/(tabs)/profile.tsx` | Premium card, Manage typography, single Diagnostics Activity row |
| `app/premium.tsx` | Theme, presentation, comparison, plans, purchase footer and states |
| `app/diagnostics.tsx` | Existing AppContext entitlement gate for every route entry |
| `components/SwipeToDismiss.tsx` | Optional theme colours; defaults and gesture behavior preserved |
| `constants/checkLookConfig.ts` | UI quota constants: default Free 5, Premium 30; existing client-only Free override retained |
| `__tests__/checkLook.test.ts` | Quota constant checks and test-only guard against server/UI quota drift |
| `__tests__/profilePremiumMounted.test.ts` | Profile card, guest prompt, Diagnostics ordering/tag/routes |
| `__tests__/diagnosticsEntitlementMounted.test.ts` | Loading/Free/Premium route guard and data loading |
| `__tests__/premiumScreenMounted.test.ts` | Thirteen states, callbacks, duplicate tap, savings, legal links and accessibility |
| `__tests__/revenuecatClient.test.ts` | Existing billing contract checks updated for hidden CTA and boolean animation result |
| `__tests__/swipeDismiss.test.ts` | Existing swipe contract accommodates themed props and comparison rows |
| `TECHNICAL.md` | Technical reference update |
| `.agents/memory/MEMORY.md`, `.agents/memory/premium-feature-policy.md` | Preserve owner's free-feature product decision |
| `docs/reports/u9-profile-premium.md` | This report |

## Theme, typography and accessibility

`app/premium.tsx`: `PREMIUM_THEMES`, `PREMIUM_THEME` and
`PREMIUM_THEME_VARIANT` (near line 31). Change only the variant from `dark` to
`ivory` to select the other palette, button variant and status-bar appearance.
Sheet background, handle and shadow receive the selected theme.
Display type is the already-loaded `CormorantGaramond_500Medium`, not Georgia;
UI text is Inter. No font-loading or package changes.

Profile card: ink, champagne 1 dp outline, radius/padding 24, eyebrow 12,
display 30, description 15, primaryOnDark compact button. Screen: display 38,
active title 30, fallback title 24. Close target is 48 dp (the spec requests
44 locally but requires 48 minimum overall); legal links, text actions and
plan targets are at least 48 dp. Comparison rows have one combined spoken
label, e.g. “Looks per occasion, Free 2, Premium 4”. Plan cards are labelled
radios with selected/checked state. Purchase success and failure announce
through AccessibilityInfo. Decorative entry animations honor reduced motion;
AppButton retains its existing reduced-motion and delayed stitch handling.

Calculated text/background contrast:

| Theme | Main | Soft | Muted | Accent | Error-message text |
|---|---:|---:|---:|---:|---:|
| Dark | 16.94:1 | 12.45:1 | 10.44:1 | 9.47:1 | 14.17:1 |
| Ivory | 16.94:1 | 10.83:1 | 6.15:1 | 5.54:1 | 10.41:1 |

These calculations are not a physical-device legibility test.

## Complete Premium screen string changes

Unchanged handler messages retain their exact wording and meaning, except
the cancellation presentation mapping listed below. Dynamic store values
are never replaced with invented prices or trial offers.

### Header and replacement of the old feature cards

| Old visible string(s) | New visible string(s) |
|---|---|
| `Amodka Premium` | Eyebrow `AMODKA PREMIUM`; heading `Your full atelier.` |
| `Unlock the full power of your personal stylist` | `More looks, a verdict that tells you why, and your whole wardrobe.` |
| No lead block | `Check my look`; `FREE`; `PREMIUM`; `{Free constant} checks a day`; `A verdict only.`; `{Premium constant} checks a day`; `The reason and a safe swap from your own wardrobe, and the stylist’s question when it is unsure.` |
| `Full Wardrobe` / `Add up to 2,000 wardrobe pieces.` | Under `Your wardrobe`: `Pieces styled` / Free `30` / Premium `2,000` |
| `Wardrobe Blueprint` / `See exactly what pieces you need to build a complete wardrobe.` | Under `Your insights`: `Blueprint` / Free `Basic` / Premium `Adds close matches and shopping guidance` |
| `Mood Styling` / `Set your mood each day — Confident, Soft, Powerful — and get outfits that match how you want to feel.` | Removed; this is free |
| `Wear Log` / `Track every outfit you wear, review your full history, and discover your cost-per-wear.` | `Wear Log` / Free `Last 7 days` / Premium `Full history and cost per wear` |
| `Season-Smart Styling` / `Weather-aware outfit recommendations for your location.` | Removed; this is free |
| `Advanced Scenarios` / `Job interviews, weddings, travel days, and more.` | Under `Your looks`: `Occasions` / Free `The core set` / Premium `Adds Interview, Wedding, Traditional, Travel, Resort, Night Out` |
| `Deep Diagnostics` / `Wardrobe health score, colour palette analysis, scenario coverage, and priority gap recommendations.` | `Deep Diagnostics` / Free `Not included` / Premium `Included: wardrobe health score, colour palette analysis, scenario coverage, priority gaps` |
| `Jewellery Intelligence` / `Smart jewellery pairing based on neckline, occasion, and metals.` | Removed; this is free |
| No equivalent row | Under `Your looks`: `Looks per occasion` / Free `2` / Premium `4` |
| No equivalent row | Under `Your wardrobe`: `Photo clean-up` / Free `20 in total` / Premium `Unlimited` |
| No equivalent row | Under `Your insights`: `Pair learning` / Free `Not included` / Premium `Included — learns which pieces you love together` |
| No comparison column headings | `FEATURE`, `FREE`, `PREMIUM` |

### Plans, footer and states

| Old visible string(s) | New presentation/string(s) |
|---|---|
| `Premium subscriptions` | Removed; plans follow the comparison |
| Static `Monthly or annual` | Removed |
| `Loading localized store pricing…` | Skeleton plans; CTA `Loading plans…` (accessible plan section label `Loading subscription plans`) |
| `Monthly`, `Annual`, localized prices | Unchanged labels/prices; new explicit `per month` / `per year` |
| No computed saving label | `Save {N} percent`, only when two real finite positive prices share a currency and actual saving is at least 5%; displayed N is rounded |
| `{trialDescription} with subscription` | `{trialDescription}` only; the existing RevenueCat zero-price eligibility detection remains |
| `Auto-renews at the store price shown until cancelled. Manage or cancel through your app store.` | `Auto-renews at {price} per {month\|year} until cancelled. Manage or cancel in your {App Store\|Google Play\|store} settings.` |
| `Continue with monthly Premium`, `Continue with annual Premium` | Unchanged |
| Spinner-only busy CTA | `Processing...` with stitch |
| No CTA success label | `Premium is active`, held for 650 ms before existing behavior |
| `Premium membership active` | `Premium is active` (serif title; plans hidden) |
| `Purchase cancelled. No changes were made.` | Displayed as `No charge was made.`; handler classification unchanged |
| Billing-not-ready/configuration/store-loading error text in pricing card | Calm fallback heading `Premium can’t be reached right now.` and `Please check again in a moment.`; CTA hidden |
| `Check billing availability again` | Fallback action `Check again`, same readiness retry setter |
| `Sign in to subscribe or restore purchases to your Amodka account.` | `Sign in to your Amodka account to subscribe or restore purchases.` plus `Sign in` button to existing `/sign-in` |
| No nearby legal links | `Privacy Policy` → `/privacy-policy`; `Terms of Service` → `/terms-of-service` |
| `Restore purchases`, `Manage subscription` | Labels unchanged; AppButton text/secondary presentation |
| No restore/manage busy labels | `Restoring...`; `Opening subscription management...` |
| Expo Go availability text | Same text, developer-only note: `Purchases are available in a native development or store build, not Expo Go.` |
| `We couldn’t verify your current access with Amodka. Premium access is unavailable until verification succeeds.` | Unchanged meaning/text, calm block plus `Check again` calling existing refresh handler |

Other retained messages, not rewritten: purchase processing; both store/
verification-pending messages and the pending-error message; purchase failure;
wrong-account warnings; restore processing, restore-not-verified and restore
success; restore failure; management failure; and authoritative purchase
success. They use the new calm state styling, never red body text on dark.
The existing fallback-only strings `Store subscriptions are not configured
in this app build yet.` and `Subscription plans are currently unavailable.`
remain in the defensive branch; standard configuration/network fallback
cases are covered by the calm fallback.

### Profile strings

The Free card's old `Unlock Amodka Premium` heading and
`Everything you need for a complete wardrobe` teaser were
replaced with `AMODKA PREMIUM`, `Your full atelier.` and
`A verdict with reasons, more looks, your whole wardrobe.`.
`Upgrade to Premium` and the guest sign-in dialog are unchanged.
Diagnostics uses `Deep Diagnostics`, subtitle
`Wardrobe health, palette and gaps`, and a text `PREMIUM` lock tag for
non-Premium users. The existing `Amodka Premium` / `Manage` row remains for
Premium users, with updated typography only.

## All 13 states — mounted test evidence

All scenarios mount the actual `app/premium.tsx` screen using mocked billing,
auth/context and native boundaries; no real purchase or model call.

| State | How the test reaches it and what it checks |
|---|---|
| 1 Loading offerings | Deferred readiness promise: skeleton/loading CTA disabled; release resolves into actual mocked plans. Shared AppButton owns the existing 250 ms stitch delay. |
| 2 Ready | Successful readiness + monthly/annual offerings: monthly default, localized prices, plan radio switch, annual CTA, renewal terms and legal routes. |
| 3 Purchase in progress | Deferred purchase: processing message; purchase handler called once despite second tap; restore/legal actions disabled. Close remains outside working-state disables. |
| 4 Purchase verified | Resolve purchase, return true from authoritative entitlement refresh, then update context Premium: verified text, active layout, no plan prices. |
| 5 Pending | Purchase returns pending with false authoritative entitlement: existing pending meaning retained, no success activation. |
| 6 Cancelled | Mock cancellation category: `No charge was made.`, old cancellation text absent. |
| 7 Failed | Mock failed category: existing failure meaning, calm inline message. |
| 8 Restore | Deferred restore tests busy text; false verification tests not-yet-verified message; true verification plus context update tests restored and active layouts. No separate “found nothing” result exists in the handler: it uses the same unverified path. |
| 9 Premium active | Premium context update hides plans/prices; Manage invokes existing Customer Center handler and reconciliation. No expiry date invented: existing screen context exposes none. |
| 10 Fallback | Not-ready, thrown network/store error and empty offerings each hide purchase CTA; readiness Check again reruns existing check and reaches ready. |
| 11 Not signed in | Missing auth/user: exact sign-in copy and navigation to `/sign-in`; purchase CTA absent. |
| 12 Expo Go | Unavailable `expo_go` reason in development shows note/no purchase CTA; production-mode mock proves the developer note absent. |
| 13 Entitlement unavailable | Existing context flag shows unchanged verification meaning; Check again invokes existing entitlement refresh. |

Additional mounted checks: same-currency 10% saving appears, sub-5% and
different-currency savings disappear; trial copy comes from offering only;
close/legal targets, comparison combined labels, selected radios and
sheet-theme props. Existing shared AppButton tests cover its real animation
and duplicate-press contract; screen tests mock the button boundary.

## Part D — Diagnostics and unchanged daily-limit hook

Profile Activity order is Wear Log, Personal Intelligence, Deep Diagnostics.
The new row appears exactly once, using the existing 64 dp row style.
Free: bronze 12 pt lock/text tag, tapping `/premium`.
Premium: no tag, tapping `/diagnostics`. Guests: existing sign-in prompt.
Wardrobe Blueprint and Premium Manage remain in the Premium-only rows.

`app/diagnostics.tsx` uses `appReady`, `isLoading` and `isPremium` from the
existing AppContext. While loading/Free it displays no diagnostics; after
loading a Free entry replaces to `/premium`. Only Premium initiates the
existing full-wardrobe load. Mounted tests check Free redirect, startup
waiting and unchanged Premium data/display behavior.

Search of app navigation found one remaining explicit `/diagnostics` call:
the guarded Profile row. The old Premium feature-card link was removed with
those cards. Any deep link/back-stack entry mounts the same guarded Diagnostics
screen; there is no second unguarded Diagnostics route.

`components/CheckMyLookSheet.tsx` still declares `onUpgrade` without calling it.
`app/(tabs)/outfits.tsx` still supplies
`onUpgrade={() => router.push('/premium')}` — the same Premium route as
Profile and the other gates. It was not wired or otherwise changed here.

## Verification

- Final uninterrupted full `npm test`: **168 test files passed, 0 failed**.
  Repeated once after adding the owner-requested test-only parity guard:
  **168 passed, 0 failed** in that uninterrupted run (not added to the prior count).
  This is one run's count, not a sum of targeted runs. An earlier full attempt
  was interrupted, and the first completed attempt exposed two old
  source-markup assertions; those were updated without dropping their
  billing-readiness or swipe assertions. The final clean run is the reported
  count.
- In-memory mutation checks: the parity guard rejects changed Free/Premium
  literals, a differing resolved Free override and an unrecognised enforcement
  expression. No server file was modified for these checks.
- `npm run typecheck`: pass.
- `npm run lint`: pass.
- `git diff --check`: pass.
- Benchmark validator: **53/53 frozen-file checksums** pass.
- Set 4: **108 unique current request bodies** byte-identical to stored R-44
  bodies, across both historical runs (216 comparisons).
- Set 5: **35 unique current request bodies** byte-identical to stored R-44
  bodies, across both historical runs (70 comparisons).
- These are offline rebuild/hash comparisons, no generation calls.
- Production frozen prompt computed and declared SHA-256 both:
  `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`.
- Historical draft3b comparison prompt hash:
  `a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001`.
- Frontend restarted, Metro ready on 8081; no port-conflict prompt.

## Quota parity guard and existing Free override

The lead block reads its numbers from `constants/checkLookConfig.ts` rather
than inline UI literals. However, production quota enforcement currently
uses `const limit = premium ? 30 : 5` in `server/checkLookJudgeStore.ts:48`;
it does not import those constants. The owner chose to keep the server unchanged.
Instead, `__tests__/checkLook.test.ts` reads those literals and asserts they
equal the resolved UI Free and Premium constants. It also fails if the server
expression changes shape, requiring an explicit review of the guard.
This is a test-time parity check, not a shared production source of truth.

The existing Free override is `EXPO_PUBLIC_CHECK_LOOK_FREE_VERDICTS_PER_DAY`,
read in `constants/checkLookConfig.ts`. A non-negative integer (including zero)
overrides the default 5; blank, missing, negative, fractional or non-numeric
values fall back to 5. It affects the client allowance in the Looks tab and
the Premium comparison copy. The server does **not** honour this override:
it continues enforcing 5 Free / 30 Premium checks per UTC day. A differing
override visible to the test process now fails the parity guard rather than
silently passing. The guard cannot inspect a separately built client's
environment. No environment value was read or changed for this follow-up.

## Not verified on a device

No physical-device/simulator validation was performed. In particular, no real
sandbox purchase, restore or native store sheet was opened. Dark-screen
legibility, VoiceOver/TalkBack, large-font layout, sticky footer on small
devices, native swipe gesture and Android/iOS platform differences remain
unverified on device. The unauthenticated web screenshot captured a blank
startup view, without a JavaScript error in the capture log; it does not
verify the redesigned Profile/Premium screen visually. Mounted tests and
calculated contrast are not substitutes for those device checks.
