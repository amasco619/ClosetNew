# R-50 — Add Item save failures

## 1. Diagnosis and save-path trace

The supplied specification was read in full before implementation. The initial trace was read-only, against checkpoint `8a617e4`. References below are to the resulting source unless explicitly labelled “before”.

**Confirmed defect:** before this change, `app/add-item.tsx:1237–1263` reported the constant `FAILED` and showed the same connection message for every non-capacity exception. The upload wrapper at the old lines 1128–1133 likewise discarded the useful distinction between Storage, transport and preparation failures. There was no automatic single-save upload retry.

**Not established:** the actual cause of either failure on 27 November. The old diagnostic did not preserve the evidence needed to distinguish a device-file problem, upload failure, signing failure or wardrobe write rejection. A good connection and a later successful upload do not prove which one occurred. This task did not reproduce those historical requests or make live Storage/database writes.

### Save path and error boundaries

| Step | Production path | Failure / outcome |
|---|---|---|
| Earlier picker and staging | `app/add-item.tsx:652–734`; `lib/bulkPhotoStaging.ts:82–135` | Permission/picker calls can reject. Multi-selection creates the staging directory, copies files and checks existence. Directory, copy or metadata failures are converted to omitted-photo counts/notices. A missing staged selection is separately reported at screen initialisation. Staging is earlier than Save, not a cloud upload. |
| Save button and validation | `app/add-item.tsx:2192–2199`, `1380–1383`, `1060–1076` | The real Save callback is awaited by `AppButton`. Missing item type or colour shows its own message. A synchronous ref prevents a second Save while one is in progress. `canSave` at `app/add-item.tsx:1410–1411` also excludes classification/loading states. |
| Replacement validity and ID | `app/add-item.tsx:1112–1121` | A vanished replacement garment throws. The photo/item UUID is generated once before the upload attempt loop. This is a new image-object ID when re-photographing an existing row; it does not overwrite the old image. |
| Session lookup | `app/add-item.tsx:1122–1127`; `lib/supabase.ts:54–79` | Secure session/auth lookup can reject. A non-guest without a session throws instead of storing a device-only photo as an authenticated wardrobe image. |
| Device metadata | `app/add-item.tsx:1131–1138`, `1227–1234` | File size is optional diagnostic information. A failed size lookup does not itself abort a save; bytes are null when unavailable. |
| Cut-out read / original fallback | `app/add-item.tsx:1147–1156`; `lib/uploadPhotoSource.ts` | A readable PNG cut-out is used; an absent/unreadable cut-out falls back to the retained original. If the required original source is absent, Save throws. No PhotoRoom operation is restarted. |
| Initial JPEG preparation | `app/add-item.tsx:1157–1182` | Native resize/re-encode may reject, or return no base64. Both paths throw with the underlying cause retained. The screen aims for a longest edge of at most 1,600 pixels and JPEG quality 0.85 for the original fallback. |
| Authoritative bounded preparation | `app/add-item.tsx:1184–1191`; `lib/storageUploadImage.ts:14–62`; `lib/imageDimensions.ts:5–12`; `lib/storageUploadBounds.ts:135–156` | Missing cache, temporary write, dimension read, invalid dimensions, native render/save and missing bytes can fail. The common helper rejects unsupported MIME, invalid/oversized results and images over 6,000,000 bytes. JPEG quality steps are 0.85, 0.7, 0.55, 0.4; PNG remains PNG and is not flattened. Temporary output deletion is best effort. Native image/context release can also throw. This entire preparation path is outside the network retry loop. |
| Storage upload | `app/add-item.tsx:1192–1218`; `lib/storage.ts:97–119` | Decode/fetch/provider errors and returned Storage errors are wrapped as `StorageStageError('upload', ...)`. The upload uses an ArrayBuffer, fixed owner/item path and `upsert: true`. |
| Signed URL | `lib/storage.ts:34–52`, `120–131` | Fetch failure, Storage refusal, missing signed URL or missing object throws. It is identified as `storageStage: 'signed-url'` while the user-facing progress label remains Uploading photo. The helper returns both a one-hour signed URL and a durable path. |
| Guest-only local save | `app/add-item.tsx:1224–1244`; `lib/saveGuestPhoto.ts:8–36` | Guests do not upload here. The helper writes a bounded managed copy, falls back to copying the selected source/original, and throws if the retained-copy path also fails. Inputs are not deleted on failure. |
| Unmount before persistence | `app/add-item.tsx:1246` | A successful cloud upload followed by leaving the screen throws before a wardrobe write. Its fresh image is eligible for best-effort cleanup. A retry is not started after an observed unmount. |
| Wardrobe persistence | `app/add-item.tsx:1277–1284`; `contexts/AppContext.tsx:2033–2062`; `lib/database.ts:53–72`, `142–173` | Authenticated creates await `insert_wardrobe_item`; replacements await an owner-filtered update. Errors include RPC/transport rejection, missing/invalid RPC ID and no owned row updated. An authenticated device-local image URI is rejected. The database error now retains the available HTTP status as well as its code. |
| Database-side validation | `supabase/baseline/baseline.sql:1029–1079`, `1095–1114` | Repository SQL rejects absent auth, invalid request/semantic fields, invalid owner and wardrobe capacity; standard SQL/constraint errors can also surface. This was a source trace, not verification of the deployed database. |
| Local projection | `contexts/AppContext.tsx:1989–2030`, `2058–2062` | Only an acknowledged authenticated insert reaches the local wardrobe commit. Guest storage uses the existing local state/AsyncStorage path; its JSON write is fire-and-forget rather than awaited, so a later AsyncStorage rejection is not caught by the screen's Save callback. This task did not change that persistence policy. |
| Acknowledged-success cleanup | `app/add-item.tsx:1285–1335`; `1047–1058`; `lib/bulkPhotoStaging.ts:169–210` | The uploaded-photo failure marker is cleared only after persistence acknowledges. Staged selection cleanup then deletes only unprotected staged files. Cleanup errors are swallowed on this success path so an acknowledged wardrobe save is not reported as failed. Bulk-manual return retains its existing handoff to bulk review. |
| Failure cleanup and UI | `app/add-item.tsx:1336–1376`; `lib/storage.ts:188–198` | Failed network upload or confirmed rejection starts best-effort deletion of the exact fresh image path. Ambiguous wardrobe responses retain the photo. Cleanup failure emits a separate sanitized event, cannot replace the original error and cannot block the failure dialog. |
| Button feedback | `components/AppButton.tsx:237–263`, `270–325` | The screen displays the failure dialog before rejecting. The shared button then handles its error animation/announcement and returns to idle. Previously it also returned to idle after rejection, which explains why an unnoticed dialog could look like only a reset; the recording alone does not prove no dialog existed. |

