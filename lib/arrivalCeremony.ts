import * as SplashScreen from 'expo-splash-screen';
import { reportError } from '@/shared/observability';

export const ARRIVAL_SEEN_PREFIX = 'arrival-ceremony-seen:';
export const ARRIVAL_HOME_PAINT_TIMEOUT_MS = 1500;
export const ARRIVAL_OPEN_HOLD_MS = 250;
export const ARRIVAL_OPEN_DURATION_MS = 650;
export const ARRIVAL_CROSSFADE_MS = 150;
export const ARRIVAL_REDUCED_CEREMONY_FADE_MS = 200;

export type ArrivalCoverMode = 'ceremony' | 'crossfade';
export type ArrivalCoverPhase = 'closed' | 'opening' | 'crossfade';
export type ArrivalCoverSource = 'sign-in' | 'onboarding' | 'restore';

export type ArrivalCoverTransition = {
  id: number;
  owner: string | null;
  mode: ArrivalCoverMode;
  phase: ArrivalCoverPhase;
  source: ArrivalCoverSource;
  targetPath: string;
  signInSuccessAt: number | null;
  closedAt: number;
};

type ArrivalCoverRequest = {
  owner: string | null;
  mode: ArrivalCoverMode;
  source: ArrivalCoverSource;
  targetPath: string;
  signInSuccessAt: number | null;
};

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
let freshSignInAtMs: number | null = null;
let deferredDestination: { path: string; owner: string; push?: (path: string) => void } | null = null;
let homePaintedKey: string | null = null;
let homePaintedAtMs: number | null = null;
const homePaintListeners = new Set<(key: string) => void>();
let splashHideStarted = false;
let arrivalCover: ArrivalCoverTransition | null = null;
let nextArrivalCoverId = 0;
const arrivalCoverListeners = new Set<(transition: ArrivalCoverTransition | null) => void>();
const closedResolvers = new Map<number, () => void>();
const closedTimeouts = new Map<number, ReturnType<typeof setTimeout>>();
let deferredFallbackTimer: ReturnType<typeof setTimeout> | undefined;

function publishArrivalCover(): void {
  for (const listener of arrivalCoverListeners) listener(arrivalCover);
}

function scheduleDeferredArrivalFallback(owner: string, delayMs: number): void {
  if (deferredFallbackTimer) clearTimeout(deferredFallbackTimer);
  if (deferredDestination?.owner !== owner) {
    deferredFallbackTimer = undefined;
    return;
  }
  deferredFallbackTimer = setTimeout(() => {
    const destination = deferredDestination;
    if (destination?.owner === owner) pushDeferredArrivalDestination(owner, destination.push);
  }, Math.max(0, delayMs));
}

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

export function logArrivalSinceSignIn(
  event: string,
  signInSuccessAt: number | null,
  details: Record<string, unknown> = {},
): void {
  logArrival(event, {
    ...details,
    ...(signInSuccessAt === null
      ? {}
      : { msSinceSignInSuccess: Math.max(0, Date.now() - signInSuccessAt) }),
  });
}

export function markFreshSignIn(userId: string, signedInAt = Date.now()): void {
  freshSignInUserId = userId;
  freshSignInAtMs = signedInAt;
  homePaintedKey = null;
  homePaintedAtMs = null;
  deferredDestination = null;
  if (deferredFallbackTimer) clearTimeout(deferredFallbackTimer);
  deferredFallbackTimer = undefined;
}

export function consumeFreshSignIn(userId: string): boolean {
  if (freshSignInUserId !== userId) return false;
  freshSignInUserId = null;
  freshSignInAtMs = null;
  return true;
}

export function hasPendingFreshSignIn(userId: string): boolean {
  return freshSignInUserId === userId;
}

export function freshSignInTimestamp(userId: string): number | null {
  return freshSignInUserId === userId ? freshSignInAtMs : null;
}

export function deferArrivalDestination(
  path: string,
  owner: string,
  push?: (path: string) => void,
): void {
  if (deferredFallbackTimer) clearTimeout(deferredFallbackTimer);
  deferredFallbackTimer = undefined;
  deferredDestination = { path, owner, push };
}

