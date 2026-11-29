---
name: Native and web accessibility contract
description: Why mounted React Native prop assertions do not verify browser accessibility semantics.
---

Do not treat React Native host-mock accessibility assertions as evidence of the
rendered web accessibility contract.

**Why:** In this app, a visually selected radio had the correct native checked
state in mounted tests but no `aria-checked` in the actual browser. Dialog naming
and heading semantics also required a real DOM check.

**How to apply:** Keep appropriate native and explicit ARIA semantics together
for cross-platform UI, and verify selected/disabled states, dialog names,
headings and live regions in the rendered DOM when changing an important flow.
Browser attributes do not constitute a VoiceOver/TalkBack test.

Native layout claims also require device measurements, not host-mock style
assertions or manually supplied layout rectangles.

**Why:** The owner reproduced an empty upper verdict area and a missing Android
Edit action after the corresponding mounted style-prop tests passed.

**How to apply:** Use native `onLayout` diagnostics to establish the cause before
claiming the issue is fixed. Injected layout events verify logging/wiring only;
they do not run Yoga or verify clipping, transforms, or physical-device visibility.

For translucent Android modals, compare footer bounds with measured modal
bounds, not `Dimensions.window` alone.

**Why:** Device measurements showed that the modal included the status/navigation
areas excluded from the window height; treating them as the same viewport
incorrectly placed an otherwise in-bounds action outside the screen.

**How to apply:** Use parent-relative rectangles consistently and account for
modal-local safe-area insets before diagnosing navigation-bar overlap.

**Device confirmation (2026-10-16):** The user tested downward swipes while
scrolled and again at the top on a physical phone, and confirmed both behaved
as expected. The operating system and screen-reader behavior were not specified.

**Why:** Gesture arbitration cannot be established from code or mounted tests
alone.

**How to apply:** Treat the current shared sheet's top-versus-scrolled gesture
behavior as device-confirmed, but re-test after gesture-handler changes and do
not infer iOS, Android, VoiceOver, or TalkBack coverage from this confirmation.
