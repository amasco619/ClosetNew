import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { router, useSegments } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '@/contexts/AppContext';
import { ArrivalDoors } from './ArrivalDoors';
import {
  arrivalDeadline,
  arrivalSeenKey,
  consumeFreshSignIn,
  currentHomePaintKey,
  isArrivalCeremonyDue,
  logArrival,
  pushDeferredArrivalDestination,
  subscribeHomeFirstPaint,
} from '@/lib/arrivalCeremony';

export function ArrivalCeremonyHost() {
  const { appReady, isLoading, isAuthenticated, authenticatedUserId, profile } = useApp();
  const segments = useSegments() as string[];
  const isHome = segments[0] === '(tabs)' && (segments.length === 1 || segments[1] === 'index');
  const owner = authenticatedUserId ?? '';
  const accountKey = owner ? `account:${owner}` : profile.isGuest ? 'guest' : 'signed-out';
  const [paint, setPaint] = useState(() => ({ key: currentHomePaintKey() }));
  const [doorsOwner, setDoorsOwner] = useState<string | null>(null);
  const handledPaint = useRef<typeof paint | null>(null);
  const currentAccount = useRef(accountKey);
  const finishCurrent = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    currentAccount.current = accountKey;
  }, [accountKey]);
  useEffect(() => subscribeHomeFirstPaint(key => setPaint({ key })), []);

  useEffect(() => {
    if (!isHome || !appReady || isLoading || paint.key !== accountKey) return;
    if (handledPaint.current === paint) return;
    handledPaint.current = paint;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setDoorsOwner(null);
      if (currentAccount.current !== accountKey) return;
      const destination = pushDeferredArrivalDestination(owner, path => {
        logArrival('router-push', { source: 'arrival-complete', target: path });
        router.push(path as Parameters<typeof router.push>[0]);
      });
      logArrival('arrival-finished', { destination });
    };
    finishCurrent.current = finish;
    const freshSignIn = Boolean(isAuthenticated && owner && consumeFreshSignIn(owner));
    if (!isArrivalCeremonyDue({
      userId: authenticatedUserId,
      isGuest: profile.isGuest === true,
      freshSignIn,
      alreadySeen: false,
    })) {
      finish();
      return;
    }

    // A slow device/storage operation cannot keep input covered indefinitely.
    const deadline = arrivalDeadline(owner) ?? Date.now() + 1100;
    const watchdog = setTimeout(finish, Math.max(0, deadline - Date.now()));
    const seenKey = arrivalSeenKey(owner);
    void AsyncStorage.getItem(seenKey).then(value => {
      if (finished || currentAccount.current !== accountKey) return;
      if (!isArrivalCeremonyDue({
        userId: owner, isGuest: false, freshSignIn, alreadySeen: value === '1',
      })) {
        finish();
        return;
      }
      // Issue the durable write as the ceremony starts, not in its completion callback.
      void AsyncStorage.setItem(seenKey, '1').catch(() => {
        logArrival('arrival-storage-write-failed');
        finish();
      });
      setDoorsOwner(owner);
      logArrival('arrival-start');
    }).catch(() => {
      logArrival('arrival-storage-read-failed');
      finish();
    });
    return () => {
      finished = true;
      clearTimeout(watchdog);
      setDoorsOwner(null);
    };
  }, [accountKey, appReady, authenticatedUserId, isAuthenticated, isHome, isLoading, owner, paint, profile.isGuest]);

  const onDone = useCallback(() => finishCurrent.current(), []);
  return isHome && doorsOwner === owner && doorsOwner !== null
    ? <ArrivalDoors onDone={onDone} /> : null;
}
