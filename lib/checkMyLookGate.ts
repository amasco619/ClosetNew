export const CHECK_MY_LOOK_RETURN_TO = '/(tabs)/outfits' as const;
export type CheckMyLookReturnTo = typeof CHECK_MY_LOOK_RETURN_TO;
export const AUTH_RETURN_TO_STORAGE_KEY = '@amodka_auth_return_to';

export const CHECK_MY_LOOK_GATE_COPY = {
  title: 'Create an account to check your looks',
  body: 'Sign up or log in to find out whether an outfit from your wardrobe is right for the occasion.',
  accountNeeded: 'Account needed',
} as const;

export function canUseCheckMyLook(
  isAuthenticated: boolean,
  userId: string | null | undefined,
): boolean {
  return isAuthenticated && Boolean(userId);
}

export function safeAuthReturnTo(value: unknown): CheckMyLookReturnTo | null {
  if (Array.isArray(value)) {
    return value.length === 1 && value[0] === CHECK_MY_LOOK_RETURN_TO
      ? CHECK_MY_LOOK_RETURN_TO
      : null;
  }
  return value === CHECK_MY_LOOK_RETURN_TO ? CHECK_MY_LOOK_RETURN_TO : null;
}
