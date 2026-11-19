#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  checkExplicitOff,
  checkFloorSwitches,
  checkPurgeHealth,
  checkPrivacyVersion,
  checkRetentionWording,
  checkRollout,
} from "./release-readiness-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_PROMPT_HASH = "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf";
const outcomes = [];

function report(ok, label, detail = "") {
  outcomes.push(ok);
  console.log(`[${ok ? "PASS" : "FAIL"}] ${label}${detail ? ` — ${detail}` : ""}`);
}

function read(relativePath) {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

function verifyPrompt() {
  const code = [
    'const { CHECK_LOOK_PROMPT, CHECK_LOOK_PROMPT_HASH } = require("./server/checkLookPrompt.ts");',
    'const { createHash } = require("node:crypto");',
    'process.stdout.write(JSON.stringify({ declared: CHECK_LOOK_PROMPT_HASH, actual: createHash("sha256").update(CHECK_LOOK_PROMPT).digest("hex") }));',
  ].join(" ");
  const result = spawnSync(process.execPath, ["--import", "tsx", "-e", code], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 30_000,
  });
  if (result.status !== 0) return false;
  try {
    const hashes = JSON.parse(result.stdout);
    return hashes.declared === EXPECTED_PROMPT_HASH && hashes.actual === EXPECTED_PROMPT_HASH;
  } catch {
    return false;
  }
}

function verifyFrozenChecksums() {
  const result = spawnSync(process.execPath, ["scripts/validate-benchmark-fixtures.mjs"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
  return result.status === 0 &&
    /53 frozen-file checksums/.test(result.stdout);
}

async function checkPurgeStatus() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url?.trim() || !key?.trim()) {
    return { ok: false, reason: "cannot verify: Supabase access is unavailable to this process" };
  }

  try {
    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.rpc("check_look_feedback_purge_health");
    if (error) {
      return { ok: false, reason: "cannot verify: purge health check is unavailable" };
    }
    return checkPurgeHealth(data);
  } catch {
    return { ok: false, reason: "cannot verify: purge health check is unavailable" };
  }
}

async function main() {
  const targetArg = process.argv.slice(2).find((arg) => arg.startsWith("--target="));
  const target = targetArg?.slice("--target=".length);
  if (target !== "closed-test" && target !== "public") {
    console.error("Usage: node scripts/check-release-readiness.mjs --target=closed-test|public");
    process.exitCode = 2;
    return;
  }

  report(
    checkRollout(process.env.JUDGE_ROLLOUT_PERCENT).ok,
    "JUDGE_ROLLOUT_PERCENT is 100",
    checkRollout(process.env.JUDGE_ROLLOUT_PERCENT).reason,
  );
  report(
    checkExplicitOff(process.env.CHECK_LOOK_JUDGE_ENABLED).ok,
    "CHECK_LOOK_JUDGE_ENABLED is explicitly OFF",
    checkExplicitOff(process.env.CHECK_LOOK_JUDGE_ENABLED).reason,
  );
  report(
    checkExplicitOff(process.env.REVENUECAT_BILLING_ENABLED).ok,
    "RevenueCat billing flag is explicitly OFF",
    checkExplicitOff(process.env.REVENUECAT_BILLING_ENABLED).reason,
  );

  const floors = checkFloorSwitches(read("server/checkLookFloor.ts"));
  report(
    floors.ok,
    "All floor switches N1–N9 and R6 are enabled",
    floors.ok ? "all ten switches are true" : `disabled: ${floors.disabled.join(", ") || "none"}; missing: ${floors.missing.join(", ") || "none"}`,
  );
  report(verifyPrompt(), "Frozen judge prompt hash is intact");
  report(verifyFrozenChecksums(), "All 53 frozen checksums are intact");

  const version = checkPrivacyVersion(
    read("constants/complianceDocumentMeta.ts"),
    read("docs/compliance/data-inventory.md"),
  );
  report(
    version.ok,
    "Privacy page version matches the data inventory",
    version.ok ? `version ${version.metadataVersion}` : "version marker missing or mismatched",
  );

  if (target === "public") {
    const purge = await checkPurgeStatus();
    report(purge.ok, "12-month purge is scheduled, its predicate matches, and its latest run succeeded", purge.reason);
    const retentionMatches = checkRetentionWording(
      read("docs/compliance/privacy-policy-page.md"),
      read("docs/compliance/data-inventory.md"),
    );
    report(
      retentionMatches,
      "Privacy retention wording matches the enforced purge",
      retentionMatches ? "both documents describe daily 12-month deletion" : "wording does not yet confirm enforced daily 12-month deletion",
    );
  } else {
    report(true, "Public-only purge checks are not required for the closed test");
  }

  if (outcomes.some((ok) => !ok)) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await main();
}
