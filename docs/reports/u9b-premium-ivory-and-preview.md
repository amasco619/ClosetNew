# U-9b — Ivory Premium screen and development preview

## Scope and files changed

Read the complete 38-line supplied specification before implementation.

| File | Change |
|---|---|
| `app/premium.tsx` | Ivory default, compact comparison and Check my look card, selected-plan check mark, footer cleanup, isolated development preview |
| `__tests__/premiumScreenMounted.test.ts` | Ivory/table assertions; all 13 preview states; delayed mock purchase outcomes; zero billing calls; production gating and minified-bundle checks |
| `__tests__/revenuecatClient.test.ts` | Updated two source-format assertions to recognise the preview branch while retaining real purchase guards |
| `TECHNICAL.md` | U-9b behaviour and verification pointer |
| `docs/reports/u9b-premium-ivory-and-preview.md` | This report |

The Profile Premium card remains dark and unchanged. Server code, quota
constants, RevenueCat setup, feature flags, DB/SQL, judge/guard/floor,
classifier and frozen recommendation logic were not changed. No packages,
environment values, generation calls or deployments.

The bodies of `assertAuthenticatedBillingIdentity`, `isServerBillingReady`,
`reconcileThenCheckServerAccess`, `handlePurchase`, `handleRestore` and
`handleCustomerCenter` were compared with their pre-U-9b source and are
byte-identical. Preview bypasses their invocation; real billing still uses
them. The real offerings-loading effect has only the development-preview
early exit added.

## A. Ivory theme and contrast

`PREMIUM_THEME_VARIANT` now selects `ivory`. Background is `#F6F2EA`,
small accents bronze `#7A5C2E`, hairlines `#B9B2A4`, primary CTA navy
through AppButton's existing `primary` variant/champagne thread. Status bar
uses dark content. Sheet background, handle, shadow, fallback, messages,
skeletons, legal links, Restore and close icon use the light palette.

Unselected plan cards have white fill and a 1 dp border. Selection has sand
fill, a 2 dp navy border, the existing radio state and a check-mark icon.
The dark theme remains available behind the same theme constant.

WCAG contrast was calculated from sRGB relative luminance, not judged by eye.
The following covers every distinct text colour used on the ivory screen,
including secondary actions and preview controls:

| Text colour | Use | On ivory `#F6F2EA` | On white | On sand `#EDE6D9` |
|---|---|---:|---:|---:|
| `#0E1116` | Headings, row labels, plan names/prices, close icon, ordinary preview text | 16.94:1 | 18.91:1 | 15.24:1 |
| `#33363D` | Body, Free values, lead copy, legal/Restore | 10.83:1 | 12.10:1 | 9.75:1 |
| `#5E5A52` | Muted sub-lines, periods, renewal/sign-in/Expo notes | 6.15:1 | 6.86:1 | 5.53:1 |
| `#7A5C2E` | Eyebrow, small accents, trials, savings, inline actions | 5.54:1 | 6.18:1 | 4.98:1 |
| `#5F2630` | Calm failure messages | 10.41:1 | 11.62:1 | 9.37:1 |
| `#101A2B` | Secondary-action label | 15.61:1 | 17.43:1 | 14.05:1 |

Ivory `#F6F2EA` text on navy `#101A2B` (primary CTA and selected preview chip):
**15.61:1**. All listed text/background combinations exceed 4.5:1. Border,
handle, skeleton and thread colours are not text colours.

## B. Compact comparison and footer

Fixed widths: label **48%**, Free **20%**, Premium **32%**. Labels are
15 pt Inter semibold; values, table headers and full-width muted sub-lines
are at least 13 pt. Group titles are 28 pt serif, with 12 dp before rows;
groups are separated by 24 dp and rows have 12 dp vertical padding.

| Feature | Free | Premium | Full-width sub-line |
|---|---|---|---|
| Looks per occasion | 2 | 4 | — |
| Occasions | The core set | Adds 6 more | Adds Interview, Wedding, Traditional, Travel, Resort and Night Out. |
| Pieces styled | 30 | 2,000 | — |
| Photo clean-up | 20 in total | Unlimited | — |
| Deep Diagnostics | Not included | Included | Wardrobe health score, colour palette analysis, scenario coverage and priority gaps. |
| Wear Log | 7 days | Full history | Includes cost per wear. |
| Blueprint | Basic | Adds more | Close matches and shopping guidance. |
| Pair learning | Not included | Included | Learns which pieces you love together. |

“Included” also has a check mark. Each row has one combined spoken label
containing its feature, Free/Premium values and sub-line.

The lead card now reads:

