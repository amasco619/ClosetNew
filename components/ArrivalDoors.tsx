import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { UI_TOKENS } from '@/constants/uiTokens';
import {
  ARRIVAL_CROSSFADE_MS,
  logArrival,
  ARRIVAL_OPEN_DURATION_MS,
  ARRIVAL_OPEN_HOLD_MS,
  ARRIVAL_REDUCED_CEREMONY_FADE_MS,
  type ArrivalCoverPhase,
} from '@/lib/arrivalCeremony';

type ArrivalDoorsProps = {
  phase: ArrivalCoverPhase;
  onDone: () => void;
  onClosed: () => void;
  onOpenStart: () => void;
};

export function ArrivalDoors({ phase, onDone, onClosed, onOpenStart }: ArrivalDoorsProps) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const diamondOpacity = useSharedValue(0);
  const crossFadeOpacity = useSharedValue(1);
  const completed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closedReported = useRef(false);
  const onDoneRef = useRef(onDone);
  const onClosedRef = useRef(onClosed);
  const onOpenStartRef = useRef(onOpenStart);
  useLayoutEffect(() => {
    onDoneRef.current = onDone;
    onClosedRef.current = onClosed;
    onOpenStartRef.current = onOpenStart;
  }, [onClosed, onDone, onOpenStart]);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    if (timer.current) clearTimeout(timer.current);
    logArrival('doors-finished', { reducedMotion: Boolean(reduceMotion) });
    onDoneRef.current();
  }, [reduceMotion]);

  useEffect(() => {
    if (phase === 'closed') return;
    completed.current = false;
    logArrival('doors-started', { reducedMotion: Boolean(reduceMotion) });
    const fadeDuration = phase === 'crossfade'
      ? (reduceMotion ? 0 : ARRIVAL_CROSSFADE_MS)
      : ARRIVAL_REDUCED_CEREMONY_FADE_MS;
    const deadline = setTimeout(finish, phase === 'crossfade'
      ? fadeDuration + 100
      : (reduceMotion ? fadeDuration + 100 : ARRIVAL_OPEN_HOLD_MS + ARRIVAL_OPEN_DURATION_MS + 100));

    if (phase === 'crossfade' || reduceMotion) {
      onOpenStartRef.current();
      if (phase === 'opening') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const duration = phase === 'crossfade' ? fadeDuration : ARRIVAL_REDUCED_CEREMONY_FADE_MS;
      crossFadeOpacity.value = withTiming(0, { duration }, finished => {
        if (finished) runOnJS(finish)();
      });
    } else {
      diamondOpacity.value = withTiming(1, { duration: ARRIVAL_OPEN_HOLD_MS });
      timer.current = setTimeout(() => {
        onOpenStartRef.current();
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        diamondOpacity.value = withTiming(0, { duration: ARRIVAL_OPEN_DURATION_MS });
        progress.value = withTiming(1, {
          duration: ARRIVAL_OPEN_DURATION_MS,
          easing: Easing.out(Easing.quad),
        }, finished => {
          if (finished) runOnJS(finish)();
        });
      }, ARRIVAL_OPEN_HOLD_MS);
    }

    return () => {
      clearTimeout(deadline);
      if (timer.current) clearTimeout(timer.current);
      cancelAnimation(progress);
      cancelAnimation(diamondOpacity);
      cancelAnimation(crossFadeOpacity);
    };
  }, [crossFadeOpacity, diamondOpacity, finish, phase, progress, reduceMotion]);

  const leftDoorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -width * progress.value }],
  }), [width]);
  const rightDoorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: width * progress.value }],
  }), [width]);
  const diamondStyle = useAnimatedStyle(() => ({ opacity: diamondOpacity.value }));
  const crossFadeStyle = useAnimatedStyle(() => ({ opacity: crossFadeOpacity.value }));

  const handleSkip = () => {
    if (phase === 'closed') return;
    cancelAnimation(progress);
    cancelAnimation(diamondOpacity);
    cancelAnimation(crossFadeOpacity);
    finish();
  };

  return (
    <Pressable
      testID="arrival-doors"
      accessibilityRole="button"
      accessibilityLabel={phase === 'closed' ? undefined : 'Skip arrival animation'}
      accessibilityState={{ disabled: phase === 'closed' }}
      disabled={phase === 'closed'}
      onPress={handleSkip}
      onLayout={() => {
        if (phase !== 'closed' || closedReported.current) return;
        closedReported.current = true;
        onClosedRef.current();
      }}
      style={StyleSheet.absoluteFill}
    >
      {reduceMotion ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.ink, crossFadeStyle]} />
      ) : (
        <>
          <Animated.View style={[styles.door, styles.leftDoor, leftDoorStyle, crossFadeStyle]} />
          <Animated.View style={[styles.door, styles.rightDoor, rightDoorStyle, crossFadeStyle]} />
          <Animated.View pointerEvents="none" style={[styles.seam, diamondStyle]} />
          <Animated.View pointerEvents="none" style={[styles.diamond, diamondStyle]} />
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ink: { backgroundColor: UI_TOKENS.color.ink },
  door: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '50%',
    backgroundColor: UI_TOKENS.color.ink,
  },
  leftDoor: { left: 0 },
  rightDoor: { right: 0 },
  seam: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: UI_TOKENS.color.champagne,
    opacity: 0.9,
  },
  diamond: {
    position: 'absolute',
    width: 8,
    height: 8,
    left: '50%',
    top: '50%',
    marginLeft: -4,
    marginTop: -4,
    backgroundColor: UI_TOKENS.color.champagne,
    transform: [{ rotate: '45deg' }],
  },
});
