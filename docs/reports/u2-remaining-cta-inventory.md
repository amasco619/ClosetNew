# U-2 remaining CTA inventory

Scope: inventory and migration record for the app-wide primary/secondary actions in U-2. It includes the main button, auth, onboarding, Add Item, Bulk Review, Check My Look, wardrobe and planner changes, plus the later Choose 30, Profile, AuthNotice and CoOrdLinkControls review. Explicitly excluded Looks-card, Profile Premium, Premium-sheet and plain Upgrade actions remain untouched.

## Migrated controls

`AppButton` defaults are regular 56 dp / compact 48 dp, 16 dp radius and label 16 / 15 dp. Where the former control had a distinct dimension, `buttonStyle` retains its previous height/radius/width context where possible. Original style details below are from the pre-migration component styles (and `HEAD~2` source where present); compact labels now follow the shared 15 dp token size.

| Original → current file:line | Action | Kind | Original height / radius / font | Result |
|---|---|---|---|---|
| `app/welcome.tsx:169,177 → :96,108` | Get started / I already have an account | Navigation | 68 / 56 dp; radius 16; original 16 dp label | Migrated; dimensions and stack position retained; primary-on-dark / secondary. |
| `app/sign-in.tsx:273,290,421,438` | Google / Apple / Sign in or Create account / Forgot password? | Async auth, static navigation | Social 52 dp / radius 16 / 15 dp; submit 56 / radius 18 / 16 dp; link compact | Migrated; 52/56 dimensions retained; auth loading/success labels are listed in the main U-2 report. |
| `app/forgot-password.tsx:145` | Send reset link | Async reset request | 52 / radius 10 / 15 dp | Migrated; 52 dp retained, primary radius 16; `Sending…` / `Link sent`, 650 ms hold. |
| `app/auth/update-password.tsx:248` | Update password | Async password update | 52 / radius 10 / 15 dp | Migrated; 52 dp retained, primary radius 16; `Resetting…` / `Password updated`, 650 ms hold. |
| `app/auth/update-password.tsx:119,142` | Go to my wardrobe / Request another link | Navigation | 52 / radius 10 / 15 dp | Migrated as primary; dimensions retained, shared radius 16. |
| `app/auth/callback.tsx:33`, `app/auth/confirm.tsx:34` | Recovery actions | Navigation | Compact text actions; original content-sized | Migrated; compact 48 dp touch target, wording retained. |
| `app/onboarding.tsx:385,516,647` | Skip this onboarding step | Local state update | Content-sized text link; no fixed height/radius; 13 dp | Migrated to text compact; original placement and labels retained, touch target at least 48 dp. |
| `app/onboarding.tsx:713` | Continue / Get Started | Static profile save/navigation | 56 / radius 18 / 16 dp | Migrated to primary; 56 dp retained, shared radius 16; static action has no stitch. |
| `app/add-item.tsx:1341,1351` | Take Photo / From Gallery | Native picker launch | Content-sized photo card (~130 dp); radius 16; 14 dp | Migrated to secondary; vertical icon/label layout and card dimensions retained. |
| `app/add-item.tsx:2079` | Save to Wardrobe | Async save/upload | Content-sized with 16 dp vertical padding; radius 14; 16 dp | Migrated to primary; 56 dp footer button; existing stage messages are retained as loading labels. |
| `app/bulk-review.tsx:1366` | Save selected wardrobe items | Async save/upload | Content-sized with 16 dp vertical padding; radius 14; 16 dp | Migrated to primary; 56 dp footer button; existing `Saving...` label retained. |
| `components/BulkItemEditPanel.tsx:627` | Save all edited items | Async save via existing callback | 56 dp; radius 14; 16 dp | Migrated to primary; 56 dp retained, shared radius 16; external `saving` state retained. |
| `components/CheckMyLookSheet.tsx:1238` | Check this look | Async review | 54 / radius 17 / 14 dp | Migrated to primary; 54 dp retained, shared radius 16; `Checking…`; result branches untouched. |
| `components/OccasionPlanner.tsx:197 → components/OccasionPlanner.tsx:198` | Create today’s look / choose occasion | Static local action | 52 min / 14 / 14 dp | Migrated; primary compact; height 52 retained, radius is now 16; disabled follows shared disabled treatment. |
| `components/OccasionPlanner.tsx:226 → components/OccasionPlanner.tsx:216` | Sign in | Navigation | 52 min / 14 / 14 dp | Migrated; primary compact; height 52 retained, radius 16. |
| `components/OccasionPlanner.tsx:237 → components/OccasionPlanner.tsx:237` | Explore Amodka Premium | Premium navigation / upgrade CTA | 52 min / 14 / 14 dp | Excluded; preserved as a plain premium-upgrade action regardless of wording. |
| `components/OccasionPlanner.tsx:248 → components/OccasionPlanner.tsx:248` | Try again | Static retry | 52 min / 14 / 14 dp | Migrated; primary compact; height 52 retained, radius 16. |
| `components/OccasionPlanner.tsx:259 → components/OccasionPlanner.tsx:259` | Not now | Static close | 44 min / 12 / 13 dp | Migrated; text variant compact; height 44 retained, radius 16. |
| `components/TravelPlannerView.tsx:501 → components/TravelPlannerView.tsx:502` | Choose this look / Reuse this look | Static local assignment | 46 min / 13 / 12 dp | Migrated; primary compact; height 46 retained, radius 16; icon remains a trailing accessory. `onAssign` still called unchanged. |
| `components/TravelPlannerView.tsx:592 → components/TravelPlannerView.tsx:593` | Sign in | Navigation | 52 min / 14 / 14 dp | Migrated; primary compact; height 52 retained, radius 16. |
| `components/TravelPlannerView.tsx:602 → components/TravelPlannerView.tsx:603` | Explore Amodka Premium | Premium navigation / upgrade CTA | 52 min / 14 / 14 dp | Excluded; preserved as a plain premium-upgrade action regardless of wording. |
| `components/TravelPlannerView.tsx:612 → components/TravelPlannerView.tsx:613` | Check access again / Try again | Static retry | 52 min / 14 / 14 dp | Migrated; primary compact; height 52 retained, radius 16. |
| `components/PhotoRefusalNotice.tsx:20 → components/PhotoRefusalNotice.tsx:21` | Add manually | Navigation | 44 min / 12 / 13 dp | Migrated; primary compact; height 44 retained, radius 16. |
| `components/PhotoRefusalNotice.tsx:23 → components/PhotoRefusalNotice.tsx:22` | Remove / Choose another photo | Static action | 44 min / none / 13 dp | Migrated; text variant compact; height 44 retained, radius 16. |
| `components/AddedLooksSheet.tsx:79 → components/AddedLooksSheet.tsx:80` | See looks (prompt-provided copy) | Navigation/state activation | 56 min / 18 / 15 dp | Migrated; primary regular; height 56 retained, radius 16. |
| `components/AddedLooksSheet.tsx:89 → components/AddedLooksSheet.tsx:89` | Not now | Static dismissal | 52 min / none / 14 dp | Migrated; text variant compact; height 52 retained, radius 16. |
| `components/AmodkaErrorState.tsx:57 → components/AmodkaErrorState.tsx:58` | Try again | Static retry; handler supplied by caller | Original retry style: margin-top 8, vertical padding 10, horizontal 24, radius 10; height content-dependent (~48 dp), 13 dp | Migrated; primary compact, height 48 retained, radius 16. |
| `components/ErrorFallback.tsx:90 → components/ErrorFallback.tsx:91` | Try Again | Async reload; fallback resets on a handled failure | Padding 16 vertical / 24 horizontal; min width 200; radius 8; 16 dp | Migrated; primary regular; min width 200 and height 56 retained, radius 16. Handler resolves `false` on the existing recovery branch. |
| `components/LuxuryDialog.tsx:117 → components/LuxuryDialog.tsx:118` | Dialog primary / quiet / destructive choice | Static resolve (dialog caller owns follow-up) | 50 min / 25 / 15 dp | Migrated by tone to primary / text / destructive variants; height 50 retained, radius 16. The button owns its impact haptic; dialog resolve/close chain unchanged. |
| `components/AiProcessingConsent.tsx:162 → components/AiProcessingConsent.tsx:164` | Allow AI processing | Preference action; externally tracked by `busy` | 51 min / 9 / 14 dp | Migrated; primary compact with external busy; height 51 retained, radius 16. Existing `onAllow` unchanged. |
| `components/AiProcessingConsent.tsx:172 → components/AiProcessingConsent.tsx:174` | Decline / Not now | Consent action or dismissal | 51 min / 9 / 14 dp | Migrated; secondary compact; height 51 and handler/disabled condition retained, radius 16. |
| `app/(tabs)/index.tsx:332 → app/(tabs)/index.tsx:333` | Load styles / Retry loading styles | Async local load | 38 min / 10 / 12 dp | Migrated; primary compact; height 38 retained, radius 16; external `busy` follows `loadingStyles`. |
| `app/(tabs)/index.tsx:342 → app/(tabs)/index.tsx:343` | Open Outfits | Navigation | 38 min / 10 / 12 dp | Migrated; secondary compact; height 38 retained, radius 16. |
| `app/diagnostics.tsx:186 → app/diagnostics.tsx:187` | Full wardrobe data retry message | Retry | 38 dp implied by padding 10 + 12 dp type; radius 10 | Migrated; secondary compact; height 38 retained, radius 16; retry handler unchanged. |
| `app/outfit-ideas.tsx:456 → app/outfit-ideas.tsx:457` | Reset rename | Static local reset | Content height (14 dp text + vertical padding 20 ≈ 37); radius 10; 14 dp | Migrated; text compact; height 38 retained, radius 16. |
| `app/outfit-ideas.tsx:460 → app/outfit-ideas.tsx:459` | Cancel rename | Static dismissal | Content height (≈37); radius 10; 14 dp | Migrated; text compact; height 38 retained, radius 16. |
| `app/outfit-ideas.tsx:463 → app/outfit-ideas.tsx:460` | Save rename | Local state update | Content height (≈37); radius 10; 14 dp | Migrated; primary compact; height 38 retained, radius 16; handler unchanged. |
| `app/wear-log.tsx:236 → app/wear-log.tsx:237` | Browse Outfits | Navigation | Padding 12 vertical / 20 horizontal; radius 12; 14 dp | Migrated; primary compact; height 48 retained, radius 16; icon is leading accessory. |
| `app/choose-30.tsx:117 → app/choose-30.tsx:120` | Wardrobe load error / Tap to retry | Static retry (starts screen load effect) | Dynamic height from 24 dp padding, icon and error text; no radius; 13 dp text | Migrated; secondary regular; retains dynamic content with `height: auto`, radius 16; copy and retry state reset retained. |
| `app/choose-30.tsx:167 → app/choose-30.tsx:170` | Save selection | Async save/navigation | 50 min / 14 / 15 dp | Migrated; primary compact; height 50 retained, radius 16. Handled save rejection returns `false`; external `busy={saving}`. |
| `app/(tabs)/wardrobe.tsx:107 → app/(tabs)/wardrobe.tsx:107` | Load more items / Loading… | Async pagination | Padding 18 vertical; content height ~52; no radius; 13 dp | Migrated; text compact; height 52 retained, radius 16; promise passed to AppButton. |
| `app/(tabs)/wardrobe.tsx:240 → app/(tabs)/wardrobe.tsx:247` | Header Add item (plus icon) | Navigation/gated add flow | 44 x 44 / 14 / icon 24 dp; no visible label | Migrated as icon-only primary (not a close/back control); 44 x 44 retained, radius 16; accessible label “Add item”. |
| `app/(tabs)/wardrobe.tsx:262 → app/(tabs)/wardrobe.tsx:272` | Retry failed uploads | Async retry | 44 min / none / 13 dp | Migrated; text compact; height 44 retained, radius 16; promise passed through. |
| `app/(tabs)/wardrobe.tsx:337 → app/(tabs)/wardrobe.tsx:347` | Add First Item | Navigation/gated add flow | Content height ~43 from 13 vertical padding; radius 14; 14 dp | Migrated; primary compact; height 48, radius 16; plus icon retained as leading accessory. |
| `components/AuthNotice.tsx:53 → components/AuthNotice.tsx:54` | Reset password / Sign in instead / Try again | Navigation or static retry by error type | 36 min plus 4 top padding; no radius; 13 dp | Migrated; text compact; height 36 retained, radius 16; accessible labels and testID preserved; chevron remains trailing accessory. |
| `components/CoOrdLinkControls.tsx:63 → components/CoOrdLinkControls.tsx:66` | Yes | Async link + persistence | 44 min / 20 / 14 dp | Migrated; secondary compact; height 44 retained, radius 16; async result is awaited and handled errors return `false`. |
| `components/CoOrdLinkControls.tsx:67 → components/CoOrdLinkControls.tsx:77` | No | Async persisted dismissal | 44 min / 20 / 14 dp | Migrated; secondary compact; height 44 retained, radius 16; promise is awaited. |
| `components/CoOrdLinkControls.tsx:71 → components/CoOrdLinkControls.tsx:86` | Wearing these as a matching set? / Saving… | Async link | 38 min / none / 12 dp | Migrated; text compact; height 38 retained, radius 16; handled errors return `false`. |
| `app/(tabs)/profile.tsx:596 → app/(tabs)/profile.tsx:597` | Try again (AI preference) | Async refresh, handled by preference hook | 44 min / none / 13 dp | Migrated; text compact; height 44 retained, radius 16; existing refresh handler passed through. |
| `app/(tabs)/profile.tsx:606 → app/(tabs)/profile.tsx:608` | Sign in to save this preference to your account | Navigation | 44 min / none / 13 dp | Migrated; text compact; height 44 retained, radius 16. |
| `components/TravelPlannerView.tsx:345 → components/TravelPlannerView.tsx:346` | Add activity | Static local add | 44 min / 13 / 12 dp | Migrated; secondary compact; height 44 retained, radius 16; disabled at the existing maximum slot count. |
| `components/TravelPlannerView.tsx:417 → components/TravelPlannerView.tsx:413` | Clear look | Static local clear | 44 min / none / 11 dp | Migrated; text compact; height 44 retained, radius 16. |
| `components/TravelPlannerView.tsx:426 → components/TravelPlannerView.tsx:422` | Remove | Static local delete | 44 min / none / 11 dp | Migrated; destructive compact; height 44 retained, radius 16; trash icon retained. |
| `components/TravelPlannerView.tsx:440 → components/TravelPlannerView.tsx:436` | Remove activity | Static local delete | 44 min / none / 11 dp | Migrated; destructive compact; height 44 retained, radius 16; trash icon retained. |
| `components/AiProcessingConsent.tsx:156 → components/AiProcessingConsent.tsx:156` | Close (expanded privacy disclosure) | Static disclosure close | 44 min / 9 / 14 dp | Migrated; secondary compact; height 44 retained, radius 16. |
| `app/multi-item-review.tsx:207 → app/multi-item-review.tsx:208` | Continue in manual entry / Use AI for this photo | Navigation / state transition | Previously referenced missing style entries; dimensions unavailable | Migrated to primary / secondary compact buttons; no behavior changes. |
| `app/multi-item-review.tsx:219 → app/multi-item-review.tsx:220` | Return from manual failure | Navigation | Previously referenced missing style entries; dimensions unavailable | Migrated to primary compact. |
| `app/multi-item-review.tsx:228 → app/multi-item-review.tsx:227` | Retry or sign-in route from failure | Navigation / state reset | Previously referenced missing style entries; dimensions unavailable | Migrated to primary compact; handler branches unchanged. |
| `app/multi-item-review.tsx:243 → app/multi-item-review.tsx:240` | Return to Add Item | Navigation | Previously referenced missing style entries; dimensions unavailable | Migrated to secondary compact. |
| `app/multi-item-review.tsx:321 → app/multi-item-review.tsx:318` | Confirm N pieces and save | Async save via existing confirmation flow | Previously referenced missing style entries; height unavailable | Migrated; `busy={saving}` externally manages async state and keeps the existing confirm/save handler. Existing handled save failures remain handled by the screen. |
| `app/item-detail.tsx:416 → app/item-detail.tsx:417` | Save purchase price | Async, inline error handling | padding 12 vertical / 16 horizontal, radius 10; content-dependent (~48 dp), 14 dp | Migrated; primary compact, 48 dp, shared radius 16; `busy` follows existing saving state and handler is passed through. |
| `app/item-detail.tsx:104 → app/item-detail.tsx:104` | Try again (load item details) | Async retry; error is caught in the handler | Padding 10 vertical / 18 horizontal; radius 12; height content-dependent (~37 dp), 13 dp | Migrated; primary compact, 48 dp, shared radius 16; inline error remains and handled failure returns `false`. |