The post-acknowledgement toast, added-look prompt and navigation remain in the existing broad `try`. A programming exception in those UI functions could still be caught after a successful write; no evidence identifies that as the recorded failure.

### Stages, timing, concurrency and limits

- Existing progress strings remain **Preparing photo…**, **Uploading photo…**, **Saving to wardrobe…** (`app/add-item.tsx:152–156`). Uploading now starts after bounded preparation, so it no longer labels an additional device transform as a network operation.
- Save and its retry do not call PhotoRoom, Gemini, the classifier, or Check my look. Background removal/classification are earlier picker operations; Save is disabled while classification is active.
- Before: one network upload attempt, no automatic retry, no resumable/chunked-upload session.
- Now: **at most two serial network attempts**, one **350 ms** back-off, and no re-encoding during retry. Eligible: recognised network/timeout errors, HTTP 408, 425, 429 and 5xx. Other HTTP errors, permanent size/MIME/validation failures and 401/403 are not retried (`lib/uploadErrors.ts:60–65`).
- No automatic retry is added to the wardrobe RPC. A lost insert response is not evidence of rollback.
- The screen's ref serialises its own Save taps, not all uploads throughout the app. An already-issued request can continue after leaving a screen; another screen's operation could overlap. No global upload concurrency limit was introduced.
- There is **no app-imposed Storage-upload, signed-URL, device-transform or wardrobe-RPC deadline** in this path. The generic API helper's 15-second timeout does not govern direct Supabase calls. Platform/SDK requests can still fail independently. No new synthetic upload timeout was added, because racing an unabortable write can create late-completion cleanup hazards.
- The new NetInfo read is bounded to **one second** and returns null on error/timeout (`lib/uploadErrors.ts:158–173`). It cannot indefinitely hide a dialog or retry.
- Upload cap: **6,000,000 bytes**, longest edge **1,600 px** (`lib/storageUploadBounds.ts:1–3`). No upload-size or Storage-bucket configuration was changed.

