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
import { logArrival } from '@/lib/arrivalCeremony';

type ArrivalDoorsProps = {
  onDone: () => void;
};

export function ArrivalDoors({ onDone }: ArrivalDoorsProps) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const diamondOpacity = useSharedValue(0);
  const crossFadeOpacity = useSharedValue(1);
  const completed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDoneRef = useRef(onDone);
  useLayoutEffect(() => { onDoneRef.current = onDone; }, [onDone]);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    if (timer.current) clearTimeout(timer.current);
    logArrival('doors-finished', { reducedMotion: Boolean(reduceMotion) });
    onDoneRef.current();
  }, [reduceMotion]);

  useEffect(() => {
    completed.current = false;
    logArrival('doors-started', { reducedMotion: Boolean(reduceMotion) });
    const deadline = setTimeout(finish, 1050);

    if (reduceMotion) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      crossFadeOpacity.value = withTiming(0, { duration: 200 }, finished => {
        if (finished) runOnJS(finish)();
      });
    } else {
      diamondOpacity.value = withTiming(1, { duration: 250 });
      timer.current = setTimeout(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        diamondOpacity.value = withTiming(0, { duration: 650 });
        progress.value = withTiming(1, {
          duration: 650,
          easing: Easing.out(Easing.quad),
        }, finished => {
          if (finished) runOnJS(finish)();
        });
      }, 250);
    }

    return () => {
      clearTimeout(deadline);
      if (timer.current) clearTimeout(timer.current);
      cancelAnimation(progress);
      cancelAnimation(diamondOpacity);
      cancelAnimation(crossFadeOpacity);
    };
  }, [crossFadeOpacity, diamondOpacity, finish, progress, reduceMotion]);

  const leftDoorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -width * progress.value }],
  }), [width]);
  const rightDoorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: width * progress.value }],
  }), [width]);
  const diamondStyle = useAnimatedStyle(() => ({ opacity: diamondOpacity.value }));
  const crossFadeStyle = useAnimatedStyle(() => ({ opacity: crossFadeOpacity.value }));

  const handleSkip = () => {
    cancelAnimation(progress);
    cancelAnimation(diamondOpacity);
    cancelAnimation(crossFadeOpacity);
    finish();
  };

  return (
    <Pressable
      testID="arrival-doors"
      accessibilityRole="button"
      accessibilityLabel="Skip arrival animation"
      onPress={handleSkip}
      style={StyleSheet.absoluteFill}
    >
      {reduceMotion ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.ink, crossFadeStyle]} />
      ) : (
        <>
          <Animated.View style={[styles.door, styles.leftDoor, leftDoorStyle]} />
          <Animated.View style={[styles.door, styles.rightDoor, rightDoorStyle]} />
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
