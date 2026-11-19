export function checkExplicitOff(value: string | undefined): { ok: boolean; reason: string };
export function checkRollout(value: string | undefined): { ok: boolean; reason: string };
export function checkFloorSwitches(source: string): {
  ok: boolean;
  disabled: string[];
  missing: string[];
};
export function checkPrivacyVersion(metadataSource: string, inventorySource: string): {
  ok: boolean;
  metadataVersion: string | null;
  inventoryVersion: string | null;
};
export function checkRetentionWording(policySource: string, inventorySource: string): boolean;
export function checkPurgeHealth(value: unknown): { ok: boolean; reason: string };
export function twelveMonthCutoff(asOf: string | Date): Date;
export function isFeedbackExpired(createdAt: string | Date, asOf: string | Date): boolean;
export function purgeExpiredRows<T extends { created_at: string | Date }>(
  rows: T[],
  asOf: string | Date,
): { deletedRows: T[]; remainingRows: T[] };
