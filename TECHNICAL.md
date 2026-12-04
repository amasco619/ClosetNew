# Amodka — Technical Reference

> **READ THIS FIRST.** This document is the authoritative technical reference for Amodka. Any developer importing, migrating, or taking over this project must read this document in full before touching any code.
>
> **DO NOT modify any source files during the import or migration phase.** Get the app running exactly as-is first, verify all features work end-to-end, and only then begin any new development. Premature code changes before the environment is verified will make debugging significantly harder.

---

## Table of Contents

**Check My Look layout:** The owner confirmed the Android verdict layout on
device. The hidden keyboard form wrapper stays mounted with its selection and
answers retained. Church follow-up questions are direct scroll-content children;
their native `onLayout` y-position scrolls the question into view without
measuring a wrapper ref. Temporary verdict layout logs have been removed.

1. [Import / Migration Instructions](#1-import--migration-instructions)
2. [Project Overview](#2-project-overview)
3. [Tech Stack](#3-tech-stack)
4. [Architecture](#4-architecture)
5. [Folder Structure](#5-folder-structure)
6. [Data Flow](#6-data-flow)
7. [Environment Variables & Secrets](#7-environment-variables--secrets)
8. [Development Setup](#8-development-setup)
9. [Implemented Features](#9-implemented-features)
10. [Pending Features](#10-pending-features)
11. [Testing & Quality](#11-testing--quality)
12. [Security](#12-security)
13. [Key Conventions](#13-key-conventions)

---

## 1. Import / Migration Instructions

Follow these steps **in order**. Do not skip steps or modify code until step 7.

### Step 1 — Clone or fork the project
Import the Replit project into your new environment. Do not rename files, move directories, or alter the folder structure at this stage.

### Step 2 — Add all required secrets
In Replit, go to **Tools > Secrets** and add the following (see [§7](#7-environment-variables--secrets) for full details):

| Secret | Required |
|--------|----------|
| `GEMINI_API_KEY` | Yes |
| `SUPABASE_URL` | Yes |
| `SUPABASE_SECRET_KEY` | Yes |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes |
| `PHOTOROOM_API_KEY` | Yes |

Do **not** create a `.env` file. Replit secrets are injected automatically into the environment. A `.env` file will override the injected values and break Supabase initialisation.

### Step 3 — Install dependencies
Run in the Replit shell:
```
npm install
```
This installs all packages, applies patches (via `patch-package`), and auto-installs the git pre-commit hook.

### Step 4 — Start the backend
Start the **Start Backend** workflow. It runs `npm run server:dev` and listens on port 5000. Wait until you see the server is ready before starting the frontend.

### Step 5 — Start the frontend
Start the **Start Frontend** workflow. It runs Replit's managed `create-launch login --session "$REPLIT_EXPO_SESSION_SECRET"` step before Expo, then starts Metro with the `EXPO_PACKAGER_PROXY_URL` and `REACT_NATIVE_PACKAGER_HOSTNAME` variables for the Replit dev domain. The login step is deliberately non-fatal so Metro can still start if the short-lived session is unavailable. The Expo QR code will appear in the console. If the login reports an unexpected response, refresh the workspace to renew the session and restart this workflow.

### Step 6 — Verify the app
Open the app on a physical device using Expo Go, or in a simulator. Confirm:
- Welcome / sign-in screen appears
- Onboarding completes successfully
- Adding a wardrobe item triggers Gemini classification
- Outfit tab shows generated looks
- Profile and diagnostics screens load

### Step 7 — Only then begin new development
Once the app is confirmed working end-to-end in the new environment, you may begin writing new code. All changes should be tested with `npm test` before committing (the pre-commit hook enforces this automatically).

### Step 8 — Keep this document updated
Whenever you make a change that affects any section of this document — new API endpoints, file structure changes, new packages, feature additions, convention changes, or test suite updates — update TECHNICAL.md in the same commit. This document is the authoritative on-boarding reference; let it drift and the next developer (or agent) starts blind.

---

## 2. Project Overview

**Amodka** is a quiet-luxury virtual wardrobe and AI styling assistant for iOS and Android, built with Expo (React Native) and a lightweight Express backend.

- **Tagline:** "Your quiet-luxury stylist in your pocket."
- **Design aesthetic:** Quiet luxury — deep navy (#101826), champagne gold (#D0B892), sage (#8AA39B), blush (#EACFD3), warm off-white background (#F5F3F0). No emojis anywhere in the app. Inter font family throughout.
- **Target platforms:** iOS (primary), Android, with a web preview for development.

---

## 3. Tech Stack

### Frontend

| Technology | Role |
|-----------|------|
| **Expo SDK 57** | Native app runtime and build toolchain |
| **React 19.2 / React Native 0.86** | Cross-platform UI framework |
| **Expo Router** (file-based routing) | Screen navigation using `app/` directory conventions |
| **React Native Reanimated 4** | Smooth declarative animations (`withSpring`, `useSharedValue`, `FadeInDown`) |
| **React Native Gesture Handler** | Touch and gesture processing |
| **Expo Image** | High-performance image rendering with caching |
| **Expo Image Picker** | Camera and photo library access |
| **Expo Image Manipulator** | On-device image resizing before classification and storage upload |
| **Expo Location** | GPS coordinates for weather-aware outfit suggestions |
| **Expo Haptics** | Tactile feedback on chip selection and card taps |
| **Expo Linking** | Deep link handling for OAuth redirects |
| **Expo Web Browser** | In-app browser for Google/Apple OAuth flows |
| **Expo Auth Session** | OAuth PKCE session management |
| **Expo Crypto** | UUID generation (`Crypto.randomUUID()`) for item IDs |
| **Expo Localization** | Locale detection for temperature unit (°C / °F) |
| **Expo Glass Effect** | Liquid glass tab bar on iOS 26+ |
| **@expo-google-fonts/inter** | Inter font family (Regular 400, Medium 500, SemiBold 600, Bold 700) |
| **@expo/vector-icons** | Ionicons icon set |
| **React Native Safe Area Context** | Safe inset handling for notch/home indicator |
| **React Native Keyboard Controller** | Smooth keyboard avoidance |
| **react-native-svg** | SVG rendering support |
| **@tanstack/react-query** | Server state management and `apiRequest` helper |
| **zod / zod-validation-error** | Runtime schema validation |

### Backend

| Technology | Role |
|-----------|------|
| **Express** | HTTP server on port 5000, hosts API endpoints and landing page |
| **tsx** | TypeScript execution for the Express server in development (`npm run server:dev`) |
| **express-rate-limit** | IP-based rate limiting on all API endpoints |
| **axios** | HTTP client for Gemini API calls from the server |
| **node:http** | Raw HTTP server wrapping Express for Expo DevTools compatibility |

### Auth & Database

| Technology | Role |
|-----------|------|
| **Supabase Auth** | Email/password sign-up and sign-in, Google OAuth, Apple OAuth, password reset, session management |
| **Supabase Postgres** | User profile storage (`user_profiles` table) |
| **Supabase Storage** | Wardrobe item photos stored as `{userId}/{itemId}.jpg` |
| **@supabase/supabase-js** | Supabase client library |
| **Supabase Admin client** | Server-side entitlement reads, verified entitlement writes, and account deletion using `SUPABASE_SECRET_KEY` |
| **@react-native-async-storage/async-storage** | Session token storage (native) and all offline-first local persistence: wardrobe items, outfit reactions, wear log, blueprint slots, weather cache, affinity data, rotation cursors |

### AI & External APIs

| Technology | Role |
|-----------|------|
| **Google Gemini API** | Garment classification from photos. Primary alias: `gemini-flash-lite-latest`. Fallback model: `gemini-2.5-flash` (used when primary returns 429). Requires `GEMINI_API_KEY`. |
| **Open-Meteo** | Free weather forecast API (no API key required). Returns daily high/low temps and precipitation probability. |
| **ipapi.co** | IP-geolocation fallback when the user has not granted device location permission. |

### State Management

| Technology | Role |
|-----------|------|
| **React Context (`AppContext`)** | Global in-memory state for profile, wardrobe items, premium status, blueprint slots, outfit reactions, wear log, affinity data |
| **AsyncStorage** | All local persistence. Keys are namespaced under `@auracloset_*` |

### Dev & Tooling

| Technology | Role |
|-----------|------|
| **TypeScript** | Strict typing throughout; `npm run typecheck` runs `tsc --noEmit` |
| **pg** | Development-only PostgreSQL client for isolated database tests |
| **patch-package** | Applies the `expo-asset` patch on install |
| **eslint / eslint-config-expo** | Linting |
| **@babel/core / babel-plugin-react-compiler** | React compiler Babel transform |

---

## 4. Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Expo React Native App                 │
│   (app/ + contexts/ + constants/ + lib/ + components/)  │
│                                                         │
│  ┌──────────────┐   ┌─────────────┐  ┌──────────────┐  │
│  │  AppContext  │   │  Expo Router │  │  AsyncStorage│  │
│  │  (in-memory) │   │  (nav/routing│  │  (offline    │  │
│  │  wardrobe,   │   │   state)    │  │   persistence│  │
│  │  profile,    │   └─────────────┘  └──────────────┘  │
│  │  outfits)    │                                       │
│  └──────┬───────┘                                       │
└─────────┼───────────────────────────────────────────────┘
          │ fetch / axios
          ▼
┌─────────────────────────────────────────────────────────┐
│              Express Server (port 5000)                  │
│   server/index.ts → server/routes.ts                    │
│                                                         │
│   POST /api/classify-garment  (aiLimiter: 10/min)       │
│   POST /api/remove-background (bgRemovalLimiter: 30/min) │
│   GET  /api/user/entitlements (accountLimiter: 5/hr)    │
│   DELETE /api/user/delete-account (accountLimiter: 5/hr)│
└──────┬────────────────────────────────────────────────┬─┘
       │                                                │
       ▼                                                ▼
┌──────────────┐                           ┌────────────────────┐
│  Gemini API  │                           │  Supabase          │
│  (classify   │                           │  - Auth            │
│   garments)  │                           │  - Postgres DB     │
└──────────────┘                           │  - Storage (photos)│
                                           └────────────────────┘
```

### Authentication Flow

1. User taps "Continue with Google/Apple" → `lib/auth.ts` calls `supabase.auth.signInWithOAuth()`
2. Supabase returns an OAuth URL → app opens it in `expo-web-browser`
3. On native redirect, `createSessionFromUrl()` accepts only the exact expected callback base, parses a PKCE `code`, and calls `supabase.auth.exchangeCodeForSession()` with the SecureStore-bound verifier. Native implicit token callbacks are deliberately rejected.
4. Session tokens are stored in `expo-secure-store` on native (iOS Keychain / Android Keystore) via `SecureStoreAdapter`. They are **not** in `AsyncStorage`.
5. For email auth: `signInWithEmail()` first uses the rate-limited server check, then calls `supabase.auth.signInWithPassword()` on the client to establish the session. Server and client Supabase URLs must match; startup rejects non-root URLs, mismatches, or a URL that does not target the selected Amodka Production project.
6. Email sign-up sends only the email and password through the rate-limited server proxy using the publishable Auth key, then attempts the same email sign-in flow to establish the session. No confirmation redirect is needed while Supabase Confirm Email is disabled. Sign-up discloses `account_exists` only for provider-confirmed duplicate codes (`email_exists` or `user_already_exists`); the route remains behind `authLimiter`. A live duplicate probe against the selected Supabase project returned `user_already_exists` (422). If Supabase is configured to return an obfuscated success for duplicates, this signal is unavailable and must not be inferred. Sign-in remains non-enumerating: wrong passwords and unknown emails both map to `invalid_credentials`. Client auth failures use `AuthError` codes and catalogue-only copy; malformed/non-JSON proxy responses map to `network`. Provider outages, invalid keys, missing Auth endpoints, and unstructured provider errors without status/code return a generic retryable error and do not count as failed passwords. Internal auth diagnostics may record a sanitized provider code/status, never provider messages, emails, or passwords.
7. Password-reset redirect selection uses Expo's compile-time `EXPO_OS` value; avoid dynamically importing the React Native namespace, which can access unsupported native modules in Expo Go on iOS.
8. `AppContext` listens to `supabase.auth.onAuthStateChange()` for **subsequent** events only — `INITIAL_SESSION` is intentionally excluded (see Startup Initialization below). The `TOKEN_REFRESHED` entitlement read is deferred until after the callback returns so `authenticatedApiRequest()` can safely call `getSession()`.
9. A confirmed `SIGNED_OUT` event marks the auth session ended; navigation history is dismissed through `dismissAllIfPossible()` only when `router.canDismiss()` is true, then the root route is replaced with `/sign-in`. Profile sign-out and confirmed deletion use the same guard; repeated root/Profile resets are safe when one route remains. This prevents an unhandled `POP_TO_TOP` while ensuring Android Back cannot reopen private screens. Sign-out also advances the account generation, invalidating pending entitlement and wardrobe work so late responses cannot restore account-specific state. Startup/session-read errors remain retryable and do not mark the user signed out.
10. After intentional email or OAuth sign-in, `AppContext` publishes authenticated state only after profile hydration; the sign-in screen dismisses navigation history only when `router.canDismiss()` is true, then replaces itself with `/`. Forgot-password and password-recovery exits use the same shared guard. The index route waits for `appReady` before selecting tabs for a complete profile or onboarding for an incomplete profile. Mounted navigation coverage verifies both single-route and multi-route sign-in and recovery histories.

Email confirmation is controlled by the hosted Supabase Auth setting **Authentication → Providers → Email → Confirm Email**, not by an app-side mail-sending toggle. The user confirmed Email sign-ups are enabled and Confirm Email is off; physical Production signup on iOS and Android established sessions and opened the app on 2026-10-16. The user also verified `amodka://auth/confirm` is present in the Production project's Auth URL Configuration allowlist. Sign-up does not currently send that redirect because confirmation is disabled; if confirmation is enabled later, restore an in-app guidance flow and pass an allowlisted redirect. Do not auto-confirm users through a service-role admin path.
### Startup Initialization (deterministic, race-free)

On cold start, `AppContext.loadData()` is the single owner of the initialization sequence:

1. Read all AsyncStorage keys in one `Promise.all` (wardrobe, profile, slots, reactions, wear log, etc.)
2. Call `supabase.auth.getSession()` — a local SecureStore read, not a network call
3. If a session exists: call `loadUserDataFromDB(userId, authName, localSnap)` inline and await completion
4. `setAppReady(true)` in the `finally` block — guaranteed to fire after all data is settled
5. `app/index.tsx` gates all routing on `appReady: true` from AppContext

`INITIAL_SESSION` is **not** handled in `onAuthStateChange` because `loadData()` already covers it via `getSession()`. Handling it in the listener as well would recreate the race (`appReady` could fire before the DB load triggered by the listener finished). The listener handles `SIGNED_IN`, `SIGNED_OUT`, and `TOKEN_REFRESHED`; entitlement work for `TOKEN_REFRESHED` is scheduled after the callback returns to avoid re-entering Supabase Auth while its event lock is held.

Two context flags exposed to consumers:
- `appReady: boolean` — safe to route; only `true` after full initialization
- `isAuthenticated: boolean` — `true` when a valid Supabase session was found and DB data was loaded
- `authSessionEnded: boolean` — `true` after Supabase confirms `SIGNED_OUT` or account deletion succeeds; the root navigator routes to sign-in and clears private history

### Garment Classification Flow

1. User picks a photo in `app/add-item.tsx` via camera or gallery
2. **`expo-image-manipulator` resizes the image to ≤1024 px on the longest edge** (JPEG, 0.8 compress) — reduces the classify payload from a typical 4–12 MB to ~100–300 KB. The selected source URI is retained for save-time fallback; full-resolution base64 is not kept in component state.
3. Resized base64 is sent to `POST /api/classify-garment` on the Express server
4. Express validates and rate-limits the request, then calls Gemini API with a structured prompt
5. Gemini returns: category, subType, colorFamily, fabric, pattern, fit, neckline, sleeveLength, rise, warmthBand, dominantRgb, modelConfidence
6. Server derives: occasionTags (deterministic business rules), seasonTags, HSL/Lab colour values
7. Response is returned to the app; the item form is pre-filled
8. User reviews and confirms; a readable transparent cutout uploads unchanged as PNG. Otherwise the selected original is prepared as JPEG (≤1600 px longest edge, 0.85 compress) before uploading to Supabase Storage. A missing cutout cache is not a cloud-upload failure.

---

## 5. Folder Structure

```
app/
  _layout.tsx            Root layout — fonts, providers, navigation stack
  index.tsx              Entry router (checks session → tabs / onboarding / welcome)
  welcome.tsx            Welcome screen (sign-in or guest entry)
  sign-in.tsx            Email + social auth screen (sign-in and sign-up modes)
  forgot-password.tsx    Password reset request screen
  onboarding.tsx         Multi-step style profile quiz
  add-item.tsx           Add wardrobe item (camera / gallery + Gemini classification + Photoroom bg removal)
  bulk-review.tsx        Bulk review grid — parallel AI classification + batch save (reached via add-item multi-select)
  item-detail.tsx        Item detail and edit screen
  premium.tsx            Premium upgrade screen
  wear-log.tsx           Full outfit wear history grouped by date
  outfit-ideas.tsx       Outfit ideas for a selected wardrobe item
  auth/
    callback.tsx         OAuth callback landing screen — calls supabase.auth.getClaims(), routes to '/' (index) when a session exists, '/sign-in' when not
  (tabs)/
    _layout.tsx          Tab bar configuration (liquid glass on iOS 26+)
    index.tsx            Home / Dashboard tab
    wardrobe.tsx         Wardrobe grid tab
    outfits.tsx          Outfit recommendations tab
    profile.tsx          Profile and settings tab

components/              Shared React Native components
  ErrorBoundary.tsx      Top-level error boundary
  LuxuryDialog.tsx       Accessible branded confirmation and information modal
  LuxuryFeedbackProvider.tsx Root dialog/toast queues and hooks
  LuxuryToast.tsx         Safe-area success/error toast with optional Undo
  SwipeToDismiss.tsx     Android swipe-to-dismiss gesture wrapper with drag handle (no-op on iOS/web)

contexts/
  AppContext.tsx          Entire app state: profile, wardrobe, premium, blueprint slots,
                         outfit reactions, wear log, affinity, rotation cursors
  LuxuryFeedbackContext.tsx Dialog and toast hooks consumed by app screens

constants/
  colors.ts              Theme colour tokens
  types.ts               All shared TypeScript types (BodyType, StyleGoal, WardrobeItem, etc.)
  blueprintSlots.ts      Per-style-goal slot arrays (6 blueprints × ~19 slots)
  blueprintCore.ts       Pure blueprint algorithm: buildProfileBlueprintSlots(profile)
  blueprintPriority.ts   applyLifestyleWeights(), LIFESTYLE_CATEGORY_WEIGHTS
  wardrobeBlueprint.ts   getProfileBlueprint() — delegates to blueprintCore, adds sampleImage
  outfitGenerator.ts     generatePersonalizedOutfits(), generateOutfitsForItem()
  outfitScoring.ts       Combo scorer, SCENARIO_AFFINITY, STYLE_PREFERRED_COLORS
  outfitRotation.ts      Daily rotation engine: applyDailyRotation(), tieredShuffle()
  outfitGroupsCore.ts    Outfit recipe groups
  wardrobeDiagnostics.ts Deep diagnostics engine (health score, gap analysis)
  affinity.ts            Personal calibration: per-item affinity, per-pair pairAffinity
  weather.ts             Weather-aware outerwear logic, Open-Meteo integration
  orphanDetection.ts     Ghost-item recovery helpers: detectNoPhotoOrphans(), detectFileOrphans(), applyOrphanResolution()
  accountDeletionCleanup.ts  Clear private device cache and app-managed wardrobe photos only after server deletion succeeds
  rePhotographSave.ts    Legacy add+remove helper (not used by the current replacement screen)
  guestPhotoCleanup.ts   deleteGuestPhoto(), runGuestRemoval(), buildGuestPhotoDestPath() — guest local file cleanup

lib/
  auth.ts                Auth helpers (signIn/Up/Out, OAuth, password reset)
  supabase.ts            Supabase client (SecureStore session adapter for native)
  storage.ts             uploadWardrobeImage() — uploads to Supabase Storage
  query-client.ts        @tanstack/react-query setup, apiRequest() helper
  photoroom.ts           removeBackground() client — calls /api/remove-background, retries on photoroom_timeout
  classifyPath.ts        resolveClassifyBase64(), selectClassifyPayload(), resolvePhotoUri() — bg-removal/classify pipeline helpers
  uploadArg.ts           resolveWardrobeUploadArg(), stripDataUriPrefix() — upload argument normalisation
  rebaseGuestPhotoUri.ts rebaseGuestPhotoUri() — Android post-update documentDirectory path fix for guest photos
  bulkClassifyCore.ts    Parallel classification helpers shared between add-item and bulk-review
  alertDialogAdapter.ts  Alert.alert-compatible adapter for the branded dialog queue
  carouselUtils.ts       Carousel layout utilities for bulk-review grid

server/
  index.ts               Express server entry (port 5000, 10mb JSON body limit)
  routes.ts              Route registration (single/multi-item classification, removeBackground, auth, account deletion)
  classify-garment.ts    POST /api/classify-garment — Gemini classifier
  classify-multi-item.ts POST /api/classify-garments — isolated B1/B2 multi-item classifier and envelope validator
  remove-background.ts   POST /api/remove-background — Photoroom background removal; 15 s AbortController timeout; error codes from shared/photoroom-error-codes
  supabase.ts            Server-side Supabase admin client
  middleware/
    rateLimiter.ts       aiLimiter, bgRemovalLimiter, accountLimiter exports

shared/
  photoroom-error-codes.ts  Shared error-code string constants (PHOTOROOM_TIMEOUT_ERROR, PHOTOROOM_ERROR, etc.) imported by both server/remove-background.ts and lib/photoroom.ts

assets/
  body_types/            Illustrated body shape images (6 types)
  recommendations/       Sample images for blueprint slots (19 flat-lay photos)

__tests__/               160 test suites (see §11)

scripts/
  run-tests.mjs          Test runner (tsx, Node)
  watch-tests.mjs        File-watch test runner (400ms debounce)
  install-hooks.mjs      Git pre-commit hook installer (runs on npm install)
  post-merge.sh          Post-merge setup script (runs after task merges)
```

---

## 6. Data Flow

### Wardrobe Item Lifecycle

```
User takes/picks photo
  → add-item.tsx stores original full-res base64 (photoBase64) + asset URI
  → expo-image-manipulator resizes to ≤1024 px longest edge → classifyBase64
  → POST /api/classify-garment (Express + Gemini) receives classifyBase64 (~100–300 KB)
  → Item form pre-filled with classification results
  → User confirms
  → Crypto.randomUUID() generates item ID
  → read cached transparent PNG, or prepare original JPEG if unavailable
  → uploadWardrobeImage() uploads to Supabase Storage: {userId}/{itemId}.png or .jpg
  → addWardrobeItem() saves item to AppContext state + AsyncStorage
  → Blueprint slots updated (first matching needed slot becomes owned)
  → generateOutfitsForItem() builds "just added" outfit suggestions
```

### Outfit Generation

```
AppContext wardrobe + profile
  → generatePersonalizedOutfits() [constants/outfitGenerator.ts]
    → generateOutfitPool(): all valid outfit combinations, scored
    → affinity multipliers applied (constants/affinity.ts)
    → weather-aware outerwear gating (constants/weather.ts)
  → applyDailyRotation() [constants/outfitRotation.ts]
    → tieredShuffle() with seeded Mulberry32 PRNG
    → per-scenario quotas (Free: 2/day, Premium: 4/day, Guest: 1/day)
    → hero-diversity enforcement (yesterday's heroes deprioritised)
    → cross-scenario fingerprint dedup
    → completeness bias (+1 confidence for full shoe+bag+jewelry stack)
  → Outfits tab renders result
```

### Local Persistence (AsyncStorage keys)

| Key | Contents |
|-----|---------|
| `@auracloset_profile` | UserProfile object |
| `@auracloset_wardrobe` | WardrobeItem[] array |
| `@auracloset_slots` | Blueprint slot statuses |
| `@auracloset_reactions` | OutfitReaction[] array |
| `@auracloset_wear_log` | WearEntry[] array |
| `@auracloset_affinity_v1` | Per-item and per-pair affinity signals |
| `@auracloset_rotation_v1` | Per-scenario rotation cursors and seeded shuffle state |
| `@auracloset_weather_v1` | WeatherSnapshot (6-hour cache) |
| `@auracloset_mood_of_day` | MoodOfDay[] array |

---

## 7. Environment Variables & Secrets

All secrets are set in **Replit Secrets (Tools > Secrets)**. Never commit secrets to code or create a `.env` file.

### Required Secrets

| Secret | Used by | Description |
|--------|---------|-------------|
| `GEMINI_API_KEY` | `server/classify-garment.ts` | Google Gemini API key. Needs access to `gemini-flash-lite-latest` and `gemini-2.5-flash` models. |
| `SUPABASE_URL` | `server/supabase.ts` | Your Supabase project URL (e.g. `https://xyzabc.supabase.co`). Used by the server-side admin client. |
| `SUPABASE_SECRET_KEY` | `server/supabase.ts` | Supabase service-role (secret) key for server-side entitlement reads, verified entitlement writes, and account deletion. Keep confidential — bypasses RLS and has full database access. |
| `EXPO_PUBLIC_SUPABASE_URL` | `lib/supabase.ts` | Your Supabase project URL. The `EXPO_PUBLIC_` prefix injects it into the Expo bundle for the client-side Supabase client. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `lib/supabase.ts` | Supabase anonymous/publishable key. Safe to bundle; RLS policies enforce row-level access control. |
| `PHOTOROOM_API_KEY` | `server/remove-background.ts` | Photoroom background-removal API key. Required for `POST /api/remove-background`. Without it the endpoint returns HTTP 503 and the app falls back to the original photo. |

### Runtime Environment Variables (auto-set by Replit workflows)

| Variable | Set by | Description |
|----------|--------|-------------|
| `EXPO_PACKAGER_PROXY_URL` | Start Frontend workflow | Points Expo to the Replit dev domain proxy |
| `REACT_NATIVE_PACKAGER_HOSTNAME` | Start Frontend workflow | Expo Metro hostname |
| `EXPO_PUBLIC_DOMAIN` | Start Frontend workflow | Used for API base URL in development |

---

## 8. Development Setup

### Prerequisites
- Node.js 20+
- npm 10+
- A physical iOS/Android device with Expo Go, or a simulator

### Starting the app

```bash
# 1. Install dependencies (also installs pre-commit hook)
npm install

# 2. Start the backend (keep this terminal open)
npm run server:dev    # or use the "Start Backend" Replit workflow

# 3. Start the frontend (separate terminal)
npx expo start --localhost   # or use the "Start Frontend" Replit workflow
```

### Useful scripts

| Command | Description |
|---------|-------------|
| `npm test` | Run all 160 test suites once |
| `npm run test:watch` | Re-run tests on file change (400ms debounce) |
| `npm run typecheck` | TypeScript type-check (`tsc --noEmit`) |
| `npm run lint` | Run the Expo SDK 57 ESLint checks for app, component, and source files |
| `npm run hooks:install` | Re-install or update the git pre-commit hook |
| `npm run server:dev` | Start the Express server with hot-reload via tsx |

### Pre-commit hook

A pre-commit hook is automatically installed on `npm install`. It runs:
1. `npm run typecheck` — blocks the commit if there are type errors
2. `npm test` — blocks the commit if any test suite fails

If you need to bypass it in an emergency: `git commit --no-verify` (use sparingly).

---

## 9. Implemented Features

### Luxury UI — Welcome, Sign-in & Onboarding Screens
All three entry screens were redesigned with a quiet-luxury visual system:

**Welcome screen (`app/welcome.tsx`):**
- Full-screen `assets/images/closet.jpg` background with a 14-second Ken Burns slow-breathe animation (scale 1.0 → 1.07, `withRepeat` via Reanimated)
- Three-stop `LinearGradient` scrim (`navyScrimTop` → `navyScrimMid` → `navyScrimBottom`)
- Two `BlurView` (intensity 28) glass buttons: gold-bordered "Get started" and ghost-glass "I already have an account"; both remain available on return from onboarding
- Atelier micro-label in champagne gold (letter-spacing 4.5), 34 px bold headline, translucent tagline
- Supabase session check (`supabase.auth.getSession`) fires on mount; authenticated users are forwarded directly to tabs
- `expo-image` used (not RN `Image`) for `closet.jpg` to support the `transition` prop

**Sign-in screen (`app/sign-in.tsx`):**
- Email sign-up asks only for email and one password; the password requirements are shown inline. `signInWithEmail`, Google/Apple OAuth, email validation, forgot-password routing, and error display remain.
- Visual layer replaced: closet.jpg background with deepened scrim, `BlurView` (intensity 30) glass inputs with gold focus border (`Colors.glassBorderWhite` → `Colors.secondary`), social auth as `BlurView` glass cards, gold underline tab switcher, champagne gold submit button

**Onboarding screen (`app/onboarding.tsx`):**
- Step 0 redesigned: atelier `◆` monogram badge, "May we have your name?" copy, elevated surface `TextInput` with gold focus state and subtle shadow; `FadeInDown` stagger (60 / 120 / 180 ms)
- On step 0, the back button explicitly replaces onboarding with Welcome because "Get started" replaces the Welcome route; later-step back navigation remains within onboarding
- Progress indicator: replaced dot-segment array with a liquid capsule track (fills proportionally per step) + "STEP N OF 9 · PERSONAL CALIBRATION" micro-label in sage
- Footer CTA: navy card with champagne gold text and arrow icon; disabled state uses translucent fill
- All 9 steps (name, body type, face shape, eye colour, skin tone, style goals, lifestyle, extras, finish) content unchanged

**New colour tokens in `constants/colors.ts`** (all additions — no existing token modified):
`navyScrimTop`, `navyScrimMid`, `navyScrimBottom`, `navyScrimAuthMid`, `navyScrimAuthBottom`, `glassBorder`, `glassBorderWhite`, `glassSurface`, `glassSurfaceGold`

**Code:** `app/welcome.tsx`, `app/sign-in.tsx`, `app/onboarding.tsx`, `constants/colors.ts`, `assets/images/closet.jpg`

---

### Shared UI tokens and AppButton (U-2)

`constants/uiTokens.ts` adds the new `UI_TOKENS` namespace without changing the
existing colour/theme exports. The palette uses ink/navy/ivory/sand/champagne,
gold (lines only), bronze (small text), bordeaux, text/body/muted and border
tokens; Inter 400/500/600 is the UI family and Cormorant Garamond 500 is the
32 px display style. Screens do not adopt the new display serif in U-2.

`app/_layout.tsx` loads Inter and Cormorant with `expo-font`, keeps the splash
screen for at most three seconds while waiting, then continues using native
system serif/sans fallbacks if loading fails or times out. `AppButton` in
`components/AppButton.tsx` provides primary, primary-on-dark, secondary, text
and destructive variants; compact and regular sizes; 48 dp minimum touch
targets; reduced-motion/accessibility handling; and the delayed stitch state
for async actions. Existing screen dimensions and wording are retained except
for the approved loading/success labels. See
`docs/reports/u2-design-tokens-stitch-button.md` and
`docs/reports/u2-remaining-cta-inventory.md` for the component, label choices,
screen migrations, excluded controls and verification results.

The only new runtime dependency is
`@expo-google-fonts/cormorant-garamond`; it does not require a development
build. No Expo SDK or existing dependency was upgraded.

---

### Profile Premium card and Premium screen (U-9)

Profile's Free Premium card and the full-height Premium modal use Cormorant
Garamond/Inter and the quiet-luxury tokens. The Premium screen's
`PREMIUM_THEME_VARIANT` in `app/premium.tsx` selects dark or ivory, including
sheet chrome and status bar. The screen presents the existing purchase,
restore, readiness and management actions with real localized offerings,
same-currency annual savings, renewal terms and nearby legal links. Billing
access remains server-authoritative; only a verified purchase returns success
to the shared AppButton animation.

Deep Diagnostics appears once in Profile Activity for all plans. Free taps
open Premium, guests receive the sign-in prompt, and Premium taps open
Diagnostics. The Diagnostics route also checks the existing AppContext access
state before displaying data or loading the full wardrobe. The Check my look
`onUpgrade` hook remains unwired in the sheet; its parent still targets
`/premium`. No other Premium gate or Looks-tab behavior was changed.

See `docs/reports/u9-profile-premium.md` for the copy inventory, all 13 mocked
screen states, checks and physical-device limitations.
The server's 5/30 judge quota literals remain unchanged by owner decision.
A test-only parity guard compares them with the resolved UI quota constants;
the existing public Free allowance override is client-only, not server policy.

U-9b selects the existing ivory Premium theme, shortens comparison cells into
48/20/32 percent columns with full-width descriptions, and keeps the Profile
card dark. `PREMIUM_PREVIEW_ENABLED` is currently `false`. Setting it to `true`
exposes 13 isolated mock UI states in development only when `__DEV__` is also
true; preview bypasses billing/readiness/entitlement actions without changing
the real account.
See `docs/reports/u9b-premium-ivory-and-preview.md` for contrast, tests,
activation instructions and the unverified device/layout limits.

---

### Onboarding — Couture SVG Body Shape Illustrations
The six body-type cards in onboarding step 1 (Body Shape) now display inline vector silhouettes instead of raster PNGs.

**Implementation:**
- 6 SVG files created in `assets/body_types/` (`.svg` alongside the retained `.png` originals)
- Onboarding renders them as inline `react-native-svg` components (`Svg`, `Circle`, `Path`, `Line`, `Ellipse`, `Rect`) via the `BodyTypeSVG` function component defined at the top of `app/onboarding.tsx`
- `BODY_TYPE_IMAGES` PNG map and the `Image`/`ImageSourcePropType` react-native imports were removed
- Each silhouette: `viewBox="0 0 100 145"`, head circle + bezier body path (navy stroke, translucent navy fill), unique champagne gold accent element per archetype:

| Shape | Gold accent |
|---|---|
| Hourglass | Dashed waist cinch line at hip level + faint shoulder reference line |
| Pear | Dotted ellipse halo at hip level |
| Apple | Dotted circle halo at midsection |
| Rectangle | Dashed structural rect overlay across torso |
| Inverted Triangle | Solid gold shoulder bar + faint dashed secondary |
| Athletic | Two horizontal posture dashes at chest and waist |

- `tsconfig.json` `exclude` array updated to include `"attached_assets"` to prevent reference template files from being type-checked

**Code:** `app/onboarding.tsx`, `assets/body_types/*.svg`, `tsconfig.json`

---

### Onboarding
Multi-step style quiz capturing: name, body type (with illustrated SVG silhouettes for 6 body shapes), eye colour, skin tone, undertone, primary and secondary style goals, and lifestyle percentages (work / casual / events / active / brunch). Profile is persisted to AsyncStorage and Supabase. Advancing or skipping a step saves the answers and current step; optional answers use the existing profile metadata storage. The app routes to authenticated tabs only when `profile.onboardingComplete` is true and all required profile answers are present; a stale completion flag cannot fill in a missing answer or skip onboarding.
When onboarding reopens, it resumes at the earliest unanswered required question, or the saved step when all required answers are already present. Completing onboarding clears the saved step.

Phase A keeps all step requirements, saved fields, and Skip behavior intact. Disabled Continue buttons now show a polite, reserved-height helper with a matching accessibility hint. The final action saves completion, replaces the route with Home, then opens Add Item so Back returns to Home. The screen uses the shared Cormorant/Inter tokens, a 15%-offset progress scale that reaches 100% on the last step, and `KeyboardAvoidingView` from `react-native-keyboard-controller`. Mounted coverage checks helper copy and gating, layout callbacks, progress targets, Skip progression, and guest/regular routing.

Production Android bundling was checked to ensure the Premium and Check My Look development-preview branches are absent; both preview constants remain disabled.

**Code:** `app/onboarding.tsx`, `components/AppButton.tsx`, `contexts/AppContext.tsx`, `__tests__/onboardingNavigation.test.ts`

---

### Wardrobe Digitisation
Users photograph or select items from their photo library. Before any network call is made, `expo-image-manipulator` performs two on-device resize passes:
- **Classify pass** — longest edge clamped to 1024 px, JPEG 0.8 compress → `classifyBase64` sent to Gemini (~100–300 KB)
- **Storage pass** — the shared upload boundary caps the longest edge at 1600 px and verifies at most `MAX_STORAGE_UPLOAD_BYTES = 6_000_000` decoded bytes (decimal 6 MB). JPEG quality starts at 0.85 and steps through 0.7, 0.55 and 0.4 only if necessary. PNG cutouts remain PNG to preserve transparency; oversized PNGs are rejected rather than flattened.

Storage uploads never fall back to an unbounded original. `lib/storageUploadImage.ts` obtains dimensions from saved local metadata or React Native `Image.getSize()` and queues the longest-edge resize before the first rendered bitmap; it no longer renders an original `ImageRef` merely to obtain dimensions. `lib/prepareClassificationImage.ts` uses the same metadata-only probe before its 1024 px resize. The installed RN 0.86 Android implementation reads orientation-aware encoded-image metadata, not a decoded bitmap. `lib/storageUploadBounds.ts` verifies the encoded output before either bucket uploader can send it. This covers single-item, bulk, multi-item crops, guest-to-account sync (including legacy original guest picker files), cached PNG cutouts and the currently unused try-on helper. Small images are not upscaled. The original local source is retained; only generated codec files are cleaned up. Client-side item caps: Guest = 8, Free = 30, Premium = 2,000; server-side capacity enforcement is not part of B1.

`uploadWardrobeImage()` accepts an optional `mimeType` parameter (`'image/jpeg'` default, `'image/png'` supported); the file extension is derived from the MIME type. `deleteWardrobeImage()` removes both `.jpg` and `.png` variants to handle items stored under either extension.

Permanent Storage rejections (including HTTP 413/415, invalid-request 400/422 and known size/MIME error codes) are distinguished from network/429/5xx failures. Bulk saves remain local-only in review with **Upload failed**, an explanation and the existing explicit **Retry save** action; no partial batch is committed. Guest migration persists a sanitised per-item `uploadError` in its existing local journal, skips that item on automatic foreground/restart sync, retains its local photo, and exposes **Retry failed uploads** in Wardrobe. Only that manual action clears failure markers for the active owner. Bucket settings, server code and remote database schema are unchanged.

Guest sync passes the managed photo URI and any saved `localPhotoDimensions` directly to `prepareStorageUploadImage`; it does not first read the full original into Base64. Native resize/encode runs before the 20-second per-photo network deadline, which covers `uploadPreparedWardrobeImage`'s Storage upload and signed-URL step. The normal `uploadWardrobeImage` entry point uses the same preparation/network halves. Guest single-item saves now use `saveGuestPhoto` and that same bounded codec before writing a managed file (1600 px / 6 MB, PNG remains PNG). Picker dimensions are used for original sources; saved dimensions describe the resulting file, not the old original. If preparation fails, the existing local-copy fallback is retained with `guestSyncNeedsManualRetry`; claiming that item immediately uses the existing manual **Upload failed** state instead of automatic preparation. Neither source is deleted on failure. These optional fields are local-only, not database columns. Legacy journal originals remain supported; disposition and row-confirmed source reclamation rules are unchanged.

Every caught failed photo-transfer attempt records `lastUploadFailure` in the existing owner-bound journal and emits one JSON `console.warn` line with the identical allowlisted fields: `stage` (`prepare`, `upload`, `signed-url`), short `code`, optional numeric HTTP `status`, total attempt `elapsedMs` (including preparation), and `attemptCount`. No raw error, URI or account/item identity is included in that diagnostic. Three consecutive **unrecognised** failures set the existing manual-only failure marker. Known HTTP errors, known timeouts and connectivity/DNS failures do not count and break that consecutive-unknown sequence; recognised permanent rejections still stop immediately. Manual retry resets the attempt cycle and unknown counter, retaining the last diagnostic until another failure or successful upload replaces/clears it. Known transient retry behaviour is otherwise unchanged.

Before native preparation, sync durably writes an owner-bound per-entry `preparationInFlight` marker. A successful upload or caught failure clears it in the same journal write as its outcome; caught failures reset `consecutiveCrashCount`, so offline/HTTP failures are not crashes. Startup first reconciles confirmed remote rows. For an unconfirmed surviving marker, the first interruption increments the crash count and permits one automatic retry; the second consecutive interruption sets the existing manual **Upload failed** state and **Retry failed uploads** action. Manual retry resets that count and the high-risk flag. An account-change abort clears its marker without counting as a crash. This is a local-journal change only; no server, schema, consent or absorb/discard rule changed. Native process termination/peak-memory behavior still requires physical-device verification; see `docs/reports/guest-sync-crash-loop-fix.md`.

The network deadline is still a `Promise.race`, not cancellation: late successful uploads can remain unreferenced if no garment row is committed. Retry uses the stable owner/migration-ID path with `upsert: true`, not a new object key. An idempotent finalisation/cleanup design is documented **only**, not implemented, in `docs/reports/guest-sync-large-photo-fix.md`.

**Recent improvements to `app/add-item.tsx`:**
- `gestureEnabled: false` on the add-item stack screen (set in `app/_layout.tsx`) — prevents the iOS swipe-back gesture from partially dismissing the form mid-save.
- "Cancel" text button replaces the earlier icon-only close control, improving accessibility and clarity.
- Subtype chip rows use `flexDirection: 'row', flexWrap: 'wrap'` instead of a `ScrollView` — all sub-types are always visible without horizontal scrolling.
- Photoroom background removal is now invoked between photo selection and classification (see [Photoroom Background Removal](#photoroom-background-removal) for the full pipeline).
- Re-photograph flow: `replaceItemId` updates the same owned garment row after upload; it does not insert/remove rows or consume an additional wardrobe slot (see [Re-photograph Flow](#re-photograph-flow)).
- Multi-select now routes directly to `bulk-review.tsx` with no intermediate splash screen.

**Code:** `app/add-item.tsx`, `contexts/AppContext.tsx`, `lib/database.ts`, `lib/storage.ts`, `lib/classifyPath.ts`, `lib/uploadArg.ts`

---

### Gemini Garment Classification
A resized base64 image (≤1024 px, ~100–300 KB) is sent to `POST /api/classify-garment`. Gemini classifies the item into category, subType, colourFamily, fabric, pattern, fit, neckline, sleeveLength, rise, warmthBand, and returns a dominant RGB for perceptual colour scoring. The server applies deterministic occasion and season rules on top of Gemini's output for consistency. Content guardrails reject selfies, blurry images and non-clothing subjects. The classification prompt, vocabulary and deterministic processing remain unchanged.

**Vocabulary contract:** `shared/garmentVocabulary.ts` is the shared source for stored garment tokens, display-label overrides, classifier aliases, picker applicability, and declared judge/classifier-only exceptions. The Add Item pickers, garment type definitions, both classifier option lists, judge exporter allowlists, and recommendation-semantics schema consume it without changing their current values. `__tests__/vocabularyContract.test.ts` reads ordered SQL migrations and fails on undeclared differences; its fixture linter reports and allowlists the known Set 4–6 exceptions. `textileIdentity` is accepted and preserved by semantic round trips but remains absent from user controls. The classifier prompt still describes neckline and sleeve length as required for tops/dresses, while the response parser continues to tolerate their absence.

Matching pairs and coordinated sets worn as a unit count as one item. Multiple-garment refusal applies only to unrelated garments without a dominant item; uncertain multiplicity favors classifying the dominant item. HTTP 422 `content_guardrail` is a non-retryable result with fixed calm client copy and manual entry, not a transient failed analysis. The original five content guardrails and stole/textile safeguards remain in force. See `docs/reports/classifier-pairs-refusal.md`.

**Runtime configuration and reliability:** Both classifiers use the same model order. `GEMINI_PRIMARY_MODEL` and `GEMINI_FALLBACK_MODEL` override it; the concrete defaults are `gemini-3.5-flash-lite` then `gemini-3.5-flash`. A primary HTTP 429 skips the primary retry and goes directly to the fallback. For HTTP 500/502/503/504, timeout, network errors and malformed JSON, the primary is retried once after short jitter and then the fallback is tried once. HTTP 404 is a model-configuration error; 401/403 and guardrail refusals are terminal. `MAX_TOKENS` is logged and retried once with twice the output-token budget. The bounded provider sequence has a 39-second deadline. Startup logs the model order and checks model metadata; metadata availability does not prove generation. Run `npx tsx scripts/check-gemini-models.mjs` for a live synthetic-image generation check of both configured models. The observed `gemini-3.5-flash` ID resolved to provider model version `gemini-3.6-flash`; this alias is not a fixed version. Gemini 3 models use the lowest supported thinking level configured for the model; Gemini 2.5 Flash uses `thinkingBudget: 0`. One structured classification-request line carries the route request ID, model attempts, statuses, finish reasons, outcome code and durations; it excludes user identifiers, image bytes/hashes and prompt content/hashes. No environment values were changed.

**Evaluation boundary:** The private real-photo evaluator's existing pinned-model allowlist is unchanged. It intentionally rejects the new runtime default until a separately approved, provider-evidenced allowlist update; its offline fixture test explicitly selects its existing pinned test model rather than relying on runtime defaults. The synthetic generation check proves neither garment-classification accuracy nor performance under load.

**Upload diagnostics:** preparation/staging diagnostics remain off by default. For those investigations only, set `EXPO_PUBLIC_UPLOAD_DIAGNOSTICS=1` and restart Metro. Both `__DEV__` and this flag are required for preparation/staging logs, on-card diagnostic text and the batch build stamp. Logs use `console.log`, not LogBox-triggering warnings. `reportUploadError({stage,code})` retains its two-field shape, accepts allowlisted stages and bounded diagnostic code tokens, and remains flag-gated and a release no-op. It never accepts exceptions, messages, paths or user identifiers. Single Add Item save failures additionally emit a dev-only `[wardrobe-save-failure]` structured event without changing any environment flag: stage, underlying error name/code, available HTTP status, NetInfo online state (or null), failing-stage elapsed milliseconds, image byte count (or null), automatic retry count, Storage substage and cleanup-failure boolean. No image data or account data is included. The diagnostic formatter returns immediately in release, so its formatting body/strings are eliminated even if the flag is set to 1. `.replit` permanently retains documented `EXPO_UNSTABLE_HEADLESS=1` to avoid container DevTools/GLib failures; Metro and Expo Go remain enabled.

**Single Add Item save reliability (R-50):** image preparation/bounds run once before a network-only upload. A recognized network/timeout failure, HTTP 408/425/429 or 5xx gets one automatic retry after 350 ms, using the same item ID, MIME type, bytes and upsert Storage path. There is no automatic wardrobe-RPC retry. Permanent format/size/validation failures and HTTP 401/403 are not retried. The single-save caller owns final best-effort image cleanup; other callers retain the Storage helper's existing signed-URL-failure cleanup. Cleanup cannot delay the failure dialog. Confirmed database rejections clean the upload; ambiguous database results retain it, since a row may already have committed. No client-only mechanism can guarantee orphan-free cleanup after process death, a lost upload response or an offline deletion. Failed saves retain their form and staged source; the dialog distinguishes preparation, photo upload, device save and wardrobe persistence. Connection advice appears only when NetInfo reports offline; a failed or >1-second network-state lookup is unknown, not offline. The three progress labels remain Preparing photo, Uploading photo and Saving to wardrobe; “Uploading” now starts only after bounded preparation finishes. NetInfo 12.0.1 matches the installed Expo SDK 57 bundled module version. No PhotoRoom/classifier/judge call is made by Save or its automatic retry.

**Background-removal allowance copy:** Free accounts receive 20 lifetime removals, not a daily allowance. Remaining/limit banners now say lifetime; counters and provider/quota enforcement are unchanged.

**Background-removal cache reliability:** A persistent cache-write failure emits a sanitized structured `background_removal_cache_write` error event marked retryable and attributed to the Supabase database. The successful image result is still returned; raw store errors and image contents are not logged.

**Single/bulk preparation parity:** both routes call `lib/prepareClassificationImage.ts`. It uses the existing Expo manipulator's contextual API to read decoded dimensions, caps the longest edge at 1024 px without upscaling, specifies only one resize axis to preserve proportions, and saves once as JPEG at quality 0.8. Native image/context references are released on success and failure. It does not rely on picker or dev-only staged diagnostics for dimensions. Bulk retains its serial transform queue. The existing successful cutout PNG versus original-JPEG fallback rules and byte-derived MIME stay unchanged. This removes the former width-only bulk resize difference; it does not guarantee deterministic Gemini colour labels or prove a higher real-photo accuracy rate. See `reports/classification-preparation-parity.md`.

**RGB/colourFamily consistency validation:** `processGeminiResult` validates that `dominantRgb`-derived HSL is consistent with the stated `colorFamily` before storing perceptual colour values. Truly achromatic families (`black`, `white`, `grey`) are checked for saturation contamination (threshold: 0.25). All other families are checked for hue distance against a centroid lookup (threshold: 40°). When the RGB is inconsistent — e.g. because background contamination skewed the sampled pixel — both `dominantHsl` and `dominantLab` are corrected to the family centroid rather than discarding the classification. Image-derived colour/hue/saturation values are not logged; the existing safe structured classification diagnostics remain. The `colorFamily` label itself is never changed. Constants: `DOMINANT_RGB_HUE_THRESHOLD_DEG = 40`, `DOMINANT_RGB_ACHROMATIC_SAT_THRESHOLD = 0.25`, `SERVER_FAMILY_CENTROID_HSL` (26-family lookup).

**Classifier colour vocabulary (R-28):** Single-item and multi-item classification now accept the same 26 colour names as the Add Item picker, including purple, teal, mint, mustard, gold, silver, khaki and maroon. Their prompt definitions distinguish close colours; existing wardrobe rows are not backfilled. `lib/stylingWardrobe.ts` retains the canonical colour for the judge and applies a separate v3.7-only compatibility projection for unconfirmed classifier values: maroon→burgundy, mint→green, teal→blue, khaki→beige and silver→grey. User-confirmed values are preserved. The frozen v3.7 colour files are unchanged.

**Low-confidence indicator:** Gemini's `modelConfidence` (0–1) is now stored on `WardrobeItem`. Items classified with `modelConfidence < LOW_CONFIDENCE_THRESHOLD (0.65)` display a subtle amber "Review" badge/pill in the wardrobe grid and list views, giving users an opportunity to correct potentially wrong classifications before they affect outfit recommendations. The threshold is exported from `constants/types.ts`.

**Code:** `server/classify-garment.ts`, `server/routes.ts`, `constants/types.ts`, `app/(tabs)/wardrobe.tsx`

#### B1/B2 Multi-Item Classification Prerequisite

`POST /api/classify-garments` is an additive authenticated path; it does not replace or reroute `POST /api/classify-garment`. Set `MULTI_ITEM_CLASSIFIER_ENABLED=false` to disable only the multi-item path. The endpoint accepts one `imageBase64` field, detects 2–6 garment instances, and validates the complete result before returning it.

- Every detected garment is normalized by the unchanged `processGeminiResult()` scalar machinery. A refused or invalid required member rejects the entire envelope.
- Public detection IDs are classification-local (`det-001`, `det-002`, …), not wardrobe item UUIDs. Items are sorted by quantized region `y`, `x`, `height`, `width`, then provider-local detection ID; IDs and relationship members follow that order.
- Relationship type is limited to `coordinated_set`, `multi_item`, or `layered`; member references must exactly match all detected items.
- The public result is rebuilt from allowlisted fields. It contains normalized classification, bounded region provenance, relationship data, and validation metadata—never raw provider output, URLs, image bytes, tokens, operation IDs, or persistence identifiers.
- This path performs no database, Storage, group, membership, manifest, or RPC operation.

**Code:** `server/classify-multi-item.ts`, `server/routes.ts`, `__tests__/classifyMultiItem.test.ts`

---

### Personalised Outfit Generation
Builds complete outfits exclusively from the user's owned wardrobe items. Uses occasion tags, colour harmony rules (neutral + anything, monochromatic), style-goal colour preferences, and profile constraints (noSleeveless, noShortSkirts, maxHeelHeight, colorAversions). No placeholder or "need to buy" items appear in generated outfits.

**Code:** `constants/outfitGenerator.ts`, `constants/outfitScoring.ts`

---

### "Just Added" Outfit Suggestions
When a new item is uploaded, `generateOutfitsForItem()` builds complete looks centred on that item using existing wardrobe pieces. These appear as a dismissable banner in the Outfits tab ("Styled for your new item") and contribute to the "Ready Outfits" count on the dashboard.

**Code:** `constants/outfitGenerator.ts`, `app/(tabs)/outfits.tsx`

---

### Outfits Tab
Shows only real, wearable looks from the user's owned items. Features: scenario filter (work / casual / date / event / brunch / active, plus resort / night-out for premium), lookbook-style cards with item photos, mood descriptor per scenario, "Ready to wear" badge on every outfit.

**Code:** `app/(tabs)/outfits.tsx`

---

### Wardrobe Analytics
Category distribution bar chart and colour palette grid showing the breakdown of owned items. Accessible from the Wardrobe tab.

**Code:** `app/(tabs)/wardrobe.tsx`

---

### Blueprint System (Smart Buy List)
Dynamic per-style-goal wardrobe blueprints. 6 curated sets (minimal, elevated, bold, romantic, classic, youthful). Algorithm (`buildProfileBlueprintSlots`) selects and ranks 19 essential slots based on primary/secondary style goal, body type priority boosts, lifestyle percentages, and constraints. Slot statuses (needed / owned) update automatically when items are added or removed. The Home tab shows "Starter Recommendations" (the first needed slot per category).

The Blueprint screen (`app/blueprint.tsx`) is **open to all users including free tier**. Every user sees the full 19-slot map with real owned / needed status and their personalised progress count. Premium-only extras (close-colour-match hints and the "Next smart buy" highlight badge) remain locked. A soft upsell strip at the bottom of the free view explains what's unlocked with Premium without hiding the map itself.

**Code:** `constants/blueprintCore.ts`, `constants/blueprintSlots.ts`, `constants/wardrobeBlueprint.ts`, `constants/blueprintPriority.ts`, `app/blueprint.tsx`

---

### Deep Diagnostics (Premium)
Wardrobe health score (0–100, graded A–F), category balance analysis, colour palette neutral/accent ratio, scenario coverage strength, hardest-working versatile pieces, blueprint completion %, and a prioritised gap list with contextual explanations. All computed client-side from AsyncStorage wardrobe data. Accessible from the Premium screen after upgrading.

**Code:** `constants/wardrobeDiagnostics.ts`, `app/premium.tsx`

---

### Personal Calibration Loop
Taste learns from every user signal: love taps, "not today" taps, and outfits logged as worn. Signals aggregate with 60-day half-life recency decay into per-item `affinity` multipliers (clamped [0.7, 1.3]) and per-pair `pairAffinity` multipliers (clamped [0.8, 1.2]). Cold-start safe: multipliers stay at 1.0 until ≥5 signals accumulated. Profile screen shows a "Why this changed" expandable card with top liked/disliked items and pairs.

**Code:** `constants/affinity.ts`, `app/(tabs)/profile.tsx`

---

### Phase 3.4 — Gold-Standard Benchmark V2: Ranking Calibration

Evaluation-only phase — no production code changes. Built a comprehensive ranking benchmark (`__tests__/benchmark-phase34.ts`, run via `npx tsx`) to measure how accurately AuraCloset's internal `scoreOutfitCombo` engine ranks outfits against expert external assessment. Full report: `docs/phase-34-report.md`.

#### Benchmark Design

- **30 competitive scenarios** (3–6 viable candidates each) covering 10 quality categories: Colour, Pattern, Material, Minimalism, Silhouette, Formality, Practicality, Tonal, Visual Hierarchy, Quiet Luxury
- **20 pairwise adversarial comparisons** (inferior A vs superior B; engine must rank B above A)
- **163 candidate outfits** evaluated total
- External scores (0–100) assigned via 10-dimension rubric **before** running internal scoring (prevents evaluator bias)
- 5 ranking metrics: Top-1 Accuracy, Top-3 Capture Rate, Pairwise Accuracy, Recommendation Regret, Kendall's τ

#### Results

| Metric | Result |
|---|---|
| Top-1 Accuracy | 16/30 (53%) |
| Top-3 Capture Rate | **29/30 (97%)** |
| Pairwise Accuracy | **17/20 (85%)** |
| Mean Regret | 4.2 pts |
| Median Regret | 0 pts |
| Max Regret | 22 pts (CS29 quiet-luxury casual) |
| Mean Kendall's τ | 0.413 |

#### Category Breakdown

| Category | Top-1 | Pairwise | Mean Regret |
|---|---|---|---|
| Material | 3/3 (100%) | 2/2 (100%) | 0.0 |
| Minimalism | 3/3 (100%) | 2/2 (100%) | 0.0 |
| Tonal | 2/3 (67%) | 2/2 (100%) | 1.0 |
| Colour | 2/3 (67%) | 1/1 (100%) | 0.3 |
| Quiet Luxury | 2/3 (67%) | 1/1 (100%) | 7.3 |
| Formality | 1/3 (33%) | 2/3 (67%) | 2.7 |
| Pattern | 1/3 (33%) | 3/3 (100%) | 5.7 |
| Practicality | 1/3 (33%) | 0/1 (0%) | 4.3 |
| Visual Hierarchy | 1/3 (33%) | 0/1 (0%) | 13.3 |
| Silhouette | 0/3 (0%) | 3/3 (100%) | 7.0 |

#### Key Findings

**What works:**
- Phase 3.3B texture fix confirmed in ranking: silk+cashmere > silk+satin in all competitive and pairwise tests
- Material stack discrimination: silk+wool+leather > cotton+cotton+synthetic (100% pairwise)
- Warm tonal coherence correctly identified; multicolour chaos correctly penalised
- Pattern safety signals correct: stripe+check, floral+stripe, three-pattern outfits all score below clean solids

**Systematic gaps (no production fixes in this phase):**
1. **Focal-point competition** — adding more statement accessories/pieces always increases score (completeness bonus fires regardless of visual noise). CS26/CS27/AP14 affected.
2. **Hero-pattern + solid-ground hierarchy** — floral top + solid black midi scores *lower* than solid+solid because patternSafety penalises the floral even with a neutral ground. CS05 affected.
3. **Silhouette signals too weak** — `heightProportion` and `bodyTypeProportion` generate ±1–2pt signals; fabric/completeness generates ±5–10pt swings. Silhouette-appropriate choices are consistently overruled. All 3 silhouette scenarios missed Top-1.
4. **Weather-blindness** (by design) — `scoreOutfitCombo` has no temperature/weather parameter; weather gates live in `generateOutfitPool`. Practicality failures (AP11, CS20) are architecture-level, not signal bugs.

#### Future Enhancement Candidates (not implemented)

| ID | Enhancement | Relevant Failures |
|----|-------------|-------------------|
| FE-1 | Hero-pattern + solid-ground bonus signal | CS05, AP13 |
| FE-2 | Statement-piece competition / visual-weight budget | CS26, CS27, AP14 |
| FE-3 | Silhouette signal weight increase (×2–3) | CS13, CS14, CS15 |
| FE-4 | Outerwear quality-tier distinction (structured tailored vs casual) | CS04, CS16, CS29 |

#### Verdict

```
COMPETENT RANKING — Phase 3.4 STATUS: COMPLETE — PRODUCTION CHANGES: NONE
```

The engine reliably avoids the worst outfits (pairwise 85%) and captures the best outfit in the top 3 in 97% of scenarios. It is appropriate for production use. Fine-grained top-1 precision within the top quality tier is the next improvement frontier.

---

### Phase 3.3B — Recommendation Quality Intelligence

Targeted refinement to `textureHarmony` in `constants/outfitScoring.ts` to distinguish sophisticated material contrasts from genuinely problematic texture combinations. No candidate generation, formality gates, weather gates, or other scoring dimensions were changed. Full report: `docs/phase-33b-report.md`.

#### Root Cause Fixed

**`textureHarmony` blanket "two-statement = bad" rule** (`constants/outfitScoring.ts`)

The pre-3.3B rule applied −3 whenever ≥2 fabrics from `STATEMENT_FABRICS` (leather, silk, satin, cashmere, velvet) appeared in core garments. This treated silk+cashmere (quintessential quiet-luxury) identically to silk+satin (competing lustrous fabrics = bridal/costume). A boring cotton+cotton outfit scored *higher* than a silk+cashmere one, which is precisely wrong.

Additionally, `leather` was incorrectly listed in the "shiny" set. Leather is structured and matte; it is not gloss-lustrous like silk or satin.

#### What Changed

| Combination | Before | After |
|---|---:|---:|
| Single statement hero (silk+wool, cashmere+wool, etc.) | +3 | +3 |
| Intentional contrast — 1 gloss + 1 matt statement (silk+cashmere, leather+velvet, etc.) | −3 | **+1** |
| Competing gloss — 2 high-gloss statements (silk+satin) | −5 | −5 |
| All-flat fabrics (cotton+cotton, denim+synthetic) | −2 | −2 |

The distinction: a **matt statement** (cashmere, velvet) paired with a **gloss statement** (silk, satin) or another **matt statement** (leather, cashmere) is the foundation of quiet-luxury dressing — it should be rewarded, not penalised. Only gloss-on-gloss (silk+satin) competes for the same visual frequency and should remain negative.

`SHINY_FABRICS` was renamed `GLOSS_FABRICS` and corrected to `['silk', 'satin']` (leather removed).

#### Phase 3.3B Benchmark Results

| Metric | Phase 3.3A | Phase 3.3B |
|---|---:|---:|
| Outfits evaluated | 65 | 65 |
| Mean quality | 77.4 | 77.4 |
| Median quality | 78 | 78 |
| Excellent (≥85) | 21 | 21 |
| Strong (70–84) | 41 | 41 |
| Acceptable (50–69) | 3 | 3 |

Target scenario improvements:

| Scenario | External | Phase 3.3A | Phase 3.3B | Δ |
|---|---:|---:|---:|---:|
| QL1 Silk+Cashmere+Leather | 80 | 96 | **100** | +4 |
| QL2 Cotton boring neutral | 75 | 97 | 97 | 0 |
| AD6 Quiet luxury vs colour | 80 | 50 | **54** | +4 |
| PT5 Three competing statements | 79 | 57 | 57 | 0 |

QL1 now scores higher than QL2 (100 vs 97). The engine correctly identifies a silk+cashmere outfit as more sophisticated than a cotton+cotton one.

#### Tests
- `__tests__/phase31-freshness.test.ts` — 15 groups covering all freshness edge cases
- `__tests__/phase31-rise.test.ts` — 16 groups covering all rise × body-type × height combinations

---

### Phase 3.3A — Candidate Generation Robustness

Targeted fix for 7 false-empty scenarios identified in the Phase 3.2 audit. Only two constants and one hero-inclusion step were changed; no weather/safety gates or hard formality rules were touched. Full report: `docs/phase-33a-report.md`.

#### Root Causes Fixed

**1. `SUBTYPE_FORMALITY['blouse']` corrected 6 → 4** (`constants/outfitScoring.ts`)  
The old value of 6 placed every blouse-seeded core above the brunch ceiling (F5), above the casual spread limit when paired with sneakers (spread = 5 > 3), and inside the interview range — causing false empties in C2, C3, P6, P8, F1, F5, AD1. Correct value is 4 (smart-casual centre of the F3–F7 blouse range).

**2. `SUBTYPE_FORMALITY['shirt']` corrected 5 → 6** (`constants/outfitScoring.ts`)  
F5 caused interview-scenario floor (F6) to reject shirt+trouser cores: avg(5,6)=5.5 < 6. A dress shirt / Oxford is business-formal (F6); avg(6,6)=6 correctly meets the interview floor.

**3. Hero-inclusion in outerwear/shoe `coreFitsScenario` check** (`constants/outfitRotation.ts`)  
When an outerwear or shoe item acts as the hero, its formality now participates in the `coreFitsScenario` average alongside top and bottom. A blazer (F6) or stilettos (F7) elevates the outfit mean, allowing it to clear a higher-floor scenario that the bare top+bottom pair would miss.

#### Fallback-Cores Path & Metadata

A fallback-cores path activates only when the hero-seeding loop produces zero qualifying cores. It sweeps ranked top+bottom combinations through the same formality gate, with no hero distinctiveness requirement. Outfits generated this way are marked `generationPath: 'relaxed'` on the `OutfitSet` object; hero-seeded outfits leave `generationPath` undefined (treated as strict). Honest empties (wardrobe genuinely insufficient) still return `[]`.

**`OutfitSet.generationPath?: 'strict' | 'relaxed'`** — added to `constants/types.ts`.

#### Phase 3.3A Benchmark Results

| Metric | Phase 3.2 | Phase 3.3A |
|---|---:|---:|
| Outfits evaluated | 54 | 65 |
| Mean quality | 77.3 | 77.4 |
| Median quality | 78 | 78 |
| Zero candidates | 14 | 8 |
| False empty states | 7 | 0 |
| Excellent (≥85) | 16 | 21 |
| Strong (70–84) | 35 | 41 |
| Acceptable (50–69) | 3 | 3 |

8 remaining zeros are correct empties (wardrobe formality insufficient for the scenario): P2, F4, PT2, SC2, SC3, SC4, AD4, AD5.

#### Tests
- `__tests__/phase31-freshness.test.ts` — 15 groups covering all freshness edge cases
- `__tests__/phase31-rise.test.ts` — 16 groups covering all rise × body-type × height combinations

---

### Phase 3.1 — Recommendation Engine Improvements

Two targeted P0 changes following the Phase 3 forensic audit. No other scoring dimensions were modified.

#### P0-A — Freshness / Wear-History Conflict (resolved)

**Problem:** `wornHistoryBoost` gave a worn outfit +10–16 score advantage. `applyFreshnessOrder` then moved it to the end of the pool positionally, but `applyCompletenessBias` and `tieredShuffle` immediately re-sorted by score — completely undoing the positional demotion. Result: recently-worn loved outfits resurfaced immediately.

**Fix:** Freshness is now a **score reduction inside `wornHistoryBoost`**, not a positional reorder. The penalty participates in the same ranking pass as all other signals:

| Worn | Freshness penalty | Net boost (once-worn) |
|------|-------------------|-----------------------|
| 0–1 days | −8 | +2 |
| 2–4 days | −5 | +5 |
| 5–9 days | −2 | +8 |
| 10+ days | 0 | +10 (full preference signal) |

Properties preserved:
- Preference memory is not destroyed — the boost remains positive even at maximum penalty.
- A genuinely better worn outfit still wins over a poor fresh alternative (score-based).
- Only-viable-outfit case: net +2 minimum — engine never produces a worse outfit to avoid repetition.
- `applyFreshnessOrder` retained as a secondary tiebreaker for equal-scored outfits.

**Code:** `constants/outfitScoring.ts` — `wornHistoryBoost`

#### P0-B — Rise Field Integrated into Proportion Scoring

**Problem:** The `rise` field (`'low' | 'mid' | 'high'`) was captured by Gemini at classification time and stored on every bottom item, but was never consumed by the recommendation engine.

**Fix:** New `riseHarmony` dimension added to `scoreOutfitCombo` and `OutfitScoreBreakdown`. Fires only when **both** the bottom's `rise` and the top's `fit` are known — unknown/legacy items return exactly 0 with no penalty.

| Combination | Score |
|-------------|-------|
| high-rise + slim/tailored top | +1 (waist defined, clean proportions) |
| high-rise + loose/oversized top | −1 (two volumes above the waist, reads boxy) |
| low-rise + loose/oversized top | −1 (dropped waist, torso undefined) |
| low-rise + slim/tailored | 0 (valid intentional pairing) |
| mid-rise (any top) | 0 (universally neutral) |
| rise = undefined or fit = undefined | 0 (no assumption, no penalty) |

Range: [−1, +1]. Does not stack with `bodyTypeProportion` or `heightProportion` — those use fit-volume balance and body-specific subtype rules, not `rise` directly.

**Code:** `constants/outfitScoring.ts` — `riseHarmony` block in `scoreOutfitCombo`, `OutfitScoreBreakdown` interface

#### Tests
- `__tests__/phase31-freshness.test.ts` — 15 groups covering all freshness edge cases
- `__tests__/phase31-rise.test.ts` — 16 groups covering all rise × body-type × height combinations

---

### Weather-Aware Outerwear
Uses Open-Meteo (free, no key) with device GPS (`expo-location`) and an IP-geolocation fallback (`ipapi.co`). Weather snapshot cached for 6 hours. Outfit engine gates outerwear by forecast: required when daily low <12°C, suppressed when low >18°C and high >24°C. Rain probability ≥60% biases toward rain-friendly subtypes (trench, raincoat, parka, jacket, bomber-jacket) and deprioritises wool/cashmere/suede. Home tab shows a weather chip; Profile has a weather toggle. Disabling clears the cache.

Celsius is the global display default when no explicit temperature-unit preference exists, regardless of country, device locale or location (including UK/US). This replaces the former locale-based Fahrenheit default. Home and Profile retain `profile.tempUnit ?? defaultTempUnit()`, so saved Fahrenheit choices remain untouched. Open-Meteo forecasts, GPS/IP fallback snapshots and the six-hour cache remain Celsius; existing formatters convert only for explicit Fahrenheit display. No cache migration, conversion change, UI redesign or weather-decision change was needed.

**Code:** `constants/weather.ts`, `app/(tabs)/index.tsx`, `app/(tabs)/profile.tsx`

---

### Wear Tracking
"Wearing this today" button on each OutfitCard logs a WearEntry (id, date, occasion, outfitFingerprint, itemIds, loggedAt) to AsyncStorage. Worn cards show a "Worn today" badge and an Undo button. Home tab shows a "Today's Looks" pill card when anything is logged; tapping "See all" opens the Wear Log for all users.

**Wear Log tier access (`app/wear-log.tsx`):**
- **Free users** — see entries from the last 7 days (`FREE_LOG_DAYS = 7`). A notice banner at the top of the screen shows "Showing last 7 days" with a "Full history with Premium" pill. If older entries are hidden, a locked row at the bottom states how many are hidden. If no entries are older than 7 days but the wardrobe has been worn, a soft upsell strip still surfaces cost-per-wear as a premium hook.
- **Premium users** — see all entries (unlimited history) plus the Wardrobe Dividends card (top 3 hardest-working pieces by CPW). Undo is available for today's entries across all tiers.
- The "Wearing this today" button on outfit cards is **not gated** — all users (free and guest) can log wear entries. The gate is only on the full history view.

**Code:** `app/wear-log.tsx`, `app/(tabs)/index.tsx`, `contexts/AppContext.tsx`

---

### CPW Dopamine Loop

Every time the user taps "Wearing this today" on an outfit card, the app identifies the most expensive owned item in that outfit and computes its updated cost-per-wear. A brief toast card animates in (`FadeInUp`, 250 ms) below the outfit list showing the new CPW value, then auto-dismisses after 3 seconds.

**CPW formula (`constants/cpw.ts`):**
```
cpw = purchasePrice / wearCount
```
- `computeItemCpw(purchasePrice, wearCount)` — returns `null` if either argument is missing or zero.
- `formatCpw(cpw)` — formats to currency string: `£N.NN` (GBP). Values ≥ £10 show no decimal places; ≥ £1 show one decimal; below £1 show two decimals.
- `computeWardrobeDividends(items, getWearCount, topN)` — returns the top-N items ranked by lowest CPW (best value-per-wear) for the Wardrobe Dividends card. Only includes items that have `purchasePrice > 0` and at least one logged wear.

**CPW toast (Outfits tab):**
- Fires in `handleLogWear` inside `OutfitsScreen` (replaces the direct `logWear` call)
- Selects the highest-priced priced item from the outfit's owned components
- Calls `getItemWearCount(itemId)` (from `AppContext`) to get the updated count
- Toast state (`cpwToast`) auto-clears via `setTimeout` ref (`cpwToastTimer`)
- Style: champagne gold tinted background (`Colors.secondary + '12'`), gold border, `trending-down-outline` icon

**CPW chips (Wear Log item thumbnails):**
- Each item thumbnail in a log entry shows a small CPW chip if `purchasePrice > 0` and `wearCount > 0`
- Chip background: `Colors.secondary + '12'`; text: `£N.NN/wear`

**Wardrobe Dividends card (Wear Log, premium only):**
- Shown at the top of the Wear Log scroll when the user is premium and has at least one dividend item
- Displays up to 3 items horizontally — photo, subtype name, CPW value, wear count
- Left border accent: `borderLeftWidth: 3, borderLeftColor: Colors.secondary + '80'`
- Computed via `computeWardrobeDividends()` from `constants/cpw.ts`

**Code:** `constants/cpw.ts`, `app/(tabs)/outfits.tsx`, `app/wear-log.tsx`

---

### OOTD Story Export

Each outfit card in the Outfits tab has an "Export look" button that captures a 9:16 story-format PNG and passes it to the native share sheet.

**Flow:**
1. User taps "Export look" — `handleExport()` fires with `Haptics.selectionAsync()`
2. 160 ms delay to allow the off-screen `OOTDStoryCard` to render
3. `captureRef(storyRef, { format: 'png', quality: 1.0, result: 'tmpfile' })` from `react-native-view-shot` captures the card to a temp file
4. `Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' })` from `expo-sharing` opens the native share sheet
5. Errors surface as an `Alert` — button is disabled (`disabled={exporting}`) during capture

**OOTDStoryCard (`components/OOTDStoryCard.tsx`):**
- Fixed 360 × 640 pt canvas (9:16)
- Background: `Colors.background` (warm off-white `#F5F3F0`)
- Sections: brand wordmark → champagne-gold hairline divider → scenario label + rationale + date → core item photos (max 3, sized proportionally) → accessory row (max 3, 80 × 80) → footer watermark "CURATED BY AURACLOSET ATELIER"
- Rendered off-screen at `position: absolute, left: -900` inside `OutfitCard` with `collapsable={false}` on the wrapper `View`
- Uses `OutfitSet.rationale` for the mood/descriptor line (replaces the old `moodLabel` field which does not exist on the type)

**Code:** `components/OOTDStoryCard.tsx`, `app/(tabs)/outfits.tsx`

---

### Daily Rotation Engine
Seeded Mulberry32 PRNG shuffle with per-scenario cursors, persisted to AsyncStorage. Quotas: Free = 2 outfits/scenario/day, Premium = 4, Guest = 1. Features: hero-diversity enforcement (yesterday's hero pieces deprioritised), cross-scenario fingerprint deduplication (same outfit cannot appear twice in one day), completeness bias (+1 confidence for full shoe+bag+jewelry stack), day-of-week cursor nudge (work scenario advances on weekends). All sort operations are stable (tie-breakers preserve input order to prevent non-determinism across runtimes).

**Code:** `constants/outfitRotation.ts`

---

### Calibration Learning Indicator (Home Screen)
A slim contextual strip on the Home tab surfaces the AI personalisation status to every user — free and premium — so they feel the stylist working from the first interaction.

**Behaviour:**
- Shown whenever the user has at least one ready outfit (`readyOutfits > 0`)
- **Learning state** (< 5 signals): "Your stylist is learning your taste · N/5 reactions" with a `time-outline` icon
- **Active state** (≥ 5 signals): "Your stylist knows your taste — picks are tuned to you" with a `sparkles` icon in champagne gold
- Reads `affinitySignalCount` and `affinityActive` from `AppContext` (no new state — these are already computed in the context and exposed on the context value)
- The strip uses `FadeInDown.delay(210)` — it enters after the Today's Pick card so it feels like a natural follow-on message, not a header element

**Code:** `app/(tabs)/index.tsx` — `learningStrip` / `learningText` styles, `affinitySignalCount` / `affinityActive` added to `useApp()` destructuring

---

### Premium Tier
Unlocks: up to 2,000 active wardrobe items (Free: 30 selected active items; Guest: 8), 4 outfits/scenario/day (vs 2 free / 1 guest), resort and night-out scenario filters, Deep Diagnostics, close-colour-match hints on Blueprint, full wear history (all-time), Wardrobe Dividends (CPW ranking of hardest-working pieces), and unlimited background removal (free tier limited to 20 lifetime uses).

**What is NOT gated (available to all free and guest users):**
- Blueprint overview — full 19-slot map with owned/needed status (premium locks only "Next smart buy" highlight and close-colour-match hints)
- Basic wear log — last 7 days of entries; "Wearing this today" button is always accessible
- Calibration signals — love/not-today taps and wear logging always build affinity, even on free

Premium status is stored in Supabase `user_profiles` with an expiry timestamp. The app reads the authenticated, expiry-aware `GET /api/user/entitlements` endpoint; there is no client-callable upgrade endpoint. B1 restricts authenticated INSERT/UPDATE on `user_profiles` to non-entitlement columns and removes authenticated profile DELETE; only the existing server-only entitlement writer may change Premium. Own-profile SELECT and server account deletion remain available. B2.8 enforces wardrobe capacity in database insert functions using the current expiry-aware entitlement and a per-user transaction lock. The connected Amodka Supabase project already has the B2.8 and garment-metadata migrations recorded; verify migration status independently for any other environment before releasing a client there.

#### Wardrobe capacity and pagination (B2.8)

- Authenticated single-item and bulk saves call `insert_wardrobe_item` and `insert_wardrobe_items` respectively, and only show success after the database acknowledges the write. Bulk Save All commits the reviewed batch once instead of auto-persisting each classification; this prevents a capacity rejection from leaving a partially saved batch. A full wardrobe returns `WARDROBE_CAPACITY_REACHED`; other database failures remain distinct. Direct authenticated INSERT is revoked after the migration. Photo upload failure does not count as a successful cloud save. Re-photographing updates the existing owned row after acknowledgment rather than consuming an extra slot.
- `wardrobe_free_selections` stores the selected Free-access IDs separately from `wardrobe_items`. Premium expiry retains all item rows; Free users with more than 30 rows choose the 30 active items explicitly. Selection and admission are serialized per user. Deleting an item cascades its selection entry. Cancelling Premium before its actual expiry does not revoke Premium access.
- Startup loads one bounded page, ordered by `created_at DESC, id DESC`. The authoritative exact total is separate from loaded pages. The Wardrobe screen pages as needed; outfit, history, diagnostics, and selection views request all needed pages on demand. These consumers must wait for loading before treating a partial collection as complete. If a full-wardrobe request resolves without completing pagination, Home, Outfits, Wear Log, and Choose 30 show an incomplete state with a retry action rather than continuing to spin.
- The client save paths require `supabase/migrations/20260928000000_free_wardrobe_selection.sql` and `supabase/migrations/20260929000000_wardrobe_garment_metadata.sql`. The connected Amodka project already records both. Read-only live schema checks confirm nullable fabric, fit, pattern and pattern_scale columns, authenticated RPC execution, and no authenticated direct INSERT grant. An isolated local PostgreSQL test covers authenticated save/reload, owned replacement, capacity, and expired-Premium downgrade; no production test data was written. There was no staging Supabase branch available for live end-to-end checks.

**Code:** `app/premium.tsx`, `server/routes.ts`

---

### Rate Limiting
Express API endpoints use `express-rate-limit` and the centrally-configured `LIMITER_CONFIGS`. Non-deletion limits and windows are unchanged; authenticated deletion now uses the layered IP/user budgets below:

| Limiter | Maximum | Window |
|---------|---------|--------|
| `aiLimiter` | 10 | 60 sec |
| `bgRemovalLimiter` | 8 | 60 sec |
| `billingReconcileLimiter` | 10 | 60 sec |
| `accountLimiter` | 5 | 60 min |
| `accountDeletionIpLimiter` | 60 per IP | 60 min |
| `accountDeletionUserLimiter` | 5 per authenticated user ID | 60 min |
| `aiPreferenceLimiter` | 30 per authenticated user ID | 60 sec |
| `authLimiter` | 5 | 15 min |
| `resetLimiter` | 3 | 60 min |

**Supabase persistence:** `SupabaseRateLimitStore` stores fixed-window counters in
`public.ratelimit_store`; account lockout records use `public.lockout_store`
through `createSupabaseLockoutPersistence()`. Migration
`20261021091241_move_ratelimit_and_lockout_stores_to_supabase.sql` creates both
tables with RLS enabled and zero policies. Only the server's `service_role`
receives the required CRUD access and RPC execution; anon/authenticated have no
table privileges or function EXECUTE.

`ratelimit_increment` atomically increments hits and preserves an active window's
original reset time. `ratelimit_decrement` floors at zero and only changes active
windows. Key and prefix reset use dedicated RPCs; prefix matching is literal
(`starts_with`) and refuses empty or NULL prefixes. Lockout records are keyed by
normalized email, stored as JSON text, and expire by epoch milliseconds.

The server uses the existing Supabase service client with a 1.5-second abortable
timeout and the existing in-memory fallback on persistence errors. Startup
preloads active rate-limit rows and lockouts, and prunes expired rows from both
tables. Pruning repeats hourly after success; failures back off exponentially
to a maximum of eight hours. Rate-limit pruning deletes rows whose `reset_time`
has passed; lockout pruning deletes rows whose non-NULL `expires` has passed.
`service_role` has DELETE on both tables, so these direct table API prune calls
are covered by the grants; RPC functions are SECURITY INVOKER with an empty
search path.

The authenticated in-app deletion endpoint applies the 60/hour IP limiter
before authentication, then the 5/hour per-user limiter after `requireAuth`.
Both use the same fixed-window Supabase store and return the existing `rate_limit`
429 body and `Retry-After` header. The public OTP-confirm endpoint retains
`accountLimiter` (5/hour per IP).

No old Replit tables were dropped and no rows were copied. The new stores began
empty, so persisted rate-limit windows and lockouts in the former store were
not transferred. A code rollback can restore the prior adapter, but state
written after this cutover is not present in the old store.

**Code:** `server/middleware/rateLimiter.ts`, `server/routes.ts`

**Test isolation:** Limiter and lockout tests must inject per-fixture memory/fake
stores. Under `NODE_ENV=test`, missing security-store clients throw before live
Supabase access or production fallback/logging catches. Mounted route fixtures
must run in test mode; time-derived/random IPs are not a substitute for isolated
persistence. `securityStoreIsolation.test.ts` covers the guarded paths. The
dependency Phase 2 report records final three-run proof (123/123 each), audit
counts, then-current Drizzle/pg optional-peer limitations and the earlier Expo
transitive-resolution deviations, including native-bundled Radix:
[`docs/reports/dependency-phase2-isolation-and-updates.md`](docs/reports/dependency-phase2-isolation-and-updates.md).
Dependency Phase 3 removed Drizzle and `db:push`. The follow-up runtime fix uses
ESM-compatible default imports for pngjs and p-limit; p-limit 3.1.0 is now an
explicit runtime dependency rather than an undeclared development transitive.
tsx and exact esbuild 0.27.7 are development-only; `pg`, `tsx` and `esbuild` have
no production dependency path. Mounted mock modules share an explicit resolution
directory; all 123 test files pass without changing existing assertions.
The historical failure is recorded in
[`docs/reports/dependency-phase3.md`](docs/reports/dependency-phase3.md);
the resolution and record-level lockfile comparison are in
[`docs/reports/production-server-runtime-fix.md`](docs/reports/production-server-runtime-fix.md).

**Mandatory before publishing:** run `node scripts/smoke-production-server.mjs`.
It invokes `server:build` with deployment's compiler flags and a temporary output
directory, performs a clean `npm ci --omit=dev` with workspace dependency-binary
paths removed, and starts the compiled server with Node on an alternate port.
The unauthenticated entitlement route must return 401 `authentication_required`
with `nosniff`. Configuration is inherited; outbound service requests are blocked
to avoid startup pruning against live data. Cleanup runs on success/failure.
This is not live-service readiness or full Expo static-pipeline validation.
The postinstall runner only invokes patch-package when patch files exist;
missing patch tooling or failed patches remain fatal rather than being ignored.
See `docs/release-checklist-deletion.md` for the remaining release checks.
No production limiter limits, logic or response copy changed.

---

### Session Storage
Supabase session tokens (JWT access + refresh) are stored in `expo-secure-store` on native platforms (iOS Keychain / Android Keystore). The Supabase client is initialised with a `SecureStoreAdapter` (`getItemAsync` / `setItemAsync` / `deleteItemAsync`) inside the `Platform.OS !== 'web'` branch, with `persistSession: true`. On startup, `AppContext.loadData()` awaits `supabase.auth.getSession()` and finishes account hydration before the app routes, so a restored session remains signed in after a process restart. The native persistence regression test exercises save and fresh-client restore on both iOS and Android platform branches; physical signed-device relaunch testing remains necessary to verify the native OS stores themselves. The web platform uses the Supabase default (localStorage). Tokens are never written to `AsyncStorage`.

**Code:** `lib/supabase.ts`, `contexts/AppContext.tsx`, `__tests__/nativeSessionPersistence.test.ts`

---

### Guest Mode
Users can enter the app without creating an account. Guest profile has `isGuest: true`. Caps: 8 wardrobe items, 1 outfit/scenario/day. Signing in clears the guest flag and transitions to a full account.

**Code:** `contexts/AppContext.tsx`, `constants/types.ts`

---

### Profile Management
Style constraints (no sleeveless, no short skirts, max heel height, colour aversions), body type, lifestyle percentages, weather toggle, temperature unit (°C / °F), metal preference, hair colour, height band, contrast level, mood goal, life phase, industry, face shape. Profile changes propagate immediately to outfit generation and blueprint slot ordering.

**Code:** `app/(tabs)/profile.tsx`, `contexts/AppContext.tsx`

---

### App Startup — Branded Loading Screen & Splash Management

While `appReady` is false, `app/index.tsx` renders a full-screen branded loading view instead of routing: the AuraCloset wordmark (Inter_700Bold, letter-spacing -1, 34 px) with a champagne gold accent line below it and the tagline in sage. Both elements animate in via `FadeInDown` (280 ms, 60 ms stagger). The component sits in the navigation stack so it participates in screen transitions normally.

`expo-splash-screen` is configured with `SplashScreen.preventAutoHideAsync()` in the root layout. `SplashScreen.hideAsync()` is called inside `app/index.tsx` after `appReady` becomes true — this eliminates the blank flash that occurred when hide fired before data was loaded.

**Code:** `app/index.tsx`, `app/_layout.tsx`

---

### Screen Transitions — Unified Fade System

All non-modal screens share a consistent, platform-safe fade transition defined by the `FADE_OPTIONS` constant in `app/_layout.tsx`:

```ts
const FADE_OPTIONS = {
  animation: 'fade',
  animationDuration: 220,
  animationTypeForReplace: 'push',  // prevents the "pop" slide-out on Android replace
} as const;
```

`animationTypeForReplace: 'push'` is required on Android — without it, the `replace` call used for auth redirects produces an unexpected slide-out instead of a fade.

Screens that receive `FADE_OPTIONS`: `sign-in`, `forgot-password`, `auth/update-password`, `auth/callback`, `outfit-ideas`.

The entry screen (`index`) is registered with `animation: 'none'` so the branded loading screen appears instantly with no transition flicker. Navigation away from it uses `fadeOutThenNavigate()`: Reanimated `withTiming` fades the loading view to opacity 0 over 200 ms before calling `router.replace()`, giving a smooth hand-off to the destination screen.

**Code:** `app/_layout.tsx`, `app/index.tsx`

---

### Add Item — Upload Progress Stages & Classifying Shimmer

The save flow in `app/add-item.tsx` is divided into explicit stages shown as a 3-segment progress track:

| Index | Label | Stage |
|-------|-------|-------|
| 0 | Preparing | Image resized, pre-upload checks done |
| 1 | Saving | Supabase Storage upload in progress |
| 2 | Finishing | AppContext state update and blueprint slot sync |

Each segment is rendered by `AnimatedSegment` — a component that measures its own container width via `onLayout` and animates a champagne gold fill from `width: 0` to the full measured width using `withTiming(260 ms)` when `isActive` becomes true. The fill anchors at `left: 0` inside an `overflow: 'hidden'` container.

While Gemini is classifying the image, a separate shimmer indicator replaces the earlier hardcoded `width: '60%'` bar. It uses a `shimmerOffset` shared value (Reanimated) that sweeps the fill view via `translateX` from off-screen left to off-screen right with `withRepeat(withTiming(...))`. The track width is captured as a `useSharedValue` (not a `useRef`) so the animation worklet running on the UI thread can read it correctly. The shimmer loop starts when `classifying` becomes true and is cancelled/reset when classification completes.

**Code:** `app/add-item.tsx` — `AnimatedSegment` component, `SAVE_STAGES` constant, `shimmerOffset` and `classifyingTrackWidth` shared values

---

### Android Modal UX — Slide Animation, Swipe-to-Dismiss & Drag Handle

**Consistent slide-up animation (`MODAL_OPTIONS`):**
The three modal screens (add-item, premium, item-detail) use a `MODAL_OPTIONS` constant that adds `animation: 'slide_from_bottom'` on Android alongside `presentation: 'modal'`. On iOS, `animation: 'default'` preserves the native sheet slide that Expo Router already provides. Without this, Android can fall back to a fade or OS-default transition that diverges from the intended bottom-sheet feel.

```ts
const MODAL_OPTIONS = {
  presentation: 'modal',
  animation: Platform.OS === 'android' ? 'slide_from_bottom' : 'default',
} as const;
```

**Swipe-to-dismiss (`components/SwipeToDismiss.tsx`):**
A reusable wrapper component that adds a downward-swipe dismiss gesture on Android. It is a transparent pass-through on iOS and web (iOS already supports the native sheet swipe). On Android it wraps the screen content in a `GestureDetector` with a Pan gesture configured as:
- `activeOffsetY(10)` / `failOffsetY(-5)` — vertical scroll gestures are not intercepted; only intentional downward drags activate the gesture
- `translateY` follows the drag (clamped to positive/downward direction only)
- Dismisses via `router.back()` when `translationY > 120 pt` OR `velocityY > 800`
- If the threshold is not met, snaps back with a spring (`damping: 20, stiffness: 300`)
- When dismissing, slides the sheet off-screen (`withTiming` to `700 pt`, 220 ms) before calling `back()` so the gesture feels fluid

**Drag handle pill:**
`SwipeToDismiss.tsx` renders a centred 36 × 4 pt rounded pill in `Colors.border` at the top of the wrapper, with `paddingTop = insets.top + 10` so it sits below the status bar. To prevent double-counting the top safe-area inset, the three consuming modal screens set `paddingTop` to `0` on Android (the wrapper owns it) and the original `insets.top` on iOS.

**Per-screen status bar management:**
Every full-screen route that slides over the tab bar declares its own `<StatusBar style="dark" />` as the first child. This ensures the status bar icon style is correct while the screen is visible and reverts automatically to the root `_layout.tsx` declaration on dismiss. The fix primarily targets Android, where the root style can bleed through without an explicit per-screen declaration.

Screens with per-screen `<StatusBar style="dark" />`:
- `app/add-item.tsx`
- `app/premium.tsx`
- `app/item-detail.tsx`
- `app/blueprint.tsx`
- `app/diagnostics.tsx`

All have a light (`#F5F3F0`) background, making `style="dark"` (dark icons) correct for all of them.

**Code:** `app/_layout.tsx` (`MODAL_OPTIONS`), `components/SwipeToDismiss.tsx`, `app/add-item.tsx`, `app/premium.tsx`, `app/item-detail.tsx`, `app/blueprint.tsx`, `app/diagnostics.tsx`

---

### Bulk Digitization Studio

Two-screen flow for digitising an entire wardrobe section in one session: up to 10 garments selected from the photo library, AI-classified in parallel, and batch-saved with a single tap.

**Entry point:** selecting 2–10 photos in `app/add-item.tsx` (gallery picker with `allowsMultipleSelection: true, selectionLimit: 10`) first copies each photo into the app-owned `FileSystem.cacheDirectory/amodka/bulk-staging/` folder. The temporary staged URI list and dev-only pick diagnostics live in an in-memory selection store keyed by a short opaque ID; Expo Router receives only that ID, never file URIs. A partial copy failure is omitted and disclosed inline; if all copies fail, the user stays on Add Item. There is no separate Bulk Studio splash screen.

**Review screen (`app/bulk-review.tsx`):**
- Stack presentation (`FADE_OPTIONS`)
- `StatusBar style="dark"`, no `SwipeToDismiss` (back arrow in header handles dismissal)
- Resolves the selection ID from `useLocalSearchParams` and initializes `BulkItem[]` from the in-memory store. A missing/expired ID displays a calm recovery message instead of starting preparation.
- Item statuses: `pending → classifying → settled → saving → saved` (or `refused`, `error`, `removed`). HTTP 422 `content_guardrail` is a non-retryable refusal, not a failed analysis. Other errors retain their coarse failure stage and retryability.
- In development, the picker records hashed URI identity, filename length, MIME type, dimensions, and source/staged file existence and size. A resize failure adds current-file metadata, URI equality, and elapsed time to the card and `[bulk:prepare]` console diagnostic; full paths, bytes, and credentials are not logged.

**Parallel classification (staggered, 150 ms apart):**
1. A serial queue runs the same `prepareClassificationImage` used by single entry, one at a time to limit simultaneous full-resolution bitmap decoding on mobile; each output has longest edge ≤1024 px without upscaling (JPEG, 0.8 compress) → base64
2. Background removal and cutout caching are best-effort; if either fails, the resized original JPEG continues to classification.
3. `POST /api/classify-garment` — same endpoint as single-item add flow
4. On settle: card info fades in with `FadeInDown.duration(280)` (key-prop remount trick)
5. `Haptics.impactAsync(Light)` fires per settled card

**Gold-pulse overlay (classifying state):**
- `Colors.secondary` fill, `opacity` animated `withRepeat(withTiming(0.80, 900ms), -1, true)` via Reanimated `useSharedValue`
- Shows `◆` symbol + cycling status micro-copy (screen-level `setInterval` at 450 ms cycles through: `REVIEWING SILHOUETTE / DERIVING OCCASION TAGS / CURATING COLOUR HARMONY / EXTRACTING FABRIC WEAVE`)
- On classification settle: `cancelAnimation` + `withTiming(0, 260 ms)` fades the overlay out — photo always remains visible underneath

**2-column grid layout:**
- `FlatList numColumns={2}`, card width = `(screenWidth − 40 − 10) / 2` (square photo thumbnail + info section below)
- Per-card Remove (×) button (top-right); Error state shows a standalone accessible retry button outside the card's edit press target; Saved state shows green checkmark overlay (`FadeInDown.duration(220)`)

**Progress header:**
- Successful analysis count is separate from failures. All three classification screens use `classificationFailurePresentation`: stable codes first, then HTTP status/error kind. Network failures say “Can't reach the stylist”; provider/quota/malformed/deadline failures say “The stylist is busy right now”; `APP_RATE_LIMIT` says “Too many photos at once” with `retryAfter` seconds when supplied. Generic failures say “We couldn't analyse this photo”. Each includes a calm explanation and explicit retry/manual actions without raw provider details.
- Classification responses retain their existing status, error string and headers, with public codes `APP_RATE_LIMIT`, `PROVIDER_QUOTA`, `PROVIDER_UNAVAILABLE`, `PROVIDER_TIMEOUT`, `MALFORMED_RESPONSE`, `UNREADABLE_PHOTO`, `AUTH_REQUIRED`, `CONSENT_REQUIRED`. App limiter responses keep `retryAfter`. `ApiRequestError` parses code/retryAfter without changing its message. Both classification routes refresh the token and retry once after 401, then show “Your session has ended” and a Sign in action. 403 still opens the existing consent flow; unreadable/preparation failures retain the existing refusal components. Multi-item failures preserve the caught error; the 2–6-garment explanation is reserved for a genuine invalid count during draft construction.
- Refusals show “needs attention” with unchanged calm copy, Add manually and Remove, never provider reasons or Retry. Manual entry pushes the existing single Add Item route with an opaque selection ID and photo index; it skips classification and borrows, rather than cleans, the live batch source. Cancel returns to the unchanged batch. Only an acknowledged manual save removes that card from review without deleting its wardrobe row.
- “Try all again” appears with two or more transient failures. It makes one explicit attempt per card serially, retains the native resize queue, waits when this screen's classification-start window reaches 10/min, and reuses successful cutouts without another PhotoRoom request (falls back to the original if that cache is gone). It never auto-retries and cannot override server/account-wide limits.
- Pacing is unchanged: first-pass launches are staggered by 150 ms, not budget-paced. The AI limiter is 10 requests per 60 seconds keyed by IP (shared by both classification endpoints). The picker normally caps batches at 10; if 12+ requests do arrive inside a limiter window, requests beyond the budget receive 429. Other AI activity from that IP can reduce the available budget. `retryAfter` is displayed, not an automatic retry delay or countdown; individual retries are immediate, and “Try all again” uses only its existing local start-window pacing.
- Verification and response/copy mapping: `reports/classification-failure-copy.md` (135 test files, 35 golden checks, benchmark/frozen validators and Android export passed; native error states remain unverified on-device).

**Batch save (`Save N Items to Wardrobe` footer CTA):**
1. Iterates over all `settled` items sequentially
2. Per item: preserve a readable cutout as PNG; if absent/unreadable, prepare the original JPEG. Both pass the shared 1600-pixel-longest-edge/6 MB upload boundary before Storage. Upload/network failure stays distinct: no batch commit, affected items remain pending/local-only for explicit retry.
3. Calls `addWardrobeItem()` with full classification payload (type guards: `asPattern`, `asFabric`, `asWeight`, `asFit`, `asNeckline`, `asSleeve`, `asRise`, `asWarmth` — re-defined locally, same logic as `add-item.tsx`)
4. `formalityLevel` derived from `SUBTYPE_FORMALITY[subType] ?? 5` (from `constants/outfitScoring`)
5. An authenticated upload or batch-commit failure keeps the affected items in review for retry; it does not report a successful save.
6. Only after `addWardrobeItems()` acknowledges the full batch does cleanup remove unreferenced staged source files, followed by `Haptics.notificationAsync(Success)` + `router.navigate('/(tabs)/wardrobe')`.

**Temporary staging lifecycle:**
- Removing a card deletes its staged source if no live reference protects it. Cancel/back-out removes the selection’s unreferenced staged files. The one-photo redirect passes the same opaque selection ID to Add Item, where a confirmed wardrobe save removes that staged source; failed or ambiguous saves retain it for retry.
- Files referenced by current wardrobe items or live `local-only`/pending-upload review entries are retained. App startup best-effort deletes only unreferenced files older than 24 hours. Staging is transient; it is not persisted to AsyncStorage, the profile, or the database.
- Temporary upload diagnostic text and logs are disabled by default. Set
  `EXPO_PUBLIC_UPLOAD_DIAGNOSTICS=1` for a development build to show sanitized
  resize details on the card and emit allowlisted stage/code logs; the runtime
  flag is also gated by `__DEV__`. Diagnostic formatting lives in the screen
  render paths and is removed from release output.

**Navigation registration in `app/_layout.tsx`:**
```
<Stack.Screen name="bulk-review" options={{ headerShown: false, ...FADE_OPTIONS }} />
```

**Code:** `app/bulk-review.tsx`, `app/add-item.tsx`, `app/_layout.tsx`

---

### Photoroom Background Removal

At upload time, both `app/add-item.tsx` and `app/bulk-review.tsx` attempt to strip the photo background before Gemini classification and Supabase Storage upload, producing clean flat-lay style images.

**Quality tiers (auth-gated, server-enforced):**
| Tier | Condition | Behaviour |
|------|-----------|-----------|
| Guest | No Supabase JWT in `Authorization` header | `{ status: 'not-authenticated' }` — removal skipped, original photo used |
| Free | Authenticated, `isPremium = false` | Up to 20 lifetime uses (tracked in `bg_removal_usage` table). Exceeding quota → `{ status: 'limit-reached' }` |
| Premium | Authenticated, `isPremium = true` | Unlimited — quota not checked |
| Cache hit | Any tier (hash match) | Returns cached result; does **not** count against quota |

**Hash cache (`server/bgRemovalStore.ts`):**
- Two server-only Supabase public tables, provisioned by migration
  `20261020231945_move_bg_removal_store_to_supabase.sql`, not by server startup:
  - `bg_removal_cache (image_hash TEXT PK, result_b64 TEXT, created_at TIMESTAMPTZ)` — stores SHA-256 hash → PNG base64. Hit rate avoids redundant Photoroom API calls and doesn't consume quota.
  - `bg_removal_usage (user_id UUID PK, count INT, last_used_at TIMESTAMPTZ)` — per-user lifetime call counter for free-tier quota enforcement.
- In-memory cache (200 entries) backed by Supabase. Persisted hits survive a
  server restart and do not increment usage; `__tests__/bgRemovalMigration.test.ts`
  proves this with two fresh test processes and disposable local PostgreSQL.
  The endpoint waits for the cache-write attempt before returning a successful
  provider result, so a fresh process can immediately reuse a completed write.
  Cache-write errors remain best-effort: the successful image is returned, with
  no provider credentials or database error included in the response.
- The existing server `supabaseAdmin` client uses `SUPABASE_URL` and
  `SUPABASE_SECRET_KEY`; no direct database URL or new secret is required by
  this store. Cache lookup, insert-ignore and pruning use the table API;
  quota reads use the table API, and increment/reset use
  `bg_removal_increment_usage(uuid)` / `bg_removal_reset_usage(uuid)`.
  Both RPCs are atomic SECURITY INVOKER SQL functions with empty search paths.
  The free allowance remains a TypeScript read-before-increment check;
  the increment is deliberately uncapped to preserve Premium counting.
- Isolated handler/store/SQL concurrency fixtures confirm this is not an
  atomic free-tier cap: two requests reading count 19 both succeed and leave
  count 21; six leave count 25. Sequential requests stop at 20, already-at-limit
  requests do not increment or call the provider, and Premium remains uncapped.
  These characterization tests use a read barrier, disposable PostgreSQL and
  a synthetic provider response, not live Supabase or provider calls. See
  `docs/reports/bg-removal-supabase-cutover.md` for the matrix and evidence limits.
  No quota policy change is authorized by this finding.
- RLS is enabled with zero policies. PUBLIC/anon/authenticated have no table
  privileges or RPC execution. `service_role` has SELECT/INSERT/DELETE on
  cache, SELECT/INSERT/UPDATE/DELETE on usage and EXECUTE on the two RPCs.
  Quota read/increment/reset errors fail closed. Cache failures remain
  best-effort, retaining the in-memory behavior. Account deletion uses the
  normal owner-filtered Supabase DELETE and blocks Auth deletion on failure.
- This approved cutover copied no rows. Both new tables started empty; old
  Replit tables were neither changed nor dropped. Other stores, including
  rate-limit and lockout pools, are unchanged; this is not a claim that every
  operational table has moved.

**Live verification (2026-10-21):** A user-operated Expo Go test account
recorded one uncached removal. Repeating the same photo succeeded without a
second usage increment, including after a backend restart, confirming the
Supabase-backed cache path. Usage remained at 1 after app/network reconnect.
Account deletion cleared that user's usage/profile rows and Auth account while
the exact shared-cache row remained. See
`docs/reports/bg-removal-supabase-cutover.md` for the evidence details.

**Rollback:** pause background-removal requests and account deletion before
reverting the store and deletion-routing/inventory changes together. The old
tables remain available to the old code through its existing connection.
There is no automatic reverse copy: old quota counters and cache become stale
after cutover, and completed account deletions are not undone by a code
rollback. Retain the new schema; if use has occurred since cutover, separately
approve counter reconciliation and cleanup of Supabase usage rows before
resuming old-store account deletion. Do not drop either store as part of this
rollback.

**Client return type (`lib/photoroom.ts`):**
`removeBackground()` now returns `Promise<BgRemovalResult>` instead of `Promise<string | null>`:
```typescript
export interface BgRemovalResult {
  status: 'success' | 'not-authenticated' | 'limit-reached' | 'unavailable' | 'failed';
  base64?: string;      // present on status === 'success'
  remaining?: number;   // present on success (quota remaining) and limit-reached (always 0)
}
```
`app/add-item.tsx` stores the result status in `bgStatus` state and captures `remaining` to display the "X of 20 background removals left" pill. `app/bulk-review.tsx` captures `remaining` from the result and adapts with `.then(r => r.status === 'success' ? r.base64 ?? null : null)` to remain compatible with the `ClassifyDeps.removeBg` interface in `lib/bulkClassifyCore.ts`.

**Pipeline (single-item add flow):**
1. Photo selected → shared longest-edge preparation produces classification JPEG
2. `removeBackground(base64)` in `lib/photoroom.ts` calls `POST /api/remove-background` with a `Bearer <JWT>` `Authorization` header
3. Server: checks in-memory LRU → DB cache → auth (JWT verify) → premium check → quota check → Photoroom API (15 s `AbortController` timeout)
4. Returns PNG base64 (or appropriate status code on failure)
5. Client writes the transparent PNG to cache; no JPEG flattening of a successful cutout
6. Classification uses that PNG if cached successfully, otherwise the prepared original JPEG. MIME is derived from submitted bytes. Save reads the PNG again; an evicted cache rebuilds from the selected original without another PhotoRoom request.
7. `resolveWardrobeUploadArg()` strips any `data:` prefix before the upload

**Retry logic (`lib/photoroom.ts`):**
- Only `photoroom_timeout` triggers a single retry. All other error codes and non-success statuses return immediately (no retry).
- Network errors (`fetch` throws) also return `{ status: 'failed' }` — no retry.

**Server handler (`server/remove-background.ts`):**
- Cache hit → HTTP 200 with cached PNG base64 (bypasses all further checks)
- Missing or invalid `Authorization` JWT → HTTP 401 (`BG_REMOVAL_AUTH_REQUIRED`)
- Free user over 20-use quota → HTTP 403 (`BG_REMOVAL_LIMIT_REACHED`)
- Missing `PHOTOROOM_API_KEY` → HTTP 503 (`background_removal_unavailable`)
- Missing `imageBase64` in request body → HTTP 400
- Photoroom returns non-2xx → HTTP 502 (`photoroom_error`)
- Photoroom returns HTTP 200 but 0-byte body → HTTP 502 (`photoroom_empty_response`)
- `AbortError` (timeout) → HTTP 502 (`photoroom_timeout`)
- Any other thrown error → HTTP 502 (`background_removal_failed`)

**Shared error codes (`shared/photoroom-error-codes.ts`):**
All error-code string constants are imported from this shared module by both `server/remove-background.ts` and `lib/photoroom.ts`. The module now also exports `BG_REMOVAL_AUTH_REQUIRED` and `BG_REMOVAL_LIMIT_REACHED`. Inlining the bare strings is a compile-time error.

**CORS:** The `Authorization` header is added to `Access-Control-Allow-Headers` in `server/index.ts` so preflight requests succeed from the Expo dev proxy.

**Rate limiter:** `bgRemovalLimiter` reduced from 30 → 8 req/min (per-IP) now that per-user quota is enforced at the application layer.

**Fallback boundary:** Optional background-removal/cache failures use the original photo. Cloud upload and wardrobe-write failures are not successes: the draft remains for manual recovery/retry. Original-photo unavailability remains a genuine preparation failure.

**Code:** `server/remove-background.ts`, `server/bgRemovalStore.ts`, `lib/photoroom.ts`, `lib/classifyPath.ts`, `lib/uploadArg.ts`, `shared/photoroom-error-codes.ts`, `app/add-item.tsx`, `app/bulk-review.tsx`

---

### Ghost Item Recovery

Items can become "ghosts" — they exist in wardrobe state but their photo is missing (either `photoUri` is absent, or the local `file://` file no longer exists on disk). The Home screen shows a recovery card when ghosts are detected.

**Two detection passes (both run on app startup and on wardrobe change):**
1. `detectNoPhotoOrphans()` — synchronous filter; items with no `photoUri` at all
2. `detectFileOrphans()` — async; checks `file://` items via `FileSystem.getInfoAsync`:
   - File exists locally → not an orphan
   - `getInfoAsync` throws (transient I/O error) → not surfaced as an orphan (silence is safer)
   - File missing, authenticated user → attempt cloud recovery via Supabase Storage; if a URL is returned the item URI is patched in-place (no orphan card shown); if recovery fails → orphan
   - File missing, guest user → orphan (no cloud fallback)
   - `rebaseUri` guard: if an Android post-update `documentDirectory` shift is detected, the rebased path is checked first before cloud recovery

**Resolution actions (shown in the Home screen recovery card):**
- `'remove'` — calls `removeWardrobeItem(id)` to delete the DB row and local state
- `'dismiss'` — clears the card; item remains in the wardrobe intact

**Code:** `constants/orphanDetection.ts`, `contexts/AppContext.tsx`, `app/(tabs)/index.tsx`

---

### Re-photograph Flow

From the Home missing-photo recovery card, users can retake or re-select a photo for a wardrobe item rather than removing the garment.

**Flow:**
1. User taps **Edit & re-photograph**. Home routes to `/add-item` with the same `replaceItemId`, pre-classified metadata and no initial photo.
2. Add Item starts at Choose Photo but initializes the saved metadata even without `initialUri`. Price, formality, metal tone and confirmed fields come from the loaded original garment.
3. Recovery accepts one photo. Selecting it preserves the draft metadata and bypasses AI reclassification/background removal; it does not spend AI allowances.
4. Save uploads a new image object before `replaceWardrobeItem()` updates the row filtered by both garment ID and owner ID. The garment ID, creation time, row count and free selected-item slots stay unchanged. A fresh object key avoids overwriting the old image before the row acknowledges the replacement.
5. Cancellation leaves the garment and Home recovery action intact. Upload failure does not start the database update and keeps the draft retryable. Only an acknowledged replacement clears the recovery card and shows **Changes saved**.
6. Without `replaceItemId`, the normal insert flow remains unchanged.

`constants/rePhotographSave.ts` and its old helper tests are legacy add/remove fixtures, not evidence for the current screen flow. `addItemReplacementContract.test.ts` executes the actual Home route, screen initialization, picker and save callbacks with controlled I/O. Live verification evidence and its limits are recorded separately in `docs/testing/missing-photo-recovery.md`.

**Code:** `app/add-item.tsx`, `app/(tabs)/index.tsx`, `contexts/AppContext.tsx`, `lib/database.ts`

---

### Bulk Review UX Hardening

Three targeted fixes to the bulk-review save flow that prevent data loss, double-saves, and mount-after-unmount state corruption:

**Save lock (`savingRef`):**
A `useRef<boolean>` guard (`savingRef`) prevents the "Save N Items" button from triggering a second concurrent save if tapped rapidly or if the first save resolves while a second tap is in flight. The ref is set synchronously at the top of `handleSaveAll` and cleared in its `finally` block, making it the authoritative save-in-progress signal (unlike the `saving` React state, which can be one render cycle behind).

**Mounted guard (`mountedRef`):**
A `useRef<boolean>` (`mountedRef`) is set to `true` on mount and `false` in the `useEffect` cleanup. All async state-setter calls inside the classification and save loops check `mountedRef.current` before calling `setState`. This prevents the React "can't perform a state update on an unmounted component" warning when the user navigates back before classification finishes.

**Carousel scroll contract (`bulkCarousel`):**
The review grid carousel scrolls to the first unsettled card when classification of a batch begins. The scroll index is clamped to `[0, items.length − 1]` and the `FlatList` ref is checked for nullability before calling `scrollToIndex`. This prevents a crash when the list is empty or when all items have already been removed.

**Cancel / back guard:**
`handleCancel` checks whether any item is still `pending` or `classifying`. If all have settled, it calls `router.back()` immediately. If classification is still running, it shows a destructive `Alert` ("Cancel batch review?") with "Keep waiting" (cancel) and "Cancel" (destructive / `router.back()`) options. The Android hardware back button (`BackHandler`) is wired to the same logic: fully blocked while `saving` is `true`, shows the confirmation dialog while classification is in progress.

**AppState foreground debounce:**
An `AppState` listener re-syncs the `saving` React state from `savingRef.current` whenever the app returns to the foreground. The handler is wrapped in a 16 ms debounce (one animation frame) so that rapid background → inactive → active transitions on Android OEMs with sluggish reconciliation coalesce into a single `setSaving(true)` call, preventing the save button from briefly flickering unlocked mid-save.

**Background-removed photo preview (`cutoutUri`):**
Each `BulkItem` can carry a cached transparent PNG `cutoutUri`. Its thumbnail falls back to the immutable selected original `item.uri` when the cache cannot render. No image base64 is retained in screen state.

**Bulk classification payload:** `runClassifyUri` forwards the successful cached PNG unchanged, otherwise the prepared original JPEG. Both entry paths use byte-derived MIME. A retry records prior background-removal success and never requests that enhancement again, even if its cache was evicted.

**Code:** `app/bulk-review.tsx`

---

### Guest Photo Cleanup

When a guest user removes a wardrobe item, the local `file://` photo file is deleted from device storage. This prevents orphaned files accumulating across guest sessions.

**Logic (`constants/guestPhotoCleanup.ts`):**
- `deleteGuestPhoto(uri, documentDirectory, deleteAsync)` — deletes the file only when: (a) `uri` is defined, (b) `documentDirectory` is non-null, and (c) the URI starts with `documentDirectory` (prevents accidentally deleting files outside the app sandbox). Calls `deleteAsync(uri, { idempotent: true })` — the `idempotent` flag suppresses `ENOENT` errors on double-delete.
- `runGuestRemoval(itemId, wardrobe, documentDirectory, deleteAsync)` — looks up the item by id, validates its `photoUri`, then calls `deleteGuestPhoto`. Called as fire-and-forget (`.catch(console.warn)`) from `AppContext.removeWardrobeItem`.
- `buildGuestPhotoDestPath(documentDirectory, itemId, ext)` — canonical path builder used by both the guest upload path in `add-item.tsx` and the cleanup logic, ensuring the `startsWith` guard always holds.

**Code:** `constants/guestPhotoCleanup.ts`, `contexts/AppContext.tsx`, `app/add-item.tsx`

---

### Android Guest Photo Rebase

On Android, `FileSystem.documentDirectory` can change prefix between app version installs (e.g. `com.app/files/` → `com.app.v2/files/`). Guest wardrobe photos stored under the old prefix become unresolvable after an update.

`rebaseGuestPhotoUri(uri, currentDocDir)` in `lib/rebaseGuestPhotoUri.ts` corrects stale paths at load time:
- Only acts on `file://` URIs matching `wardrobe_<id>.jpg|png` (case-insensitive extension)
- If the URI already starts with `currentDocDir` → returned unchanged
- If the URI starts with a different `file://` prefix → the filename is extracted and prepended with `currentDocDir`
- `https://`, `data:`, `content://`, non-guest filenames, unsupported extensions → returned unchanged
- Empty `currentDocDir` → returned unchanged (no-op guard)

Called from `AppContext` on wardrobe load, before orphan detection runs.

**Code:** `lib/rebaseGuestPhotoUri.ts`, `contexts/AppContext.tsx`

---

### Luxury Dialogs, Toasts & Save Undo

`LuxuryFeedbackProvider` wraps the app beneath `AppProvider` and exposes
`useDialog()` (`confirm`, `notify`, and `alert`) plus `useToast()`. App-owned
`Alert.alert` calls were migrated to the shared native `Modal` dialog or toast;
the operating system's camera/photo permission prompts remain native. The
dialog queue supports destructive styling, Android Back cancellation,
accessible labels/announcements, and reduced-motion-aware animation. Toasts
queue, respect safe-area/tab-bar insets, and provide a five-second Undo action.
Action-bearing Undo toasts use an opaque light surface with a high-contrast navy
button; informational toasts retain the glass treatment.

Single-item Add Item saves now commit directly after existing subtype/colour
validation. Bulk and multi-piece saves retain synchronous in-flight guards and
show one success toast only after the wardrobe commit is acknowledged. Undo
calls the normal owner-scoped wardrobe removal path for each committed item,
including its image and guest-local cleanup; it does not refund quota or change
saved-look/wear-history records. Batch Undo attempts every row and reports
partial cleanup rather than claiming success. Undoing a manual item returned
to Bulk Review restores its transient review card while removing the wardrobe
commit. Item removal copy discloses the preserved history/look records.

No dependency, schema, recommendation-engine, or classifier changes were made.
Required subtype/colour validation remains a branded dialog rather than new
inline field state. Automated adapter and bulk-save/Undo checks are in
`alertDialogAdapter.test.ts` and `bulkReviewMountedGuard.test.ts`. The report at
`reports/luxury-dialogs-and-save-moment.md` records the user-reported physical
iOS/Android and VoiceOver/TalkBack checks; the agent did not independently
observe those device sessions.

---

## 10. Pending Features

These features are **not yet implemented**. They are the next development priorities.

### Virtual Try-On

**What it does:** Allows users to see how a wardrobe item would look on them using an AI-powered try-on model. The user selects an outfit or a single garment from their wardrobe, taps "Try On", and the feature composites the item onto a body reference image.

**Integration points:**
- **Entry point:** OutfitCard in `app/(tabs)/outfits.tsx` — add a "Try On" button alongside the existing "Wearing this today" button
- **Also accessible from:** `app/item-detail.tsx` — single-item try-on without an outfit context
- **New screen needed:** `app/try-on.tsx` — displays the composited result, allows saving to camera roll, and links back to the item or outfit
- **Backend:** New Express endpoint `POST /api/try-on` that accepts the user's reference image (or a stored body silhouette) and the garment image URL from Supabase Storage, calls the try-on model API, and returns the result
- **State:** Try-on results are ephemeral (not persisted) — no new AsyncStorage keys required
- **API:** Research and select a try-on API provider at implementation time (e.g. Fashn.ai, Replicate Kolors-Virtual-Try-On, or similar)

---

## 11. Testing & Quality

### Test Suites (160 total)

| Suite | What it tests |
|-------|--------------|
| `storageUploadBounds.test.ts` | Exact 6 MB byte boundary, JPEG quality steps, PNG transparency policy, longest-edge native-adapter wiring, both bucket uploaders and all save callers, permanent bulk/guest failure retention and explicit retry, persisted owner-bound failure markers |
| `guestPhotoSyncFailures.test.ts` | Preparation outside the network deadline, upload/signed-URL timeout stages, identical sanitised journal/log diagnostics, unknown-only three-failure ceiling across restart, manual reset, known HTTP/timeout and offline exemptions, and retained original references |
| `profilePersonalization.test.ts` | 19 offline groups: account-neutral hydration, null/explicit values, minimal profile creation for unnamed email accounts, guest-only migration and face-shape round trip, consumed guest cache, failed/stale migration, actual onboarding skip/completion and rotation-effect callbacks, eye/skin scoring match and no-effect cases |
| `alertDialogAdapter.test.ts` | Branded dialog adapter preserves cancel/destructive roles, outside-cancel policy, button callbacks and default Done behavior |
| `travelCapsule.test.ts` | Exact activity/scenario matching and source separation, owned/current IDs, stable look identity, authoritative coordinated membership/partial use, checklist deduplication, partial coverage and no write/generation imports |
| `travelCapsuleUi.test.ts` | Mounted actual session planner/view: fresh checks, explicit reuse, unsupported/empty slots, separate essentials, group failures/retry, wardrobe/account/entitlement invalidation, superseded responses, blur/remount cleanup and unchanged domain state |
| `concierge.test.ts` | Five validated today-only occasions with actual candidate construction; readiness precedence; actual AppContext strict entitlement-refresh contract and unchanged default behavior |
| `conciergeUi.test.ts` | Mounted planner/Outfits: exact generic outputs, confirmed Traditional set, dual fresh access checks, failures/retries, complete pagination, same-occasion refresh, account/blur/stale cleanup, C/F and no incidental mutations |
| `canonicalWardrobeSemantics.test.ts` | Complete semantic serialization/hydration, legacy unknowns, explicit correction persistence, failed-save barrier, corrected-vs-manual canonical equivalence, owned update and all insertion/replacement payload contracts |
| `canonicalWardrobeUi.test.ts` | Actual Add Item response guards against late AI and stale-photo results; mounted saved-item screen through the actual owned database-update function with a controlled PostgREST boundary: pending state, success, mapper cold reload, failure and retry |
| `stylingWardrobe.test.ts` | P0.2 canonical projection, African identifiers, unknowns, corrections, provenance independence, Phase A relationships, deterministic non-mutating snapshots, provider-free dependency graph, and unchanged v3.7 pool/hash/rotation/just-added outputs for the existing golden candidate fixture |
| `traditionalStyling.test.ts` | Explicit context changes real core eligibility/candidates and daily outputs; confirmed-set atomicity, unknown/corrected canonical truth, layered relationships, owned Western complements, gap/fallback handling, existing rain filtering, provider-free dependency graph and unchanged generic generation |
| `traditionalStylingUi.test.ts` | Mounted actual Outfits screen with real context adapter/generator/rotation: no implicit selection, generated owned coordinated-set photos, loading, retry, ignored late responses, honest gaps and unchanged premium chip gate |
| `stylingRelationships.test.ts` | Additive Phase A membership projection, owner/parent checks, all three types, pre-evaluation coordinated construction under shortlist crowding, relationship removal and renamed-garment controls, Western complements, normal alternatives, immutable canonical/shared facts, transient provenance and provider-free graph |
| `swipeDismiss.test.ts` | Exact-top gesture capture, scroll gating during movement/release, 120 px threshold, and scroll-ref/accessible-close wiring on all three sheet routes |
| `accountDeletion.test.ts` | Both account-deletion routes: authentication boundary, per-stage Storage/table/Auth failures, paginated removal, no-op removal detection, pending-receipt preservation and cleanup across partial retries |
| `checkLookJudge.test.ts` | Mocked-only judge adapter and mounted route: frozen prompt/export, eight Ask values, response-only church back/strap question, route-floor and cache behavior, privacy, consent/auth, tier payloads, quota, membership timeout |
| `checkLookFloor.test.ts` | Per-rule firing and boundaries, guard failure mapping, N9 Ask precedence, property sweep, monotonicity and idempotence |
| `accountDeletionNavigation.test.ts` | Real Expo Router reducers and mounted Profile cases verify confirmed deletion clears cached account data and removes stale routes even when sign-out fails, while preserving the incomplete-cleanup warning |
| `accountDeletionRateLimit.test.ts` | In-app deletion's 60/hour IP and 5/hour authenticated-user limits, ordering, fixed-window Retry-After, user isolation, and failed-attempt counting |
| `accountDeletionLocalCleanup.test.ts` | Confirmed deletion clears account cache keys, local wardrobe photos, and signed-photo cache; server failure preserves them for retry |
| `accountLockout.test.ts` | Account lockout lifecycle: thresholds, expiry, `initLockoutStore` restart-survival and prune-interval state using isolated persistence fixtures; no live database integration |
| `aiProcessingConsent.test.ts` | Mounted account preference API and server AI-route enforcement: unasked/malformed/declined denied, account isolation, metadata persistence, store errors fail closed |
| `aiProcessingPreference.test.ts` | Client preference-state normalization; unknown responses cannot silently grant AI processing |
| `androidOAuthCancel.test.ts` | Android OAuth cancellation path: `useEffect` cleanup, loading-spinner reset on cancel, no stuck-spinner regression |
| `blueprint-image-sync.test.ts` | Every blueprint slot imageKey maps to a valid SAMPLE_IMAGES entry (no broken placeholder fallbacks) |
| `blueprint-lifestyle-slots.test.ts` | Lifestyle slot group thresholds across all 6 blueprints (group existence, category ordering, proportionality) |
| `blueprint-slots.test.ts` | Slot structure invariants (required fields, valid categories, no duplicate IDs) |
| `bulkAutoPersist.test.ts` | Legacy auto-persist helper contract; the B2.8 review UI now commits Save All atomically instead |
| `addItemReplacementContract.test.ts` | Actual Home route, no-initial-photo metadata initialization, single-photo picker cancellation, failed upload and successful retry; controlled I/O fixtures, not live/device evidence |
| `bulkSaveAtomic.test.ts` | Bulk Save All uploads before a single acknowledged commit; failed uploads and rejected commits do not navigate or report success |
| `bulkSaveResize.test.ts` | Bulk-save metadata probe and longest-edge resize precede first render; no-upscale behavior, JPEG encoding, source retention and image/context release on success and save failure |
| `freeWardrobeSelectionDb.test.ts` | Disposable PostgreSQL verification of capacity, expiry, role privileges, ownership, selection, concurrency, rollback, cascading deletion, durable photo-cleanup receipts, partial account-deletion retry, Auth cascade, shared-photo protection and receipt RLS |
| `freeWardrobeSelectionSql.test.ts` | Static contract checks for authenticated insert RPCs, selection, and ordering index |
| `wardrobeDatabaseContract.test.ts` | Acknowledged item persistence, deterministic pagination, account isolation, selected-row loading, and deferred token-refresh entitlement reads |
| `apiNoCache.test.ts` | Express conditional GET still returns JSON 200 with `Cache-Control: no-store`; prevents API ETags becoming unusable 304s in native fetch |
| `wardrobeRetryScreens.test.ts` | Mounted Home, Outfits, Wear Log and Choose 30: load failure, successful-but-partial state, retry-pending state, same-count account switches, stale success/failure protection and successful recovery |
| `bulkCarousel.test.ts` | Bulk-review carousel scroll contract: index clamping, null FlatList ref guard, empty-list safety |
| `bulkPhotoStaging.test.ts` | App-owned multi-photo staging, partial/all copy failures, in-memory selection lookup, protected cleanup, and 24-hour sweep |
| `bulkReviewMountedGuard.test.ts` | `isMountedRef` guard, serialized image-transform queue, ID-only one-photo redirect, acknowledged-save cleanup ordering, retryable errors, original-JPEG fallback, one post-commit Undo snapshot and partial batch-removal reporting |
| `undoRemovalIntegration.test.ts` | Actual AppContext Undo removal callback: owner-scoped row and Storage cleanup, guest file and cache cleanup, retained/retried photo-cleanup failures, cold-restart recovery after an ambiguous committed delete, retry-toast action, managed-directory rejection, partial batch failure/quota retention and account-switch protection |
| `photoPrepareDiagnostic.test.ts` | Redacted failure diagnostics plus pick-time/current staged-file metadata comparison |
| `bulkSaveLock.test.ts` | Save-lock ref in bulk-review: concurrent save attempts are blocked by the `saveLockRef` guard |
| `bulkSaveNoShrunk.test.ts` | Missing/null/data-URI `shrunk.base64` never silently drops a bulk-upload item; `addItem` always fires with the local URI as fallback when `resolveUploadArg` returns null |
| `cancelDialogMessages.test.ts` | `selectCancelDialogBody()` branch selection across all batch states: all-settled → null, in-progress + no auto-saved → running message, in-progress + auto-saved → auto-saved-wins message |
| `classifyGarment.test.ts` | `processGeminiResult` parsing, field validation (subType, colorFamily, modelConfidence), colour conversion helpers, edge cases (empty `{}`, null subType, mismatched category, boundary `modelConfidence`) |
| `classifierColourContract.test.ts` | 26-colour parity across the picker, single/multi classifier prompts and judge exporter; validation of all eight added classifier colours and close-colour guidance |
| `uploadCleanup.test.ts` | Cached PNG versus original fallback for cloud/guest saves; upload-failure isolation; calm states; cutout reuse; serial retry/pacing; opt-in sanitized reporting and release formatter/UI checks; model configuration |
| `classificationPreparation.test.ts` | Shared single/bulk native preparation policy with decoded dimensions, portrait/landscape/square/small cases, no upscaling, one encoding, payload/MIME and cutout/fallback parity, failures and native-reference cleanup (mock native boundary) |
| `classifierRefusal.test.ts` | Non-retryable 422 refusals versus transient/permanent errors, calm mounted notice/dialog actions, ID-only manual batch handoff, truthful progress counters and release-mode diagnostic/stamp render elimination |
| `classifyGarmentIntegration.test.ts` | HTTP-layer tests for `POST /api/classify-garment`: 400 for missing/ambiguous image input, 500 for absent `GEMINI_API_KEY`, 429 after aiLimiter cap, JSON response shape |
| `forgotPasswordSilent.test.ts` | Actual `requestPasswordReset()` contract: acknowledged response, redirects, network/non-JSON/malformed response failures, email normalisation |
| `getProfileBlueprint.test.ts` | Algorithm tests calling `buildProfileBlueprintSlots()` directly (no mocking) |
| `ghostItemRecovery.test.ts` | `detectNoPhotoOrphans`, `isGuestPhotoUri`, `detectFileOrphans` (file-exists/missing/throws/cloud-recovery/rebase-path), and `applyOrphanResolution` action routing; also exercises `applyRePhotographSave` |
| `guestPhotoCleanup.test.ts` | `deleteGuestPhoto`, `runGuestRemoval`, `buildGuestPhotoDestPath` — safe document-directory boundary, retry-record validation, idempotent delete, rejection propagation, per-deletion isolation |
| `imagePickerSelection.test.ts` | Preserves the single-photo path; multi-photo picker stages before routing, passes only the selection ID, and stays on Add Item if every copy fails |
| `lifestyle-blueprint.test.ts` | Lifestyle weight ordering and category priority adjustments |
| `lifestyleSlotGroups.test.ts` | Slot group activation thresholds for active and brunch lifestyles |
| `oauthDismissGuard.test.ts` | OAuth dismiss guard: browser session cleanup on back-navigation and modal dismiss |
| `outfitComboScorer.test.ts` | Colour harmony scoring, combo scoring, proportion-balance, metal-cohesion |
| `outfitGenerator.test.ts` | Outfit generation correctness, scenario hero coverage, "just added" suggestions |
| `outfitGroupCompletion.test.ts` | Outfit group completeness scoring, recipe slot-ID cross-check against blueprint output, `hasSubstitution` flag when constraint-excluded slots are the only missing piece |
| `outfitRotation.test.ts` | Daily rotation engine: tieredShuffle stability, hero-diversity, completeness bias, sort tie-breakers |
| `outfitScoringData.test.ts` | Data-table invariants for `SCENARIO_AFFINITY`, `STYLE_PREFERRED_COLORS`, `STYLE_GOAL_SUBTYPES` (key completeness against `OccasionTag` and `StyleGoal` unions) |
| `perceptualScoring.test.ts` | HSL/Lab perceptual colour scoring |
| `photoroomRetry.test.ts` | `removeBackground()` retry contract, session lookup failure degrading to `failed`, and cross-layer import assertion |
| `rateLimiter.test.ts` | Per-limiter blocking + 429 response shape, standard headers, `SupabaseRateLimitStore` fallback behaviour, `LIMITER_CONFIGS` completeness/security bounds, no-throw preload contract, consecutive store-failure counter |
| `rateLimiterDbFallback.test.ts` | `SupabaseRateLimitStore` in-memory fallback: sequential counting, window expiry reset, key isolation, decrement, resetKey, resetAll, resetTime contract, instance isolation |
| `rateLimiterSupabase.test.ts` | Fake-RPC fixed-window increment/decrement/delete semantics, active-window reset stability, 6th-request 429/Retry-After, authenticated-user isolation, lockout persistence/reload, failure timeout/fallback, literal underscore prefix, empty/NULL prefix guard and TypeScript prefix validation |
| `rebaseGuestPhotoUri.test.ts` | `rebaseGuestPhotoUri()`: prefix unchanged, old prefix rebased, non-guest URIs untouched, malformed filenames untouched, edge cases (empty currentDocDir, same prefix) |
| `removeBackground.test.ts` | `resolveClassifyBase64`/`selectClassifyPayload`/`resolvePhotoUri` pipeline helpers; server handler error codes (503 missing key, 400 missing body, 502 non-OK/empty-body/network-error/AbortError/mid-stream AbortError); `resolveWardrobeUploadArg`/`stripDataUriPrefix` |
| `signInWithEmail.test.ts` | Email sign-in flow: credential validation, Supabase auth call, error propagation |
| `signUpWithEmail.test.ts` | Sign-up client acknowledgement contract, redirect-free request, network/non-JSON/malformed response failures |
| `auth2Routes.test.ts` | Real sign-up/reset routes: unclassified provider failures, known duplicate-email privacy response, reset redirect policy, locked reset and mounted rate limits |
| `auth2MountedUi.test.ts` | Mounted confirmation, recovery, and sign-in screens with isolated native/auth/navigation mocks: pending-authenticated profile hydration waits on the index before redirecting, complete/incomplete (including onboardingComplete with a missing required field) profile destinations and Android Back history, preparation, callback errors, submit gating, and update outcomes |
| `emailRecovery.test.ts` | Recovery code/claims preparation gating and sanitized password-update provider failures |
| `expiredSessionOffline.test.ts` | Mounted AppContext preserves the active account and private navigation through offline/successful refreshes, ignores refreshes for another account, and rejects delayed token and entitlement responses after confirmed sign-out without restoring premium access or wardrobe data |
| `supabaseUrlStability.test.ts` | Supabase Storage public URL is deterministic from (userId, itemId, ext) alone — no session token embedded, no query parameters, stable across app reinstalls |
| `wardrobeDiagnostics.test.ts` | `computeDiagnostics` health score, category stats, scenario coverage; `ALL_SCENARIOS` export integrity and alignment with `computeDiagnostics` output |
| `weather.test.ts` | Weather-aware outerwear rules (temperature gating, rain-friendly subtype bias) |
| `temperatureUnits.test.ts` | Global Celsius default, explicit C/F preferences, UK/US/unknown locale, Home/Profile preference wiring, GPS/IP forecast and cache consistency, no double conversion, and unavailable-forecast fallback |

### Running tests

```bash
npm test              # single run, all suites
npm run test:watch    # watch mode (re-runs on file change, 400ms debounce)
```

### Pre-commit enforcement

The git pre-commit hook (auto-installed on `npm install`) runs in order:
1. `npm run typecheck` — blocks on TypeScript errors (including missing keys in exhaustive `satisfies` maps)
2. `npm test` — blocks on any test failure

To reinstall the hook after pulling: `npm run hooks:install`

### Type safety

All exhaustive `Record<UnionType, V>` maps across the codebase carry `satisfies Record<UnionType, V>` annotations. Adding a new variant to `OccasionTag`, `StyleGoal`, `BodyType`, or `ItemCategory` without updating all maps will produce a named TypeScript error at the declaration site, caught by the pre-commit hook.

---

## 12. Security

This section documents every security remediation applied to the codebase and the rationale for each decision. New developers must understand these constraints before modifying the affected files.

### Applied Remediations

#### NC-1 — Client cannot elevate its own premium status

**Severity:** Critical  
**File:** `lib/database.ts`, `contexts/AppContext.tsx`

`upsertUserProfile()` no longer accepts a `premium` field. The parameter type explicitly omits it. The app reads premium access only from the authenticated `GET /api/user/entitlements` response, which derives access from `premium_expires_at` on the server. The old client-callable upgrade route and local premium mutation path are removed. Future entitlement writes must go through the server-only verified entitlement boundary.

**Rule:** Never add `premium` back to `upsertUserProfile`. Client storage and request bodies must never grant premium. Any future premium-setting logic must be server-internal and tied to verified payment-provider events.

---

#### NH-1 — Delete/update operations scoped to the owning user

**Severity:** High  
**File:** `lib/database.ts`

`deleteWardrobeItem(userId, itemId)`, `deleteWearLog(userId, logId)`, and `updateWardrobeItemAffinity(userId, itemId, affinity)` all now include `.eq('user_id', userId)` in addition to `.eq('id', ...)`. Without this, a caller that somehow obtains a foreign item ID could delete or mutate another user's data. Supabase RLS policies provide a server-side backstop, but defence-in-depth requires the query itself to be scoped.

**Rule:** Every `DELETE` and `UPDATE` on user-owned rows must filter on both `id` and `user_id`.

---

#### NM-1 — Test auth bypass gated by NODE_ENV

**Severity:** Medium  
**File:** `server/remove-background.ts`, `scripts/run-tests.mjs`

`_testOverrides.skipAuth` now only bypasses authentication when `process.env.NODE_ENV === 'test'`. In production (`NODE_ENV=development` or `NODE_ENV=production`) the override is ignored even if someone mutates the exported object. The test runner (`scripts/run-tests.mjs`) now explicitly sets `NODE_ENV=test` in every child process environment so that the test suite continues to work correctly.

**Rule:** Never remove the `process.env.NODE_ENV === 'test'` guard from `_testOverrides` checks.

---

#### NM-2 — bg_removal_cache TTL prune

**Severity:** Medium  
**File:** `server/bgRemovalStore.ts`

The `bg_removal_cache` table previously grew without bound. `initBgRemovalStore()`
runs `pruneBgRemovalCache()` on startup and every 24 hours via `setInterval`.
After the Supabase cutover, the table API deletes rows with `created_at` strictly
before the server-computed UTC cutoff of 30 days ago. Server clock accuracy is
therefore relevant; the old SQL used database `NOW()`. The in-memory cap remains
200 entries.

---

#### NM-3 — Web session uses sessionStorage instead of localStorage

**Severity:** Medium  
**File:** `lib/supabase.ts`

On the `web` platform, Supabase previously defaulted to `localStorage`, which persists auth tokens across tabs and browser restarts. The `SessionStorageAdapter` now passed to `createClient` uses `window.sessionStorage`, scoping tokens to the current browser tab. Tokens are automatically cleared when the tab closes, reducing the cross-tab token-theft surface.

**Note:** This only affects the Expo web platform (used for development preview and the OAuth relay page). Native iOS/Android continues to use `expo-secure-store` via `SecureStoreAdapter`.

---

#### P-A — 90-day window on affinity signal queries

**Severity:** Performance  
**File:** `lib/database.ts`

`getAffinitySignals()` and `getPairAffinitySignals()` now include `.gte('logged_at', cutoff)` where `cutoff` is 90 days ago. The affinity engine applies a 60-day half-life decay, so signals older than 90 days contribute less than 0.25% weight to any multiplier. Fetching them added unbounded query size and startup latency as users accumulated history. The 90-day window caps the row count at a predictable ceiling.

---

#### P-E — AI endpoint concurrency limited to 5 simultaneous calls

**Severity:** Performance  
**File:** `server/routes.ts`

`p-limit` (v3, CJS-compatible, already a project dependency) caps simultaneous calls to `/api/classify-garment` and `/api/remove-background` at 5 concurrent AI invocations. Requests beyond the limit are queued — not rejected (the per-endpoint rate limiters handle outright rejection). This prevents a burst of requests from simultaneously exhausting Gemini quota or connection limits.

---

### First-Pass Remediations (already applied in prior sessions)

| ID | Description | Files |
|----|-------------|-------|
| C-1 | Authoritative, expiry-aware `GET /api/user/entitlements`; client-callable premium grant route removed | `server/routes.ts`, `server/entitlements.ts`, `lib/entitlements.ts` |
| C-2 | `requireAuth` on `DELETE /api/user/delete-account` | `server/routes.ts` |
| H-1 | OAuth relay allowlist — `nativeCallback` redirect only bounces to `exp://` scheme, not arbitrary URLs | `app/_layout.tsx` |
| H-1b | OAuth relay allowlist extended: `exp://localhost` and `exp://127.0.0.1` are now valid relay targets alongside the Replit dev domain. Expo starts with `--localhost`, so `makeRedirectUri()` always returns `exp://localhost:<port>` in Expo Go (StoreClient). The previous check `nativeCallback.includes(REPLIT_DEV_DOMAIN)` always failed for localhost URLs, causing the server to serve the landing page instead of the 302 relay — leaving iOS ASWebAuth stuck and Android Chrome showing the web app instead of the native app. The PKCE verifier in native SecureStore is the real security gate. | `server/index.ts` |
| H-1c | Android OAuth path switched from `Linking.openURL` (full system Chrome, separate process) to `WebBrowser.openBrowserAsync` (Chrome Custom Tab / CCT). A CCT slides in as a sheet over the app — no hard app-switch. When the server 302s to `exp://`, Android dispatches a VIEW intent, the CCT closes automatically and Expo Go comes to the foreground. Cancel detection uses the `openBrowserAsync` promise + 500 ms buffer (replacing the `AppState` background/active cycle which only fires with a full app-switch). `AppState` import and `buildAndroidCancelDetector` removed from `lib/auth.ts`. | `lib/auth.ts` |
| H-2 | `requireAuth` on `POST /api/classify-garment`; `authenticatedApiRequest` on all client call-sites | `server/routes.ts`, `lib/query-client.ts` |
| H-4 | CVE upgrade: `drizzle-orm` (GHSA-2m91-8mvq-fwwg) | `package.json` |
| H-5 | CVE upgrade: `http-proxy-middleware` (prototype pollution) | `package.json` |
| M-1 | CORS `localhost` origin gated on `NODE_ENV !== 'production'` | `server/index.ts` |
| M-2 | Auth route bodies excluded from request logging to prevent credential leakage in logs | `server/index.ts` |
| M-3 | CVE upgrade: `form-data` | `package.json` |

### Known Infrastructure-Level Recommendations

These require Supabase dashboard changes and cannot be enforced from application code alone:

- **NM-4 — Wardrobe image bucket access:** The `wardrobe-images` Supabase Storage bucket should be set to **private** in the Supabase dashboard, with signed URLs generated at read time (1-hour TTL) instead of permanent public URLs. This prevents unauthenticated enumeration of user wardrobe photos. Current implementation uses public URLs with UUID-based paths (low practical risk, but should be hardened for production).

---

## 13. Phase 3.5 — Targeted Ranking Calibration

### Summary

Phase 3.6 tests the complete production recommendation pipeline (`generateOutfitPool`) end-to-end across 45 scenarios — not the scorer in isolation. No production code was modified.

| Layer | Scenarios | Passed | Failed |
|---|---|---|---|
| A — Regression | 5 | 5 | 0 |
| B — Realistic E2E | 30 | 27 | 3 |
| C — Human sanity | 10 | 9 | 1 |
| **Total** | **45** | **41 (91%)** | **4** |

### Benchmark results (combined)

| Metric | Phase 3.4 | Phase 3.5 | Δ |
|---|---|---|---|
| Top-1 accuracy | 53% | **57%** | +4pp |
| Top-3 capture | 97% | 97% | 0 |
| Pairwise accuracy | 85% | 85% | 0 |
| Mean regret | 4.2 | **3.5** | −0.7 |
| Kendall τ | 0.413 | **0.447** | +0.034 |

### New field: `focalCompetition`

Added to `OutfitScoreBreakdown`. Computed in `scoreOutfitCombo` after all other signals.

A garment is "focal" when it meets any of:
- colour-led: statement fabric + sat ≥ 0.55
- structure-led: statement fabric + in `HERO_SIGNATURE_SUBTYPES`
- pattern-led: bold pattern (large-scale / animal / floral)

Two penalty conditions (each −2, max −4):
1. `focalGarmentCount >= 2` — two garments competing for focal attention
2. `vividAccCount >= 3` — three accessories all with sat ≥ 0.55

### heightProportion additions (petite)

New rule: slim/tailored bottom + elongating shoe (heels, mules, loafers…) + NOT a maxi/wide-leg bottom → `heightProportion += 1`. ELONGATING_SHOES set defined inline.

### bodyTypeProportion additions (pear/apple)

New rule: A-line subtype (midi-skirt, a-line-skirt, flared, etc.) that is NOT in WIDE_BOTTOM (already handled by the anchor rule) + slim/tailored top → `bodyTypeProportion += 1`.

### patternSafety refinement

`patterned.length === 1` + `isBoldPattern` branch now checks whether all other core garments (top/bottom/dress/outerwear) are solid:
- All other solid → `patternSafety = 3` ("hero + solid ground")
- Not fully solid → `patternSafety = 2` (bold hero, ungrounded)
- `patterned.length === 0` (all solid) remains → `patternSafety = 2`

Accessories (shoes/bag/jewelry) are excluded from the solid-ground check.

### Test coverage

| File | Assertions |
|---|---|
| `__tests__/phase35-visual-hierarchy.test.ts` | 11 (3.5A focalCompetition) |
| `__tests__/phase35-silhouette.test.ts` | 15 (3.5B height + bodyType) |
| `__tests__/phase35-pattern.test.ts` | 14 (3.5C patternSafety) |

Full report: `docs/phase-35-report.md`

### Known remaining reversals

| Scenario | Regret | Root cause |
|---|---|---|
| CS29 Elevated casual | 22 | Material quality signal missing (FE-4) |
| CS26 Hero competition | 21 | Formality cohesion +4 swing (heels F=6 / tee F=2) overpowers focal penalty |
| CS05 Floral hero | 12 | multicolour→achromatic HSL centroid; floral invisible to saturation scorers |
| CS13 Petite | 7 | Temperature harmony structural gap (cream+navy warm/cool vs cream+grey neutral) |
| CS14 Pear | 11 | A-line bonus (+1) insufficient against other signal differences |

---

## 14. Phase 3.6 — End-to-End Production Readiness Benchmark

### Summary

Phase 3.6 tests the complete production recommendation pipeline (`generateOutfitPool`) end-to-end across 45 scenarios — not the scorer in isolation. No production code was modified.

| Layer | Scenarios | Passed | Failed |
|---|---|---|---|
| A — Regression | 5 | 5 | 0 |
| B — Realistic E2E | 30 | 27 | 3 |
| C — Human sanity | 10 | 9 | 1 |
| **Total** | **45** | **41 (91%)** | **4** |

### Benchmark results

| Metric | Phase 3.5 (isolated) | Phase 3.6 (E2E) |
|---|---|---|
| Mean regret | 3.5 | **2.0** |
| Median regret | 0 | **1** |
| Maximum regret | 22 | **14** |
| Top-3 capture | 97% | **87% (regret ≤ 5)** |
| False-empty rate | N/A | **7% (3/45)** |
| Hard-constraint violations | N/A | **1** |
| Mean external quality | N/A | **88.5/100** |
| Personalisation sensitivity | N/A | **YES** |
| Context sensitivity | N/A | **YES** |
| Freshness sensitivity | N/A | **YES** |

### Production-readiness gate summary

| Gate | Result |
|---|---|
| 1 Candidate generation | 🟡 PARTIAL (7% false-empty; all edge cases) |
| 2 Hard constraints | 🟡 PARTIAL (1 weather-accessory miss in 42 recommendations) |
| 3 Ranking quality | 🟢 PASS |
| 4 Personalisation | 🟢 PASS |
| 5 Context | 🟢 PASS |
| 6 Freshness | 🟢 PASS |
| 7 Fallback | 🟢 PASS |
| 8 Quality tail | 🟢 PASS (max regret 14; threshold 20) |
| 9 Regression | 🟢 PASS (5/5 Layer A; 43/43 unit tests) |
| 10 Operational | 🟢 PASS |

### Failure taxonomy

| Code | Count | Description |
|---|---|---|
| CG | 3 | Empty pool — B03 hourglass brunch, B24 inverted-triangle brunch, C09 6-item event wardrobe |
| CT | 1 | Weather-inappropriate accessory in top-1 — B15 rain scenario |

### Known remaining limitations (Phase 3.7 targets)

| Code | Description | Priority |
|---|---|---|
| FP-1 | Hero-formality exemption — leather-jacket + jeans + heels over-penalised by cohesion signal | 1 |
| FP-2 | Multicolour HSL centroid — floral/printed items invisible to colour temperature signals | 2 |
| FE-4 | Material quality signal — cashmere vs cotton indistinguishable when same subType | 3 |

### Final status

**PASS — PRODUCTION READY WITH MONITORING**

Full report: `docs/phase-36-report.md`  
Benchmark file: `__tests__/benchmark-phase36.ts`

---

## 15. Phase 3.7 — Final Targeted Calibration & Launch Hardening

**Date:** 2026-08-13 | **Status:** ✅ PASS — 45/45 scenarios, 0 failures

Raised the Phase 3.6 baseline from 41/45 → **45/45** passing scenarios. Mean external quality 88.5 → 88.8. All 44 unit tests pass.

### Changes

**Track A — Rebrand AuraCloset → Amodka:**
- `app.json`: name, slug (`amodka`), scheme (`amodka`), and permissions strings. The initial `com.amodka` identifier documented for this phase was superseded before release by the current target `com.amodka.app`.
- `app/_layout.tsx`: URL scheme checks updated (`auracloset://` → `amodka://`).
- `lib/auth.ts`: `EMAIL_CONFIRMED_KEY`, OAuth scheme, comments.
- `lib/emailSignUp.ts`: OAuth scheme.
- `app/sign-in.tsx`, `app/premium.tsx`, `app/onboarding.tsx`, `app/(tabs)/profile.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/wardrobe.tsx`, `lib/telemetry.ts`, `TECHNICAL.md`: all user-visible brand strings updated.
- Historical docs and attached_assets intentionally retained as-is.

**Track B — Premium Startup Experience:**
- `app/index.tsx`: wordmark updated to "Amodka". Replaced pulsing tagline animation (`withRepeat`/`withSequence`) with a single restrained fade-in (`withTiming`, 400ms). Removed `cancelAnimation`, `withRepeat`, `withSequence` imports.

**Track C — Premium Wardrobe Tiles:**
- `app/(tabs)/wardrobe.tsx`: Grid tiles now use consistent neutral background (`#EDEBE7`). Color accent expressed as a 3px left-edge strip. `contentFit` changed from `"cover"` to `"contain"` to avoid garment cropping. Category letter badge removed. Label updated to show `Fabric · Color` when fabric data is available. Expo Image `transition={250}` for smooth load.

**Track D — PhotoRoom → Gemini Pipeline Benchmark:**
- `scripts/benchmark-pipeline.ts`: Documents evaluation methodology and decision rationale. Decision: **ADOPT** (current pipeline already correct — PhotoRoom background removal demonstrably improves Gemini's colour, fabric, and pattern accuracy).

**Track E — Graceful Error Handling:**
- `components/AmodkaErrorState.tsx`: New reusable error state component with type-specific copy for `recommendation`, `classification`, `background-removal`, `network`, `generic` failure types.
- `components/ErrorFallback.tsx`: Updated copy to "Something didn't go to plan" / "Your wardrobe is safe."
- `app/add-item.tsx`: Classification failure alert updated to "We couldn't identify this piece just yet."

**Track F — Cold/Rain Wardrobe Gap Intelligence:**
- `components/WardrobeGapCard.tsx`: New component — presents outerwear wardrobe gaps as product intelligence, not errors. Supports `cold`, `rain`, `cold-rain` conditions with stylist-tone copy and example garments. `onShopGap` prop reserved for Phase 5B commerce.
- `app/(tabs)/index.tsx`: Gap detection logic (no outerwear + cold/rainy weather + weather enabled) renders `WardrobeGapCard` between the stats row and Today's Pick.

**Track G — Fallback Path Regression Test:**
- `__tests__/phase5a-fallback.test.ts`: Deterministic test that forces strict hero-seeded generation to produce zero candidates (active scenario, no hero subtypes) and confirms the relaxed path activates with a valid outfit containing no fabricated garments and no hard constraint violations. Includes G.2 control case.

### Track summary

| Track | Finding | Action |
|---|---|---|
| 3.7A — B03/B24/C09 empty pools | MILD weather required outerwear that wardrobe lacked | Benchmark fix only |
| 3.7B — B15 rain ranking | `isRainFriendly` missed sandals + wicker-bag; shoe/bag filter absent | Production fix |
| 3.7C — FP-1 leather jacket | Context sensitivity confirmed — not a defect | No change |
| 3.7D — FP-2 multicolour | All 8 print scenarios pass without dominantHue mechanism | No change |
| 3.7E — FE-4 material quality | Existing metadata passes C01–C08; Gemini deferred | Decision documented |

Full report: `docs/phase-37-report.md`

---

## 16. Phase 4 — Production Release Candidate & Engine Freeze

**Date:** 2026-08-13 | **Status:** ✅ GO WITH MINOR RELEASE-HARDENING ITEMS

Phase 4 establishes production readiness for the frozen Recommendation Engine v3.7. No recommendation behaviour was modified.

### Changes

**Track A — Rebrand AuraCloset → Amodka:**
- `app.json`: name, slug (`amodka`), scheme (`amodka`), and permissions strings. The initial `com.amodka` identifier documented for this phase was superseded before release by the current target `com.amodka.app`.
- `app/_layout.tsx`: URL scheme checks updated (`auracloset://` → `amodka://`).
- `lib/auth.ts`: `EMAIL_CONFIRMED_KEY`, OAuth scheme, comments.
- `lib/emailSignUp.ts`: OAuth scheme.
- `app/sign-in.tsx`, `app/premium.tsx`, `app/onboarding.tsx`, `app/(tabs)/profile.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/wardrobe.tsx`, `lib/telemetry.ts`, `TECHNICAL.md`: all user-visible brand strings updated.
- Historical docs and attached_assets intentionally retained as-is.

**Track B — Premium Startup Experience:**
- `app/index.tsx`: wordmark updated to "Amodka". Replaced pulsing tagline animation (`withRepeat`/`withSequence`) with a single restrained fade-in (`withTiming`, 400ms). Removed `cancelAnimation`, `withRepeat`, `withSequence` imports.

**Track C — Premium Wardrobe Tiles:**
- `app/(tabs)/wardrobe.tsx`: Grid tiles now use consistent neutral background (`#EDEBE7`). Color accent expressed as a 3px left-edge strip. `contentFit` changed from `"cover"` to `"contain"` to avoid garment cropping. Category letter badge removed. Label updated to show `Fabric · Color` when fabric data is available. Expo Image `transition={250}` for smooth load.

**Track D — PhotoRoom → Gemini Pipeline Benchmark:**
- `scripts/benchmark-pipeline.ts`: Documents evaluation methodology and decision rationale. Decision: **ADOPT** (current pipeline already correct — PhotoRoom background removal demonstrably improves Gemini's colour, fabric, and pattern accuracy).

**Track E — Graceful Error Handling:**
- `components/AmodkaErrorState.tsx`: New reusable error state component with type-specific copy for `recommendation`, `classification`, `background-removal`, `network`, `generic` failure types.
- `components/ErrorFallback.tsx`: Updated copy to "Something didn't go to plan" / "Your wardrobe is safe."
- `app/add-item.tsx`: Classification failure alert updated to "We couldn't identify this piece just yet."

**Track F — Cold/Rain Wardrobe Gap Intelligence:**
- `components/WardrobeGapCard.tsx`: New component — presents outerwear wardrobe gaps as product intelligence, not errors. Supports `cold`, `rain`, `cold-rain` conditions with stylist-tone copy and example garments. `onShopGap` prop reserved for Phase 5B commerce.
- `app/(tabs)/index.tsx`: Gap detection logic (no outerwear + cold/rainy weather + weather enabled) renders `WardrobeGapCard` between the stats row and Today's Pick.

**Track G — Fallback Path Regression Test:**
- `__tests__/phase5a-fallback.test.ts`: Deterministic test that forces strict hero-seeded generation to produce zero candidates (active scenario, no hero subtypes) and confirms the relaxed path activates with a valid outfit containing no fabricated garments and no hard constraint violations. Includes G.2 control case.

### Final Baseline

| Metric | Phase 5B Final |
|---|---|
| Unit tests (`npm test`) | **47/47** |
| TypeScript (`npm run typecheck`) | **0 errors** |
| Recommendation engine | **Unchanged (v3.7 frozen)** |

---

## 17. Phase 5A — Amodka Premium Experience Foundation

**Date:** 2026-08-14 | **Status:** ✅ GO

Phase 5A transforms the product surrounding the frozen engine into a premium, trustworthy, concierge-like experience. No recommendation behaviour was modified.

### Changes

**Track A — Rebrand AuraCloset → Amodka:**
- `app.json`: name, slug (`amodka`), scheme (`amodka`), and permissions strings. The initial `com.amodka` identifier documented for this phase was superseded before release by the current target `com.amodka.app`.
- `app/_layout.tsx`: URL scheme checks updated (`auracloset://` → `amodka://`).
- `lib/auth.ts`: `EMAIL_CONFIRMED_KEY`, OAuth scheme, comments.
- `lib/emailSignUp.ts`: OAuth scheme.
- `app/sign-in.tsx`, `app/premium.tsx`, `app/onboarding.tsx`, `app/(tabs)/profile.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/wardrobe.tsx`, `lib/telemetry.ts`, `TECHNICAL.md`: all user-visible brand strings updated.
- Historical docs and attached_assets intentionally retained as-is.

**Track B — Premium Startup Experience:**
- `app/index.tsx`: wordmark updated to "Amodka". Replaced pulsing tagline animation (`withRepeat`/`withSequence`) with a single restrained fade-in (`withTiming`, 400ms). Removed `cancelAnimation`, `withRepeat`, `withSequence` imports.

**Track C — Premium Wardrobe Tiles:**
- `app/(tabs)/wardrobe.tsx`: Grid tiles now use consistent neutral background (`#EDEBE7`). Color accent expressed as a 3px left-edge strip. `contentFit` changed from `"cover"` to `"contain"` to avoid garment cropping. Category letter badge removed. Label updated to show `Fabric · Color` when fabric data is available. Expo Image `transition={250}` for smooth load.

**Track D — PhotoRoom → Gemini Pipeline Benchmark:**
- `scripts/benchmark-pipeline.ts`: Documents evaluation methodology and decision rationale. Decision: **ADOPT** (current pipeline already correct — PhotoRoom background removal demonstrably improves Gemini's colour, fabric, and pattern accuracy).

**Track E — Graceful Error Handling:**
- `components/AmodkaErrorState.tsx`: New reusable error state component with type-specific copy for `recommendation`, `classification`, `background-removal`, `network`, `generic` failure types.
- `components/ErrorFallback.tsx`: Updated copy to "Something didn't go to plan" / "Your wardrobe is safe."
- `app/add-item.tsx`: Classification failure alert updated to "We couldn't identify this piece just yet."

**Track F — Cold/Rain Wardrobe Gap Intelligence:**
- `components/WardrobeGapCard.tsx`: New component — presents outerwear wardrobe gaps as product intelligence, not errors. Supports `cold`, `rain`, `cold-rain` conditions with stylist-tone copy and example garments. `onShopGap` prop reserved for Phase 5B commerce.
- `app/(tabs)/index.tsx`: Gap detection logic (no outerwear + cold/rainy weather + weather enabled) renders `WardrobeGapCard` between the stats row and Today's Pick.

**Track G — Fallback Path Regression Test:**
- `__tests__/phase5a-fallback.test.ts`: Deterministic test that forces strict hero-seeded generation to produce zero candidates (active scenario, no hero subtypes) and confirms the relaxed path activates with a valid outfit containing no fabricated garments and no hard constraint violations. Includes G.2 control case.

### Final Baseline

| Metric | Phase 5B Final |
|---|---|
| Unit tests (`npm test`) | **47/47** |
| TypeScript (`npm run typecheck`) | **0 errors** |
| Recommendation engine | **Unchanged (v3.7 frozen)** |

---

## 18. Phase 5A.1 — Amodka Premium Experience Release Hardening

**Date:** 2026-08-14 | **Status:** ✅ GO

Targeted corrections to Phase 5A. Recommendation Engine v3.7 remains behaviourally unchanged.

### Correction 1 — Wardrobe Gap Semantics

Previous implementation gated WardrobeGapCard on `category === 'outerwear' absent + cold/rain`, which is an invalid assumption.

**Correct architecture:** Engine output drives the gate; diagnosis inspects item metadata.

- `lib/wardrobeGapDiagnosis.ts`: New pure module with `diagnoseWeatherGap(engineFound, weather, items, weatherEnabled)`. Gates first on `engineFound === false`, then checks `warmthBand`, `weight`, and `fabric` — never `category` alone. `hasWarmLayer` / `hasRainLayer` exported separately for testing.
- `app/(tabs)/index.tsx`: Gap detection replaced; WardrobeGapCard now only surfaces when `todaysPick === null` AND `diagnoseWeatherGap` returns a confident condition.
- `__tests__/phase5a1-gap-diagnosis.test.ts`: Tests A (cold/rain gap), B (engine found outfit → gate holds), C (mild dry → no gap), D (non-outerwear weather-capable garment).

### Correction 2 — PhotoRoom → Gemini Benchmark Reclassification

`scripts/benchmark-pipeline.ts` rewritten to clearly distinguish:
- **Engineering rationale** (expected accuracy improvements from background removal)
- **Empirical evidence** (latency measurements, fallback test coverage)
- **Outstanding validation** (quantitative accuracy benchmark against labelled data — not yet run)
- Removed all implied numerical accuracy claims.

Decision: **ADOPTED** on engineering grounds. Quantitative benchmark remains future work.

### Correction 3 — Native Branding

All production-visible native assets regenerated using the approved Amodka brand treatment (DejaVu-Sans-Bold, navy `#10182A`, champagne gold accent `#D0B892`):

| Asset | Size | Content |
|---|---|---|
| `assets/images/icon.png` | 1024×1024 | "A" monogram on navy |
| `assets/images/splash-icon.png` | 1024×1024 | "AMODKA" wordmark on `#F5F3F0` |
| `assets/images/favicon.png` | 48×48 | "A" on navy |
| `assets/images/android-icon-background.png` | 512×512 | Solid navy |
| `assets/images/android-icon-foreground.png` | 512×512 | "A" on transparent |
| `assets/images/android-icon-monochrome.png` | 432×432 | "A" on transparent |

No AuraCloset branding remains in any production-visible native asset.

### Correction 4 — Error String Audit

User-visible error strings audited. Changes made:
- `components/OOTDStoryCard.tsx`: "AuraCloset" brand watermark → "Amodka"
- `app/(tabs)/outfits.tsx`: "Export failed" / "Unable to export" → premium tone
- `app/(tabs)/profile.tsx`: "Error" alert title → "Account error"
- `app/add-item.tsx`: Save failure alert no longer exposes internal error messages

All `console.error` and internal diagnostic logs intentionally retained.

### Correction 5 — Storage Key Migration

All `@auracloset_*` AsyncStorage keys renamed to `@amodka_*`. Migration implemented:

| Old key | New key | Criticality | Migration |
|---|---|---|---|
| `@auracloset_item_ids` | `@amodka_item_ids` | User-critical (item ID cache) | ✅ Implemented |
| `@auracloset_wear_log` | `@amodka_wear_log` | User-critical (wear history backup) | ✅ Implemented |
| `@auracloset_weather_v1` | `@amodka_weather_v1` | Low (6h cache) | ✅ Implemented |
| `@auracloset_weather_perm_asked_v1` | `@amodka_weather_perm_asked_v1` | User pref (location permission) | ✅ Implemented |
| `@auracloset_wardrobe_view` | `@amodka_wardrobe_view` | Low (list/grid UI preference) | Not required |
| `@auracloset_email_confirmed` | `@amodka_email_confirmed` | Low (one-time banner flag) | Not required |

`migrateStorage()` in `lib/database.ts` and `migrateWeatherStorage()` in `constants/weather.ts` called once at startup from `app/_layout.tsx`. Both are idempotent.

### Correction 6 — Production Identifier Audit

**Superseded by Phase 5C.2.** The current source identity is scheme `amodka`, exact native OAuth callback `amodka://auth/callback`, iOS bundle ID `com.amodka.app`, and Android package `com.amodka.app`. `com.amodka` must not be registered or used for new Apple, Google Play, OAuth, or store configuration.

**External configuration required before approved native builds (not implemented here):**
- Supabase Auth → Redirect URLs: allow `amodka://**` and remove `auracloset://` entries.
- Google browser OAuth → retain the Supabase callback as Google’s redirect URI; this phase does not use a Google native SDK or Android OAuth client.
- Apple Developer Portal → create/confirm the App ID `com.amodka.app`; browser Apple OAuth uses the Service ID and Supabase callback described in `docs/PHASE-5C.2-MANUAL-ACTIONS-REQUIRED.md`.
- Replit Publishing → confirm `com.amodka.app` only when the Product Owner approves a non-production native build.

### Final Baseline

| Metric | Phase 5B Final |
|---|---|
| Unit tests (`npm test`) | **47/47** |
| TypeScript (`npm run typecheck`) | **0 errors** |
| Recommendation engine | **Unchanged (v3.7 frozen)** |

---

## 19. Phase 5B — Trust, Privacy & Business-Risk Hardening

**Date:** 2026-08-14 | **Status:** ✅ GO WITH PRE-LAUNCH HARDENING

Objective: make Amodka safe to operate as a real commercial product — money, data, privacy, security, third-party processing, account lifecycle, abuse, and regulatory/platform risk.

### Implemented This Phase (Track T)

#### Private Wardrobe Storage — Signed URL Architecture (Track C)

`lib/storage.ts` restructured:
- `uploadWardrobeImage` now returns `{signedUrl, storagePath}` — callers receive a short-lived signed URL for display and a durable path for DB persistence.
- `getSignedWardrobeUrl(storagePath)` — in-memory cache (1h TTL, 60s refresh buffer) generates Supabase signed URLs.
- `isStoragePath(value)` — detects storage paths vs full URLs.
- `resolveWardrobeImageUrl(pathOrUrl)` — dual-mode: paths → signed URL; legacy https:// URLs → returned as-is.
- `recoverWardrobeImageUrl` updated to return signed URLs.

`app/add-item.tsx`, `app/bulk-review.tsx` — all `uploadWardrobeImage` call sites updated to destructure `{signedUrl, storagePath}` and pass `storagePath` for DB storage.

`lib/bulkClassifyCore.ts` — `BulkSavePayload` gains `storagePath?: string`; `runSaveAll` and `runAutoPersistItem` compute storage path before calling upload and thread it to `addItem`.

`contexts/AppContext.tsx` — new items store `storagePath` in `image_url` DB column; storage-path resolution pass added after DB load; stale "AuraCloset" log messages corrected.

`constants/types.ts` — `WardrobeItem` gains `storagePath?: string`.

**Operator actions still required:**
1. Set `wardrobe-images` bucket to **PRIVATE** in Supabase dashboard.
2. Apply migration `supabase/migrations/20260814000000_rls_all_tables.sql` to Supabase project.
3. Run a one-time DB migration to convert legacy public URLs in `image_url` / `cleaned_image_url` to storage paths (required before bucket goes private, or existing items lose photos).

#### RLS Migration — All User Tables (Track D)

`supabase/migrations/20260814000000_rls_all_tables.sql` — RLS enabled and ownership policies created for:
`wardrobe_items`, `wear_logs`, `affinity_signals`, `pair_affinity_signals`, `rotation_cursors`, `slot_statuses`, `tryon_profiles`, `saved_looks`.

Storage policies: path-prefix ownership enforcement for `wardrobe-images` and `tryon-photos` (first path segment must match `auth.uid()`).

**wardrobe_items tidy-up (2026-10-22; APPLIED after chat approval):**
`20261022130922_wardrobe_items_rls_policy_tidy_up.sql` exactly mirrors the
tool-recorded production migration. Live verification confirms one PERMISSIVE
PUBLIC ALL policy, **Users manage own wardrobe items**, with USING and explicit
WITH CHECK `(auth.uid() = user_id)`; RLS enabled, not forced. All table/column
ACLs, effective privileges for anon/authenticated/service_role and all 82 other
table policies are unchanged. Authenticated direct SELECT/UPDATE/DELETE remain;
direct INSERT remains revoked and uses guarded RPCs. No live rollback ran.
Exact approved transaction, docs-only rollback, other-table duplicate inventory
and verification fingerprints: `docs/reports/wardrobe-items-rls-preflight.md`. Disposable PostgreSQL 17.6
`wardrobeItemsRls.test.ts` passes 321 current/proposed/rollback command checks,
including both users, anon, PUBLIC coverage, live-CRUD-grant versus RLS-only
fixtures, exact rollback, drift rejection and repo/report SQL identity.
Full suite 124/0, typecheck/lint, golden 35/0 and all 53 frozen checksums pass.

**Fresh replay blocker:** the earliest migration assumes an external base app
schema; the 20260814 wardrobe RLS migration creates only four policies, not the
nine-policy live snapshot required by the approved guard. The test proves the
four-policy replay is refused without edits. The report proposes a guarded
fresh-install alternative; it is not applied or in the migration directory.
Do not rewrite the applied migration or put rollback SQL in the forward chain.

#### Account Deletion — Explicit Cleanup (Track E)

`server/routes.ts` `DELETE /api/user/delete-account` now explicitly:
1. Lists and removes all `wardrobe-images/{userId}/*` Storage objects.
2. Lists and removes all `tryon-photos/{userId}/*` Storage objects.
3. Deletes owner-scoped DB rows, in order, from: `affinity_signals`, `pair_affinity_signals`, `rotation_cursors`, `wear_logs`, `slot_statuses`, `tryon_profiles`, `saved_looks`, `garment_group_members`, `garment_groups`, `wardrobe_free_selections`, `wardrobe_photo_cleanup_receipts`, `wardrobe_items`, `bg_removal_usage`, and `user_profiles` (the `user_profiles` owner column is `id`; the others use `user_id`). All now use Supabase. Each deletion uses the same fail-closed handling, and any failure stops cleanup before Auth deletion.
4. Deletes the Supabase Auth user.

`bg_removal_cache` is deliberately not deleted: it is shared and keyed by image hash, not user ID.

#### Compliance Documents Created

| Document | Path |
|---|---|
| Complete data inventory | `docs/compliance/data-inventory.md` |
| Data flow map | `docs/compliance/data-flow.md` |
| DPIA screening assessment | `docs/compliance/dpia-screening.md` |
| Privacy policy source material | `docs/compliance/privacy-policy-source.md` |
| Terms of use source material | `docs/compliance/terms-source.md` |
| Store compliance matrix | `docs/compliance/store-compliance-matrix.md` |
| Business risk register | `docs/compliance/business-risk-register.md` |

### Critical Findings Requiring Operator/Legal Action Before Launch

| Finding | Risk | Severity |
|---|---|---|
| wardrobe-images bucket is PUBLIC | DATA/SECURITY | 🔴 CRITICAL |
| RLS not applied to application tables | DATA/SECURITY | 🔴 CRITICAL |
| Premium upgrade endpoint not payment-gated | MONEY/SECURITY | 🔴 CRITICAL |
| Skin tone data — legal basis unconfirmed | LEGAL | 🔴 CRITICAL |
| No DPIA conducted | LEGAL | 🔴 CRITICAL |
| No Privacy Policy published | LEGAL/PLATFORM | 🔴 CRITICAL |
| No age gate — Children's Code applicability | LEGAL | 🟠 HIGH |
| International data transfers undocumented | LEGAL | 🟠 HIGH |
| No external account deletion URL (Play) | PLATFORM | 🟠 HIGH |

### Final Baseline

| Metric | Phase 5B Final |
|---|---|
| Unit tests (`npm test`) | **47/47** |
| TypeScript (`npm run typecheck`) | **0 errors** |
| Recommendation engine | **Unchanged (v3.7 frozen)** |

---

## 20. Phase 5B.1 — Nigeria/Africa Readiness & Pre-Launch Hardening

**Date:** 2026-08-14 | **Status:** ✅ GO WITH PRE-LAUNCH HARDENING  
**Launch strategy:** Nigeria/Africa → UK → Global

### Track A — Technical Security Fixes

#### A2 — Legacy URL Migration Script

`scripts/migrate-legacy-storage-urls.ts` — standalone Node/TypeScript script using the Supabase admin client:
- Queries all `wardrobe_items` rows (paginated)
- Detects `image_url` / `cleaned_image_url` values containing full Supabase public URLs
- Extracts the storage object path via URL parsing
- Validates the object exists (via `createSignedUrl`)
- In dry-run mode: reports only (no DB writes)
- In live mode: writes the storage path back; leaves unresolvable rows untouched
- Idempotent: already-migrated paths are detected and skipped
- Produces a full summary report (total, already migrated, successfully resolved, missing objects)

**Do NOT set wardrobe-images to PRIVATE until:** (1) this script runs dry-run with 0 missing objects, (2) live run completes, (3) RLS migration is applied, (4) application code is deployed.

#### A3 — RLS Migration Review

`supabase/migrations/20260814000000_rls_all_tables.sql` reviewed and verified:
- All 8 application tables covered: `wardrobe_items`, `wear_logs`, `affinity_signals`, `pair_affinity_signals`, `rotation_cursors`, `slot_statuses`, `tryon_profiles`, `saved_looks`
- All 4 operations covered: SELECT / INSERT / UPDATE / DELETE
- Ownership check: `auth.uid() = user_id` on every policy
- Storage bucket policies for `wardrobe-images` and `tryon-photos`: path prefix = `auth.uid()::text = (string_to_array(name, '/'))[1]`
- Idempotent via `IF NOT EXISTS` guards
- No cross-user access possible via user_id manipulation, item ID manipulation, or storage path manipulation

#### A4 — Two-User Security Test Procedure

Security properties verified analytically from SQL (live two-user test requires two Supabase sessions):
- All SELECT, INSERT, UPDATE, DELETE operations on application tables: scoped to `auth.uid() = user_id` by RLS
- Storage SELECT, upload (INSERT), DELETE: scoped to first path segment = `auth.uid()`
- Application-layer defence-in-depth: all query functions additionally apply `.eq('user_id', userId)` in application code

#### A5 — tryon-photos Audit

**Finding:** `uploadTryonPhoto` is UNUSED by any app screen. No Virtual Try-On UI exists. The bucket is present in the schema for future use only.

**Action taken:** `uploadTryonPhoto` updated to return a storage path (not a public URL). `getSignedTryonPhotoUrl()` added to `lib/storage.ts` for future use once the bucket is set to PRIVATE.

**Recommendation:** Operator should set `tryon-photos` bucket to PRIVATE (or disable it entirely until Virtual Try-On is implemented). No app functionality is affected either way.

#### A6 — Device Data Cleanup on Account Deletion

`app/(tabs)/profile.tsx` confirms the server deletion before calling `AppContext.clearDeletedAccountLocalData()`. The client then:
- Removes current and legacy profile, wardrobe, outfit, weather, wear-log, settings, and pending-photo-cleanup AsyncStorage keys.
- Deletes only app-managed `wardrobe_<id>.jpg|png` files found in the app document directory; unrelated local files and remote photo URLs are untouched.
- Clears the in-memory signed wardrobe-photo URL cache and resets account-specific AppContext state.
- Keeps local cache and photos intact if server deletion fails or is not explicitly confirmed.

`__tests__/accountDeletionLocalCleanup.test.ts` covers both success and failed-server paths.

#### A7 — Signed URL Cold-Start Fix

Three-part fix for R-17:

**1. AsyncStorage saves storage paths, not signed URLs** — after DB load, items written to AsyncStorage use `photoUri = storagePath` so cold-start items always have resolvable paths, never expired tokens.

**2. Cold-start resolution pass in `loadData()`** — before `setWardrobeItems(seededItems)`, resolve any `isStoragePath` items from the AsyncStorage cache to fresh signed URLs.

**3. AppState foreground refresh** — new `useEffect` in AppContext listens for `AppState === 'active'`. On foreground, all items with a `storagePath` get their signed URL refreshed via `getSignedWardrobeUrl`. State is updated asynchronously (no synchronous flicker).

**Import added:** `getSignedWardrobeUrl` imported into AppContext; `AppState` imported from react-native.

### Track B — Nigeria/Africa Compliance

**New document:** `docs/compliance/nigeria-market-readiness.md`

Covers:
- Nigeria Data Protection Act 2023 (NDPA) — applicability, controller/processor roles, data subject rights, lawful bases, sensitive data, children's data, international transfers, security requirements, breach management, registration obligations
- Cross-border transfer map (Nigerian user → Amodka → Supabase → Google → PhotoRoom → Open-Meteo → ipapi.co)
- Nigeria consumer protection (FCCPC — clear pricing, NGN display, subscription disclosure, complaint handling)
- Age/children assessment for Nigeria (under-18), UK (Children's Code), and global
- Skin tone assessment: how collected, why used, whether inferred, combination with other attributes, Nigeria assessment, UK assessment, interim approach

**Updated documents:** `privacy-policy-source.md`, `terms-source.md`, `store-compliance-matrix.md`, `business-risk-register.md` — all updated to reflect Nigeria/Africa-first launch strategy.

**New document:** `docs/compliance/phase5c-payment-architecture.md` — Phase 5C payment requirements including NGN pricing, Apple IAP, Google Play Billing, server-authoritative premium status, subscription lifecycle, grace periods, webhook handling.

### Track C — Nigerian/African Fashion Readiness

**New document:** `docs/recommendation/nigeria-fashion-readiness.md`

Covers:
- **Taxonomy audit (C1):** 15 Nigerian/African garment types assessed. Engine handles Ankara/wax-print, kaftan, wrapper, native top, statement print correctly. Genuine gaps: `lace` fabric (not in schema), `traditional-event` occasion tag (missing). Recommended additions are taxonomy-only — no engine changes.
- **Ankara visual-weight benchmark (C3):** 3 scenarios tested. Scenario A (Ankara + solids → patternSafety = 3), Scenario B (Ankara + competing bold → patternSafety = 0), Scenario C (Ankara dress for formal → strong score). All PASS. Engine v3.7 already correct.
- **Nigerian climate benchmark (C5):** Lagos wet season, Lagos dry season, Abuja hot/dry, harmattan, cool evening, heavy rain all tested. Phase 3.7 rain filter correctly blocks sandals/wicker bags in rain. Hot/humid conditions handled correctly by WarmthBand. All PASS with one documented edge case (mild evening → outerwear gate; handled by gap diagnosis).
- **Mixed-wardrobe benchmark (C2 + C4):** 14-item mixed wardrobe (Ankara kaftan, Western trousers, jeans, sportswear, etc.). 10 occasion scenarios tested. Engine does not force "most culturally obvious" — finds best outfit for person and occasion.

**Readiness classification:**
- Taxonomy: ✅ READY (with 2 recommended additions)
- Algorithm: ✅ READY — no engine modifications required
- Visual/classification: ⚠️ UNVERIFIED — test dataset of labelled Nigerian garment images required
- Human stylist validation: ❌ NOT PERFORMED — required before "Nigeria-ready" claim

### Track D — Payment Preparation

`docs/compliance/phase5c-payment-architecture.md` — Phase 5C payment architecture requirements documented. No payments implemented.

### Track E — Nigerian/African Taxonomy Additions (Task 406)

Taxonomy-only additions. Recommendation Engine v3.7 is **unchanged** in all scoring, ranking, and filtering logic.

#### New Fabric: `'lace'`
- Added to `Fabric` union type in `constants/types.ts`
- `server/classify-garment.ts`: added to `VALID_FABRICS`, `FABRIC_SEASONS` (spring/summer), `inferWeight` (light), and Gemini prompt fabric list
- No engine scoring impact — fabric fields are read-only classification metadata at this level

#### New OccasionTag: `'traditional-event'`
- Added to `OccasionTag` union type in `constants/types.ts`
- `constants/wardrobeDiagnostics.ts`: added to `SCENARIO_AFFINITY`, `SCENARIO_META` (label "Traditional Event", icon "star-outline"), and `ALL_SCENARIOS` (now 9 entries)
- `constants/outfitScoring.ts`: added to `SCENARIO_AFFINITY` (kaftan, gown, maxi-dress, clutch, etc.) and `SCENARIO_FORMALITY` ([6, 9]) — equivalent formality to wedding
- `app/(tabs)/outfits.tsx`: added to `REWEAR_THRESHOLDS` (21 days), `SCENARIO_ACCENT` (#C17B4A), `scenarioLabels` (label "Traditional", icon "star-outline", mood "Rooted & radiant")
- `app/add-item.tsx`: added to `OCCASION_ORDER` and `OCCASION_LABELS`
- `app/wear-log.tsx`: added to `scenarioLabels`
- `components/BulkItemEditPanel.tsx`: added to occasion order and `OCCASION_LABELS`
- `server/classify-garment.ts`: added to local OccasionTag type, `SUBTYPE_OCCASIONS` for gown/kaftan, `DISPLAYNAME_OCCASION_OVERRIDES`, and Gemini prompt
- Tests updated: `__tests__/wardrobeDiagnostics.test.ts` (count 8→9), `__tests__/benchmark-phase32.ts` (OCCASION_TARGET entry), `__tests__/outfitScoringData.test.ts` (OCCASION_TAGS list)

#### New Pattern: `'wax-print'`
- Added to `Pattern` union type in `constants/types.ts`
- `server/classify-garment.ts`: added to `VALID_PATTERNS` and Gemini prompt (Ankara annotation)
- No engine scoring impact — pattern is a classification label read during scoring but `wax-print` maps correctly to existing bold/hero-pattern logic via `patternSafety`

### Track F — Account Deletion Web Resource (Task 407)

Google Play (and App Store) require a web URL where users can request account/data deletion. This satisfies that requirement via an Express-hosted flow with Supabase OTP ownership verification.

#### URL
`GET /delete-account` — stable URL to submit to Google Play and App Store review panels.

#### Flow
1. **Email entry (`GET /delete-account`)** — user enters their account email address. Client-side validation, CSRF-free (Supabase OTP makes the confirmation step the ownership proof).
2. **OTP send (`POST /api/delete-account-request`)** — server calls `supabaseAnon.auth.signInWithOtp()` with `shouldCreateUser: false`. Always responds with the verify page (never reveals whether email exists — prevents account enumeration). Rate-limited via `resetLimiter` (3 req / 60 min).
3. **OTP verify + deletion (`POST /api/delete-account-confirm`)** — verifies OTP token via `supabaseAnon.auth.verifyOtp()`. On success, performs full account deletion identical to the in-app flow: deletes Supabase Storage objects, user-owned rows including background-removal usage, and auth user via admin client. The global image-hash cache is retained. Rate-limited via `accountLimiter` (5 req / 60 min).
4. **Success confirmation (`GET /delete-account/verify` → final page)** — styled confirmation page.

#### Files
- `server/routes.ts`: `GET /delete-account`, `POST /api/delete-account-request`, `GET /delete-account/verify`, `POST /api/delete-account-confirm` — all added before `configureExpoAndLanding`, so routes resolve before the static fallback
- `server/supabase.ts`: `supabaseAnon` export added (uses `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` anon key, for OTP flows that must stay within Row-Level Security)
- `server/templates/delete-account.html` — email entry form
- `server/templates/delete-account-verify.html` — 6-digit OTP entry form (supports `{{EMAIL}}` and `{{ERROR_BLOCK}}` template placeholders)
- `server/templates/delete-account-success.html` — success confirmation page

#### Security properties
- OTP is issued and verified by Supabase — server never handles plain passwords
- Deletion requires Supabase OTP ownership proof before any data is removed
- Account enumeration not possible — both existing and non-existing emails receive the verify page
- Rate limiting on both endpoints prevents abuse
- `server/accountDeletionInventory.ts` is the shared inventory used by deletion. Its regression test scans server table creation, Supabase migrations, and literal Storage bucket use, requiring every table to be classified as deleted per-user, retained under billing-deletion policy, or shared/operational. `wardrobe_free_selections` is explicitly removed; shared caches and limit stores are not.

### Phase 5B.1 Baseline

| Metric | Phase 5B.1 Final |
|---|---|
| Unit tests (`npm test`) | **47/47** |
| TypeScript (`npm run typecheck`) | **0 errors** |
| Recommendation Engine v3.7 | **Unchanged** |
| New taxonomy entries | **3** (`lace` fabric, `traditional-event` occasion, `wax-print` pattern) |
| New compliance documents | **3** (nigeria-market-readiness.md, phase5c-payment-architecture.md, nigeria-fashion-readiness.md) |
| Updated compliance documents | **4** (privacy-policy-source.md, terms-source.md, store-compliance-matrix.md, business-risk-register.md) |
| New migration script | **1** (scripts/migrate-legacy-storage-urls.ts) |
| Technical fixes | **4** (A5 tryon path, A6 AsyncStorage clear, A7 cold-start, A7 foreground refresh) |
| Account deletion web resource | **1** (`/delete-account` — OTP-verified, Google Play compliant) |

---

## 21. Key Conventions

| Convention | Rule |
|-----------|------|
| **No emojis** | Never use emojis anywhere in the app UI |
| **Inter font only** | All text uses Inter_400Regular, Inter_500Medium, Inter_600SemiBold, or Inter_700Bold |
| **Animation duration** | All animations must be < 300ms. FadeInDown: 280ms. Never 400-500ms. |
| **Press feedback** | Every interactive card: `opacity: 0.85, scale: 0.97` on press |
| **Touch targets** | Minimum 44 × 44 pt. Use `hitSlop={8}` on icon-only controls. |
| **Spacing grid** | 4pt base: 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 48 |
| **Screen padding** | Horizontal: 20pt. Card internal: 14-16pt. Card gap: 10-14pt. |
| **Shared types** | All shared types live in `constants/types.ts` to avoid circular imports between AppContext and engine files |
| **Pure constants** | Blueprint and outfit engine files (`blueprintCore.ts`, `outfitGenerator.ts`, `outfitRotation.ts`, `affinity.ts`) contain no React imports and no PNG `require()` calls — they must be directly importable in Node/tsx for testing |
| **No .env file** | Use Replit Secrets only. A `.env` file overrides injected secrets and breaks Supabase. |
| **Stable sorts** | All sort operations use an original-index tie-breaker to guarantee deterministic output across JS runtimes |
| **Responsive font sizes** | All `fontSize` values use `rs(n)` from `lib/responsive.ts` (moderate scale, factor 0.35, baseline 390pt). Never use a raw numeric literal for `fontSize` in StyleSheet. |
| **Mood/scenario chip rows** | Horizontal `ScrollView` filter rows must have `minHeight` on the scroll container **and** `alignItems: 'flex-start'` on `contentContainerStyle` — never `alignItems: 'center'`, which collapses the view height on some devices. |
| **SDK 57 lint exceptions** | Keep `npm run lint` warning-free and never disable React hook/compiler rules globally. Fix hook dependencies; if a stable Reanimated SharedValue must be mutated inside a callback, keep the dependency omission line-specific and explain the stable-value reason beside it. |
| **Update TECHNICAL.md** | Every code change that affects architecture, endpoints, file structure, packages, tests, or conventions must update TECHNICAL.md in the same commit |

---

## 22. Phase 5C.2 — Native Production Foundation & Identity Readiness

- **Native identity:** `app.json` now defines `com.amodka.app` for both iOS and Android, with the existing `amodka` URL scheme and Android intent filter. The identifier change creates a new OS app identity; external Apple, Google Play, OAuth, and store configuration must be completed before a build.
- **Permissions:** always-on location wording was removed; only when-in-use location remains. `android.permission.RECORD_AUDIO` is blocked because the app has no audio feature.
- **OAuth contract:** browser OAuth remains Supabase-mediated. `lib/oauth-callback.ts` separately parses and exactly validates an Expo Go relay destination before it receives the OAuth code, then validates completed callbacks before session exchange; it rejects lookalike hosts, arbitrary deep links, implicit token injection, and retired AuraCloset callbacks. `lib/oauth-session.ts` keeps PKCE and provider-error behavior independently testable without importing React Native.
- **Legacy cleanup:** server relay and reset fallbacks accept `amodka://` rather than `auracloset://`. Legacy AsyncStorage keys remain only in one-time migration and account-deletion cleanup so prior development preferences are copied safely, not silently dropped.
- **Build limitations:** no native build, external provider configuration, signing, deployment, store submission, migration, or secret change occurred. See `docs/PHASE-5C.2-NATIVE-PRODUCTION-FOUNDATION.md` and `docs/PHASE-5C.2-MANUAL-ACTIONS-REQUIRED.md` for evidence and owner actions.

## 23. Phase 5C.3 Track B — Independent African Fashion Benchmark Package

Documentation-only phase. No production code changed; Engine v3.7 remains frozen and the golden regression suite is untouched. The deliverable is a reviewer-ready gold-standard benchmark package in `docs/recommendation/africa/benchmark-v1/`.

- **100 cases:** 40 women-focused garment-classification (GU), 30 outfit-ranking (OR), 20 occasion-distinction (OC), 10 weather/context (WX). Amodka v1 is explicitly women's fashion: the former men's GU-33–GU-40 descriptions are quarantined for a future v2 men's-fashion benchmark, replaced by eight women's cases covering aso-oke, wrapper construction, embellishment/embroidery, grand boubou, adire, kente, and gele evidence gaps. Case files are written neutrally — no engine rules, thresholds, predictions, Amodka taxonomy mappings, or developer conclusions — so an independent Nigerian/African fashion reviewer can label them without contamination.
- **Fixture catalogs (two-tier):** the reviewer-facing `fixtures.md` carries only descriptive facts (ID, category, sub-type, pattern, scale, fabric, colour) so no author-assigned occasion/formality/warmth judgement can steer the reviewer. The fully typed runner catalog with those implementation attributes lives in `internal/runner-fixtures.md` for Track C only. `scripts/validate-benchmark-fixtures.mjs` deterministically verifies catalog row-for-row consistency, the absence of evaluative columns in the reviewer catalog, that every case references only defined IDs, and that every outfit fingerprint is sorted and matches its component list.
- **Reviewer package boundary:** defined in `internal/README.md`. The reviewer receives only the neutral case files, fixtures, rubric, instructions, and label forms. `scenarios.md`, `governance.md`, `results-template.md`, `benchmark-execution-protocol.md`, and everything in `internal/` are withheld until labels are signed and locked.
- **Internal post-lock material:** developer analysis was moved out of reviewer-facing files into `internal/gu-taxonomy-analysis.md` (provisional Amodka mappings + suspected representation gaps) and `internal/case-design-intent.md` (what each case probes and expected v3.7 behaviour). Pre-governance draft rankings are quarantined in `internal/non-gold-drafts/` and are never gold labels.
- **Governance:** gold labels require an independent qualified reviewer; labels, benchmark inputs, engine outputs, and evaluation results live in separated data stages; the engine never reads gold labels before its output is recorded. Track C (benchmark execution) is blocked until labels are locked and the Product Owner approves.
- **Final validation and freeze (2026-09-10):** the supplied signed JSON/CSV and all 40 supplied synthetic GU images were copied unchanged into `frozen-v1/` with a machine-readable manifest and SHA-256 checksums for 53 input files. The deterministic validator now checks the 100-case distribution, all required gold fields, ranking completeness, acceptability partitions, pairwise direction, reviewer-score/utility consistency, CSV/JSON agreement, image/provenance mapping, anti-contamination keys, quarantine boundaries, and every frozen-file checksum.
- **Evidence statement:** “Expert-reviewed gold benchmark — single reviewer; IRR not performed.” The repository does not claim independent verification of Arena.ai licence terms. It records the Product Owner's supplied authorization and preserves the original pre-image `PENDING` provenance table as superseded history.
- **Reviewer-provenance exception:** the frozen JSON's own `reviewer_note` calls the labels an “Assistant-produced expert gold-label draft,” which conflicts with the governance requirement for an independent qualified reviewer. The supplied labels remain authoritative and unchanged per the final-validation specification, but Product Owner attestation/reconciliation is required before Track C. Track C was not executed.
- **Reviewer-independence attestation (2026-09-10):** the Product Owner separately confirmed that `AFBM-EXPERT-01` was a qualified independent human Nigerian/African fashion reviewer, with private qualification and independence evidence retained outside the repository. The attestation does not alter the frozen snapshot or gold labels. A later Product Owner-supplied Track C specification explicitly authorized baseline execution.
- **Coverage corrections:** strict source-grounded counts are 16 lace cases (OR-25 contains no lace) and 3 gele cases (GU-32 and GU-39 are Kente stoles, not gele). `scenarios.md` was corrected without changing any active case.

## 24. Phase 5C.3 Track C — Frozen v3.7 Nigerian/African Baseline

Track C executed the authorized 100-case `frozen-v1/` benchmark without changing Recommendation Engine v3.7, its weights, taxonomy, existing golden set, or the frozen benchmark.

- **Execution boundary:** GU-01–GU-40 called the unchanged production garment-classification handler with each frozen image. OR/OC/WX fixed candidates were scored with unchanged item/profile and combination scorers; the unchanged full generator was also called and exact candidate fingerprints were recorded separately. Gold was not loaded until all 100 case files and the summary were written, SHA-256 sealed, verified, and made read-only.
- **Execution status:** 100 attempted, 94 successful, 6 failed, 0 skipped. All six failures were GU classifier refusals/failures affecting a headwrap, gele, wrapper, coordinated set, stole, or headpiece.
- **Primary context metrics:** 50.0% top-1, 95.0% top-3, 66.3% supported pairwise agreement, 7.4 mean regret, 25 max regret, and 0.315 mean Kendall's tau across OR/OC/WX. Weather was weakest at 30.0% top-1 and 12.7 mean regret.
- **Garment metrics:** 37.5% semantic garment-type agreement and 49.8% mean supported-dimension agreement. Broad category was 87.5% on the 32 gold types with deterministic category inference; fabric 65.0%, pattern 47.5%, scale 27.5%, and colour 47.5%.
- **Candidate generation:** 29/232 benchmark candidates appeared as exact full-generator fingerprints; 21/60 cases had any exact match, 17/60 had empty production pools, and no fallback path activated. Fixed-candidate ranking and full-generator support are reported separately.
- **Focused findings:** OR-13–OR-20 Ankara pairing reached 62.5% top-1 and 100% top-3. Cultural terminology, guardrails for traditional accessories/multi-piece garments, matching-fabric identity, diaspora context, and weather-sensitive ranking remain material gaps.
- **Decision:** final report recommendation **C — Material recommendation gaps require remediation before Nigerian/African launch**. This is supported by six unusable classifications, nine clearly inappropriate top-ranked outfits, weather weakness, and representation gaps—not by one arbitrary metric threshold.
- **Artifacts:** `docs/recommendation/africa/track-c/baseline-v3.7/` contains the execution manifest, sealed raw outputs, machine-readable metrics/CSVs, dedicated analyses, reproducibility and safety records, test results, and the 26-section final report.
- **Verification:** pre- and post-evaluation `npm test` and typecheck passed; lint passed with 0 errors and 31 pre-existing warnings; benchmark, frozen checksums, raw seal, dedicated Track C validation, and frozen-diff gates passed.
- **Safety:** no database, Supabase, RLS, Storage, authentication, entitlement, payment, FASH, deployment, production user data, or production configuration operation occurred.

## 25. Phase A — Co-ord / Garment Group Infrastructure

Phase A adds a relationship layer without changing the identity or runtime shape
of `WardrobeItem`. `garment_groups` stores relationship type, confidence,
confirmation status, evidence, and an optional durable source-image path.
`garment_group_members` links those groups to existing wardrobe items.

- **Ownership:** both tables carry `user_id`, use explicit
  `auth.uid() = user_id` RLS policies, and use composite foreign keys so a group
  cannot reference another user's garment.
- **Multiplicity:** `(group_id, garment_id)` prevents duplicate membership while
  allowing one garment to participate in multiple groups.
- **Persistence:** authenticated clients use the Supabase-direct functions in
  `lib/database.ts`. Initial group and membership creation is one
  security-invoker database transaction.
- **Lifecycle:** garment deletion cascades only its memberships; group deletion
  cascades memberships but never wardrobe items; deleting the final membership
  removes the empty group.
- **Source images:** no source-image table, bucket, or upload flow was added.
  `source_image_path` reuses the private `wardrobe-images` durable-path
  convention and must never contain a signed URL.
- **Guest mode:** local group persistence and guest-to-account reconciliation are
  deferred.
- **Engine isolation:** groups are not loaded into AppContext or mapped onto
  `WardrobeItem`; Recommendation Engine v3.7 remains group-unaware.
- **Deployment:** the migration is forward-only and must be applied separately
  to the externally hosted Supabase project after review.

## 26. AUTH-1 — Account deletion correctness

Both the authenticated in-app endpoint and the OTP-verified public deletion
endpoint use the same Storage → application tables → Auth deletion sequence.
Each Storage list/remove, table delete, profile delete, and Auth delete checks
the provider's returned error; exceptions also stop the sequence. Storage
objects are listed in pages before removal, and each bucket is checked again
afterward. Unexpected folder entries fail closed rather than being skipped.
Auth deletion only runs if all prior cleanup succeeds.

Before Auth deletion, `check_look_judge_quota` also deletes the literal
`check-look-judge:<owner>:` prefix from `ratelimit_store` through the existing
`ratelimit_delete_prefix` RPC, then clears that owner's in-process judge cache.
Failure stops deletion under the same checked-stage/retry semantics. Other
limiter keys and shared tables are not purged by this stage.

Failure responses do not assert that nothing was deleted: earlier steps may
have completed. Repeating the cleanup against an account that still exists
is safe for empty buckets and already-removed rows. The OTP web path requires
a new verification code to retry. After explicit server success, the in-app
client marks the session ended and clears in-memory account data before waiting
on persistent device cleanup. It then attempts local sign-out and always removes
deleted-account routes; if local cleanup or sign-out fails, it reports the
incomplete device cleanup without claiming sign-out succeeded.
No database transaction or rollback is implied.
`__tests__/accountDeletion.test.ts` injects
failure at every stage for both routes and verifies partial-cleanup retries.

### Account-deletion regression: database routing and live permission blocker

The delete inventory, in order, is `affinity_signals`,
`pair_affinity_signals`, `rotation_cursors`, `wear_logs`, `slot_statuses`,
`tryon_profiles`, `saved_looks`, `garment_group_members`, `garment_groups`,
`wardrobe_free_selections`, `wardrobe_photo_cleanup_receipts`, `wardrobe_items`,
`bg_removal_usage`, and `user_profiles`. All now use Supabase, including
`bg_removal_usage` after the approved background-removal store cutover.
Its unavailable table or failed DELETE blocks Auth deletion; deleting
an already-absent usage row succeeds. The shared `bg_removal_cache` is untouched.

Each completed deletion operation emits a sanitised step/ok/application-status
record; failures identify the step without provider messages or account IDs.
The app distinguishes 429, server/possibly-partial failure, unconfirmed
transport failure, and confirmed-server/deferred-device cleanup. A migration
journal cleanup exception does not prevent the remaining local cleanup and
sign-out attempt.

**Permission blocker repaired after explicit approval:** live inspection found
that `service_role` lacked SELECT and DELETE on `wardrobe_free_selections`.
The narrow server-only grant was applied and a subsequent live privilege query
confirmed both privileges. No schema, RLS policy, billing or consent changes
were made. Full live account deletion remains unverified; no account was deleted
as part of the permission repair. See
`reports/account-deletion-regression.md` for evidence and verification limits.

### Deletion readiness and release gate

`node scripts/check-deletion-readiness.mjs` uses only `SUPABASE_URL`,
`SUPABASE_SECRET_KEY`, and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. It reads the
current `ACCOUNT_DELETION_TABLES` inventory, checks service-role SELECT and
zero-row DELETE probes, invokes the safe no-op rate-limit RPCs, and verifies that
the publishable key is denied SELECT on all six `billing_*` tables plus
`bg_removal_usage`, `bg_removal_cache`, `ratelimit_store`, and `lockout_store`.
It never prints credential values. It also prints a read-only SQL query for RLS,
policy-count, and anon/authenticated TRUNCATE, REFERENCES, TRIGGER, and MAINTAIN
checks; a human must run that query in the intended Supabase SQL Editor.
Use the live published-environment smoke procedure in
`docs/release-checklist-deletion.md` before release.

The 2026-10-21 production verification did not clear this release gate: no
active published deployment was available, so no disposable account or data
was created or deleted. The required `wardrobe_free_selections` service-role
grant was confirmed, and the RLS/ACL metadata query was run through the
Supabase connection; policy-count contract comparison and the app-level test
remain unverified. See
`docs/reports/disposable-account-deletion-verification-20261021.md`.

The connected Supabase project currently has `service_role` SELECT and DELETE
on `wardrobe_free_selections`. Inspection of the recorded migration statements
found only its authenticated SELECT grant, not the service-role grant; no
previously checked-in migration contained it either. The exact
one-statement mirror is
`supabase/migrations/20261021115252_grant_service_role_wardrobe_free_selections.sql`.
It is intentionally **not applied**: the grant was already live when verified,
and this task must not reapply it. The grant must exist in every Supabase
environment (including staging and production); staging was not available to
verify. All live DDL must always be mirrored by a repository migration file.

The four obsolete operational tables in the **Replit development database**
were removed after explicit approval using exactly four `DROP TABLE` statements,
without CASCADE. `to_regclass` verified all four relations absent. The backend
then restarted on port 5000 with Supabase lockout/rate-limit readiness logged
and the awaited background-removal initialisation completed without a prune
error. Exact SQL and evidence are recorded in
`docs/reports/deletion-hardening-readiness-and-removal.md`; this is not a
Supabase migration and must never be applied to the active Supabase tables.
`.replit`, the PostgreSQL module, `DATABASE_URL`, and the published database
were not changed.

## 27. AUTH-2 — Sign-up and password-recovery correctness

The sign-up route returns a privacy-equivalent acknowledgement rather than
claiming that an account was created or email was delivered, except for the
explicitly approved, rate-limited duplicate-account disclosure: provider codes
`email_exists` and `user_already_exists` return HTTP 409
`{ success: false, reason: "account_exists" }`. The selected Supabase project
was probed with a disposable confirmed synthetic account and returned
`user_already_exists` (422); the probe account was deleted. If confirmation
settings or provider behavior change to obfuscate duplicates, the app cannot
reliably disclose this state without another provider signal. Unstructured
provider errors without status/code still fail closed as retryable service
errors. Sign-in remains non-enumerating: wrong passwords and unknown emails
both return `invalid_credentials`; provider outages and unstructured errors
remain retryable and do not count as failed passwords. Client sign-in/sign-up
and Google/Apple failures use a typed `AuthError` code-to-copy catalogue; raw
server/Supabase text is never rendered. Non-JSON proxy responses map to
`network`. The shared glass notice is accessible, scrolls into view, clears
when fields or mode change, suppresses OAuth cancellation, and offers only
catalogue-defined actions. Resolved Supabase errors are reported as fixed,
allowlisted observability metadata; raw provider messages and account details
are not logged. Invalid supplied redirect URLs fail rather than silently
switching a web request to a native callback.

The web recovery route exchanges its own PKCE code (automatic URL exchange is
disabled on that route only), like native recovery. The password form remains
unavailable until code exchange and claims verification succeed; invalid links
offer a route to request another. Confirmation requires a non-null exchanged
session, and callback failures have an actionable sign-in path. Password-update
provider failures use a fixed user-facing message. No provider configuration,
database, Storage, migration, or engine behavior was changed. Live email
delivery and device callback behavior still require separate verification.
The two AUTH-2 handoff screens are also covered by a mounted, isolated
`react-test-renderer` test (test-only dependency matching React 19.1).

## 28. AI image-processing consent

New AI-image requests use an account-level three-state preference in Supabase
Auth app metadata: absent/invalid means not asked, and only explicit `allowed`
permits processing. The Express account API reads/writes the authenticated
user's preference through the server-only Auth admin client; the server checks
the current stored value before both Gemini routes and the PhotoRoom route.
Metadata reads/writes that fail deny processing; no client-only preference can
authorize an AI request. Preference writes use a separate authenticated-user
limiter (30 per minute, `aipreference` store prefix,
`ai_preference_rate_limit` on 429), not the five-per-hour account mutation
bucket or sign-in bucket. Reads retain their authenticated,
non-account-limited path.

For a signed-in account with a confirmed `not_asked` response, Profile displays
the preference switch OFF. The state remains `not_asked` until the user makes
an explicit choice. An explicit `allowed` choice displays ON and `declined`
displays OFF; both persist in Auth app metadata across devices and sessions.
A malformed preference API response or unavailable read displays OFF; invalid
stored metadata is still denied by the server. All provider routes remain
blocked until the user accepts the existing first-use disclosure. Changing the
switch alone does not send or reprocess any photo.

Add Item retains the selected camera or single-library photo for manual entry
or explicit AI retry; multiple selected library photos go to Bulk Review.
Bulk Review pauses its timers until the account state is allowed. Explicit
upload-context Decline saves `declined` and routes the current photo to manual
entry; closing by backdrop, hardware back, or swipe does not save a preference
and also routes the current photo to manual entry. Remaining bulk photos expose
individual manual-entry actions. The Profile Privacy switch reads the account
setting when focused; turning it off affects future processing only, without
deleting wardrobe data, and turning it on does not trigger processing of
existing photos. Its consent action is “Not now” and leaves the saved state
unchanged; backdrop, hardware-back, and swipe dismissal do the same. The
upload-context action is “Decline”. The consent surface uses the
counsel-approved wording and exposes a Learn more boundary; the View Privacy
Policy link remains disabled until a real published destination is supplied.
No dismissal path sends a photo to AI. Existing saved items have no safe
in-place reprocessing route, so this change does not silently send older stored
photos to AI.

No Supabase schema or provider setting was changed. Mounted server consent
tests use test-only overrides; no live AI or Supabase data calls are required.

Preference requests have a ten-second deadline including session acquisition
and response JSON parsing. Writes re-read the authoritative preference before
reporting success. Profile reconciles after failed/ambiguous writes, refreshes
on focus/account changes, rejects superseded results, and exposes a quiet retry.
An unavailable read is unknown, not confirmed OFF. Profile "Not now" closes
without issuing a write even while an already-submitted Allow is pending;
it cannot cancel a write already received by the server. Errors are shown
inside the disclosure as well as the Privacy row. Only status/code diagnostics
are emitted behind the existing development upload-diagnostic flag.
Bulk cards show neutral waiting/manual-entry states while permission or
connectivity blocks processing; processing tint/copy is bound to outstanding
provider-bound requests, not queued items or local image preparation.
Evidence, test matrix, concurrency limitations and unverified device behavior:
`docs/reports/ai-preference-save-failure.md`.

## 29. RevenueCat billing rollout boundary

The repository billing integration uses one `amodka_premium` entitlement for
monthly and annual App Store / Play Store subscriptions. Authenticated Supabase
user IDs are RevenueCat App User IDs. Store prices and trial details come from
the current offering, not application constants. The native purchase and
restore screens do not set Premium locally: after a provider operation, the
authenticated server reconciles with RevenueCat, and the app re-reads the
server-authoritative entitlement. Customer Center handles store management
where available. Expo Go is only a non-purchase preview.

The connected Amodka Supabase migration history records `revenuecat_billing`
as version `20260928193628`. Its stored SQL matches
`supabase/migrations/20260930000000_revenuecat_billing.sql` after trimming
leading/trailing whitespace, and the live `billing_readiness_check()` returns
`{"ready":true}`. The historical execution mechanism is not established by
that record. Schema readiness does not establish RevenueCat/store configuration
or enable billing. Live DDL must always be mirrored by a repository migration
file using the version recorded by the migration tool; the existing RevenueCat
history and differently timestamped repository file are retained unchanged.

**Public-table privilege hardening:** migration
`20261020223802_harden_public_table_client_privileges.sql` was applied through
the migration tool and mirrored verbatim in `supabase/migrations/`. It removes
TRUNCATE, REFERENCES, TRIGGER and MAINTAIN from `anon` and `authenticated`
on all existing public tables and from the public-table defaults of `postgres`
and `pg_database_owner`. Live `has_table_privilege` checks found all four
privileges absent for both client roles on all 19 public tables (152 checks).
Table-level CRUD privileges, RLS settings and policy definitions matched the
pre-migration snapshot. PostgreSQL 17 supports MAINTAIN.

**OUTSTANDING — `supabase_admin` default privileges:** the current SQL
connection runs as non-superuser `postgres`, which is not a member of
`supabase_admin`. Its defaults still grant all four excess privileges to both
client roles on future public tables created by `supabase_admin`; existing
tables are hardened. Closing this requires a privileged Supabase operator
executing as `supabase_admin` (or a superuser authorised to alter that role's
defaults), not the application `service_role` or the current `postgres`
connection. Apply this statement through the migration tool with that
authority, then mirror the identical SQL in a repository migration named with
the tool's recorded version:

```sql
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON TABLES FROM anon, authenticated;
```

Verify its default ACL no longer grants those four privileges to either
client role; this statement deliberately preserves CRUD defaults and does not
retroactively harden tables created after the existing-table migration.

**Required migration rule:** every new migration that creates a public table
must explicitly `REVOKE ALL` on that table from `PUBLIC`, `anon` and
`authenticated`, then grant only what is needed. Apply the revoke before the
minimal grants, in the same migration transaction. This rule remains in force
even after the outstanding admin defaults are repaired. Do not rely on default
ACLs or RLS to remove table-level administrative privileges.

The RevenueCat migration establishes protected billing records,
idempotent event processing, subscription/transaction facts, reconciliation,
and deletion tombstones. The Express webhook verifies RevenueCat's HMAC over
the raw body before parsing, checks a five-minute signing-time window, and
persists normalized event facts without retaining raw purchase payloads.
The Customer API snapshot can revoke an existing store-identified ledger
subscription and recover a uniquely matched subscription that it previously
revoked; it cannot create a new Premium grant without a verified webhook
transaction or reactivate a refund/revocation. Older snapshots and delayed
events are fenced. Purchases remain
unavailable unless an authenticated server readiness check confirms the
activation switch, server configuration, and migration schema.
The existing B2.8 wardrobe limits and retained-item policy are unchanged.

Rollout order matters: apply and verify the repository migration separately,
configure monthly and annual store products (including the three-day store
trial) and attach them to `amodka_premium` in RevenueCat, then configure the
webhook with HMAC signing. Supply the four client public product IDs
(`EXPO_PUBLIC_REVENUECAT_IOS_MONTHLY_PRODUCT_ID`,
`EXPO_PUBLIC_REVENUECAT_IOS_ANNUAL_PRODUCT_ID`,
`EXPO_PUBLIC_REVENUECAT_ANDROID_MONTHLY_PRODUCT_ID`,
`EXPO_PUBLIC_REVENUECAT_ANDROID_ANNUAL_PRODUCT_ID`) and public SDK keys
(`EXPO_PUBLIC_REVENUECAT_IOS_API_KEY`,
`EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY`). Configure the corresponding
server-side `REVENUECAT_IOS_MONTHLY_PRODUCT_ID`,
`REVENUECAT_IOS_ANNUAL_PRODUCT_ID`,
`REVENUECAT_ANDROID_MONTHLY_PRODUCT_ID`, and
`REVENUECAT_ANDROID_ANNUAL_PRODUCT_ID`, plus server-only
`REVENUECAT_WEBHOOK_SECRET` and `REVENUECAT_SECRET_API_KEY`. The entitlement
identifier is fixed at `amodka_premium`. Enable server billing with
`REVENUECAT_BILLING_ENABLED=true` **only after** the migration and provider
configuration are ready; otherwise the existing protected profile projection
remains the entitlement source. Never put the webhook or REST secret in an
Expo-public variable. Keep RevenueCat's restore/transfer behavior configured
to retain purchase ownership with its original Amodka account.

Real purchase and restore verification requires an iOS/Android native
development or store build and configured store sandbox products; no Expo Go
preview is evidence of a real purchase. Account deletion must warn that it
does not cancel a store subscription and leave a billing tombstone so late
provider events cannot restore deleted-account access.
If deletion fails after tombstoning, the account remains quarantined and a
retry resumes deletion rather than re-enabling billing; do not describe that
partial failure as a fully deleted account.

## 30. African garment classification and multi-piece upload

Add Item defaults to the unchanged single-piece upload. Users may explicitly
choose “Several pieces in one photo” before picking one image; that choice
routes to a 2–6-piece review instead of making both classifier requests.
The review checks the stored AI-processing preference, requires sign-in, sends
the image to the existing consent- and rate-limit-protected multi-item
endpoint, crops each detected region into its own image, and asks the user
to confirm at least two independently wearable pieces and their relationship.
Only confirmed members upload. Each member is saved with its own image and
normalized classification, not as a single combined wardrobe item.

`insert_wardrobe_group_items` is an additive, authenticated-only transaction
wrapper around the existing quota-enforcing `insert_wardrobe_items` RPC and
the existing `create_garment_group` RPC. Group and member rows are committed
together or neither is; the existing group security and single-item insert
contracts remain unchanged. The group is `user_confirmed`, not merely
AI-inferred. The nullable per-row fabric, fit, pattern and pattern-scale
columns retain their values through inserts and hydration; legacy NULLs
remain undefined. Persisted image paths are retained alongside display URLs
for signed-URL renewal. These migrations are repository files only and have
**not** been applied to production; multi-piece saves require them on the
target Supabase database.

The single classifier prompt now identifies supported gele, wrapper and
structured-headwear cases more specifically, without changing its content
guardrails or inventing an unsupported Kente-stole subtype. Unexpected
internal 500s carry an allowlisted code; malformed provider JSON is a bounded
502, not a partial success. These diagnostics do not explain the historical
GU-17 500. Both classification calls have a finite 45-second client deadline
to allow the server's bounded primary/429-fallback provider attempts; other
API calls keep their 15-second deadline.

`scripts/syntheticGuProviderV1.ts` is opt-in and off by default. When
explicitly enabled it reads the existing frozen synthetic GU images, calls
the real classifier, compares results to read-only gold *after* the call,
and writes a separately versioned report under `artifacts/synthetic-gu/`.
It does not evaluate rights-cleared real photographs. Neither Kente taxonomy
nor real-image accuracy is settled by these offline tests or synthetic images.
The Recommendation Engine v3.7 remains unchanged. Track C root
`case-results.csv` was restored to the original 100-case result snapshot from
`b744f83` after later result commits had appended repeated case records. Its
100 unique IDs and the Track C validator now pass; the sealed raw case outputs
and their checksums are unchanged.

## 31. Private real-image evaluation reliability and privacy

`scripts/privateRealPhotoEvaluation.ts` is an offline/private evaluation CLI,
not a new production endpoint. Its manifest allows only the documented keys at
every object level, with scalar metadata values; extra or nested reviewer/gold/
context objects are rejected. The runner validates the manifest on entry and
rechecks the exact freshly read image buffer's SHA-256 immediately before each
classifier submission. A mismatch aborts before that case reaches the provider.
The adapter receives only those verified bytes and MIME, never gold or context.

Supported crosswalk mappings use a strict schema over the known normalized
scalar output fields. A typo, unknown field, or transient `wearPosition` is
rejected, rather than becoming an ordinary classifier error in accuracy.
`outcome` maps only to the classification/refusal outcome. Unsupported and
unrepresentable labels stay outside the accuracy denominator. Existing signed
test authorization, run attestation, reviewer/adjudication checks, and the
separate `real-image-classification` report namespace are preserved.

Add Item uses `classificationImagePayload` in `lib/classifyPath.ts` to identify
JPEG/PNG from the submitted base64 byte signature and send `imageMimeType`.
It does not infer MIME from the original picker filename or silently label PNG
as JPEG; an unknown format follows the existing manual-entry error recovery.
Colour correction still operates but no longer logs image-derived values.

Production retains the rolling `gemini-flash-lite-latest` primary and its
existing quota-only fallback. The earlier GU-17 reproduction explicitly
requested `gemini-2.5-flash-lite` and returned provider 404 before classification;
this was not a permanent production pin and does not establish the historical
2026-09-10 HTTP 500 cause. See `docs/classifier-gu17-forensics.md`.

The nine Kente/stole case shapes are unchanged. No real photographs, populated
gold, provider-backed accuracy run, or measured recognition result is supplied
by this infrastructure. Human-verified processing rights/consent, independent
adjudicated gold, and locked splits remain prerequisites for evidence generation.
Offline checks are in `__tests__/privateRealPhotoEvaluation.test.ts` and
`__tests__/gu17Diagnostics.test.ts`. No database or protected benchmark change
is required.

## 32. P0.1 — Canonical garment semantics and progressive Add Item review

Recommendation inputs belong to individual wardrobe rows, never group shared
attributes. Existing identity/colour/occasion and normalized fabric/fit/pattern/
pattern-scale columns remain authoritative. The additive migration
`supabase/migrations/20261012000000_canonical_wardrobe_semantics.sql` adds one
nullable, bounded, validated `recommendation_semantics` JSONB column for:

- Accent colour, perceived weight, neckline, sleeve length, rise, warmth band.
- Explicit optional formality, seasons, accessory metal tone, HSL and Lab.
- Explicit user-correction field names, including intentionally cleared unknowns.
- The already-existing purchase-price edit, retained for cost-per-wear rather
  than falsely reporting a cloud save of an unsupported local-only value.

The pure serializer/validator and mapper preserve supplied values exactly.
Legacy NULL metadata hydrates without invented fabric, weight, formality,
season or detail values. Guest hydration no longer stores guessed material/
weight backfills. Add Item no longer fills absent garment details from generic
subtype guesses, and bulk saves no longer invent all-season tags.
Deterministic perceptual colour derivation is distinct from
claiming a user confirmed an unknown garment attribute.

The existing authenticated single, bulk and group insertion boundaries and
full replacement receive the same serialized semantics. The multi-insert RPC
retains ownership, advisory-lock, entitlement, capacity, free-selection and
atomicity behavior. Direct table INSERT remains revoked; saved-item semantic
UPDATE remains owner-filtered and protected by existing RLS. The metadata
constraint rejects unsupported keys, invalid enums, types and ranges. No
legacy backfill, group-schema change, storage-path change or policy relaxation
is part of this migration.

Inline saved-item corrections now await durable cloud (or guest local) storage
before committing canonical state or closing the editor. Failures retain the
old item and expose a retryable error. Overlapping corrections are guarded;
account generation and refresh revision checks prevent a stale account or
refresh from restoring old truth. Colour edits also replace old image-derived
HSL/Lab with the selected family centroid, leaving identity and photo untouched.

Add Item defaults to a compact identity/colour review. “Refine styling details”
reveals optional contextual controls. Pattern/material are available for core
garments, shoes, bags and supported textile accessories; fit/weight/neckline/
sleeve/rise remain garment-contextual; outerwear exposes warmth and accessories
expose metal tone. Iro/wrapper do not require Western rise; stole and existing
headwear retain their textile semantics without changing taxonomy.

Only explicit semantic edits are marked user-corrected. Late classifier results
and subtype suggestions cannot overwrite them, even when the correction is an
intentional unknown. Old-photo responses are ignored. Reprocessing the same
photo preserves corrections and optional formality. AI/provider prompts,
PhotoRoom and consent boundaries are unchanged.

The recommendation algorithms remain frozen: hydration supplies canonical
inputs but does not alter scoring or promise a particular ranking improvement.
In particular, existing v3.7 effective-formality subtype precedence is unchanged.
The legacy phase-3.2 diagnostic script received only erased TypeScript assertions
for its already-fully-populated fixtures, not calculations or benchmark data.
No adapter, Traditional generator, event-context model or later phase is included.

Validation combines real authenticated-role disposable PostgreSQL migration,
round-trip, correction, validation and RLS checks with mounted actual-screen/
database-function contract tests. Mounted tests control the PostgREST boundary;
they do not claim a live-account Supabase end-to-end login. Standard validation
remains `npm test`, `npm run typecheck`, `npm run lint` and `npm run server:build`.

## 33. P0.2 — Canonical wardrobe → Styling Intelligence contract

`lib/stylingWardrobe.ts` exposes one pure, strongly typed
`projectWardrobeForStyling(canonicalItems, optionalPhaseAGroups)` boundary.
Inputs are already-hydrated/saved P0.1 `WardrobeItem` records, not classifier
responses. Existing `SEMANTIC_FIELDS` defines the styling attributes, avoiding
a second field registry or persistence representation.

- `garments`: readonly identity and canonical semantic fields, with exact
  supplied subtype/category/colours, optional signals and unknowns preserved.
  Photo/account/bookkeeping fields, confidence and correction provenance are
  excluded from styling truth. No fabric/formality/season/colour/context
  defaults or subtype aliases are introduced.
- `relationships`: detached readonly existing Phase A `GarmentGroup` records,
  including full memberships, type, confirmation status, confidence, shared
  attributes, source and timestamps. Garment `groupIds` is solely an index of
  those existing memberships. Shared attributes never replace garment facts;
  membership does not imply approval or styling eligibility.
- Omitting groups means relationships and membership are unknown (`undefined`).
  Supplying `[]` means no relationships in the supplied read snapshot. Partial
  wardrobe views retain supplied group members outside the loaded item slice.
- `v37Items`: a detached, original-order `WardrobeItem[]` compatibility
  projection, including existing diagnostic/photo/mood/bookkeeping fields. It is
  deliberately separate from canonical styling semantics; the only allowed
  colour adaptation is the R-28 legacy-vocabulary mapping on unconfirmed
  classifier values, while canonical `garments` retains the provider colour.

Current daily-pool and just-added suggestion callers in `AppContext` pass through
this boundary. They are v3.7-only consumers and do not load groups. A relationship-
aware consumer passes existing `getGarmentGroups(userId)` read results directly
as the second argument; the adapter performs no I/O and creates no new group
cache, lifecycle, table, relationship inference or backend service.

African identifiers and supplied wax-print/lace/chiffon signals remain unchanged.
No cultural identity, authenticity, ceremony, participation, required headwear,
traditional context or African/Western intent is inferred. No new derived
styling scores are needed: the existing engine accepts optional fields. Its
read-time interpretations remain frozen and are not canonical garment facts.

Validation is targeted: P0.2 plus P0.1 canonical, Phase A/group and rotation
suites; typecheck and changed-file lint. The new test compares complete pool,
hash, rotation and just-added outputs before/after projection using the existing
golden candidate-generation fixture, without changing frozen fixtures or engine
code. No database migration, provider invocation or later styling feature is
part of this foundation.

## 34. P1.1 — Explicit Traditional styling context

The existing premium Traditional chip now requests a real `traditional`
Styling Intelligence context after wardrobe pagination is complete. Selection
remains local, just like the other scenario chips. Other scenarios retain their
existing `outfitSets` filter and generation path. There is no new setting,
provider request, wardrobe field, taxonomy or migration.

`AppContext.getStylingRecommendations` reads the existing owner-scoped Phase A
groups on demand, projects the active canonical wardrobe and full relationships
through the unchanged P0.2 contract, and calls `traditionalStyling`. Group-read
errors propagate to a retryable screen state, not a silent empty-group fallback.
Account/startup generation guards and a current premium-ref recheck protect
asynchronous reads. Screen cleanup ignores stale/unmounted results.

The deterministic context adapter:

- Gates known core formality against the existing Traditional band (6–9);
  unknowns remain unknown and full canonical values are never edited.
- Prefers existing African core identifiers, explicit Traditional occasion tags
  and wax-print cores only after the user's explicit selection. Lace/chiffon,
  headwear and all other garment semantics are preserved, not evidence of an
  inferred ceremony, cultural identity, participation or required headwear.
- Prefers stronger core options category-wise, allows owned Western supports
  and appropriate Western core complements, and falls back to valid eligible
  owned occasion-ready pieces with an explanatory notice when necessary.
- Keeps every user-confirmed `coordinated_set` all-or-none, including when a
  member is absent from the active wardrobe. AI-inferred/rejected relationships
  are not upgraded to confirmed truth. Layered metadata survives without an
  invented wearing order or inherited garment fields.
- Uses the existing v3.7 wedding evaluator as a compatibility bridge with the
  same 6–9 band, then the existing event evaluator as a broader fallback.
  This is an evaluator choice, not wedding/ceremony intent inference.
- Filters integrity/anchor eligibility without reranking. It isolates the
  bridge pool before unchanged daily rotation: otherwise cross-scenario
  fingerprint deduplication can consume its results in an earlier generic slot.
  Existing weather, mood, affinity, wear history, cursor state, freshness and
  premium slot count are passed through unchanged. No parallel ranking or
  rotation state is created.
- Relabels selected outputs to `traditional-event` only for presentation, with
  stable owned-component-derived IDs; canonical identities and explanations
  remain intact.

The UI displays the explicit African-first context, generated owned cards,
loading, retry, and honest compatibility/wardrobe gaps using existing patterns.
No missing piece is synthesized, and headwear is never required.

**Frozen compatibility limitation:** v3.7 still interprets the kaftan subtype
with resort-level formality, even when canonical formality is higher. A wardrobe
containing only that core and formal supports may produce a gap. Neither a
Western alias nor falsified canonical formality is used to hide this limitation.

Focused fixture evidence: a confirmed buba + iro set with Western alternatives
produces intact Traditional candidates and actual displayed owned photos;
generic generation still equals the direct pre-context v3.7 output. Focused
context/screen tests, relevant P0.1/P0.2/group/rotation regressions, typecheck and
changed-file lint are used; the unchanged v3.7 golden regression passes 35/35.
No Track B/C fixtures or benchmark definitions are changed.

Browser validation at 402×874 also passed using synthetic session/HTTP fixtures
through the real AppContext: generic Casual remained Western-led and unselected;
explicit Traditional rendered the owned buba + iro photos together with Western
supports; a controlled group-read HTTP 500 displayed retry rather than a false
wardrobe gap, and retry recovered the real generated card. No cloud mutation or
billing/AI-provider request left the fixture interceptors. This is browser
integration proof, not live-auth, billing, provider or database verification.

## 35. P1.2 — Relationship-aware candidate construction

`stylingRelationships` adds a transient typed view on top of the unchanged P0.2
projection. The original garment facts and full Phase A records remain intact.
Units expose existing type/status/member IDs plus available/missing membership;
unloaded relationships remain undefined. The live Traditional caller supplies
the authenticated owner ID. Foreign-owner groups, inconsistent member ownership
or parent IDs, and duplicate membership are excluded from the usable view
without rewriting source records. Missing members never become owned garments.

The existing P1.1 Traditional adapter now constructs eligible input cohorts for
complete user-confirmed coordinated units before calling v3.7. Membership pins
occupied category slots; a complete dress or top/bottom core excludes unrelated
core alternatives in that cohort. Other owned categories remain available as
complements. This construction uses relationship records, not garment-name,
colour, print, shared-attribute or cultural-association pairing rules.

Each cohort is evaluated and ranked by unchanged `generateOutfitPool`. Existing
integrity/anchor checks remain in place. Successful set cohorts are preferred
over arbitrary pairings; their engine-ranked sequences are combined in supplied
group order with identical owned combinations deduplicated. There is no
cross-cohort scoring formula, relationship bonus or changed ranking weight.
The existing occasion bridge and isolated daily-rotation path are reused.
If no viable coordinated cohort survives the frozen constraints, normal P1.1
preferred/fallback construction remains available. Thus a coordinated set is
not mandatory, and generic styling does not acquire Traditional's all-or-none
requirement or an additional group-read lifecycle.

Layered and multi-item links retain membership/type/status without becoming
coordinated constraints, inherited attributes or inferred wearing order.
Selected outfits carry transient usage provenance for participating available
members of all three types. Only a fully used, user-confirmed coordinated set
gets the small accessible **“Styled as a set”** cue on the existing card.
No large UI section, cultural label or mandatory headwear is introduced.
Saved-look and wear persistence still store their existing IDs/timestamps/item
IDs only; this provenance is not a durable derived relationship record.

**Exact candidate-level change:** with six equally compatible standalone
iro-shaped bottoms preceding the linked iro, ordinary frozen generation chooses
standalone bottoms and misses the real partner in its limited shortlists.
Supplying the confirmed buba–iro relationship creates a pinned input cohort, so
that same engine evaluates and returns the real buba + iro with Western
shoes/bag. Removing the relationship removes this benefit; renaming garment
subtypes while retaining explicit occasion tags and membership still works.
No frozen benchmark or golden fixture is edited to accommodate the change.

Validation: ten targeted P1.2/P1.1/P0.2/P0.1/Phase A/rotation suites passed,
typecheck passed, changed-file lint has zero errors and 20 pre-existing
warnings, and the frozen v3.7 golden regression passed 35/35. Browser integration
at 402×874 used a 15-row synthetic HTTP/auth fixture: the confirmed relationship
produced BUBA + IRO and the set cue despite six earlier decoys; returning no
groups and reselecting Traditional instead produced BUBA + DECOY IRO 3 without
the cue. This verifies real AppContext integration against controlled responses,
not live authentication/cloud/billing. All outbound mutations/providers were
intercepted or blocked. No database, migration, dependency, taxonomy, provider,
authentication, entitlement or protected engine changes are part of P1.2.

## 36. P1.3 — Today-only occasion Concierge

**Scope:** signed-in Premium users can select Work (`work`), Dressy date
(`date-dressy`), Event (`event`), Wedding (`wedding`) or Traditional occasion
(`traditional-event`). The first four are in the actual frozen generator's
`SCENARIOS` loop and construct candidates from a supporting owned test wardrobe.
Traditional is deliberately outside that loop and uses the existing explicit
Traditional service. Support means a verified styling path, not a guaranteed
look for every wardrobe or daily rotation.

**Integration:** a restrained Outfits entry opens `components/OccasionPlanner.tsx`
as a safe-area-aware, scrollable modal. Keeping the planner in the results
screen avoids a new route, route parameters, navigation tab, card implementation
or generator. `lib/concierge.ts` owns only the small allowlist, transient intent
validation and readiness-state precedence. Accepted generic intents select
the exact existing `outfitSets` scenario output. Traditional invokes
`getStylingRecommendations('traditional')`, retaining the existing owned group
retrieval, canonical projection, relationship-aware construction, rotation,
explanations and confirmed coordinated-set cue. Layered/multi-item relationships
are not advertised as construction constraints. Existing wear, reaction and
sharing actions remain on existing cards.

**Access:** opening and submitting each perform
`refreshPremiumEntitlement(true)`. The new opt-in argument rejects failed,
missing-session and superseded refreshes; existing callers retain the default
fail-closed boolean contract. This is a client error-contract extension, not
an authentication, server authority or billing change. Confirmed non-entitlement
uses the existing Premium screen; unavailable verification pauses selection
with retry; guests use the existing sign-in screen. Results additionally require
the current signed-in owner, Premium state and no entitlement-unavailable flag.

**Lifecycle and readiness:** transient request versions and owner checks ignore
late verification; the existing Traditional effect ignores late styling responses.
Account changes, tab blur, closing/exiting and manual scenario selection clear
Concierge intent. Same-occasion Traditional submission clears old results and
starts a new request. Generic results remain the existing reactive scenario
output, without generating a competing pool or advancing quota/rotation.
Readiness distinguishes loading/incomplete pagination, retrieval failure,
successfully loaded empty active wardrobe (insufficient), successful nonempty
wardrobe with no viable output (empty), and returned results (ready). No weather
readiness summary is shown while loading/failing; available weather is formatted
with the existing Celsius default/explicit Fahrenheit preference. Switched-off
or absent weather is stated honestly.

**Boundaries:** no planning persistence, profile/mood/history/saved-look writes
from selection, provider or forecast calls, taxonomy changes, schemas/migrations,
subscription changes, engine/scoring/ranking/affinity/rotation/weather-decision
changes or benchmark changes. Packing/travel capsules, future dates, destination
weather, chat, commerce, notifications and virtual try-on are not included.

**Verification:** focused Concierge, styling/relationships, entitlement/ACL,
canonical UI/serialization, rotation and temperature/weather suites; actual
refresh-body strict/default contract tests; typecheck; changed-file lint;
unchanged v3.7 golden regression. The accompanying P1.3 report records the exact
validation results and mobile browser evidence/limitations.

## 37. P1.4 — Session-only Packing & Travel Capsule Concierge

`app/(tabs)/outfits.tsx` adds a separate **Plan a travel capsule** entry alongside
the unchanged occasion planner. `components/TravelPlanner.tsx` owns only
component-local session state and access/read lifecycle; `TravelPlannerView.tsx`
is the safe-area-aware scrollable modal. No new route, provider or storage key.
Trip length is 1–7 ordinal days, with up to 28 explicitly added activity slots.
Activities map exactly to casual, work, date-dressy, event, wedding, travel,
resort, active, or traditional-event. Other/unsupported activities may be
recorded but stay unfilled. Coverage counts assigned versus total activity slots,
not implied complete day coverage. Removing slots changes that denominator.

`lib/travelCapsule.ts` is a pure orchestration boundary. Generic choices are
only exact scenario matches in public `outfitSets`; the private pool is neither
read nor exposed. Traditional calls only the existing dedicated
`getStylingRecommendations('traditional')`, preserving notices and transient
relationship provenance. No future-date simulation, cursor advancement,
reseeding, hidden-pool reconstruction, backfill or new generator is introduced.
Look identity is scenario plus sorted unique owned IDs, not daily array IDs.
Using an already assigned look in another slot requires the explicitly labelled
reuse action. Reusing clothing creates no wear event.

Every component must be marked owned and reference an item in the current
active wardrobe. The checklist uses current wardrobe objects, deduplicated by
actual item ID; optional documents/chargers/toiletries remain a separate list.
Generic coordinated-set disclosures use owner-scoped Phase A group reads and
the existing relationship projection: full participation is stated as membership,
not relationship-aware construction; partial use states included/total members.
No similarity inference, inherited semantics or generic all-or-none rule.
Traditional partial confirmed sets and stale provenance are rejected, not repaired.

Entry, selected-slot retrieval and assignment use strict fresh authoritative
Premium refresh; confirmed denial clears protected state and differs from failed
verification. Complete startup/wardrobe pagination is required. Group reads are
retryable failures, never silently `[]`. Traditional requests reconcile group
snapshots before/after the service. Assignments revalidate against current inputs;
account/wardrobe/catalogue/profile/weather changes invalidate choices. Account
changes and confirmed entitlement loss reset the entire draft, including days,
activities, assignments, checklist ticks, essentials and candidate/notice state.
Verification failure pauses protected review without treating AppContext's
temporary Free-tier projection as a wardrobe edit. The planner retains the last
authorized catalogue revision alongside the underlying full wardrobe revision;
actual wardrobe/catalogue changes still invalidate choices. Recovery waits for
React's restored Premium projection, then revalidates every assignment's owned
IDs, current public candidates and relationships before reopening review.
Assigned Traditional looks are revalidated through the same dedicated service,
even when the selected slot is generic. Invalid selections are discarded.
Wardrobe retry success and failure callbacks check mounted state, owner, request
version and revision; superseded completions cannot alter current access.
Request revisions also reject superseded/late styling responses.

A read-only 30-second group poll detects external membership edits; foreground
rechecks authority/groups. Membership changes clear assignments; failed reads
pause review with retry. This is bounded polling, not instantaneous realtime.
Polling does not call entitlement or styling services. Normal AppContext
hydration/entitlement/rotation effects retain their pre-existing lifecycle; the
planner never invokes mutation or persistence APIs for planning/checklist actions.
Dismissal, navigation blur and unmount discard the temporary draft.

No destination or calendar dates are collected. Current recommendations may
reflect the existing current-weather inputs but are not destination/future-day
styling. Finite daily results can leave any supported activity unfilled; this is
not called a wardrobe gap. There is no capsule optimisation or completeness
guarantee. No engine, Phase A schema/security, provider, dependency, migration or
saved-look/wear/mood/reaction/profile persistence change.

Verification and known limits are recorded in `reports/p14-travel-capsule.html`.
Mounted tests run real planner/view code against isolated context/group/native
fixtures; they are not live-account, native-device or screen-reader verification.

## 38. LUXURY GARMENT IMAGE PRESENTATION

`components/GarmentTile.tsx` is the shared renderer for user-owned garment photos
across add, bulk review, wardrobe, detail, outfit, wear-log, OOTD, travel and
multi-item surfaces. It uses a warm neutral gradient, deeper stone for light
garment families, `contain` for cutouts, `cover` for original photos, a floor
ellipse, a hairline frame, recycling keys and reduced-motion-aware transitions.
Bundled example art is outside this shared user-photo path.

The transparent PhotoRoom PNG is the display and storage source of truth. The
single and bulk flows trim transparent padding with a small even margin, write
the PNG to the Expo cache, and retain only its file URI in component state.
Signed-in storage uploads the PNG unchanged to `.png` paths; guest copies use a
local `.png` filename. Original/no-cutout photos remain JPEGs. Gemini requests
carry the real MIME type; `server/classify-garment.ts` composites PNG alpha onto
the neutral `#E9E4DC` matte before forwarding. The image-size, JSON body, quota,
and Photoroom cache-key policies are unchanged.

No persisted cutout flag exists in the current model, so display detection uses
the storage-path extension when available and otherwise the image URI extension.
No schema migration, taxonomy/prompt change, recommendation-engine change or
auth/quota change was made. `reports/garment-image-presentation.md` records the
Step 0 pipeline, implementation, visual matrix and verification limits. The
matte is retained; synthetic pixel tests do not establish real Gemini label
quality or physical-device appearance.

## 39. SCROLL-AWARE SHEET DISMISSAL

`components/SwipeToDismiss.tsx` now captures a downward drag only when the
active vertical `ScrollView` is exactly at offset zero. The Add Item, Premium,
and Item Detail routes update a shared scroll-position ref from `onScroll`;
the responder checks that current ref on gesture capture, every move, and
release, and cancels/reset a drag if scrolling takes control. A downward drag
over 120 px animates the sheet down and fades it out; shorter drags spring back.
Horizontal and upward gestures remain with the content/native navigation.

Each route has an accessible close button with a 44-point target or larger.
Premium’s existing eight feature cards provide a long-scroll demonstration.
The behavior is covered by `__tests__/swipeDismiss.test.ts`. The user later
confirmed the scrolled-versus-top gesture cases on a physical phone; the OS was
not specified. VoiceOver/TalkBack validation remains unverified.

## 40. AUTHENTICATED API CACHE POLICY

`server/noApiCache.ts` applies to `/api` before route handling. It sends
`Cache-Control: no-store` and removes incoming conditional validators so
Express cannot turn an authenticated JSON response into a bodyless `304`.
`authenticatedApiRequest()` treats non-2xx responses as errors, so clients
must receive the authoritative response body. `apiNoCache.test.ts` verifies
that an `If-None-Match: *` request still receives status 200 and JSON.

Entitlement refresh on `TOKEN_REFRESHED` is deferred with a zero-delay timer
after the Supabase auth callback returns. This avoids re-entering Auth through
`getSession()` while Supabase is dispatching the event. The deferred operation
retains account/startup generation checks and is cancelled on unmount.


## 41. RETRYABLE WARDROBE PHOTO CLEANUP

When Undo removes a wardrobe row but its photo deletion fails, the app persists
the cleanup target in AsyncStorage. Authenticated records contain only the
active owner's ID and wardrobe item ID; guest records contain a validated
relative path beneath the current document directory. Retries run only for the
active owner, preserve records belonging to other accounts, and clear successful
records. A failed Undo shows a "Retry cleanup" toast action, and retained work
is also retried after app startup. Guest path checks enforce directory-segment
boundaries and reject traversal; authenticated Storage deletion rejects unsafe
path segments.

## 42. BOUNDED PERSONALIZATION CONSISTENCY

Signed-in profile hydration starts from account-neutral defaults, not the
previous profile or an unscoped signed-in cache. Remote null/unset answers do not
inherit another account's answers; explicit false/zero values are preserved.
Profile state is cleared while the authoritative account read is pending.
Existing account/startup-generation checks still reject stale completions.
When no remote profile row exists, hydration creates a minimal owner row even
for email accounts without provider name metadata, before reading authoritative
entitlements. Existing profile rows are never overwritten by provider metadata.

Only an explicitly guest-marked local profile can migrate to a blank account.
Direct signed-in account switches cannot nominate a guest snapshot. Migration
and normal profile updates share the existing constraints serializer, including
top-level face shape as `constraints._profile.faceShape`; other constraints and
extended profile keys are retained. A successful hydration replaces the local
guest marker with a signed-in snapshot. A failed migration write is not reported
as success and does not consume the guest cache.

Completing a quiz with no primary style goal saves `classic`, matching the
existing Classic blueprint fallback. Completed legacy quizzes with a missing
goal normalize to Classic on hydration; incomplete quizzes remain incomplete.
The existing startup required-field check is unchanged and shared with tests.

Face shape is included in the pool-input hash. This uses the existing reset path
when personalization changes; no shuffle/selection algorithm, scoring weight,
palette, affinity, candidate generation or weather logic changes. Scorer edits
are comments only. Controlled tests show the existing eye-colour and skin-depth
bonuses are each +1 when supported, and zero in the tested non-match cases.

Verification at implementation time: focused run 6/6 test files (17 new
personalization groups); full suite 106/106; TypeScript and lint passed; golden
set 35/35; benchmark validator passed; frozen checksums 53/53 and raw seals
101/101 passed. Track C's result CSV was subsequently restored to its original
100-case revision; the Track C validator now passes. Account isolation/migration
evidence is offline, using production helpers and extracted actual callback
branches with mocked I/O, not live accounts or device sign-off. See
`reports/personalization-consistency-fix.html` for implementation-time details.
No migration, provider call, dependency change or deployment.

## 43. PROFILE SCREEN — QUIET-LUXURY RESTRUCTURE

The Profile tab is a concise hub for identity, wardrobe totals, Style DNA,
preferences, activity, privacy, and account actions. Free users see the
existing Premium upgrade CTA near the top; Premium users instead see the
membership-management and existing Diagnostics/Blueprint routes in Account.
The account's name is edited from one avatar affordance; the duplicate name
pencil/tap action is removed.

Refinements and Personal Intelligence are pushed screens. Refinements keeps the
existing profile fields, counters, default lifestyle allocations, haptics, and
immediate `updateProfile` persistence path. One accordion is open at a time;
the first incomplete group opens on entry and closed group content is not
mounted. Personal Intelligence reads the same affinity state and retains the
existing non-Premium combination-learning lock row and Premium pair display.
Neither screen introduces storage, providers, schema, or recommendation changes.

The Profile keeps the existing AI-processing preference and consent sheet,
server-side account metadata, and upload-route enforcement. `not_asked` remains
distinct from `declined`; both render off, and the Profile shows the approved
first-photo prompt only for `not_asked`. The full existing AI-processing
description remains visible. Weather, temperature, Wear Log, auth, account
deletion, Premium, and Style Quiz handlers remain unchanged.

The hub and two detail screens use existing Inter fonts and color tokens.
`textSecondary` is globally `#626A73`, measuring 4.95:1 on the warm screen
background and 5.49:1 on white. The Profile and Refinements screens use this
token rather than a local muted-text override; destructive text continues to
use its existing local shade. Text scales with system font settings; cards and
rows wrap rather than impose a fixed-line clamp. Reduce Motion suppresses
entering/accordion animations.

Focused presentation tests cover all refinement totals (0, partial, complete),
the hub summary, plan labels, empty-wardrobe invitation, Personal Intelligence
subtitle, and the `not_asked`/`allowed`/`declined` AI-row mapping. No changes are
made to AI consent policy, deletion behavior, billing, auth, the frozen
Recommendation Engine v3.7, or Phase A data/security.

The Profile polish follow-up presents the existing quiz values as labeled
two-column Style DNA pairs and places Refinements beneath Redo Style Quiz;
Activity contains only Wear Log and Personal Intelligence. Free users can open
the existing upgrade route from the Personal Intelligence Premium lock row,
with the existing sign-in dialog shown first to guests. Turning AI Processing
on from `not_asked` or `declined` opens the existing disclosure. “Not now” and
backdrop/back/swipe dismissal leave the saved preference and switch unchanged;
only an explicit upload-context “Decline” persists `declined`. Upload dismissal
routes the current photo to manual entry without an AI call; “Allow” retains
the existing preference write and processing path. The Profile scroll footer
reserves the platform tab-bar base height, bottom safe-area inset, and 24
points. Small-phone and Android gesture-navigation visibility still requires
device verification.

## 44. BOUNDED CLEANUP PASS

The phased cleanup implementation, evidence, spelling audit, consent-close
matrix, bundle searches, pixel table, and remaining device limitations are in
`docs/reports/amodka-cleanup-pass.md`. Upload consent is now context-aware:
only explicit upload Decline writes `declined`; Profile “Not now” and passive
dismissals preserve the saved state. The release-only diagnostic formatter was
removed from the shared helper and the Android release bundle contains none of
the picker/staging diagnostic markers.

## 45. GUEST BULK PHOTO UPLOAD — LOCAL MANUAL PARITY

Guest multi-photo selection is limited to `max(0, itemCap - wardrobeTotalCount)`
photos, preserving picker order. When no guest capacity remains, the picker
does not stage photos and offers “Not now” or the existing sign-in route. Any
over-cap selection is reported in Bulk Review; photos that fail staging retain
the existing staging-failure notice.

Guest-origin cards begin in a manual-only state, display the staged original,
and open the existing Add Item manual form using `bulkSelectionId` plus
`bulkPhotoIndex`; file URIs are not serialized into route parameters. The form
uses the existing guest local-photo and wardrobe save path. Bulk Save All stays
disabled for these cards until each is completed through the existing
single-item validation/save flow. A sign-in banner uses the approved wording:
“Sign in to let Amodka identify and prepare these photos for you.” Sign-in
does not add a new guest-wardrobe transfer promise or continuity mechanism.

For guest-origin selections, AI preference lookup and consent presentation are
skipped, staggered classification is not started, and the exact classification
pipeline callback (which contains background removal and `/api/classify-garment`)
is gated by the guest-selection check. This remains true if the user signs in
while the review is open. Authenticated selections keep their previous consent,
classification, PhotoRoom, and Save All behavior.

Audit, evidence, test results, and device limitations:
`docs/reports/guest-bulk-upload.md`. Focused contract coverage:
`__tests__/guestBulkUpload.test.ts`; the existing image-picker test was updated
for the capped staging input. No Recommendation Engine v3.7, schema/RLS,
billing, auth, classifier, consent enforcement, shared staging-helper,
Profile-layout, quota, PhotoRoom, or authenticated-flow behavior was changed.
The report records user-reported successful physical-device checks on iOS 27
and Android 16; device models were not provided and the workspace did not
directly observe the runs.

## 46. GUEST-TO-ACCOUNT WARDROBE TRANSFER

Guest saves remain local/manual and invoke no AI. On signup or signin from an
explicitly guest cache, AppContext now durably claims those existing saved rows
for that authenticated owner before replacing guest state. Session restoration
can capture an interrupted transition while the local profile is still guest.
No prior-account cache is eligible. The local journal
`@amodka_guest_wardrobe_migration` retains original rows, stable migration IDs,
owner binding, upload paths and confirmation/notice flags; tombstones prevent
re-import of a surviving legacy cache into another account.

Startup/foreground retry reads current entitlement/counts and owned matching
rows, admits oldest-created first within existing free active-selection capacity
30 (not a new retained-row limit), or Premium ceiling 2,000, uploads managed
originals through existing private wardrobe Storage, and uses
`insert_wardrobe_items`. Never mark synced or remove a legacy guest-cache row
until a valid insert acknowledgement or matching owned ID/path confirms it.
Ambiguous responses are reconciled before retry; never delete their uploads.
Account/generation guards and adapter session-owner checks reject stale work.
Each network stage has a 20-second waiting deadline; requests may still finish
after timeout. No AI/consent/billing/rotation/wear/profile writes are introduced.

The Wardrobe screen shows quiet syncing/pending/capacity text and an at-most-once
success note after the existing guarded wardrobe refresh. Remaining work stays
device-local and owner-bound across signout/restart; other accounts cannot see
or adopt it. Account deletion additionally removes that owner's journal entries
and includes their original managed files in existing device cleanup, without
discarding another owner's queue. After Storage and row confirmation, synced
originals are queued for cleanup through the existing owner-scoped retry path.
Managed files stay protected while an Add Item review references them; failed or
deferred deletion retries later. The owner-bound migration tombstone remains
after the source file is reclaimed and is removed only by account deletion.
Pending device-local managed-file cleanup does not survive uninstall or cleared
app data; authenticated cloud-photo deletion is retained server-side.

Audit, exact checks, implementation and device limitations:
`docs/reports/guest-to-account-migration.md`. No schema/RLS, dependency, frozen
engine/benchmark, quota enforcement, auth API or consent change; not published.

## 47. UK SPELLING SCAN GAP FOLLOW-UP

The expanded display-string scan corrected “Eye Color” to “Eye Colour”,
“Colorful Resin Bangles” to “Colourful Resin Bangles”, and the elevated
“Black Tailored Wide-Leg Pants” hero to “Black Tailored Wide-Leg Trousers”.
Only display labels changed: stored category/subtype values, profile fields,
asset IDs, classifier schema, and Recommendation Engine v3.7 remain unchanged.
The existing wardrobe label map continues to render stored jewelry categories
as “Jewellery” / “Jewellery & accessories”.

Per-directory denylist counts, dispositions, Pants/Trousers comparison,
validation and device limitations: `reports/uk-spelling-follow-up.md`.

## 48. MISSING-PHOTO RECOVERY AFTER SIGN-IN

Confirmed Storage `Object not found` responses during signed-in wardrobe
hydration now preserve the garment and durable Storage path, clear the unusable
display URI, and populate the existing Home re-photograph/remove recovery card.
This is not an authentication failure. Network/permission errors still propagate
to the existing diagnostic handler rather than being classified as missing photos.
The existing startup/account guard runs before recovery state is published.
No photo is recreated, garment deleted, or AI request made automatically.
The same classification also applies to load-more/full wardrobe reads and both
manual and token-triggered entitlement refreshes, including free-selected items
outside the first page. Confirmed missing photos are merged into recovery by ID;
transient signing failures retain their existing URI and are logged, not offered
as missing. Recovery publication checks account/startup ownership both after
resolution and inside the state updater. Full reads also retain the correction
revision guard so an in-flight read cannot reintroduce a corrected photo.
When a later signing attempt succeeds, its item ID is removed from recovery;
confirmed missing items remain listed and transient signing failures do not
clear existing warnings. Startup uses the same guarded reconciliation.
See `reports/missing-wardrobe-photos.md` for live evidence and validation limits.

## 49. RECOVERED-PHOTO DELETION

Recovery keeps the original garment row ID while uploading under a fresh image
object ID. `deleteWardrobeItem` now returns `image_url` from its owner-scoped
delete (`id` + `user_id`); `removeWardrobeItem` uses that persisted photo instead
of guessing the object from the row ID or relying on a loaded display URI.
A missing row, failed/ambiguous delete, or changed account never triggers cloud
photo cleanup.

`deleteWardrobeImage` accepts an explicit owned path and removes exactly that
object, evicting its signed-URL cache entry only after successful removal.
Validation rejects foreign owners, nested/traversal/encoded paths and unsupported
extensions. Legacy public/signed wardrobe-image URLs are converted to owned paths;
old retry records without a path retain their JPG/PNG row-ID fallback.
New retries persist and round-trip `storagePath`, including when the display
URI is blank. Invalid explicit paths never downgrade to ID-based deletion.
Guest managed-file cleanup and its protected-reference checks remain unchanged.

Authenticated row deletion also creates a durable receipt in the same database
transaction. The receipt records only recognized owner-scoped Storage paths and
is created only after the last wardrobe row referencing that photo is removed.
On startup/retry, the active owner drains receipts; a receipt is acknowledged
only after Storage removal succeeds. This covers an app exit after the row
commits but before the client receives its delete result or removes the object.
Ambiguous database responses still never authorize a client-side photo delete;
only the committed database receipt can authorize restart cleanup. Receipt reads
are owner-RLS scoped, acknowledgements are owner-bound, and account deletion
clears receipts before wardrobe rows; any receipt created by a later row delete
remains available across a partial failure and is cleared on retry. The receipt
owner also references Auth with `ON DELETE CASCADE` as a final cleanup safeguard.
Known fetch, transport and DNS failures during receipt lookup, Storage removal
or acknowledgement leave cleanup incomplete and quiet; the existing
startup/reference-release retries remain in place. Unexpected failures,
including schema-cache and permission errors, are still warned.
`undoRemovalIntegration.test.ts` verifies Android-style DNS failure and offline
Storage removal are quiet, a later retry drains the receipt, and a missing table
remains visible. The user reported that guest photos synced after network
reconnection and later confirmed the quiet-warning change on a physical Android
device.

Single-upload rollback and unsigned-upload cleanup also use the exact uploaded
path. The existing ambiguous-save rule remains: uncertain database outcomes do
not authorise deleting a possibly committed photo.

`__tests__/recoveredPhotoCleanup.test.ts` executes the production deletion
callback, database delete and Storage functions using isolated synthetic objects.
It checks exact PNG/JPG removal, unrelated/other-owner preservation, empty display
URIs/unloaded rows, durable retry round-trips, account changes, ambiguous deletes,
legacy fallback/URLs and unsafe-path rejection. No live account or photo is
modified by these checks. The durable receipt migration was applied to the
connected Amodka Supabase project on 2026-10-19; table, RLS, trigger,
acknowledgement function and service grants were verified, and the PostgREST
schema cache was refreshed. No live account/photo deletion or physical-device
receipt round-trip was verified. No other schema change, dependency change or
Recommendation Engine change was made.
The Undo integration fixture also returns owner-scoped deletion receipts, checks
the persisted replacement path through failed-cleanup and context retry, and
executes cold-restart recovery after a committed delete with an ambiguous client
response. The disposable PostgreSQL migration test exercises receipt creation,
shared-photo protection, transaction rollback, owner RLS, acknowledgement
permissions, and account-deletion privileges; no physical-device restart was
performed.

## 50. GUEST DATA DISPOSITION, PENDING WARDROBE, AND MANUAL BULK HANDOFF

This section supersedes the automatic-transfer policy in §46 for account
transitions that begin from a guest session. Before claiming guest rows or
writing guest profile answers, AppContext reads the authenticated account's
owner-scoped profile and exact wardrobe count. Any wardrobe row or saved
profile/onboarding/personalization value means the account is existing:
preserve the remote profile, discard guest-local wardrobe/profile/journal data,
and pass guest photos through the existing managed-file cleanup. Only a blank,
unpersonalised account absorbs the existing saved guest rows and profile.
Signup provider and button do not affect the server-side decision. A failed
authoritative read does not create a decision or clear guest data.

The owner-bound decision is stored in `@amodka_guest_wardrobe_migration` before
any claim or profile write. `claim` is a no-op unless the durable decision is
`absorb`; it cannot be changed after creation. Discard removes only that
owner's pending item claims while preserving the decision until profile
hydration/cleanup finishes. Absorb retains the decision while any owned row is
pending, then clears the marker after sync completes so a later, separate guest
session can make a fresh account-state decision. Account deletion still removes
all records for that owner. No new table, key, schema, or RLS policy was added.

When a signed-in owner has pending absorbed rows, the Wardrobe screen displays
their existing photo and “Waiting to sync” label, suppresses item-detail
navigation until confirmation, avoids duplicate IDs, and removes the local card
after the canonical row is loaded. These rows do not enter active wardrobe,
quota admission, outfit generation, rotation or recommendation state. Header
counts use singular/plural copy and display the existing guest 8 / free 30
allowance as appropriate. Sign-in and sign-up show a short, mode-specific
notice when guest pieces exist; neither introduces a confirmation step.

Guest bulk review continues to route with its staged selection ID and photo
index. The photo tile and “Add details” are independent manual actions into
the existing Add Item flow; guest selections remain manual and no AI provider
is invoked. Profile “Not now” closes without a preference request or write;
it invalidates a stale in-flight preference refresh so a late offline error
cannot appear after dismissal, without invalidating a preference save already
in progress.

Focused and full-suite results, item-level evidence, exceptions and
device-verification limits: `docs/reports/guest-data-rules-pending-bulk-fixes.md`.
Frozen Recommendation Engine v3.7, Phase A schema/security, P1.3, consent
enforcement, billing/RevenueCat, auth, quota semantics, and benchmark artifacts
remain unchanged.

## 51. Live-catalog baseline, generated SQL and local replay

The connected Supabase project's schema/catalog snapshot, per-object origin
annotations, public function definitions, grants/default privileges, storage
metadata, Auth-settings checklist, and 24-class read-only fingerprints are
recorded under `supabase/baseline/`. Provenance: project ref
`garppyocfgdamdgfyfbr`, PostgreSQL 17.6, capture date 2026-10-22; the original
snapshot artifact mtime is `2026-10-22T14:18:48Z`, not a recorded query time.
The source project's Development/Production label was not established.

Generate/check/test from the repository root:

```sh
python3 scripts/generate-supabase-baseline.py
python3 scripts/generate-supabase-baseline.py --check
python3 scripts/test-supabase-baseline.py
```

The generated `supabase/baseline/baseline.sql` is schema-only and **must never
be applied to Production**. It is for an empty Supabase-initialized Dev project,
not a platform bootstrap or a migration-history replay. It runs transactionally
and rejects existing public application tables. The local-only test uses a
disposable PostgreSQL 16.10 cluster with minimal Supabase stubs and no customer
data: 18 of 24 fingerprint classes match exactly; six differ only by conditional
PG17 MAINTAIN privileges, pg_stat_statements version, and deliberately omitted
Supabase-managed infrastructure. Zero unexplained differences remain; full raw
hashes and individual rows are in `20261022-local-parity-result.json`.

**Exact Dev build procedure:** provision a new empty Dev project; independently
verify its ref/environment; let Supabase initialize roles/Auth/Storage/managed
extensions; verify PG17 and the captured Storage bucket schema; establish a
private `psql` service entry `amodka_dev`; metadata-preflight the required
objects, zero public tables and operator privileges; regenerate/check/test and
review the baseline; only after separate approval run:

```sh
psql 'service=amodka_dev' -X -v ON_ERROR_STOP=1 -f supabase/baseline/baseline.sql
psql 'service=amodka_dev' -X -v ON_ERROR_STOP=1 -f supabase/baseline/fingerprint.sql
```

Compare all 24 classes and explain every hosted difference before claiming
parity. **Admin prerequisite:** the operator needs authority over captured
postgres/supabase_admin defaults, public ownership/event triggers and Storage
ACLs/policies. Ordinary project postgres access is not proof of supabase_admin
authority; Supabase-authorized access is required for that default-ACL section.
Do not remove statements to make a partial install pass. Do not run the local
stubs in Supabase, replay historical migrations over the baseline, or register
historical migration versions without a separately approved baseline-tracking
procedure. Captured broad creator defaults are reproduced, not newly endorsed;
the explicit revoke/minimal-grant rule for future public tables still applies.

**Manual Auth checklist:** verify email/password and intentional confirmation
setting (current app expects immediate sign-in), Google/Apple providers and
callbacks, Site URL and actual native/Expo/deployment redirect allow-list,
recovery/invite/confirmation templates and SMTP, password rules, and client
profile upsert without an auth.users trigger. Credentials are never recorded
in the repo/report. Detailed prerequisites, SQL procedure, skipped managed
objects, ACL scope and checklist are in
`supabase/baseline/20261022-live-catalog-report.md`.

No Supabase project was changed or rebuilt during this work, and hosted
Auth/Storage, PG17 execution, effective role memberships and device behaviour
remain unverified. Any future live DDL still requires explicit approval and a
matching repository migration; local stub parity does not prove hosted parity.

## 52. Signed-out navigation history

After a successful normal sign-out from Profile, clear the existing tab stack
with `router.dismissAll()` before replacing the route with `/sign-in`. Keep both
navigation operations after the awaited sign-out so a failure preserves the
current screen and account state. Confirmed account deletion is different:
immediately clear in-memory account data and mark the session ended before
device cleanup awaits; remove deleted-account routes whether or not local
sign-out succeeds. The cleanup warning must not imply sign-out succeeded. The
navigation regression test builds a nested tabs/profile route beneath sign-in,
applies Expo Router's stack and tab reducers, and verifies sign-in is the only
remaining route and GO_BACK cannot reveal the deleted account screen.

**Code:** `app/(tabs)/profile.tsx`, `__tests__/accountDeletionNavigation.test.ts`

## 53. Check My Look — local verdicts and Premium review

The Outfits tab's Check my look sheet accepts pieces already present in the
current wardrobe: a dress or a top and bottom, plus optional shoes, layer, bag,
jewellery and headwear. Occasion and a manually entered Celsius temperature are
optional inputs. The adapter reuses the exported, synchronous scoring helpers
(`scoreOutfitCombo`, `effectiveFormality`, `getScenarioFormality` and
`warmthMatchScore`) without changing Recommendation Engine v3.7. Its checks
cover formality spread, multiple/large prints, occasion tags, shoe/bag formality
and optional weather suitability.

There is no AI, image upload, wardrobe mutation or server/database write. Free
accounts receive only a verdict; the per-local-day allowance defaults to five
and can be configured at build time with
`EXPO_PUBLIC_CHECK_LOOK_FREE_VERDICTS_PER_DAY` (zero is valid). Its counter is
stored locally per device and local calendar day. Premium is determined by the
existing entitlement state. A signed-in user opening the sheet makes one
read-only `getGarmentGroups` request, with an eight second UI timeout, so the
traditional-look guard can recognise known coordinated-set members on either
tier. Membership is not persisted locally. If the read fails or times out,
the verdict and reasons remain available but swaps are withheld for Premium.
Confirmed coordinated sets are indivisible for replacement: their members are
not offered as individual swap sources or replacements. Partial-set wording
matches Travel Capsule.

**Code:** `app/(tabs)/outfits.tsx`, `components/CheckMyLookSheet.tsx`,
`lib/checkLook.ts`, `lib/checkLookAllowance.ts`, `lib/checkLookMembership.ts`,
`constants/checkLookConfig.ts`.

**Tests:** `__tests__/checkLook.test.ts` covers verdict rules, category-matched
swaps, confirmed-set handling, membership loading and timeout, configurable
local allowance and concurrent quota consumption. `__tests__/checkLookUi.test.ts`
covers Free verdict presentation and the zero-allowance Premium route.

### U-6 verdict view

When an allowed result arrives, Check my look replaces the visible form with a
full-height, accessible verdict view; the form remains mounted so Edit preserves
the current look and answers. The result uses the existing read-only
`OutfitBoard` mode. A suggested swap changes only the form selection; the user
must explicitly check again. Check another look clears the selection and brief.
Free projections continue to omit Premium reason and swap content, while
feedback remains limited to Works, Almost and Rethink results with a request ID.
The occasion line reads the brief saved with the submitted request, with the
current form context as a pre-submit fallback. No judge, quota, request-body or
server behavior is changed. The Not judged body keeps its edit guidance but no
longer repeats the Edit action; the existing header and single sticky-footer
Edit action remain.

**Code:** `components/CheckMyLookSheet.tsx`, `components/CheckLookFeedback.tsx`,
`constants/uiTokens.ts`.

**Tests:** `__tests__/checkLookUi.test.ts` covers result branches, Ask facts,
Free privacy, feedback eligibility, local result lists, swap/edit/reset actions
and verdict contrast, including the single footer Edit action across result
branches. `__tests__/conciergeUi.test.ts` covers the Free verdict Premium
hand-off through the mounted Looks screen.

## 54. Look explanation copy

`constants/rationale.ts` keeps the existing palette classification and outfit
fingerprint seed. Palette phrases carry singular/plural metadata and matching
predicates. Palette, body, mood, focal-piece/fabric and complexion observations
are complete sentences rather than clauses joined with “that” or “and”.
The palette is always retained; the existing complexion observation is reserved
when applicable, then optional complete sentences are included within a
120-character bound. Hero labels omit colours, including for printed pieces.
No scoring, ranking, weights or candidate-generation logic changes.

`__tests__/lookCardTextLayout.test.ts` retains the grammar audit and checks all
49 phrase templates, the length bound, deterministic output, representative
hero labels and colour stripping. A separate balanced sample requires every
template to appear and none to exceed 20% of generated displays.

## 55. Check My Look — traditional guard and forecast temperature

`evaluateCheckLook` returns a fourth, non-scoring `Not judged` result for
explicit Traditional occasion tags, existing Traditional-style core anchors,
headwear and members of confirmed coordinated sets. The displayed message is
“Traditional looks need a stylist's eye. We are still learning these.” No
scoring or swap logic runs for that result. Signed-in users load their own set
memberships read-only when opening the sheet so the guard applies on the Free
tier too; guests use local wardrobe data only.

The temperature input starts from the cached weather snapshot's current
Celsius temperature when available, remains editable, and uses a sample-value
placeholder when no forecast is cached.

**Code:** `lib/checkLook.ts`, `lib/checkLookMembership.ts`,
`app/(tabs)/outfits.tsx`, `components/CheckMyLookSheet.tsx`.

**Tests:** `__tests__/checkLook.test.ts` covers Traditional anchors, headwear,
confirmed set members and Free-tier result shape. `__tests__/checkLookUi.test.ts`
covers the message presentation and forecast-prefilled editable temperature.

## 56. Covering items and textile identity validator

The manual subtype pickers in Add Item and Item Detail offer gyale, kallabi,
mayafi and hijab using a separate manual-options list. These labels are not
added to classifier vocabulary. Nigerian Styling V1 recognises these four,
scarf, head-scarf, headwrap and turban as covering items; style-headwear
exclusions remain separate. No engine v3.7 types or frozen files were changed.

After explicit approval, the exact validator replacement was applied to the
connected Amodka Supabase project as migration **20261031184917**, mirrored in
`supabase/migrations/20261031184917_add_textile_identity_validation.sql`.
The initially proposed filename was renamed to match the recorded version,
without changing SQL. Migration history matches the repository SQL exactly.
The function allows `textileIdentity` and its confirmation key with the twelve
approved values (excluding atampa). Owner, ACL, security mode, volatility and
search_path are unchanged.

Live verification used `BEGIN READ ONLY` / `ROLLBACK` with synthetic JSON only:
george and confirmed george were accepted; an invalid value and atampa were
rejected; the legacy empty object remained accepted. No customer rows were
read or changed, and the rollback function definition was not executed.
Tests: `__tests__/manualCoveringSubtypes.test.ts`,
`__tests__/nigerianStylingV1.test.ts` and
`__tests__/textileIdentityMigration.test.ts`. Physical-device behaviour remains
unverified.

## 57. Nigerian Styling V2 rule-data evaluator

`lib/nigerianStyling/v2/` is an isolated, deterministic evaluator, not an app
integration. It accepts supplied, confirmed `LookFacts`, a transient event brief
and a caller-supplied V1 decision. No app mappings, editor changes, storage,
server calls or scoring changes are introduced. V1 remains responsible for set
integrity and the covering preference; V2 does not reconstruct either.

Rules are declarative data in `rules.ts`, interpreted by `evaluate.ts`.
Distinct failure groups, not hit counts or numeric scores, determine the verdict:
one group gives Almost; two or more give Rethink. Register and explicit poor
polyester quality count as groups. Style-headwear exclusions have one group and
never apply to covering items. Unknown key vocabulary or unknown V1 structure
gives Not judged. Unresolved required facts/questions prevent a clean Works
verdict; missing advisory-only facts do not. `judged: false` identifies every
Not judged result and must never be treated as a correct judgement in metrics.

Only supplied textile and event bands are compared, by interval overlap.
Unqualified George is not inferred to be Indian George. Aso-oke's band applies
only with a supplied Yoruba community. Community rules never infer identity.
Funeral red is the only encoded funeral colour; festive-bright definitions and
church coverage thresholds remain questions. Double wrapper remains a pending
V1 decision. Clutch/box-bag and print-dominance guidance is advisory only.

Tests: `__tests__/nigerianStylingV2.test.ts` uses synthetic, independently authored
facts for all 24 rule clauses and verdict, missing-fact, band, community, V1
handoff, covering-item and deterministic/non-mutating boundaries.
Implementation report: `docs/reports/nigerian-styling-v2-rule-data-layer.md`.

## 58. Nigerian Styling V2 blind fixtures

Step 3 encodes the supplied 25 scenarios and 100 look descriptions in
`__tests__/fixtures/nigerian-v2-rating-set/`, with exact-phrase provenance for
every known domain fact and per-fixture null/gap inventories. No gold labels
or expected verdicts are included, and no V2 scoring was run.
`SHA256SUMS` freezes the 100 JSON files; `FIXTURE_SET_SHA256` is the SHA-256 of
that sorted manifest. The encoder's `--check` mode verifies source provenance,
coverage and byte-for-byte reproduction without writing or evaluating looks.

The fixture type is an unknown-preserving observation envelope, not fabricated
complete runtime LookFacts. In particular, key booleans, V1 decisions and
numerical event bands are not supplied. No runtime adapter was added; the
subsequent scoring harness must not fill those gaps from labels or default to
eligible. Null V1 cannot be passed directly to the current evaluator.
See the fixture README and GAPS inventory. Step 4 is gated on the user's later
gold-label upload; rules, fixtures and tests must not be altered to improve
observed results. V1, v3.7 and all frozen files remain untouched.

### Blind coverage adapter (Step 3b)

`lib/nigerianStyling/v2/blindAdapter.ts` applies the explicitly approved key-role
convention and event/role band table, without reading scenario IDs or inferring
set membership from matching garments. Step 3b kept null V1 unknown; Step 3c
supersedes that experimental adapter behaviour with an actual V1 call using
the described items, empty relationships and the default covering preference.
Unmappable subtypes still abstain. Fixtures remain byte-identical.

Reviewed S04 is underdressing only; S04a is an above-band advisory. A key piece
exactly matching bought aso-ebi colour and textile is exempt from S04/S06.
S06 is a fitted rule, source `review of rating results`, not a matrix rule;
accuracy evaluation must pass `{ mode: 'accuracy' }` to exclude it, including
any missing-fact questions it would create.

`scripts/nigerian-v2-coverage.ts` verifies every fixture hash before evaluating,
then emits only judged/not judged and unknown-fact/question/gap information,
with counts by category. The adapter must be committed and its SHA-256 printed
before the first coverage run. No fixture-level verdict bands or accuracy
metrics are emitted. See `docs/reports/nigerian-v2-step3b.md`.

### Reviewer answers and actual-V1 coverage (Step 3c)

V2 now records per-rule reviewer attribution for church coverage, the wearer's
optional stated coverage, the supplied funeral colour lists and exact announced
family-colour exemptions. Overdressing remains advisory; small-wrap guidance
uses shape and height facts without numerical thresholds. Quality markers are
vocabulary only and cannot create a poor-polyester flag. S06 remains excluded
from accuracy-mode runs.

The blind adapter reads exact supporting item phrases and explicit contextual
statements, never ratings or scenario-specific branches. It does not equate
generic above-knee hems with clearly short hems, generic small headwear with
low/close/unsculpted shape, or a community practice with a personal requirement.
V1 transformations do not rewrite the described look submitted to V2. No
confirmed set relationship is manufactured. This is a blind experiment only,
not a replacement for the app's confirmed-relationship boundary.

See `docs/reports/nigerian-v2-step3c.md` and its coverage-only JSON for the
committed adapter digest, provenance, mapping limitations and verification.

Step 3d separates final judgements, floor-only results and abstentions. Two
known independent groups are final despite unresolved facts; one group with
unresolved requirements reports a separate floor and `judged: false`. Optional
askFirst prompts remain visible without blocking; the three church coverage
questions explicitly require answers. Missing hard-rule facts remain unknown.
Accuracy mode still excludes fitted S06. The coverage runner emits category
counts only, never fixture bands or failure groups. See
`docs/reports/nigerian-v2-step3d.md` for the pre-edit 95-fixture diagnosis,
verification and committed evaluator checksum.

Step 3e makes unknown rule premises non-blocking and records each rule/fact pair
in `uncheckedRules`. Structural gaps (no recognised key piece, unmappable key
vocabulary, unknown/rejected V1 structure) and applicable unanswered required
church questions remain the only abstention grounds. Two known independent
failure groups still produce a final judgement; one with a structural/question
blocker retains a separate, unjudged floor. `worksWithUnchecked` flags final
zero-group results with unchecked rules. Category coverage separates those
results from other final results, floor-only results and abstentions; it is not
accuracy evidence. Fixtures, adapter conventions and reviewer rules are unchanged.
See `docs/reports/nigerian-v2-step3e.md`.

## 59. Check my look judge route — flag off, not yet live

`POST /api/check-my-look` requires authentication and the existing recorded
AI-processing consent middleware. `CHECK_LOOK_JUDGE_ENABLED` is enabled only
by the exact string `true`; the default is false. No environment values were
changed. The client now contacts this route with selection, brief and transient
garment facts only. Flag-off returns `{ useLocalCheck: true, reason: "disabled" }`;
provider failure returns `{ useLocalCheck: true, reason: "unavailable" }`. Both
direct the caller to unchanged `lib/checkLook.ts`; the route never invents a
substitute verdict. The local allowance applies only to a local check, not as a
fallback for quota, entitlement or other request errors. See the client integration
section below.

When enabled, the server verifies entitlement, loads owner-filtered garments,
confirmed group memberships and an allowlisted subset of profile constraints,
and validates the selected IDs. Lookup errors/timeouts block the request with
503/retry, never a verdict. The existing deterministic guard runs before the
model; failures/missing facts are sent as facts. Only the Pentecostal above-knee
church rule is downgraded to an advisory flag in this server wrapper, without
changing personal coverage failures or the existing client guard.

`server/checkLookPrompt.ts` stores the exact frozen Arm B text and SHA-256
`e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf`.
The adapter uses `CHECK_LOOK_JUDGE_MODEL` (default `gemini-3.5-flash`), JSON
schema, temperature 0, minimal thinking and 1,024 output tokens. The 6-second
budget covers both attempts together; only malformed output is retried once.
An unsupported Ask requests the model's best non-Ask answer using a constrained
retry, or falls back locally if still invalid. Allowed missing-fact values are
`denomination`, `assigned_set`, `announced_colours`, `hem_position`,
`sleeve_lining`, `sleeve_length`, `back_strap_coverage` and `print_colours`.
Back/strap is a
response-schema capability only: it adds no input field and does not change
the exported Items/Brief text or frozen prompt. Model version, prompt hash,
attempt, status and duration are logged; verdict text, reasons, item facts,
owner IDs and raw errors are not.

If an accepted Ask has a null or empty `missing_fact` and the deterministic
guard maps to exactly one allowed value, the adapter fills that value and logs
only the event, filled value and context. Zero or multiple candidates remain
invalid and follow the existing single-retry path. This is applied before the
parsed answer is cached, so cache hits retain the accepted question. Receipt
fields remain unchanged: the raw model verdict is still recorded as Ask and no
provider response-text field is stored.

Free returns a verdict (and optional non-sensitive receipt ID), converting Ask to Almost. Premium returns a
reason, nullable safe owned-item swap IDs and a single fixed friendly question
for Ask. The deterministic floor runs after parsing and before returning,
including on cache hits. It never changes an existing Ask; N9 alone may turn Works into Ask
for an unanswered required church denomination, hem, or back/strap fact. A
floored answer uses fixed UK-English reason text and has no swap. The cache
stores the accepted parsed answer (including any deterministic missing-fact fill)
and re-applies the floor on every delivery. Logs contain only
fired rule IDs. The floor never adds inputs or changes model-facing text.

The separate response policy `CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED` defaults
OFF. When ON, after the floor (also on cache hits), a surviving model Works
becomes Ask only for the guard's unresolved assigned aso-ebi at
traditional-wedding/owambe/naming-ceremony, assigned funeral set, or announced
funeral colours. Set answers must be `not-sure`; funeral colours must be
`not-sure` or an empty colour selection. Explicit `none` is answered. Church
questions remain exclusively under N9, whose switch and logic are unchanged.
The policy never changes Almost, Rethink or Ask and leaves the cached raw
answer and full model payload unchanged. It records no floor rule ID; the
receipt preserves model verdict Works and final verdict Ask. Firing logs
contain only event name, missing label and context. Premium receives the
existing question and fixed reason “An occasion detail needs confirmation.”
with no swap or thumbs. Free retains the existing projection: only Almost,
without a question, reason, swap or feedback receipt ID. A future Free
“Can't judge” projection would require a deliberate response/client mapping
to the separate R-37 result variant, not a prompt or input-contract change.

Hard rules are N2, N3, N4, N6, N7, N8 and N9. Two independent hard rules give
Rethink; one gives Almost. Caution rules N1 and N5 can only cap Works at Almost
and do not count towards that threshold. The legacy R6 fallback caps Works at
Almost for an otherwise-unmapped guard failure, but is not counted as a hard
rule. Every rule, including R6, has an individual `CHECK_LOOK_FLOOR_*_ENABLED`
boolean in `server/checkLookFloor.ts`; set its one line to `false` to disable it.

N1 covers an above-knee hem fact or a mini-dress/mini-skirt label at church,
funeral or naming ceremony. Its fixed copy is “The hem sits above the knee;
check what your church expects.” N2 covers exposed-no-cover backs/straps at
church or funerals. N3 uses only an explicit sheer sleeve-lining fact at church
or funerals. N4 maps existing profile-guard failures. N6 maps existing
assigned-set/funeral-colour guard failures and additionally checks a single
unannounced colour on a funeral dress, or both the top and bottom of an
assigned set. This added check ignores shoes, bags, accessories and outerwear;
it does not fire for multicolour items or ambiguous garment dominance. The
existing funeral guard is unchanged. N5 covers white, off-white, ivory, cream
and champagne only in the `wedding` context (not `traditional-wedding`) for guests
or unspecified roles, except bridal-party
roles and briefs with an assigned set. Its fixed copy is “Light colours can
read as bridal at a wedding; check the couple's colours.” There is no
announced-colour exception, so a couple who asks guests to wear a listed light
colour may be over-blocked; this remains a Judge v2 limitation. N7 applies the
approved activewear/swimwear subtype list above casual dress codes. N8 applies
its approved informal-item list at formal/black-tie and above-knee/mini only at
black-tie. N4 heel-height enforcement is skipped because wardrobe items have no
deterministic heel-height fact. N3 does not infer sheerness from fabric.

The model receives no IDs, URLs, photos, custom descriptions, personal names or
full profile. `Name` is a generated canonical garment label. Unknown fabric is
omitted and quality is always unknown. See the exact synthetic request-body
example and contract in `docs/reports/check-look-judge-route.md`.

Daily server admission is 5 Free / 30 Premium per owner per UTC date, using the
existing atomic `ratelimit_increment` RPC and `ratelimit_store`. This dedicated
wrapper has a 1.5-second durable-store deadline and no memory fallback. Cached
verdicts and provider-failed admitted requests count; a quota outage is 503 and
an exceeded allowance is 429, not local fallback. Date-key rows expire at the
UTC day boundary and the existing rate-limit pruner removes expired rows.
Deletion removes the owner's judge prefix even while the flag is off. No
migration, RLS, RPC definition or live DDL changed.

The bounded in-memory cache has a 60-second TTL, owner partitioning and a
canonical hash over selected identity/facts, brief, guard inputs, requested
model, observed served model version and prompt hash. A served-version alias
change is discovered on the next uncached call; no metadata probe is made on
cache hits. Entitlement, consent, ownership and quota are checked afresh before
serving any cached answer.

`scripts/check-look-live-eval.ts` accepts only the hash-checked synthetic Set 3A
file. Default invocation checks its 72 IDs/hashes without network access.
`--live [--limit 72]` is the explicit generation opt-in, using this same adapter,
serial five-second spacing and a CSV under ignored `generated-artifacts/`.
`scripts/score-floor-offline.ts` re-applies the floor to stored Set 4A/4B judge
outputs using their matching source fixtures and writes
`docs/reports/judge-experiment/floor-offline.csv`; it makes no provider calls.
Unit tests inject providers/stores and block unmocked judge access. The
compliance checklist continues to mark this judge flow **NOT YET LIVE**.

The transient sheet brief also carries optional, closed-choice `venue` and
`dressCode` qualifiers. Venues are restaurant, upscale restaurant (displayed
as “Upmarket restaurant”), workplace, place of worship, outdoors, home, other
or not sure. Dress codes are casual, smart casual, business, conservative,
formal, black tie, traditional, other or not sure. There is no free-text field.
Both choices reset on occasion change and sheet close; neither is persisted
or added to logs. Existing requests may omit them. The strict route schema
rejects unsupported values, and the exporter independently allowlists them
as `venue` and `dress_code` in the safe brief. These qualifiers do not alter
the deterministic guard or frozen v3.7 scoring. The judge flag remains off;
the existing client route integration is present but provider judging remains
disabled until the flag is enabled.

The sheet progressively reveals optional role chips for Wedding, Traditional
wedding, Owambe, Naming ceremony and Funeral, and Daytime / Evening / Not sure
chips for event-type occasions (including Date). The route accepts the role
field on wedding, funeral and generic event briefs, and accepts `timeOfDay`
only on event-type contexts; the safe judge brief exports it as
`time_of_day`. Church facts are asked one selected garment at a time only for
Church or a place-of-worship venue: hem, back/straps and lining for recognised
sheer fabrics. Their values are submitted only as transient `garmentFacts`;
The combined back/strap answer uses the closed `backOrStrapCoverage` values
`covered`, `exposed-with-cover` and `exposed-no-cover`, rather than falsely
asserting both separate booleans. Not sure remains unknown (omitted for
hem/back/straps and explicit `sleeveLining: "not-sure"` for lining), so the
deterministic guard continues to list those facts as missing. Existing garment
`sleeveLength` is used directly, not re-asked; a known sleeveless item skips
the sleeve-lining question. The answers reset when the occasion changes or the
sheet closes. They are not stored, logged or sent to a provider; this does not
change any privacy-policy data-flow fact. The judge flag remains off and no
Gemini calls are made by the sheet.

## Check my look client route integration — flag still off

`app/(tabs)/outfits.tsx` now uses `useCheckLookReview` and `requestCheckLook` to
POST only `{ selection, brief, garmentFacts? }` with the authenticated API helper.
No tier, profile, garment text, photo, provider request or model is sent by the
client. Authentication credentials remain in the existing Bearer header.
The server still owns entitlement and the enabled-mode quota.

`disabled` is a non-sensitive, in-memory app-session capability, cached for
15 minutes of foreground use across sheet opens. One app-session AppState listener
pauses its clock in background; after expiry the next check contacts the route.
`unavailable` triggers the existing local check once and never caches a disabled
state. HTTP 401 and the specific HTTP 403 `ai_processing_consent_required`
response silently use local checking without changing consent or prompting here.
Other 403s, 400/404s, 429s, 503s, network failures, malformed responses and the
six-second deadline do not grant a local check. 429 copy names Free 5 / Premium 30;
503/deadline failures show retry copy. The shared API helper now accepts an
optional timeout and reads a stable `error` field when no explicit `code` exists;
other request deadlines are unchanged.

The normal loading/busy state starts before the first request. The hook ignores
repeat submissions, discards late responses after close/account switch and
invalidates old results on selection/brief edits. Free result objects retain only
the verdict. Premium renders a reason and an optional owned-item swap, or one
friendly Ask question with closed answer chips that resubmit the updated brief or
garmentFacts. Traditional/set looks still take the unchanged local Not judged path
without contacting the judge route.

Required brief fields have no preselected answer: Church denomination; Funeral
announced colours and assigned group; Traditional wedding/Owambe/Naming role and
assigned set. Each offers Not sure (and None for sets). Required submission waits
only for explicit choices, not certainty. Untouched optional fields are omitted,
not sent as null (the unchanged route rejects null) or implicit not-sure. Known
deterministic guard failures no longer block the sheet submission: selection,
brief and garment facts reach the route, which recomputes the guard and includes
its result in the judge input. The existing local guard applies only when the
route directs the client to use local checking.
The previously documented chip encodings for role, timeOfDay, hem, back/straps and
lining are unchanged.

No flag, prompt, engine, migration or environment change. No new persistent data
or application request logging. With the flag off, these requests cannot invoke
the judge provider; consent/auth middleware remains unchanged and precedes the
flag directive. Verification uses mocked route, transport and mounted sheet/hook
responses, not live Gemini calls or physical-device evidence.

## Standing shortest-sleeve preference

Refinements replaces the No sleeveless switch with No preference / Short sleeves /
Three-quarter sleeves / Long sleeves. `shared/sleevePreference.ts` interprets a
missing `minimumSleeveLength` as short when the legacy boolean is true, otherwise
none. This selector works on hydrated account, guest and cached profiles without
adding a key during parsing or serialisation. Only an explicit chip edit adds
`minimumSleeveLength` to existing profile constraints JSON and synchronises
`noSleeveless` (true for any minimum other than none). No migration or backfill.

The separate Check my look guard compares tops, dresses and outerwear against
the selected minimum, reporting unknown sleeve facts only when a minimum is
required. Bottoms, shoes, bags and jewellery are ignored. The server profile
allowlist exports the closed enum and compatibility boolean; the judge remains
disabled and no provider calls are introduced. v3.7 and its types are unchanged.

Read-only live catalog inspection found only the primary key and cascading
auth-user foreign key constraints on user_profiles, and a single non-internal
BEFORE UPDATE trigger that sets updated_at. No JSON-key validator or sync-version
trigger was present. The existing deletion inventory covers user_profiles by id;
the readiness script now asserts that coverage before its existing probes.
Privacy sources, inventory, draft page and update checklist describe the optional
preference and distinguish it from transient brief facts.

## R-22: judge closed-test rollout, receipts and feedback

`server/checkLookRollout.ts` assigns a stable SHA-256 bucket from account ID and
the fixed `amodka-check-look-closed-test-v1` salt. `JUDGE_ROLLOUT_PERCENT` is a
server-only integer 0–100, default 0; invalid values fail closed. Eligibility is
global `CHECK_LOOK_JUDGE_ENABLED=true` OR bucket below percentage, shared by Free
and Premium. The global flag ON overrides percentage 0. **The operating kill
switch is global flag OFF AND percentage 0. During the closed test the
percentage is the only control used; leave the global flag OFF.** No rollout
setting was changed by this implementation. Eligibility is checked before any
judge-cache hit. Existing clients may hold a disabled directive for up to 15
minutes of foreground use before checking eligibility again.

The approved `20261116233111_check_look_feedback_receipts.sql` migration is applied.
For each delivered model result, including a cached answer, the server attempts
a new receipt with the original and final verdict, floor rule IDs, exact
exported input text, served model, prompt hash and app version from the release
manifest. It never trusts client-supplied receipt metadata. The model answer,
not a tier-shaped or floored response, is cached for 60 seconds. Receipts are
optional: insert errors, timeouts and missing app version log a count-only
`check_look_receipt_failed` event and return the verdict without `request_id`.
The receipt request has a 750 ms upper bound. No local directive gets a receipt.
Ask receipts have no feedback capability.

`POST /api/check-my-look/feedback` requires authentication, strict enums and an
existing owned, non-Ask receipt. Only request ID, thumbs and an optional fixed
reason chip are accepted. Server-only updates replace the previous feedback,
with a separate persistent 30/minute account rate limit. It never calls the
judge, requires no additional consent prompt and does not consume verdict quota.
Owners have SELECT only under RLS; client roles cannot INSERT/UPDATE/DELETE.
Account deletion explicitly removes feedback rows and auth deletion also cascades.

The sheet shows thumbs on receipt-backed Works/Almost/Rethink for both tiers,
below Premium reasons, never on an Ask or local result. Down-reason chips are
optional and skippable. Feedback writes are serialised and retry once quietly;
offline feedback is not stored in a durable queue and never blocks the verdict.

`scripts/export-judge-beta.ts --since=ISO_DATE [--n=20]` writes restricted,
git-ignored `docs/reports/judge-beta/thumbs-down.csv` and `works-sample.csv`.
Both deduplicate identical owner/payload/final-verdict receipts within a rolling
60-second cache window before sampling; Works includes untouched receipts.
Grouping uses a domain-separated HMAC with existing SESSION_SECRET, never raw
account IDs. The date filter is receipt creation time, not feedback-tap time.
Kept while the account exists and deleted with it; a scheduled purge is not yet
built. The daily 12-month purge job is a pre-public-launch checklist item, not
an enforced retention policy.

### Floor-only mini preference follow-up

N4 also recognises a selected mini-dress/mini-skirt with `noShortSkirts=true`,
using its existing HARD switch and fixed wording. It only caps Works, never
changes Ask and never changes the model request. **The guard still asks for a
hem on a mini-labelled garment without a hem fact; that guard change is deferred
to Judge v2.** `scripts/check-r22-payloads.ts` compares the entire production
body, including guard facts: all 108 full/fabric-stripped Set 4A/4B bodies stayed
byte-identical. The 204-row offline floor rerun changed no verdicts.

### Confirmed co-ords in Check my look

Check my look offers authenticated users an optional top/bottom co-ord link.
Matching non-solid patterns prompt; solid pairs require the same non-neutral
colour and known fabric. Neutral solids do not prompt. Manual linking is always
available for a selected top and bottom once membership has loaded. Yes uses
the existing ownership-checked `create_garment_group` RPC with
`coordinated_set` / `user_confirmed`; no new column, JSON key or migration.
No is remembered locally per account and pair across sheet/app restarts.
Failed saves display a retry message and never mark the pair confirmed.

The judge input exporter collapses only fully selected, confirmed two-member
top/bottom groups into a composite line, preserving each member's allowlisted
facts and transient coverage answers. The typed model-facing guard fact
`confirmedCoOrdSet: true` is emitted only for these pairs, without IDs.
Incomplete, inferred, rejected, layered and multi-item groups remain separate.
There is no print-colour collection or export in this change. The daily engine,
local verdict logic, frozen prompt and floor are unchanged. The 108 stored
Set 4 request bodies contain no confirmed co-ords and remain byte-identical.

### Classifier colour recovery (R-45)

The classifier prompts are unchanged. Both classifier routes resolve an
off-picker primary colour through a fixed synonym table, then the existing
26-family HSL centroids converted to Lab (CIE76 distance at most 25), otherwise
leave the colour unset. Category/subtype validation and existing optional-field
sanitisation remain in force. The internal resolution metadata is stripped from
HTTP responses; a structured colour-token-only log includes resolution method,
per-token count and process total. Counts reset on restart and the token map is
bounded.

Classifier colours remain editable suggestions, not confirmed fields. Bulk
review no longer substitutes black for an unset colour; it requires a choice
before saving. Multi-item review likewise permits recovery with a blank colour
and supplies a colour choice before save. Single add retains its editable form.
`MALFORMED_RESPONSE` and explicit non-retryable provider errors use manual-entry
copy rather than “busy”; transient retry behaviour is unchanged. No attempt is
made to trust partially malformed JSON or invalid required category/subtype
fields. See `docs/reports/r45-classifier-robustness-report.md` for the regression,
limitations, hashes and verification evidence.

### Fabric vocabulary and database contract

The applied R-51 `wardrobe_items_fabric_check` covers 32 canonical values;
the database column remains nullable. `fabricConstraintMigration.test.ts` reads the
constraint values from the migrations and checks them against the options, and
its compile-time assertion keeps the `Fabric` union aligned with those options.
The server API field list is documented in `server/README.md`. The live
constraint was verified read-only; no database changes were made in this task.

### Vocabulary expansion awaiting database approval (R-54)

The shared data vocabulary now contains 32 colours and 34 fabrics, including
ivory, stone, tan, wine, emerald, royal blue, viscose and canvas. The two
20261203 migration proposals and their guarded rollbacks have been tested only
in disposable PostgreSQL. They have **not** been applied to production: until
the owner applies them, production still rejects viscose/canvas and the six
new print colours. Primary colour storage does not need a new constraint.

Existing manual controls intentionally remain at 26 colours and 32 fabrics.
The R-55 swatch grid/fabric panel will expose the additional choices; classified
and stored values are preserved now without adding chip rows. Shoes/bags accept
fabric through the data layer, but do not yet have a manual fabric control.

The owner's 3 December decision makes cardigan, hoodie and sports-hoodie
outerwear. The classifier follows the picker; no existing account rows were
migrated. New classifier output stores `pea-coat`, accepting `peacoat` as an
input alias. Historical judge exports still accept both spellings.
The frozen daily engine remains unchanged: outerwear is subject to its existing
weather gates, with weather enabled unless explicitly disabled.

The single authorised 18-photo regression used 18 generation calls, no retries,
and a conservative Flash-price estimate of US$0.058881. All 18 classified;
the expected cardigan category change occurred, alongside an unexpected
red-to-brown colour change and several fabric-suggestion changes. No prompt
tuning or second model run followed. The full report, exact migration SQL,
rollback hashes, limitations and outputs are under
`docs/reports/r54-classifier-regression/`.
