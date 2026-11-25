import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import Svg, { Circle, Path } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { UI_COLORS, UI_MOTION, UI_RADIUS } from "@/constants/uiTokens";

export type AppButtonVariant =
  | "primary"
  | "primaryOnDark"
  | "secondary"
  | "text"
  | "destructive";

export interface AppButtonProps {
  label: string;
  onPress: () => void | boolean | Promise<void | boolean>;
  loadingLabel?: string;
  successLabel?: string;
  showSuccess?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  subLabel?: string;
  onDone?: () => void;
  onError?: (error: unknown) => void;
  variant?: AppButtonVariant;
  onDark?: boolean;
  disabled?: boolean;
  successHoldMs?: number;
  testID?: string;
  accessibilityLabel?: string;
  /** Keeps onboarding controls visually static while retaining normal press behavior. */
  static?: boolean;
}

type Status = "idle" | "loading" | "success" | "error";

const STITCH_DELAY_MS = 250;
const STITCH_MINIMUM_MS = 600;
const SUCCESS_HOLD_MS = 650;
const STITCHED_VARIANTS = new Set<AppButtonVariant>(["primary", "primaryOnDark"]);

function impactLight(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  } catch {
    // Haptics are best-effort on devices and platforms without support.
  }
}

export function AppButton({
  label,
  onPress,
  loadingLabel,
  successLabel,
  showSuccess = true,
  leadingIcon,
  trailingIcon,
  subLabel,
  onDone,
  onError,
  variant = "primary",
  onDark = false,
  disabled = false,
  successHoldMs = SUCCESS_HOLD_MS,
  testID,
  accessibilityLabel,
  static: staticMode = false,
}: AppButtonProps) {
  const reducedMotion = useReducedMotion();
  const [status, setStatus] = useState<Status>("idle");
  const [stitchVisible, setStitchVisible] = useState(false);
  const [threadRunning, setThreadRunning] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const mounted = useRef(true);
  const locked = useRef(false);
  const stitchWasShown = useRef(false);
  const stitchShownAt = useRef(0);
  const errorAnimationDone = useRef(false);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const pendingWaits = useRef<Set<() => void>>(new Set());
  const needleProgress = useSharedValue(0);
  const fillProgress = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const labelLift = useSharedValue(0);
  const shakeX = useSharedValue(0);

  const schedule = useCallback((callback: () => void, delay: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      callback();
    }, delay);
    timers.current.add(timer);
    return timer;
  }, []);

  const clearTimer = useCallback((timer: ReturnType<typeof setTimeout> | null) => {
    if (timer === null) return;
    clearTimeout(timer);
    timers.current.delete(timer);
  }, []);

  const wait = useCallback((delay: number) => new Promise<void>(resolve => {
    if (delay <= 0 || !mounted.current) {
      resolve();
      return;
    }
    const finish = () => {
      pendingWaits.current.delete(finish);
      resolve();
    };
    pendingWaits.current.add(finish);
    schedule(finish, delay);
  }), [schedule]);

  useEffect(() => {
    mounted.current = true;
    const activeTimers = timers.current;
    const activeWaits = pendingWaits.current;
    return () => {
      mounted.current = false;
      activeTimers.forEach(clearTimeout);
      activeTimers.clear();
      activeWaits.forEach(resolve => resolve());
      activeWaits.clear();
      cancelAnimation(needleProgress);
      cancelAnimation(fillProgress);
      cancelAnimation(pressScale);
      cancelAnimation(labelLift);
      cancelAnimation(shakeX);
    };
    // Reanimated SharedValues are stable for this component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetAfterError = useCallback(() => {
    if (!mounted.current) return;
    errorAnimationDone.current = true;
    setStatus("idle");
    if (!stitchWasShown.current) locked.current = false;
  }, []);

  useEffect(() => {
    if (!stitchVisible) {
      cancelAnimation(needleProgress);
      cancelAnimation(fillProgress);
      return;
    }

    if (status === "loading" && threadRunning && !reducedMotion) {
      // Reanimated SharedValue mutation starts the visible thread animation.
      // eslint-disable-next-line react-hooks/immutability
      needleProgress.value = 0;
      needleProgress.value = withRepeat(
        withTiming(1, { duration: UI_MOTION.durations.threadLoop, easing: Easing.linear }),
        -1,
        false,
      );
      return;
    }

    cancelAnimation(needleProgress);
    cancelAnimation(fillProgress);
    if (status === "loading" && threadRunning && reducedMotion) {
      // Reanimated SharedValue mutation starts the reduced-motion progress animation.
      // eslint-disable-next-line react-hooks/immutability
      fillProgress.value = 0;
      fillProgress.value = withRepeat(
        withTiming(1, { duration: UI_MOTION.durations.threadLoop, easing: Easing.linear }),
        -1,
        false,
      );
    } else if (status === "success") {
      fillProgress.value = withTiming(1, {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      });
    } else if (status === "error") {
      fillProgress.value = 0;
    } else {
      fillProgress.value = 0;
    }
    // Reanimated SharedValues are stable for this component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, status, stitchVisible, threadRunning]);

  useEffect(() => {
    // Reanimated SharedValue mutation drives the button-label animation.
    // eslint-disable-next-line react-hooks/immutability
    labelLift.value = withTiming(
      status === "loading" && stitchVisible && !reducedMotion ? -5 : 0,
      { duration: UI_MOTION.durations.standard, easing: Easing.out(Easing.cubic) },
    );
    // Reanimated SharedValue is stable for this component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, status, stitchVisible]);

  useEffect(() => {
    if (status !== "error") return;
    if (reducedMotion) {
      resetAfterError();
      return;
    }
    // Reanimated SharedValue mutation drives the error feedback animation.
    // eslint-disable-next-line react-hooks/immutability
    shakeX.value = withSequence(
      withTiming(-4, { duration: 50 }),
      withTiming(4, { duration: 50 }),
      withTiming(-4, { duration: 50 }),
      withTiming(4, { duration: 50 }),
      withTiming(0, { duration: 50 }),
      withTiming(-4, { duration: 50 }),
      withTiming(4, { duration: 50 }),
      withTiming(-4, { duration: 50 }),
      withTiming(4, { duration: 50 }),
      withTiming(0, { duration: 50 }, finished => {
        if (finished) runOnJS(resetAfterError)();
      }),
    );
    // Reanimated SharedValue is stable for this component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, resetAfterError, status]);

  const pressAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }, { translateX: shakeX.value }],
  }));
  const labelAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: labelLift.value }],
  }));
  const needleAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, trackWidth - 24) * needleProgress.value }],
    opacity: reducedMotion || status !== "loading" || !threadRunning ? 0 : 1,
  }), [reducedMotion, status, threadRunning, trackWidth]);
  const fillAnimatedStyle = useAnimatedStyle(() => ({
    width: trackWidth * fillProgress.value,
  }), [trackWidth]);

  const handlePress = useCallback(async () => {
    if (disabled || locked.current) return;
    impactLight();

    if (staticMode) {
      locked.current = true;
      try {
        await onPress();
      } catch (error) {
        onError?.(error);
      } finally {
        locked.current = false;
      }
      return;
    }

    locked.current = true;
    stitchWasShown.current = false;
    stitchShownAt.current = 0;
    errorAnimationDone.current = false;
    // Reanimated SharedValue writes initialise the animation for a new press.
    // eslint-disable-next-line react-hooks/immutability
    needleProgress.value = 0;
    // Reanimated SharedValue writes initialise the animation for a new press.
    // eslint-disable-next-line react-hooks/immutability
    fillProgress.value = 0;
    setStitchVisible(false);
    setThreadRunning(false);
    setStatus("loading");

    let stitchTimer: ReturnType<typeof setTimeout> | null = null;
    if (STITCHED_VARIANTS.has(variant)) {
      stitchTimer = schedule(() => {
        if (!mounted.current) return;
        stitchWasShown.current = true;
        stitchShownAt.current = Date.now();
        setStitchVisible(true);
        setThreadRunning(true);
      }, STITCH_DELAY_MS);
    }

    try {
      const result = await onPress();
      clearTimer(stitchTimer);
      stitchTimer = null;
      if (!mounted.current) return;

      if (result === false) {
        setThreadRunning(false);
        setStatus("idle");
        if (stitchWasShown.current) {
          await wait(Math.max(0, STITCH_MINIMUM_MS - (Date.now() - stitchShownAt.current)));
        }
        if (!mounted.current) return;
        setStitchVisible(false);
        stitchWasShown.current = false;
        locked.current = false;
        return;
      }

      if (!stitchWasShown.current) {
        setThreadRunning(false);
        setStitchVisible(false);
        if (successLabel != null) {
          setStatus("success");
          AccessibilityInfo.announceForAccessibility(successLabel);
          await wait(Math.max(0, successHoldMs));
          if (!mounted.current) return;
        }
        setStatus("idle");
        onDone?.();
        locked.current = false;
        stitchWasShown.current = false;
        return;
      }

      const minimumRemaining = Math.max(
        0,
        STITCH_MINIMUM_MS - (Date.now() - stitchShownAt.current),
      );
      setThreadRunning(false);
      if (!showSuccess) {
        await wait(minimumRemaining);
        if (!mounted.current) return;
        onDone?.();
        setStatus("idle");
        setStitchVisible(false);
        setThreadRunning(false);
        stitchWasShown.current = false;
        locked.current = false;
        return;
      }
      setStatus("success");
      AccessibilityInfo.announceForAccessibility(successLabel ?? label);
      await wait(Math.max(Math.max(0, successHoldMs), minimumRemaining));
      if (!mounted.current) return;

      onDone?.();
      setStatus("idle");
      setStitchVisible(false);
      setThreadRunning(false);
      stitchWasShown.current = false;
      locked.current = false;
    } catch (error) {
      clearTimer(stitchTimer);
      if (!mounted.current) return;
      setThreadRunning(false);
      setStatus("error");
      AccessibilityInfo.announceForAccessibility(accessibilityLabel ?? label);
      onError?.(error);
      if (stitchWasShown.current) {
        await wait(Math.max(0, STITCH_MINIMUM_MS - (Date.now() - stitchShownAt.current)));
      }
      if (!mounted.current) return;

      setStitchVisible(false);
      stitchWasShown.current = false;
      if (errorAnimationDone.current) locked.current = false;
      return;
    }
    // Reanimated SharedValues are stable for this component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    clearTimer,
    disabled,
    accessibilityLabel,
    label,
    onDone,
    onError,
    onPress,
    schedule,
    staticMode,
    successHoldMs,
    successLabel,
    variant,
    showSuccess,
    wait,
  ]);

  const variantStyle = onDark && variant === "secondary"
    ? {
      ...BUTTON_VARIANTS.secondary,
      container: { ...BUTTON_VARIANTS.secondary.container, borderColor: UI_COLORS.champagne },
      label: { color: UI_COLORS.ivory },
    }
    : onDark && variant === "text"
      ? { ...BUTTON_VARIANTS.text, label: { color: UI_COLORS.ivory } }
      : BUTTON_VARIANTS[variant];
  const currentLabel = status === "loading"
    ? variant === "destructive"
      ? "Deleting…"
      : loadingLabel ?? label
    : status === "success"
      ? successLabel ?? label
      : label;
  const hasStitch = stitchVisible && !staticMode && STITCHED_VARIANTS.has(variant);
  const pressDisabled = disabled || status === "loading";

  return (
    <Animated.View style={[styles.animatedRoot, pressAnimatedStyle]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ busy: status === "loading", disabled: pressDisabled }}
        disabled={pressDisabled}
        onPressIn={() => {
          if (disabled || locked.current) return;
          // Reanimated SharedValue writes are the intended press animation command.
          // eslint-disable-next-line react-hooks/immutability
          pressScale.value = withTiming(0.98, {
            duration: UI_MOTION.durations.quick,
            easing: Easing.out(Easing.cubic),
          });
        }}
        onPressOut={() => {
          // Reanimated SharedValue writes are the intended press animation command.
          // eslint-disable-next-line react-hooks/immutability
          pressScale.value = withTiming(1, {
            duration: UI_MOTION.durations.quick,
            easing: Easing.out(Easing.cubic),
          });
        }}
        onPress={handlePress}
        style={[
          styles.button,
          variantStyle.container,
          disabled && styles.disabled,
          status === "loading" && variant === "destructive" && styles.destructiveLoading,
        ]}
      >
        <View style={styles.labelRow}>
          {leadingIcon != null && (
            <View pointerEvents="none" accessibilityElementsHidden style={styles.leadingIcon}>
              {leadingIcon}
            </View>
          )}
          <View style={styles.labelColumn}>
            <Animated.Text
              numberOfLines={1}
              style={[styles.label, variantStyle.label, labelAnimatedStyle]}
            >
              {currentLabel}
            </Animated.Text>
            {subLabel != null && (
              <Text
                numberOfLines={1}
                style={[styles.subLabel, variantStyle.label]}
              >
                {subLabel}
              </Text>
            )}
          </View>
          {status === "success" && successLabel != null && (
            <Svg width={16} height={16} viewBox="0 0 16 16" accessibilityElementsHidden>
              <Path
                d="M3 8.2 6.4 11.5 13 4.8"
                fill="none"
                stroke={variantStyle.label.color}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          )}
          {trailingIcon != null && (
            <View pointerEvents="none" accessibilityElementsHidden style={styles.leadingIcon}>
              {trailingIcon}
            </View>
          )}
        </View>

        {hasStitch && (
          <View
            testID={testID ? `${testID}-stitch` : undefined}
            pointerEvents="none"
            style={styles.stitchTrack}
            onLayout={event => setTrackWidth(event.nativeEvent.layout.width)}
          >
            {trackWidth > 0 && (
              <Svg width={trackWidth} height={2} viewBox={`0 0 ${trackWidth} 2`}>
                <Path
                  d={`M0 1 H${trackWidth}`}
                  fill="none"
                  stroke={reducedMotion && status === "loading" ? "transparent" : variantStyle.stitch}
                  strokeWidth={2}
                  strokeDasharray={status === "success" || reducedMotion ? undefined : "6 5"}
                />
              </Svg>
            )}
            <Animated.View style={[styles.stitchFill, { backgroundColor: variantStyle.stitch }, fillAnimatedStyle]} />
            {!reducedMotion && status === "loading" && threadRunning && (
              <Animated.View
                testID={testID ? `${testID}-needle` : undefined}
                style={[styles.needle, needleAnimatedStyle]}
              >
                <Svg width={24} height={10} viewBox="0 0 24 10">
                  <Path d="M2 5 18 2.1 22 5 18 7.9Z" fill={variantStyle.stitch} />
                  <Circle cx={4} cy={5} r={1.15} fill={variantStyle.container.backgroundColor} />
                </Svg>
              </Animated.View>
            )}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const BUTTON_VARIANTS: Record<AppButtonVariant, {
  container: { backgroundColor: string; borderColor: string; borderWidth: number };
  label: { color: string };
  stitch: string;
}> = {
  primary: {
    container: { backgroundColor: UI_COLORS.navy, borderColor: UI_COLORS.navy, borderWidth: 1 },
    label: { color: UI_COLORS.ivory },
    stitch: UI_COLORS.champagne,
  },
  primaryOnDark: {
    container: { backgroundColor: UI_COLORS.champagne, borderColor: UI_COLORS.champagne, borderWidth: 1 },
    label: { color: UI_COLORS.ink },
    stitch: UI_COLORS.ink,
  },
  secondary: {
    container: { backgroundColor: "transparent", borderColor: UI_COLORS.border, borderWidth: 1 },
    label: { color: UI_COLORS.text },
    stitch: "transparent",
  },
  text: {
    container: { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 1 },
    label: { color: UI_COLORS.bronze },
    stitch: "transparent",
  },
  destructive: {
    container: { backgroundColor: "transparent", borderColor: UI_COLORS.bordeaux, borderWidth: 1 },
    label: { color: UI_COLORS.bordeaux },
    stitch: "transparent",
  },
};

const styles = StyleSheet.create({
  animatedRoot: {
    alignSelf: "stretch",
  },
  button: {
    height: 56,
    minHeight: 48,
    borderRadius: UI_RADIUS.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    overflow: "hidden",
  },
  disabled: {
    opacity: 0.48,
  },
  destructiveLoading: {
    opacity: 0.55,
  },
  labelRow: {
    minHeight: 22,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  leadingIcon: {
    alignItems: "center",
    justifyContent: "center",
  },
  labelColumn: {
    flexShrink: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 22,
    textAlign: "center",
  },
  subLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 15,
    opacity: 0.84,
    textAlign: "center",
  },
  stitchTrack: {
    position: "absolute",
    left: 22,
    right: 22,
    bottom: 11,
    height: 2,
  },
  stitchFill: {
    position: "absolute",
    top: 0,
    left: 0,
    height: 2,
  },
  needle: {
    position: "absolute",
    top: -4,
    left: 0,
    width: 24,
    height: 10,
  },
});