## Read-only exclusions (required inventory)

### Looks-card controls — untouched

Source inspected: `app/(tabs)/outfits.tsx`.

| File:line | Control / action | Kind | Current dimensions / font | Exclusion |
|---|---|---|---|---|
| `app/(tabs)/outfits.tsx:323` | Wear today | Async/state action through owner callback (wear logging) | 56 min / 28 / 14 dp; `lookWearButton` | Explicitly frozen Looks-card control. |
| `app/(tabs)/outfits.tsx:323` | Undo | Async/state action through owner callback | 56 min / 28 / 14 dp; `lookWearButton` | Explicitly frozen Looks-card control. |
| `app/(tabs)/outfits.tsx:335` | Heart / remove Love reaction | State action | 56 x 56, radius 28; icon 22 dp, no label font | Explicitly frozen Looks-card control. |
| `app/(tabs)/outfits.tsx:340` | “…” / more look actions | Opens card action sheet | 56 x 56, radius 28; icon 22 dp, no label font | Explicitly frozen Looks-card control. |
| `app/(tabs)/outfits.tsx:163` | Accessory garment tile / Open [garment] | Navigation to item details | 64 dp accessory column, minimum height 68 dp; image dimensions are separately style-defined | Part of Look-card content; left untouched. |
| `app/(tabs)/outfits.tsx:243` | Not today | Local reaction action from the “…” sheet | 52 min; font 14 dp; no radius specified | Related Look-card action sheet control; left untouched. |
| `app/(tabs)/outfits.tsx:252` | Export look / Preparing… | Async export | 52 min; font 14 dp; no radius specified | Related Look-card action sheet control; left untouched. |
| `app/(tabs)/outfits.tsx:263` | Cancel | Dismisses the “…” sheet | 48 min; radius unspecified; font 14 dp | Related Look-card action sheet control; left untouched. |
| `app/(tabs)/outfits.tsx:1404` | Pagination / look page dots | Navigation within carousel | 44 x 44 tap target; visible dot 7 x 7 or active width 22; no label font | Explicitly frozen Looks-card control. |
| `app/(tabs)/outfits.tsx:1387` | Unlock with Premium (locked look card) | Navigation to Premium | 54 min / 28 / 14 dp | Looks-tab locked-look card control; left untouched. |
| `app/(tabs)/outfits.tsx:1169` | Show all looks (icon-only close) | Clears the built-around filter | Icon-only control, no button dimensions / font | Icon-only control; left untouched. |