## 2. Diagnostics

Every failed upload attempt or other failed save stage calls the sanitized failure reporter. Fields:

| Field | Meaning |
|---|---|
| `event` | `wardrobe_save_failure` |
| `stage` | `resize`, `upload`, `save` or `local-save` |
| `code` | Underlying `code` / Storage `statusCode`; otherwise `HTTP_<status>` or `UNKNOWN` |
| `errorName` | Bounded underlying error class name |
| `status` | Available HTTP status, otherwise absent |
| `online` | NetInfo boolean, or null when not known |
| `elapsedMs` | Time to the failure, captured before the network-state lookup |
| `imageBytes` | Actual bounded upload-byte count once prepared; otherwise source-file size if available, or null |
| `retryCount` | Automatic retries already attempted: 0 or 1 |
| `storageStage` | `upload` or `signed-url` when available |
| `cleanupFailed` | True only for a separate best-effort cleanup failure |

Implementation: `app/add-item.tsx:1079–1110`, `lib/uploadErrors.ts:27–57`, `115–173`.

The error walker also understands Supabase's `originalError` wrapper and its `statusCode` field. It does **not** log exception messages, stack traces, local paths, image content/base64, filenames, user/account IDs, credentials, URLs or outfit text. Invalid diagnostic tokens are replaced, not printed.

`reportUploadError` keeps the `{stage, code}` shape and receives the real sanitized code rather than `FAILED`. Its existing preparation-diagnostics flag remains unchanged. The new `[wardrobe-save-failure]` event is **dev-only but does not require that flag**, so the owner can reproduce in Expo Go without an environment change. `console.log` avoids a new LogBox error overlay. Both reporters are no-ops in release; no external telemetry service or database reporting table was added.

Example only, not evidence from the recording:

```text
[wardrobe-save-failure] {
  event: "wardrobe_save_failure",
  stage: "upload",
  code: "ECONNRESET",
  errorName: "TypeError",
  status: 503,
  online: true,
  elapsedMs: 1200,
  imageBytes: 450000,
  retryCount: 1,
  cleanupFailed: false,
  storageStage: "upload"
}
```

## 3. Retry safety and messages

### Duplicate and image safety

1. One ID and one MIME-derived Storage key are created before the attempt loop.
2. Retry uses the identical key, bounded bytes and `upsert: true`; it cannot create a second image object by choosing a new key.
3. The wardrobe write is outside the loop and runs once, only after an upload and signed URL succeed. An automatic upload retry cannot create a duplicate wardrobe row.
4. Single Add Item suppresses the helper's intermediate signed-URL cleanup and owns cleanup across the retry; other callers retain the helper's default behaviour.
5. Exhausted upload attempts best-effort remove the exact fresh path, including an upload which committed but whose response was lost. A confirmed database rejection also allows cleanup. An ambiguous database outcome does not.
6. Failed saves keep the selected photo and form. Cleanup never touches a re-photographed garment's old photo.

**Important boundary:** this is not an absolute no-orphan guarantee. A client cannot guarantee remote cleanup when deletion is offline, the process exits, or the server completes a request after the connection is lost. This task did not add a durable upload journal/server reconciliation service. Likewise a later, separately tapped Save after an ambiguous database response retains the existing fresh-ID behaviour; determining whether that earlier write committed before offering another insert is separate work. There is deliberately no automatic database retry.

### User messages

| Failure | Message/action |
|---|---|
| Upload while online or state unknown | “The photo could not be uploaded. Your photo is still here. Tap Save to Wardrobe to try again.” |
| Upload while NetInfo says offline | States that the device is offline, retains the photo, and advises checking the connection before tapping Save again. |
| Upload 401/403 | Says upload was not authorised and asks the user to sign in again. |
| Storage 413 | Says the photo is too large and asks for a photo under 6 MB. |
| Other permanent upload rejection | Says the upload was rejected and asks for a supported photo. |
| Preparation | “Could not prepare this photo”; choose it again and retry. |
| Guest device-file save | “Could not save this photo”; check device storage. |
| Wardrobe write | “Could not save to your wardrobe”; retry without a connection claim unless NetInfo actually says offline. |
| Wardrobe capacity | Existing “Wardrobe is full” dialog and chooser remain unchanged. |

