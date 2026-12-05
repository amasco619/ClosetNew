import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useSegments } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '@/contexts/AppContext';
import { ArrivalDoors } from './ArrivalDoors';
import {
  consumeFreshSignIn,
  arrivalSeenKey,
  currentArrivalCover,
  currentHomePaintAt,
  currentHomePaintKey,
  finishArrivalCover,
  logArrivalSinceSignIn,
  pushDeferredArrivalDestination,
  recordArrivalCoverClosed,
  setArrivalCoverPhase,
  shouldOpenArrivalDoors,
  subscribeArrivalCover,
  subscribeHomeFirstPaint,
  ARRIVAL_HOME_PAINT_TIMEOUT_MS,
} from '@/lib/arrivalCeremony';

function matchesTargetRoute(targetPath: string, segments: string[]): boolean {
  const target = targetPath.split('?')[0].split('/').filter(Boolean);
  if (target.length === 0) return segments[0] === 'index';
  return target.every((segment, index) => segments[index] === segment);
}

export function ArrivalCeremonyHost() {
  const { authenticatedUserId, profile } = useApp();
  const segments = useSegments() as string[];
  const route = segments[0] ?? '';
  const isHome = route === '(tabs)' && (segments.length === 1 || segments[1] === 'index');
  const owner = authenticatedUserId ?? '';
  const accountKey = owner ? `account:${owner}` : profile.isGuest ? 'guest' : 'signed-out';
  const [paint, setPaint] = useState(() => ({ key: currentHomePaintKey() }));
  const [transition, setTransition] = useState(() => currentArrivalCover());
  const closedLogged = useRef<number | null>(null);
  const openStartedLogged = useRef<number | null>(null);
  const openEndedLogged = useRef<number | null>(null);
  const homePaintLogged = useRef<number | null>(null);

  useEffect(() => subscribeHomeFirstPaint(key => setPaint({ key })), []);
  useEffect(() => subscribeArrivalCover(setTransition), []);

  const finishCurrent = useCallback(() => {
    const active = currentArrivalCover();
    if (!active) return;
    if (openEndedLogged.current !== active.id) {
      openEndedLogged.current = active.id;
      logArrivalSinceSignIn('doors-open-end', active.signInSuccessAt, {
        source: active.source,
        mode: active.mode,
      });
    }
    finishArrivalCover(active.id);
    if (active.owner) {
      consumeFreshSignIn(active.owner);
      const destination = pushDeferredArrivalDestination(active.owner, path => {
        logArrivalSinceSignIn('router-push', active.signInSuccessAt, {
          source: 'arrival-complete',
          target: path,
        });
        router.push(path as Parameters<typeof router.push>[0]);
      });
      if (destination) {
        logArrivalSinceSignIn('arrival-finished', active.signInSuccessAt, { destination });
      }
    }
  }, []);

  useEffect(() => {
    if (!transition || transition.phase !== 'closed') return;
    const hasNavigated = matchesTargetRoute(transition.targetPath, segments);

    if (transition.mode === 'crossfade' && hasNavigated) {
      setArrivalCoverPhase(transition.id, 'crossfade');
      return;
    }

    // A sign-in whose profile still needs onboarding reveals that screen first.
    // Onboarding will close the cover again immediately before entering Home.
    if (transition.mode === 'ceremony' && transition.source === 'sign-in' && route === 'onboarding') {
      if (transition.owner) {
        void AsyncStorage.removeItem(arrivalSeenKey(transition.owner)).catch(() => {});
      }
      setArrivalCoverPhase(transition.id, 'crossfade');
      return;
    }

    const painted = transition.mode === 'ceremony'
      && isHome
      && paint.key === accountKey
      && currentHomePaintKey() === accountKey
      && (currentHomePaintAt() ?? 0) >= transition.closedAt;
    if (painted) {
      if (homePaintLogged.current !== transition.id) {
        homePaintLogged.current = transition.id;
        logArrivalSinceSignIn('home-painted', transition.signInSuccessAt, { accountKey });
      }
      setArrivalCoverPhase(transition.id, 'opening');
    }
  }, [accountKey, isHome, paint, route, segments, transition]);

  useEffect(() => {
    if (!transition) return;
    const paintedForTransition = isHome
      && paint.key === accountKey
      && currentHomePaintKey() === accountKey
      && (currentHomePaintAt() ?? 0) >= transition.closedAt;
    if (paintedForTransition && homePaintLogged.current !== transition.id) {
      homePaintLogged.current = transition.id;
      logArrivalSinceSignIn('home-painted', transition.signInSuccessAt, { accountKey });
    }
    if (transition.phase !== 'closed') return;
    const elapsed = Date.now() - transition.closedAt;
    const timeout = setTimeout(() => {
      const homePainted = transition.mode === 'ceremony'
        && isHome
        && currentHomePaintKey() === accountKey
        && (currentHomePaintAt() ?? 0) >= transition.closedAt;
      if (shouldOpenArrivalDoors(homePainted, Date.now() - transition.closedAt)) {
        if (!homePainted) {
          logArrivalSinceSignIn('safety-timeout', transition.signInSuccessAt, {
            source: transition.source,
            elapsedSinceDoorsClosedMs: Date.now() - transition.closedAt,
          });
          setArrivalCoverPhase(
            transition.id,
            transition.mode === 'ceremony' ? 'opening' : 'crossfade',
          );
        } else {
          setArrivalCoverPhase(transition.id, 'opening');
        }
      }
    }, Math.max(0, ARRIVAL_HOME_PAINT_TIMEOUT_MS - elapsed));
    return () => clearTimeout(timeout);
  }, [accountKey, isHome, paint.key, transition]);

  const onClosed = useCallback(() => {
    if (!transition || closedLogged.current === transition.id) return;
    closedLogged.current = transition.id;
    recordArrivalCoverClosed(transition.id);
    logArrivalSinceSignIn('doors-closed', transition.signInSuccessAt, {
      source: transition.source,
      mode: transition.mode,
    });
  }, [transition]);

  const onOpenStart = useCallback(() => {
    if (!transition || openStartedLogged.current === transition.id) return;
    openStartedLogged.current = transition.id;
    logArrivalSinceSignIn('doors-open-start', transition.signInSuccessAt, {
      source: transition.source,
      mode: transition.mode,
    });
  }, [transition]);

  const onDone = useCallback(() => finishCurrent(), [finishCurrent]);

  return transition ? (
    <ArrivalDoors
      key={transition.id}
      phase={transition.phase}
      onClosed={onClosed}
      onOpenStart={onOpenStart}
      onDone={onDone}
    />
  ) : null;
}