Current card styles confirmed at `app/(tabs)/outfits.tsx:1516-1530`: wear/undo are `minHeight: 56`, radius 28; icon actions are 56 x 56, radius 28; pagination hit targets 44 x 44. No JSX or style in this file was changed.

### Premium controls — untouched

| File:line | Control / action | Kind | Current dimensions / font | Exclusion |
|---|---|---|---|---|
| `app/(tabs)/profile.tsx:375` | Profile Premium card, opens Premium/sign-in | Navigation | Card layout; button nested inside, see next row | Explicitly excluded Profile Premium card; untouched. |
| `app/(tabs)/profile.tsx:393` | Upgrade to Premium | Navigation | 48 min / 14 / 15 dp | Explicitly excluded plain Upgrade CTA and Profile Premium control; untouched. |
| `app/premium.tsx:442` | Check billing availability again | Async state retry | Link-style, no explicit height/radius; 13 dp underlined | Inside Premium sheet; untouched. |
| `app/premium.tsx:465` | Continue with monthly/annual Premium | Async purchase | Padding vertical 16, radius 14; height content-dependent; 16 dp | Inside Premium sheet; untouched. |
| `app/premium.tsx:477` | Restore purchases | Async billing restore | Link-style, no explicit height/radius; 13 dp underlined | Inside Premium sheet; untouched. |
| `app/premium.tsx:481` | Manage subscription | Async customer-center launch | Link-style, no explicit height/radius; 13 dp underlined | Inside Premium sheet; untouched. |

