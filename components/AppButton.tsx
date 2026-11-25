import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  TextStyle,
  ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { UI_TOKENS } from '@/constants/uiTokens';

export type AppButtonVariant = 'primary' | 'primaryOnDark' | 'secondary' | 'text' | 'destructive';
export type AppButtonSize = 'regular' | 'compact';

type ButtonStatus = 'idle' | 'loading' | 'success' | 'error';

export interface AppButtonProps {
  label: string;
  loadingLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  onPress: () => void | boolean | Promise<unknown>;
  onDone?: () => void;
  onError?: (error: unknown) => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  disabled?: boolean;
  busy?: boolean;
  successHoldMs?: number;
  testID?: string;
  accessibilityLabel?: string;
  subLabel?: string;
  leadingAccessory?: React.ReactNode;
  trailingAccessory?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  buttonStyle?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
}

const AnimatedView = Animated.View;

function safelyHaptic(action: () => Promise<unknown>) {
  try {
    void action().catch(() => {});
  } catch {
    // Haptics are optional feedback and must not interrupt the action.
  }
}

export function AppButton({
  label,
  loadingLabel,
  successLabel,
  errorLabel = 'Action failed',
  onPress,
  onDone,
  onError,
  variant = 'primary',
  size = 'regular',
  disabled = false,
  busy = false,
  successHoldMs = UI_TOKENS.motion.successHold,
  testID,
  accessibilityLabel,
  subLabel,
  leadingAccessory,
  trailingAccessory,
  style,
  buttonStyle,
  labelStyle,
}: AppButtonProps) {
  const [status, setStatus] = useState<ButtonStatus>('idle');
  const [stitchVisible, setStitchVisible] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const mounted = useRef(true);
  const statusRef = useRef<ButtonStatus>('idle');
  const stitchVisibleRef = useRef(false);
  const stitchShownAt = useRef<number | null>(null);
  const externalBusyRef = useRef(false);
  const externalShowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const externalHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const progress = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const labelOffset = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  const setStatusSafely = (next: ButtonStatus) => {
    statusRef.current = next;
    if (mounted.current) setStatus(next);
  };

  const setStitchSafely = (visible: boolean) => {
    stitchVisibleRef.current = visible;
    if (mounted.current) setStitchVisible(visible);
  };

  const schedule = (callback: () => void, delay: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      callback();
    }, delay);
    timers.current.add(timer);
    return timer;
  };

  const clearTimer = (timer: ReturnType<typeof setTimeout> | null) => {
    if (timer === null) return;
    clearTimeout(timer);
    timers.current.delete(timer);
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const timer of timers.current) clearTimeout(timer);
      timers.current.clear();
      cancelAnimation(progress);
      cancelAnimation(labelOffset);
      cancelAnimation(shakeX);
      cancelAnimation(pressScale);
    };
  }, [labelOffset, pressScale, progress, shakeX]);

  useEffect(() => {
    const wasBusy = externalBusyRef.current;
    externalBusyRef.current = busy;
    if (busy) {
      clearTimer(externalHideTimer.current);
      externalHideTimer.current = null;
      if (statusRef.current !== 'idle') return;
      setStatusSafely('loading');
      externalShowTimer.current = schedule(() => {
        if (!mounted.current || !externalBusyRef.current || statusRef.current !== 'loading') return;
        stitchShownAt.current = Date.now();
        setStitchSafely(true);
      }, 250);
    } else if (wasBusy && statusRef.current === 'loading') {
      clearTimer(externalShowTimer.current);
      externalShowTimer.current = null;
      if (stitchVisibleRef.current && stitchShownAt.current !== null) {
        const remaining = 600 - (Date.now() - stitchShownAt.current);
        if (remaining > 0) {
          externalHideTimer.current = schedule(() => {
            if (!mounted.current || externalBusyRef.current) return;
            setStitchSafely(false);
            setStatusSafely('idle');
          }, remaining);
        } else {
          setStitchSafely(false);
          setStatusSafely('idle');
        }
      } else {
        setStatusSafely('idle');
      }
    }
  }, [busy]);

  useEffect(() => {
    if (status === 'loading' && stitchVisible) {
      labelOffset.value = withTiming(reduceMotion ? 0 : -5, {
        duration: reduceMotion ? 0 : UI_TOKENS.motion.labelShift,
        easing: Easing.out(Easing.cubic),
      });
      progress.value = 0;
      progress.value = reduceMotion
        ? withTiming(0.85, { duration: UI_TOKENS.motion.stitchLoop, easing: Easing.linear })
        : withRepeat(withTiming(1, { duration: UI_TOKENS.motion.stitchLoop, easing: Easing.linear }), -1, false);
      return;
    }
    if (status === 'success' && stitchVisible) {
      cancelAnimation(progress);
      progress.value = withTiming(1, { duration: UI_TOKENS.motion.success, easing: Easing.out(Easing.cubic) });
      labelOffset.value = 0;
      return;
    }
    if (status === 'idle' || status === 'error') {
      labelOffset.value = withTiming(0, { duration: reduceMotion ? 0 : UI_TOKENS.motion.press });
    }
  }, [labelOffset, progress, reduceMotion, status, stitchVisible]);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }, { translateX: shakeX.value }],
  }));
  const labelMotionStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: labelOffset.value }],
  }));
  const threadStyle = useAnimatedStyle(() => ({
    width: Math.max(0, trackWidth - 44) * progress.value,
  }));
  const needleStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion || status !== 'loading' || !stitchVisible ? 0 : 1,
    transform: [{ translateX: Math.max(0, trackWidth - 44) * progress.value - 12 }],
  }));

  const announce = (message: string) => {
    try {
      AccessibilityInfo.announceForAccessibility(message);
    } catch {
      // Accessibility announcements are best effort on hosts that do not expose them.
    }
  };

  const finishError = () => {
    if (!mounted.current) return;
    setStitchSafely(false);
    setStatusSafely('idle');
  };

  const handleError = (error: unknown) => {
    if (!mounted.current) return;
    safelyHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
    announce(errorLabel);
    try {
      onError?.(error);
    } catch {
      // Caller error handling is isolated from the shared visual error state.
    }
    setStatusSafely('error');
    if (stitchVisibleRef.current) {
      cancelAnimation(progress);
      labelOffset.value = withTiming(0, { duration: reduceMotion ? 0 : UI_TOKENS.motion.press });
    }
    if (reduceMotion) {
      finishError();
    } else {
      shakeX.value = withSequence(
        withTiming(4, { duration: 60 }),
        withTiming(-4, { duration: 60 }),
        withTiming(4, { duration: 60 }),
        withTiming(-4, { duration: 60 }),
        withTiming(0, { duration: 60 }),
      );
      schedule(finishError, 300);
    }
  };

  const handlePress = async () => {
    if (disabled || busy || statusRef.current !== 'idle') return;
    safelyHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

    let result: void | boolean | Promise<unknown>;
    try {
      result = onPress();
    } catch (error) {
      handleError(error);
      return;
    }
    if (!result || typeof (result as Promise<unknown>).then !== 'function') return;

    setStatusSafely('loading');
    const startedAt = Date.now();
    const showTimer = schedule(() => {
      if (!mounted.current || statusRef.current !== 'loading') return;
      stitchShownAt.current = Date.now();
      setStitchSafely(true);
    }, 250);

    try {
      const actionResult = await result;
      clearTimer(showTimer);
      if (!mounted.current) return;
      if (actionResult === false) {
        setStitchSafely(false);
        setStatusSafely('idle');
        return;
      }
      if (stitchVisibleRef.current && stitchShownAt.current !== null) {
        const visibleFor = Date.now() - stitchShownAt.current;
        if (visibleFor < 600) {
          await new Promise<void>(resolve => {
            schedule(resolve, 600 - visibleFor);
          });
        }
      } else if (Date.now() - startedAt >= 250) {
        setStitchSafely(true);
        stitchShownAt.current = Date.now();
        await new Promise<void>(resolve => schedule(resolve, 600));
      }
      if (!mounted.current) return;
      if (successLabel) {
        setStatusSafely('success');
        safelyHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
        announce(successLabel);
      } else {
        setStitchSafely(false);
        setStatusSafely('idle');
        if (successHoldMs === 0) onDone?.();
        return;
      }
      const done = () => {
        if (!mounted.current) return;
        onDone?.();
        if (!onDone) setStatusSafely('idle');
      };
      schedule(done, (reduceMotion ? 0 : UI_TOKENS.motion.success) + successHoldMs);
    } catch (error) {
      clearTimer(showTimer);
      handleError(error);
    }
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };
  const isBusy = status === 'loading' || busy;
  const isDisabled = disabled || busy || status !== 'idle';
  const hasStitch = variant === 'primary' || variant === 'primaryOnDark';
  const variantStyle = styles[variant];
  const isPrimaryVariant = variant === 'primary' || variant === 'primaryOnDark';
  const labelColor = disabled && isPrimaryVariant
    ? UI_TOKENS.color.muted
    : variant === 'primaryOnDark'
      ? UI_TOKENS.color.ink
      : variant === 'secondary'
        ? UI_TOKENS.color.navy
        : variant === 'text'
          ? UI_TOKENS.color.bronze
          : variant === 'destructive'
            ? UI_TOKENS.color.bordeaux
            : UI_TOKENS.color.ivory;
  const visibleLabel = status === 'loading'
    ? loadingLabel ?? (variant === 'destructive' ? 'Deleting…' : label)
    : status === 'success'
      ? successLabel ?? label
      : label;

  return (
    <AnimatedView style={[containerStyle, style]}>
      <Pressable
        testID={testID}
        onLayout={handleLayout}
        onPress={handlePress}
        onPressIn={() => {
          if (isDisabled || reduceMotion) return;
          pressScale.value = withSpring(0.98, { damping: 15, stiffness: 300 });
        }}
        onPressOut={() => {
          if (reduceMotion) return;
          pressScale.value = withSpring(1, { damping: 15, stiffness: 300 });
        }}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={status === 'success' ? successLabel ?? accessibilityLabel ?? label : accessibilityLabel ?? visibleLabel}
        accessibilityState={{ disabled: isDisabled, busy: isBusy }}
        style={[
          styles.base,
          styles[size],
          variantStyle,
          buttonStyle,
          disabled && isPrimaryVariant && styles.disabledPrimary,
          variant === 'destructive' && isBusy && styles.destructiveBusy,
        ]}
      >
        {leadingAccessory}
        <AnimatedView style={[styles.labelBlock, labelMotionStyle]}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, size === 'compact' && styles.compactLabel, { color: labelColor }, labelStyle]} numberOfLines={2}>
              {visibleLabel}
            </Text>
            {status === 'success' && successLabel && (
              <Ionicons name="checkmark-circle" size={18} color={labelColor} accessibilityElementsHidden />
            )}
          </View>
          {subLabel && status === 'idle' && <Text style={[styles.subLabel, { color: labelColor }]}>{subLabel}</Text>}
        </AnimatedView>
        {trailingAccessory}
        {isBusy && hasStitch && (
          <>
            <AnimatedView style={[styles.thread, threadStyle]}>
              <View style={styles.dashRow}>
                {Array.from({ length: 28 }, (_, index) => <View key={index} style={styles.dash} />)}
              </View>
            </AnimatedView>
            {!reduceMotion && (
              <AnimatedView style={[styles.needle, needleStyle]}>
                <Svg width={24} height={10} viewBox="0 0 24 10">
                  <Circle cx={3} cy={3} r={2} stroke={variant === 'primary' ? UI_TOKENS.color.champagne : UI_TOKENS.color.ink} strokeWidth={1.5} fill="none" />
                  <Path d="M5 4 L20 8 L23 9 L21 6 Z" fill={variant === 'primary' ? UI_TOKENS.color.champagne : UI_TOKENS.color.ink} />
                </Svg>
              </AnimatedView>
            )}
          </>
        )}
      </Pressable>
    </AnimatedView>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
    paddingHorizontal: 20,
  },
  regular: { height: 56, borderRadius: UI_TOKENS.radius.button },
  compact: { height: 48, borderRadius: UI_TOKENS.radius.button, paddingHorizontal: 16 },
  primary: { backgroundColor: UI_TOKENS.color.navy, borderWidth: 1, borderColor: UI_TOKENS.color.champagne },
  primaryOnDark: { backgroundColor: UI_TOKENS.color.champagne, borderWidth: 1, borderColor: UI_TOKENS.color.ink },
  secondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: UI_TOKENS.color.border },
  text: { backgroundColor: 'transparent', paddingHorizontal: 8 },
  destructive: { backgroundColor: 'transparent', borderWidth: 1, borderColor: UI_TOKENS.color.bordeaux },
  disabledPrimary: { backgroundColor: UI_TOKENS.color.sand, borderColor: UI_TOKENS.color.sand },
  destructiveBusy: { opacity: 0.55 },
  labelBlock: { alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 16, textAlign: 'center' },
  compactLabel: { fontSize: 15 },
  subLabel: { fontFamily: UI_TOKENS.type.ui.regular, fontSize: 11, marginTop: 2, opacity: 0.78 },
  thread: { position: 'absolute', left: 22, bottom: 11, height: 2, overflow: 'hidden' },
  dashRow: { flexDirection: 'row', gap: 5, height: 2 },
  dash: { width: 6, height: 2, backgroundColor: UI_TOKENS.color.champagne },
  needle: { position: 'absolute', left: 22, bottom: 7, width: 24, height: 10 },
});
