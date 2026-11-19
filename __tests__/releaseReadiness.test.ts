import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  checkExplicitOff,
  checkFloorSwitches,
  checkPurgeHealth,
  checkPrivacyVersion,
  checkRetentionWording,
  checkRollout,
  isFeedbackExpired,
  purgeExpiredRows,
  twelveMonthCutoff,
} from "../scripts/release-readiness-core.mjs";

const cutoff = "2025-11-19T12:00:00.000Z";
const asOf = "2026-11-19T12:00:00.000Z";

test("rollout gate requires an explicit value of 100", () => {
  assert.equal(checkRollout("100").ok, true);
  assert.equal(checkRollout("99").ok, false);
  assert.equal(checkRollout(undefined).reason.startsWith("cannot verify"), true);
});

test("judge and billing gates require an explicit OFF value", () => {
  assert.equal(checkExplicitOff("false").ok, true);
  assert.equal(checkExplicitOff("OFF").ok, true);
  assert.equal(checkExplicitOff("true").ok, false);
  assert.equal(checkExplicitOff(undefined).reason.startsWith("cannot verify"), true);
});

test("all named floor switches must exist and be true", () => {
  const source = readFileSync("server/checkLookFloor.ts", "utf8");
  assert.equal(checkFloorSwitches(source).ok, true);
  assert.equal(checkFloorSwitches(source.replace("CHECK_LOOK_FLOOR_N4_ENABLED = true", "CHECK_LOOK_FLOOR_N4_ENABLED = false")).ok, false);
  assert.equal(checkFloorSwitches(source.replace("CHECK_LOOK_FLOOR_R6_ENABLED", "CHECK_LOOK_FLOOR_R6_DISABLED")).ok, false);
});

test("privacy version must match the inventory marker", () => {
  const metadata = "export const META = { version: '0.3' }";
  assert.equal(checkPrivacyVersion(metadata, "**Privacy policy version reflected here:** `0.3`").ok, true);
  assert.equal(checkPrivacyVersion(metadata, "**Privacy policy version reflected here:** `0.2`").ok, false);
});

test("privacy retention wording matches the scheduled 12-month purge", () => {
  const policy = readFileSync("docs/compliance/privacy-policy-page.md", "utf8");
  const inventory = readFileSync("docs/compliance/data-inventory.md", "utf8");
  assert.equal(checkRetentionWording(policy, inventory), true);
  const enforced = "Feedback records are automatically deleted daily once they are more than 12 months old, measured from when each record was created.";
  assert.equal(checkRetentionWording(enforced, enforced), true);
  assert.equal(checkRetentionWording(enforced.replace("created", "stored"), enforced), false);
});

test("purge readiness requires an active schedule and a successful latest run", () => {
  const good = { scheduled: true, retention_predicate_matches: true, last_run_status: "succeeded" };
  assert.equal(checkPurgeHealth(good).ok, true);
  assert.equal(checkPurgeHealth({ ...good, scheduled: false }).ok, false);
  assert.equal(checkPurgeHealth({ ...good, retention_predicate_matches: false }).ok, false);
  assert.match(checkPurgeHealth({ ...good, last_run_status: "failed" }).reason, /failed/);
  assert.match(checkPurgeHealth(null).reason, /cannot verify/);
});

test("12-month boundary retains just-under and exact ages, deletes just-over", () => {
  assert.equal(twelveMonthCutoff(asOf).toISOString(), cutoff);
  assert.equal(isFeedbackExpired("2025-11-19T12:00:00.001Z", asOf), false);
  assert.equal(isFeedbackExpired(cutoff, asOf), false);
  assert.equal(isFeedbackExpired("2025-11-19T11:59:59.999Z", asOf), true);
});

test("month-end cutoff follows calendar-month clamping", () => {
  assert.equal(
    twelveMonthCutoff("2024-02-29T10:30:00.000Z").toISOString(),
    "2023-02-28T10:30:00.000Z",
  );
});

test("the purge predicate is idempotent", () => {
  const rows = [
    { id: "keep", created_at: "2025-11-19T12:00:00.001Z" },
    { id: "boundary", created_at: cutoff },
    { id: "delete", created_at: "2025-11-19T11:59:59.999Z" },
  ];
  const first = purgeExpiredRows(rows, asOf);
  assert.deepEqual(first.deletedRows.map((row) => row.id), ["delete"]);
  const second = purgeExpiredRows(first.remainingRows, asOf);
  assert.deepEqual(second.deletedRows, []);
  assert.deepEqual(second.remainingRows, first.remainingRows);
});

test("purge failures are logged, rethrown and visible to the readiness gate", () => {
  const sql = readFileSync("docs/reports/r24-purge-job-proposed.sql", "utf8");
  assert.match(sql, /RAISE LOG 'check_look_feedback purge failed; sqlstate=%'/);
  assert.match(sql, /RAISE;/);
  assert.match(sql, /details\.status/);
  assert.equal(checkPurgeHealth({
    scheduled: true,
    retention_predicate_matches: true,
    last_run_status: "failed",
  }).ok, false);
});