The Premium screen’s `Premium membership active` state is static, not an action. Radio plan selection remains a select control and is excluded; the Premium sheet close control is icon-only. Both were left untouched.

### Other plain Upgrade to Premium copy — untouched

| File:line | Control / action | Kind | Current style | Exclusion |
|---|---|---|---|---|
| `app/(tabs)/profile.tsx:394` | Upgrade to Premium | Navigation | 48 min / 14 / 15 dp | Plain Upgrade CTA and Profile Premium card; leave unchanged. |
| `app/blueprint.tsx:192` | Upgrade | Navigation | Inline upsell button: 10 radius, 14 horizontal / 9 vertical padding, 12 dp label | Plain upgrade action regardless of button wording; leave unchanged. |
| `app/wear-log.tsx:361` | “Upgrade to Premium for your full wear history…” | Navigation gate card | Inline card row, radius 16, padding 16, 11 dp body copy and chevron | Upgrade gate, not a standalone button; leave unchanged. |
| `app/wear-log.tsx:218` | “Full history with Premium” | Navigation to Premium | Inline notice pill in a tappable row, row radius 12, 12 dp label; no standalone CTA | Premium gate row; leave unchanged. |
| `app/wear-log.tsx:379` | “Unlock full history & cost-per-wear” | Navigation gate card | Inline card row, radius 16, padding 16, 11 dp body copy and chevron | Premium gate, not a standalone button; leave unchanged. |
| `app/personal-intelligence.tsx:112` | “Combination learning — Premium” | Navigation to upgrade | Premium feature row, min-height 56, font 14 dp | Premium upsell row; leave unchanged. |
| `app/(tabs)/outfits.tsx:1390` | Unlock with Premium | Navigation to Premium | Locked Look card button: min-height 54, radius 28, font 14 dp | Looks-tab card control; explicitly untouched. |
| `app/add-item.tsx:1477,1512` | Upgrade | Navigation to Premium | Inline quota/limit upsell rows | Add Item is main-owned; untouched. |
| `app/bulk-review.tsx:1312` | Upgrade | Navigation to Premium | Inline quota upsell row | Bulk Review is main-owned; untouched. |
| `app/(tabs)/profile.tsx:633` | Amodka Premium / Manage | Navigation to Premium | Profile account navigation row | Profile Premium control; untouched. |
| `app/(tabs)/outfits.tsx:899,999,1020` | Premium scenario / Check My Look / planner upgrade callbacks | Navigation to Premium | Scenario or sheet/planner-owned routes | Looks/Check My Look and Premium upgrade routes; untouched. |
| `app/(tabs)/index.tsx:530` | Add Item quick-action tile (routes to Premium if gated) | Navigation to Add Item or Premium | Three-column quick-action card; not an Upgrade CTA | Navigation tile, not a standalone Upgrade button; left unchanged. |
| `components/OccasionPlanner.tsx:237` | Explore Amodka Premium | Navigation to Premium | 52 min / 14 / 14 dp | Excluded as a Premium-upgrade action regardless of wording. |
| `components/TravelPlannerView.tsx:603` | Explore Amodka Premium | Navigation to Premium | 52 min / 14 / 14 dp | Excluded as a Premium-upgrade action regardless of wording. |

