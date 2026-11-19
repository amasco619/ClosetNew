const FALSE_VALUES = new Set(["false", "0", "off"]);
const FLOOR_RULES = ["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8", "N9", "R6"];

export function checkExplicitOff(value) {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, reason: "cannot verify: value unavailable to this process" };
  }
  return FALSE_VALUES.has(value.trim().toLowerCase())
    ? { ok: true, reason: "explicitly off" }
    : { ok: false, reason: "must be explicitly off" };
}

export function checkRollout(value) {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, reason: "cannot verify: value unavailable to this process" };
  }
  return value.trim() === "100"
    ? { ok: true, reason: "set to 100" }
    : { ok: false, reason: "must be set to 100" };
}

export function checkFloorSwitches(source) {
  const disabled = [];
  const missing = [];
  for (const rule of FLOOR_RULES) {
    const name = `CHECK_LOOK_FLOOR_${rule}_ENABLED`;
    const match = source.match(new RegExp(`export const ${name} = (true|false);`));
    if (!match) missing.push(name);
    else if (match[1] !== "true") disabled.push(name);
    if (!new RegExp(`${rule}: ${name},`).test(source)) missing.push(`${rule} switch mapping`);
  }
  return {
    ok: disabled.length === 0 && missing.length === 0,
    disabled,
    missing,
  };
}

export function checkPrivacyVersion(metadataSource, inventorySource) {
  const metadataVersion = metadataSource.match(/\bversion:\s*['"]([^'"]+)['"]/i)?.[1] ?? null;
  const inventoryVersion = inventorySource.match(
    /^\*\*Privacy policy version reflected here:\*\*\s*`?([^`\s]+)`?/mi,
  )?.[1] ?? null;
  return {
    ok: Boolean(metadataVersion && inventoryVersion && metadataVersion === inventoryVersion),
    metadataVersion,
    inventoryVersion,
  };
}

function hasEnforcedRetentionWording(source) {
  const hasTwelveMonths = /\b12\s*[- ]?\s*months?\b/i.test(source);
  const hasDailySchedule = /\b(daily|each day)\b/i.test(source);
  const hasDeletion = /\b(delete|deletes|deleted|purge|purges|purged)\b/i.test(source);
  const identifiesFeedback = /\bfeedback\b/i.test(source);
  const identifiesRecordDate = /\b(created|recorded)\b/i.test(source);
  const explicitlyUnbuilt = /\b(not yet built|not yet scheduled|not enforced)\b/i.test(source);
  return hasTwelveMonths && hasDailySchedule && hasDeletion &&
    identifiesFeedback && identifiesRecordDate && !explicitlyUnbuilt;
}

export function checkRetentionWording(policySource, inventorySource) {
  return hasEnforcedRetentionWording(policySource) &&
    hasEnforcedRetentionWording(inventorySource);
}

export function checkPurgeHealth(value) {
  const health = Array.isArray(value) ? value[0] : value;
  if (!health || typeof health !== "object") {
    return { ok: false, reason: "cannot verify: purge status is unavailable" };
  }
  if (health.scheduled !== true) {
    return { ok: false, reason: "daily purge is not confirmed as scheduled" };
  }
  if (health.retention_predicate_matches !== true) {
    return { ok: false, reason: "the scheduled job does not confirm the 12-month created_at predicate" };
  }
  if (health.last_run_status !== "succeeded") {
    return {
      ok: false,
      reason: health.last_run_status === "failed"
        ? "the latest scheduled purge run failed"
        : "no successful scheduled purge run is recorded",
    };
  }
  return { ok: true, reason: "scheduled; latest run succeeded" };
}

export function twelveMonthCutoff(asOf) {
  const date = asOf instanceof Date ? new Date(asOf.getTime()) : new Date(asOf);
  if (Number.isNaN(date.getTime())) throw new TypeError("Invalid reference date");

  const year = date.getUTCFullYear() - 1;
  const month = date.getUTCMonth();
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(date.getUTCDate(), lastDayOfTargetMonth);
  return new Date(Date.UTC(
    year,
    month,
    day,
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ));
}

export function isFeedbackExpired(createdAt, asOf) {
  const created = createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
  if (!Number.isFinite(created)) throw new TypeError("Invalid created_at timestamp");
  return created < twelveMonthCutoff(asOf).getTime();
}

export function purgeExpiredRows(rows, asOf) {
  const deletedRows = [];
  const remainingRows = [];
  for (const row of rows) {
    (isFeedbackExpired(row.created_at, asOf) ? deletedRows : remainingRows).push(row);
  }
  return { deletedRows, remainingRows };
}
