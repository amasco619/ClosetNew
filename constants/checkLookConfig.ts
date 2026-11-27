export const DEFAULT_CHECK_LOOK_FREE_VERDICTS_PER_DAY = 5;
export const CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY = 30;
export const CHECK_LOOK_DAILY_LIMIT_MESSAGE =
  'Your Free plan includes 5 look checks a day. Please try again tomorrow.';

export function resolveCheckLookFreeVerdictsPerDay(value: string | undefined): number {
  if (!value?.trim()) return DEFAULT_CHECK_LOOK_FREE_VERDICTS_PER_DAY;
  const configuredAllowance = Number(value);
  return Number.isInteger(configuredAllowance) && configuredAllowance >= 0
    ? configuredAllowance
    : DEFAULT_CHECK_LOOK_FREE_VERDICTS_PER_DAY;
}

export const CHECK_LOOK_FREE_VERDICTS_PER_DAY =
  resolveCheckLookFreeVerdictsPerDay(process.env.EXPO_PUBLIC_CHECK_LOOK_FREE_VERDICTS_PER_DAY);
