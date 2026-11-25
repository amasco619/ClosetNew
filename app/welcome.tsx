import { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  FadeInDown,
  FadeInUp,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import { UI_COLORS } from '@/constants/uiTokens';
import { useApp } from '@/contexts/AppContext';
import { AppButton } from '@/components/AppButton';

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useApp();
  const bgScale = useSharedValue(1);

  useEffect(() => {
    bgScale.value = withRepeat(
      withTiming(1.07, { duration: 14000, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [bgScale]);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace('/');
    }
  }, [isAuthenticated]);

  const animatedBgStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bgScale.value }],
  }));

  const handleGetStarted = () => {
    router.replace('/onboarding?guest=true');
  };

  const handleSignIn = () => {
    router.replace('/sign-in');
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      {/* Atmospheric Background — Ken Burns slow breathing */}
      <Animated.View style={[StyleSheet.absoluteFill, animatedBgStyle]}>
        <Image
          source={require('../assets/images/closet.jpg')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={300}
        />
      </Animated.View>

      {/* Luxury gradient scrim — preserves ceiling warmth, creates legible bottom zone */}
      <LinearGradient
        colors={[Colors.navyScrimTop, Colors.navyScrimMid, Colors.navyScrimBottom]}
        locations={[0, 0.5, 0.88]}
        style={StyleSheet.absoluteFill}
      />

      {/* Foreground UI */}
      <View
        style={[
          styles.content,
          {
            paddingTop: insets.top + 20,
            paddingBottom: Math.max(insets.bottom + 28, 52),
          },
        ]}
      >
        {/* Brand Header */}
        <Animated.View entering={FadeInDown.delay(80).duration(280)} style={styles.headerGroup}>
          <Text style={styles.microLabel}>A M O D K A</Text>
          <Text style={styles.headline}>Your quiet-luxury{'\n'}stylist in your pocket.</Text>
          <Text style={styles.tagline}>Your private dressing room, always curated.</Text>
        </Animated.View>

        {/* Action Stack */}
        <View style={styles.buttonStack}>
          <Animated.View entering={FadeInDown.delay(200).duration(280)}>
            <AppButton
              label="Get started"
              subLabel="No account required"
              leadingIcon={<Ionicons name="sparkles-outline" size={19} color={UI_COLORS.ink} />}
              variant="primaryOnDark"
              static
              onPress={handleGetStarted}
            />
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(280).duration(280)}>
            <AppButton
              label="I already have an account"
              leadingIcon={<Ionicons name="person-outline" size={19} color={UI_COLORS.ivory} />}
              variant="secondary"
              onDark
              static
              onPress={handleSignIn}
            />
          </Animated.View>
        </View>

        {/* Privacy footer */}
        <Animated.View entering={FadeInUp.delay(360).duration(280)} style={styles.footerRow}>
          <Ionicons name="lock-closed-outline" size={11} color="rgba(255,255,255,0.35)" />
          <Text style={styles.footerText}>Your wardrobe stays private, always</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.primary,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'flex-end',
  },
  headerGroup: {
    marginBottom: 36,
  },
  microLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: Colors.secondary,
    letterSpacing: 4.5,
    marginBottom: 14,
    textTransform: 'uppercase',
  },
  headline: {
    fontFamily: 'Inter_700Bold',
    fontSize: 34,
    color: '#FFFFFF',
    lineHeight: 40,
    letterSpacing: -0.8,
    marginBottom: 10,
  },
  tagline: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: 'rgba(255,255,255,0.65)',
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  buttonStack: {
    gap: 12,
    marginBottom: 20,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: 'rgba(255,255,255,0.35)',
    letterSpacing: 0.1,
  },
});
