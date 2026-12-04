import { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { UI_TOKENS } from '@/constants/uiTokens';

export function useDelayedSkeleton(loading: boolean): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (loading) {
      if (visible) return;
      const timer = setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, 150);
      return () => clearTimeout(timer);
    }
    if (!visible) return;
    const remaining = Math.max(0, 300 - (Date.now() - shownAt.current));
    const timer = setTimeout(() => setVisible(false), remaining);
    return () => clearTimeout(timer);
  }, [loading, visible]);

  return visible;
}

type SkeletonProps = {
  visible: boolean;
  width: number;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Skeleton({
  visible,
  width,
  height,
  borderRadius = 8,
  style,
  testID,
}: SkeletonProps) {
  const reduceMotion = useReducedMotion();
  const shimmer = useSharedValue(0);
  const opacity = useSharedValue(visible ? 1 : 0);
  const [measuredWidth, setMeasuredWidth] = useState(width);

  useEffect(() => {
    cancelAnimation(shimmer);
    if (visible && !reduceMotion) {
      shimmer.value = withRepeat(withTiming(1, { duration: 1600 }), -1, false);
    } else {
      shimmer.value = 0;
    }
    return () => cancelAnimation(shimmer);
  }, [reduceMotion, shimmer, visible]);

  useEffect(() => {
    opacity.value = reduceMotion
      ? visible ? 1 : 0
      : withTiming(visible ? 1 : 0, { duration: 150 });
  }, [opacity, reduceMotion, visible]);

  const bandStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(shimmer.value, [0, 1], [-measuredWidth, measuredWidth]) }],
  }), [measuredWidth]);
  const opacityStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && nextWidth !== measuredWidth) setMeasuredWidth(nextWidth);
  };

  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      onLayout={handleLayout}
      style={[
        styles.block,
        { width, height, borderRadius },
        opacityStyle,
        style,
      ]}
    >
      {visible && !reduceMotion && (
        <Animated.View style={[styles.shimmerBand, { width: measuredWidth * 0.42 }, bandStyle]}>
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0)']}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  block: {
    overflow: 'hidden',
    backgroundColor: UI_TOKENS.color.sand,
  },
  shimmerBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: undefined,
  },
});