export function takeArrivalDestination(owner: string): string | null {
  if (deferredDestination?.owner !== owner) return null;
  const destination = deferredDestination;
  deferredDestination = null;
  if (deferredFallbackTimer) clearTimeout(deferredFallbackTimer);
  deferredFallbackTimer = undefined;
  return destination.path;
}

export function pushDeferredArrivalDestination(
  owner: string,
  push?: (path: string) => void,
): string | null {
  const destination = deferredDestination?.owner === owner ? deferredDestination : null;
  const path = takeArrivalDestination(owner);
  if (path) (push ?? destination?.push)?.(path);
  return path;
}

export function currentArrivalCover(): ArrivalCoverTransition | null {
  return arrivalCover;
}

export function subscribeArrivalCover(
  listener: (transition: ArrivalCoverTransition | null) => void,
): () => void {
  arrivalCoverListeners.add(listener);
  return () => arrivalCoverListeners.delete(listener);
}

export function requestArrivalCover(request: ArrivalCoverRequest): Promise<void> {
  if (arrivalCover) finishArrivalCover(arrivalCover.id);
  const id = ++nextArrivalCoverId;
  arrivalCover = {
    id,
    ...request,
    phase: 'closed',
    closedAt: Date.now(),
  };
  publishArrivalCover();

  if (request.source === 'onboarding' && deferredDestination?.owner === request.owner) {
    scheduleDeferredArrivalFallback(
      request.owner!,
      ARRIVAL_HOME_PAINT_TIMEOUT_MS + ARRIVAL_OPEN_HOLD_MS + ARRIVAL_OPEN_DURATION_MS + 150,
    );
  }

  return new Promise(resolve => {
    closedResolvers.set(id, resolve);
    closedTimeouts.set(id, setTimeout(
      () => acknowledgeArrivalCoverClosed(id),
      ARRIVAL_HOME_PAINT_TIMEOUT_MS,
    ));
  });
}

export function acknowledgeArrivalCoverClosed(id: number): void {
  const resolve = closedResolvers.get(id);
  if (!resolve) return;
  closedResolvers.delete(id);
  const timeout = closedTimeouts.get(id);
  if (timeout) clearTimeout(timeout);
  closedTimeouts.delete(id);
  resolve();
}

export function recordArrivalCoverClosed(id: number): void {
  if (!arrivalCover || arrivalCover.id !== id) return;
  arrivalCover = { ...arrivalCover, closedAt: Date.now() };
  if (arrivalCover.source === 'onboarding' && arrivalCover.owner) {
    scheduleDeferredArrivalFallback(
      arrivalCover.owner,
      ARRIVAL_HOME_PAINT_TIMEOUT_MS + ARRIVAL_OPEN_HOLD_MS + ARRIVAL_OPEN_DURATION_MS + 150,
    );
  }
  publishArrivalCover();
  acknowledgeArrivalCoverClosed(id);
}

export function setArrivalCoverPhase(id: number, phase: ArrivalCoverPhase): void {
  if (!arrivalCover || arrivalCover.id !== id || arrivalCover.phase === phase) return;
  arrivalCover = { ...arrivalCover, phase };
  publishArrivalCover();
}

export function finishArrivalCover(id: number): void {
  if (!arrivalCover || arrivalCover.id !== id) return;
  acknowledgeArrivalCoverClosed(id);
  arrivalCover = null;
  publishArrivalCover();
}

export function shouldOpenArrivalDoors(
  homePainted: boolean,
  msSinceDoorsClosed: number,
): boolean {
  return homePainted || msSinceDoorsClosed >= ARRIVAL_HOME_PAINT_TIMEOUT_MS;
}

export function currentHomePaintAt(): number | null {
  return homePaintedAtMs;
}

export function currentHomePaintKey(): string | null {
  return homePaintedKey;
}

export function notifyHomeFirstPaint(key: string): void {
  homePaintedKey = key;
  homePaintedAtMs = Date.now();
  for (const listener of homePaintListeners) listener(key);
}

export function subscribeHomeFirstPaint(listener: (key: string) => void): () => void {
  homePaintListeners.add(listener);
  return () => homePaintListeners.delete(listener);
}
