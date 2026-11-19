# R-24 readiness work — awaiting purge SQL approval

## Current state

- The readiness command is `node scripts/check-release-readiness.mjs
  --target=closed-test|public`. It emits a PASS or FAIL for every applicable
  check and exits non-zero on failure.
- The closed-test run passes the floor-switch, prompt-hash, 53-checksum and
  privacy-version checks. It fails the rollout, judge-flag and billing checks
  as **cannot verify** because those values are not present in the command's
  process environment.
- The public run has the same three environment failures, cannot verify purge
  health, and fails the retention-wording check. The public policy and data
  inventory still state that the scheduled purge is not yet built.
- The environment-variable viewer showed entries for the three flags in the
  shared, development and production secret scopes. Their values were not read.
  The local command process could not see the values. The Supabase URL and
  service-key values were also unavailable to that process.
- The connected Supabase metadata lists `pg_cron` as available (default 1.6.4)
  but not installed, and there are no tables in the `cron` schema. No purge job
  is scheduled.

## Changes made

- Added the read-only release readiness command and tests for explicit
  environment checks, enabled floor switches, privacy-version matching,
  retention wording, purge-health failure handling, 12-month date boundaries
  and idempotence.
- Added privacy-policy version `0.3` to the data inventory so the readiness
  check can detect a future mismatch.
- Added the public readiness command and rollout requirement to
  `docs/release-checklist-deletion.md`.
- Prepared `docs/reports/r24-purge-job-proposed.sql`. It creates/uses pg_cron,
  verifies the existing account-deletion cascade without changing it, deletes
  only rows whose `created_at` is strictly older than 12 months, logs a count
  on success, logs a SQLSTATE and rethrows on failure, schedules the job daily
  at 03:00 UTC, and exposes a service-role-only health RPC. The exact proposal's
  SHA-256 is `594621d7019f3d1247b56e3722c9c159cd3c3e1a54ba0bff76ad8d6a26c0f04c`.

## Verification

- `npm test`: passed, 159 test files; 0 failed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- Golden regression set: 35 passed, 0 failed.
- Benchmark validator: passed, including all 53 frozen-file checksums.
- Readiness commands: correctly returned non-zero because the required
  environment values and purge status could not be verified.

## Not yet verified

No SQL was applied. The cron extension is not installed, the job has not been
scheduled or run, and the SQL’s live boundary, deletion, idempotence and
failure-log behaviour have not been tested against Supabase. The account-delete
cascade is left unchanged and is asserted by the proposed SQL. Privacy retention
wording was intentionally not updated before scheduling and successful testing.
No environment values were changed, and no Gemini generation calls were made.