- Free: “5 checks a day, a verdict only”
- Premium: “30 checks a day, with the reason, a safe swap from your own wardrobe,
  and the stylist’s question when it is unsure”

The numbers remain interpolated from the existing UI quota constants.

The footer remains outside the main ScrollView. Ready plans retain the CTA,
renewal copy, legal links and Restore. With no plans in Expo Go/fallback,
there is no hidden-plan CTA space: only legal links and Restore remain.
The sign-in action is in the scrollable content rather than occupying a
purchase-sized footer area.

### Height at 360 × 800 dp

**Layout estimate, not a rendered measurement:** comparison groups plus the
compact lead card are approximately **1,100–1,250 dp**, about **1.4–1.6 full
800-dp screens**. After accounting for close/safe-area controls and the sticky
footer, expect approximately **two scrollable viewports**, potentially a little
more with a taller ready-plan footer. This excludes the editorial page header,
plan cards and development-only controls.

Actual Android wrapping, font scaling, footer height and exact screen count
were **not verified**. The web screenshot returned a blank startup view, so
it cannot substantiate a precise measured height or visual acceptance.

## C. Development-only preview

Left at the required default:

```ts
const PREMIUM_PREVIEW_ENABLED = false;
```

To enable it locally, change that one line at the top of `app/premium.tsx` to:

```ts
const PREMIUM_PREVIEW_ENABLED = true;
```

It still requires `__DEV__`. Preview entry points explicitly use
`__DEV__ && PREMIUM_PREVIEW_ENABLED`. No route parameter, environment variable,
feature flag or real account mutation enables it.

The fixed top controls say **“PREVIEW, not real”** and offer all 13 states:

| State | Preview presentation |
|---|---|
| Loading | Plan skeletons |
| Ready | Monthly/annual mock plans, fake prices, savings and mock purchase CTA |
| Purchasing | Busy mock CTA |
| Verified | Preview verification message |
| Pending | Preview processing message |
| Cancelled | No-charge preview cancellation message |
| Failed | Calm preview failure message |
| Restore busy | Busy Restore and preview status |
| Restore not verified | Preview restore-unverified message |
| Premium active | Active presentation and mock Manage |
| Fallback | Calm fallback and local Check again |
| Not signed in | Sign-in presentation |
| Entitlement unavailable | Verification-unavailable presentation and local Check again |

Displayed mock prices are **$0.00 per month / $0.00 per year** and explicitly
labelled as preview, not a real offer. Separate fake numeric values of 1 and 8
produce the computed **Save 33 percent** example. The outcome controls choose
Verified, Pending, Cancelled or Failed. Mock purchase waits **2 seconds**,
then selects that outcome. Mock Restore uses only a local timer/state.

Preview never calls RevenueCat availability/offerings/purchase/restore/manage,
the readiness API, reconciliation or entitlement refresh. Real plan/context
is not modified. Legal/sign-in navigation is still ordinary navigation.

Mounted tests enable the constant only in an in-memory build; the source
constant stays false. Tests also enable that constant while `__DEV__` is false
and confirm the real, non-preview screen runs. A minified esbuild bundle with
`__DEV__=false`, even with the source preview constant forced true in memory,
contains no preview control label, fake product identifier, mock purchase
label, preview-state accessibility label or preview verification message.
That checks dead-code removal with esbuild; an actual native release/Metro
bundle was not produced.

## Verification

- Final uninterrupted **`npm test`: 168 test files passed, 0 failed**.
  One run's count only. The earlier completed run was 167/1 because an old
  billing source-format regex did not allow the new branch/newline. The
  assertion was updated without removing the real billing guard checks.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `git diff --check`: passed.
- Benchmark validator: **53 frozen-file checksums passed**.
- Set 4: **108 unique request bodies** unchanged against both stored R-44
  runs (**216 historical comparisons**).
- Set 5: **35 unique request bodies** unchanged against both stored R-44
  runs (**70 historical comparisons**).
- Frozen prompt SHA-256 unchanged:
  `e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`.
- Existing real mounted billing states still pass; added tests cover ivory,
  all eight short comparison rows and five sub-lines, spoken row labels,
  all preview states, mock purchase timing/outcomes, restore, inert default,
  production gating, no real billing calls and unchanged real plan.
- Frontend workflow restarted successfully; Metro started and bundled.

## Not verified on a device

No physical Android/iOS device or simulator was used. Exact 360 × 800 layout
height, full-screen visual appearance, large text, screen-reader behaviour,
sticky footer under native insets and touch/scroll feel remain unverified.
No real purchase, restore, Customer Center or native store sheet was opened.
The screenshot captured only a blank startup view, not the redesigned screen.
Mounted host-component tests and contrast calculations are not device tests.
