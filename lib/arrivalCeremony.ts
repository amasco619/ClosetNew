import * as SplashScreen from 'expo-splash-screen';
import { reportError } from '@/shared/observability';

export const ARRIVAL_SEEN_PREFIX = 'arrival-ceremony-seen:';

export type ArrivalDecision = {
  userId: string | null;
  isGuest: boolean;
  freshSignIn: boolean;
  alreadySeen: boolean;
};

export function isArrivalCeremonyDue({
  userId,
  isGuest,
  freshSignIn,
  alreadySeen,
}: ArrivalDecision): boolean {
  return Boolean(userId && !isGuest && freshSignIn && !alreadySeen);
}

export function arrivalSeenKey(userId: string): string {
  return `${ARRIVAL_SEEN_PREFIX}${userId}`;
}

let freshSignInUserId: string | null = null;
let deferredDestination: { path: string; owner: string; deadline: number } | null = null;
let homePaintedKey: string | null = null;
const homePaintListeners = new Set<(key: string) => void>();
let splashHideStarted = false;

export function logArrival(event: string, details: Record<string, unknown> = {}): void {
  if (__DEV__) {
    console.info('[arrival]', { event, timestampMs: Date.now(), ...details });
  }
}

export function hideArrivalSplash(reason: string): void {
  if (splashHideStarted) return;
  splashHideStarted = true;
  logArrival('splash-hide-async', { reason });
  SplashScreen.hideAsync().then(() => {
    logArrival('splash-hidden', { reason });
  }).catch(error => {
    splashHideStarted = false;
    reportError(error, 'splash_hide', { dependency: 'expo_splash' });
  });
}

export function markFreshSignIn(userId: string): void {
  freshSignInUserId = userId;
  homePaintedKey = null;
  deferredDestination = null;
}

export function consumeFreshSignIn(userId: string): boolean {
  if (freshSignInUserId !== userId) return false;
  freshSignInUserId = null;
  return true;
}

export function hasPendingFreshSignIn(userId: string): boolean {
  return freshSignInUserId === userId;
}

export function deferArrivalDestination(path: string, owner: string, startedAt: number): void {
  deferredDestination = { path, owner, deadline: startedAt + 1200 };
}

export function arrivalDeadline(owner: string): number | null {
  return deferredDestination?.owner === owner ? deferredDestination.deadline : null;
}

export function takeArrivalDestination(owner: string): string | null {
  if (deferredDestination?.owner !== owner) return null;
  const destination = deferredDestination;
  deferredDestination = null;
  return destination.path;
}

export function pushDeferredArrivalDestination(owner: string, push: (path: string) => void): string | null {
  const destination = takeArrivalDestination(owner);
  if (destination) push(destination);
  return destination;
}

export function notifyHomeFirstPaint(key: string): void {
  homePaintedKey = key;
  for (const listener of homePaintListeners) listener(key);
}

export function currentHomePaintKey(): string | null {
  return homePaintedKey;
}

export function subscribeHomeFirstPaint(listener: (key: string) => void): () => void {
  homePaintListeners.add(listener);
  return () => homePaintListeners.delete(listener);
}