Other Premium-gated screen routes are also left unchanged: `app/(tabs)/outfits.tsx` Premium scenario selection and Check My Look upgrade callback, `app/blueprint.tsx` upgrade entry above, and Premium-related callbacks from `components/TravelPlanner.tsx`. `app/(tabs)/wardrobe.tsx` Add item routes to Choose 30/Premium only when gated, but its visible action remains Add item rather than an Upgrade CTA.

## Other inspected controls not migrated

Non-CTA interaction classes were not migrated: select/radio controls, icon-only close/back controls, tabs, navigation rows, and the specifically excluded feedback controls. This includes item/garment selectors and color/relationship choices in `app/multi-item-review.tsx`; activity/day/packing controls in `components/TravelPlannerView.tsx`; occasion choices in `components/OccasionPlanner.tsx`; category filters, item tiles, list/grid toggles and the Free Wardrobe banner in `app/(tabs)/wardrobe.tsx`; and plan selection in `app/premium.tsx`.

Explicit non-migrations from this pass:

| File:line | Control | Reason |
|---|---|---|
| `app/(tabs)/wardrobe.tsx:297` | Profile/wardrobe data retry banner | It is a full-width retry row/banner, not a standalone primary/secondary CTA; left as requested. |
| `app/(tabs)/wardrobe.tsx:114-198, 215-238, 297, 312` | Garment tiles, filters, view toggle and hidden-items navigation row | Not CTA buttons; user explicitly excluded item tiles and filters. |
| `app/(tabs)/profile.tsx:321,327` | Save name / Cancel name edit icon actions | Kept as compact icon controls, not labeled primary/secondary CTA buttons. |
| `app/(tabs)/profile.tsx:286` | Wardrobe load retry row | Full-width retry banner row; allowed to remain. |
| `app/(tabs)/profile.tsx:623,654` | Sign out / Delete account | Account-management rows; explicitly allowed to remain. |
| `app/(tabs)/profile.tsx:448,456,553,560,633,641,648` | Profile rows linking to onboarding, refinements, wear log, personal intelligence and Premium tools | Navigation rows, not standalone CTA buttons. The Premium row remains untouched. |
| `components/CheckLookFeedback.tsx:24,37,44` | Helpful/unhelpful thumbs, reason chips and Skip | Explicitly excluded feedback buttons/chips; unchanged. |
| `app/(tabs)/wardrobe.tsx` category chips | Filter selections | Select controls, excluded. |

All migrated buttons use radius 16, including those retained at prior non-standard heights/widths. No font-size overrides were added to button styles.

## Dependencies and verification

- Installed versions: Expo `57.0.31`, Reanimated `4.5.1`, SVG `15.15.4`, Haptics `57.0.3`, Font `57.0.4`, Inter fonts `0.4.2`, and Cormorant fonts `0.4.1`. Cormorant was the only added runtime package; it is a bundled font package and needs no development build.
- `npx expo install --check` reports existing SDK patch drift in Expo and several Expo modules. U-2 did not upgrade the SDK or any pre-installed package. See the main U-2 report for the exact gates and device-verification limits.
- No generation calls or deployment.
