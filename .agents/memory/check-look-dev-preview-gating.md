---
name: Check My Look developer preview gating
description: How to keep preview-only UI and mock data out of Expo release bundles.
---

Expo production builds may remove a directly gated preview section from the
visible screen while still retaining mock fixtures referenced by reachable
helpers. Keep Check My Look preview factories and all preview-only data behind
a direct `__DEV__` plus disabled-by-default preview-constant guard, and verify
the actual Metro/Hermes production bundle for preview markers.

**Why:** A production Hermes export initially omitted the preview controls but
still contained the long fake-garment name because its fixture lived outside
the dev-only factory.

**How to apply:** When changing this preview, keep mock strings and result
builders inside the guarded factory, preserve the committed flag as `false`,
and inspect an actual production export rather than relying only on a test
bundler's minification.
