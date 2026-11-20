# R-24 release readiness report

## Purge job

- Applied the user-approved SQL from
  `docs/reports/r24-purge-job-proposed.sql` to the Amodka Supabase project.
  SHA-256: `594621d7019f3d1247b56e3722c9c159cd3c3e1a54ba0bff76ad8d6a26c0f04c`.
- Live metadata confirms `pg_cron` 1.6.4 is installed and the active job
  `check-look-feedback-12-month-purge` is scheduled for `03:00 UTC` daily.
- The installed purge function matches the strict rule
  `created_at < statement_timestamp() - interval '12 months'`. It logs deleted
  counts on success and logs the SQLSTATE before rethrowing on failure.
- A production SQL test used synthetic rows only and cleaned them up. It verified
  that an item just under 12 months and one exactly at the cutoff are retained,
  an item just over 12 months is deleted, and a second run deletes zero rows.
  A follow-up count confirmed zero synthetic rows and zero total feedback rows;
  no user feedback was returned or included in the test output.
- The first scheduled cron run completed successfully on 20 November 2026.
  The readiness check at 03:05 UTC confirmed the daily schedule, matching
  retention predicate and successful latest run.
- Privacy source, data inventory, page wording and update checklist describe
  the configured daily 12-month purge. The pending-first-run notice was removed
  after the first scheduled run succeeded.
- The existing `user_id → auth.users` foreign key still has `ON DELETE CASCADE`.
- A disposable synthetic auth owner and reader were created for the post-apply
  access check, then removed. The synthetic owner could receive a server-role
  feedback insert; the authenticated reader saw zero rows for the other owner;
  deleting the owner removed the feedback row. No existing account was used.

## Readiness command and checklist

- `scripts/check-release-readiness.mjs` supports `--target=closed-test` and
  `--target=public`, reports each check as PASS or FAIL, and exits non-zero on
  any failed or unverifiable check.
- The public check reads the service-role-only purge-health function and
  requires an active schedule, a matching retention predicate and a successful
  latest scheduled run.
- The release checklist now requires rollout at 100%, the global judge flag
  OFF, both readiness commands, and all public checks passing.
- The data inventory and privacy page both show version `0.3`.

## Environment visibility

- Secret names for `JUDGE_ROLLOUT_PERCENT`, `CHECK_LOOK_JUDGE_ENABLED` and
  `REVENUECAT_BILLING_ENABLED` exist in the workspace secret scopes; their
  values were not read.
- The readiness script process could not see those three flag values, so it
  reports `cannot verify` and fails those checks. It could see that
  `SUPABASE_URL` and `SUPABASE_SECRET_KEY` were available (their values were
  never printed), and the public check successfully read purge health.
- No environment value was changed or displayed.

## Verification

- Release-readiness unit tests cover rollout and explicit-OFF gates, floor
  switches, privacy version and retention wording, purge-health failure
  handling, strict 12-month boundaries, month-end handling and idempotence.
- The live SQL test passed for under/exact/over-cutoff behaviour and repeat-run
  idempotence.
- Post-apply metadata checks: RLS is enabled; `anon` and `authenticated` have
  no INSERT, UPDATE or DELETE table privileges; `service_role` has those write
  privileges; the owner-read policy is `auth.uid() = user_id`; and account
  deletion cascade remains present.
- A live authenticated cross-owner REST read and service-role write test passed
  using only disposable synthetic accounts and a synthetic receipt. The
  cascade check passed after deleting the synthetic owner.
- A follow-up count found zero leftover synthetic users and zero synthetic
  feedback receipts.
- The public readiness check ran at 03:05 UTC on 20 November 2026. Purge
  scheduling, predicate, latest successful run, privacy wording, page version,
  floor switches, frozen prompt hash and all 53 frozen checksums passed.
- Overall readiness still fails because this process could not verify
  `JUDGE_ROLLOUT_PERCENT`, `CHECK_LOOK_JUDGE_ENABLED` or
  `REVENUECAT_BILLING_ENABLED`; the script reported each as unavailable. No
  environment values were changed or printed.
- The table's existing database comment still says the purge job is not
  installed. I did not change that comment because the approved SQL was applied
  exactly as written; a separate SQL approval would be needed to correct it.
- No Gemini generation calls were made. The judge flag, prompt, guard,
  classifier, Recommendation Engine v3.7 and frozen files were not changed.