Exact strings: `lib/uploadErrors.ts:67–112`. Every rejected save in the tested failure paths shows its dialog before the button's returned promise rejects. Network-state failure becomes **unknown**, not “offline”. Pending cleanup does not delay the dialog.

The silent-reset interpretation of the historical recording is not proven. What is verified is that the changed callback shows a message for preparation, auth, permanent upload rejection, exhausted transient upload, local-device save, database and capacity failures.

## 4. Verification and changed files

| Check | Result |
|---|---|
| One full `npm test` run after implementation | **170 passed, 0 failed** — the runner counts test files, not individual assertions |
| `npm run typecheck` | Passed |
| `npm run lint -- --no-cache` | Passed |
| `node scripts/validate-benchmark-fixtures.mjs` | Passed, including all **53 frozen-file checksums** |
| `tsx scripts/check-r22-payloads.ts --verify` | All **108 full model bodies** match the pre-R22 baseline byte-for-byte |
| `git diff --check` | Passed |
| Configured frontend restart | Running after stopping a stale, unmanaged Metro process occupying 8081 |
| Fresh Android Metro bundle | Served successfully; contained the save-failure event, retry code and NetInfo native-module reference |
| Browser screenshot | `/welcome` remained blank, without a JavaScript error in the capture; **not counted as UI verification** |

Focused tests were run while developing the change; the full suite was run once after the code was complete.

Tests execute the actual screen Save callback with controlled native/network/storage dependencies, not a reimplementation of its save algorithm. They cover:

- Retry success with the same ID and one wardrobe insert.
- Exhausted retries with one final dialog and cleanup of the deterministic path.
- Permanent 400/401/403/413/415/422 rejections without retry.
- Signed-URL 503 followed by successful retry, with caller-owned cleanup.
- Preparation, missing auth, confirmed database rejection, ambiguous database response, local-file failure and existing capacity UI.
- Retaining source selection on failure, avoiding old-photo deletion during replacement and double-tap protection.
- A cleanup promise that never settles cannot hide the dialog.
- NetInfo online/offline/unknown/rejected/unresponsive reads.
- Real Storage `statusCode` and `originalError` extraction; safe reporter fields, opt-in legacy logging and release removal.
- Existing actual Storage-helper/bounds and guest-save tests still pass.

Files changed relative to the start:

1. `app/add-item.tsx`
2. `lib/uploadErrors.ts`
3. `lib/storage.ts`
4. `lib/database.ts`
5. `__tests__/addItemReplacementContract.test.ts`
6. `__tests__/b28RemediationContract.test.ts`
7. `__tests__/uploadCleanup.test.ts`
8. `package.json`
9. `package-lock.json`
10. `TECHNICAL.md`
11. `docs/reports/r50-save-failures.md`

NetInfo **12.0.1** is the only added dependency; it matches the installed Expo SDK 57 bundled-native-module version. No judge route, prompt, floor, exporter, classifier, frozen v3.7 file, database schema/data, environment value or deployment was changed. No generation calls were needed or made. No live user photo was uploaded by the checks.

## 5. What still needs a physical phone

- The original intermittent native failure and its true stage/code.
- Actual Android Expo Go NetInfo native behaviour, including Wi-Fi/mobile transitions and reachability reporting.
- Real device cache/file availability and native image-transform behaviour for the three recorded photos.
- Live Supabase Storage/RPC latency, permissions, transient failures and response-loss behaviour on that phone.
- Native dialog visibility, button animation/reenabling and background/unmount behaviour during real connectivity changes.
- Orphan cleanup after an app force-stop or a fully lost connection; client-only tests do not prove a distributed no-orphan guarantee.

Reproduce normally in Expo Go. If it fails, send the **`[wardrobe-save-failure]`** line(s), including the first attempt and any line with `retryCount: 1` or `cleanupFailed: true`. No diagnostic environment flag needs to be enabled, and the line does not contain the photo or account data.
