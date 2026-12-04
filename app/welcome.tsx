import { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isLoaded } from 'expo-font';
import Animated, {
  Easing,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/contexts/AppContext';
import { AppButton } from '@/components/AppButton';
import { getUiTypeStyles, UI_TOKENS } from '@/constants/uiTokens';
import { logArrival } from '@/lib/arrivalCeremony';

const ONBOARDING_ETA_ENABLED = false;

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useApp();
  const reduceMotion = useReducedMotion();
  const bgScale = useSharedValue(reduceMotion ? 1 : 1.06);
  const type = getUiTypeStyles(isLoaded('CormorantGaramond_500Medium'), Platform.OS);

  useEffect(() => {
    logArrival('full-screen-view-background', {
      route: 'welcome',
      backgroundColor: UI_TOKENS.color.ink,
      gradientEndsAt: UI_TOKENS.color.ink,
    });
  }, []);

  useEffect(() => {
    if (isAuthenticated) router.replace('/');
  }, [isAuthenticated]);

  useEffect(() => {
    bgScale.value = reduceMotion
      ? 1
      : withTiming(1, { duration: 2400, easing: Easing.out(Easing.cubic) });
  }, [bgScale, reduceMotion]);

  const animatedBgStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bgScale.value }],
  }));
  const handleGetStarted = () => {
    logArrival('router-replace', { source: 'welcome', target: '/onboarding?guest=true' });
    router.replace('/onboarding?guest=true');
  };
  const handleSignIn = () => {
    logArrival('router-replace', { source: 'welcome', target: '/sign-in' });
    router.replace('/sign-in');
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, animatedBgStyle]}>
        <Image
          source={require('../assets/images/closet.jpg')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={300}
          accessibilityLabel="A carefully arranged wardrobe"
        />
      </Animated.View>
      <LinearGradient
        colors={['rgba(14,17,22,0.40)', 'rgba(14,17,22,0.02)', 'rgba(14,17,22,0.58)', UI_TOKENS.color.ink]}
        locations={[0, 0.2, 0.5, 0.74]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.content, { paddingTop: insets.top + 28, paddingBottom: Math.max(insets.bottom + 20, 34) }]}>
        <View style={styles.brand}>
          <Text style={styles.wordmark}>AMODKA</Text>
          <View style={styles.brandRule} />
        </View>

        <View style={styles.story}>
          <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(120).duration(800)}>
            <Text style={[styles.headline, { fontFamily: type.display.fontFamily }]}>
              Your wardrobe,{'\n'}considered.
            </Text>
          </Animated.View>
          <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(270).duration(800)}>
            <Text style={styles.subline}>Know it suits the occasion before you leave the house.</Text>
          </Animated.View>
          <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(420).duration(800)} style={styles.action}>
            <AppButton
              testID="welcome-get-started"
              label="Start your style profile"
              variant="primaryOnDark"
              buttonStyle={styles.primary}
              onPress={handleGetStarted}
            />
            <Text style={styles.caption}>
              {ONBOARDING_ETA_ENABLED ? 'Takes about 2 minutes · ' : ''}No account needed
            </Text>
          </Animated.View>
          <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(570).duration(800)} style={styles.signInRow}>
            <AppButton
              testID="welcome-sign-in"
              label="Already have an account?"
              accessibilityLabel="Already have an account? Sign in"
              variant="text"
              buttonStyle={styles.signInButton}
              labelStyle={styles.signInLabel}
              trailingAccessory={
                <View style={styles.signInEmphasis}>
                  <Text style={styles.signInEmphasisText}>Sign in</Text>
                  <View style={styles.signInUnderline} />
                </View>
              }
              onPress={handleSignIn}
            />
          </Animated.View>
        </View>

        <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(720).duration(800)} style={styles.privacy}>
          <Ionicons name="lock-closed-outline" size={14} color={UI_TOKENS.color.champagne} />
          <Text style={styles.privacyText}>Your wardrobe stays private, always</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: UI_TOKENS.color.ink },
  content: { flex: 1, paddingHorizontal: 28, justifyContent: 'space-between' },
  brand: { alignSelf: 'flex-start' },
  wordmark: {
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
    color: UI_TOKENS.color.ivory,
    letterSpacing: 5.5,
  },
  brandRule: { width: 24, height: 1, backgroundColor: UI_TOKENS.color.champagne, marginTop: 9 },
  story: { marginTop: 'auto', marginBottom: 30 },
  headline: {
    fontSize: 50,
    lineHeight: 50,
    fontWeight: '500',
    color: UI_TOKENS.color.ivory,
    letterSpacing: -1.2,
    marginBottom: 14,
  },
  subline: {
    maxWidth: 320,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 16,
    lineHeight: 24,
    color: 'rgba(246,242,234,0.92)',
    marginBottom: 27,
  },
  action: { gap: 11 },
  primary: { width: '100%', height: 58, borderRadius: 16 },
  caption: {
    fontFamily: UI_TOKENS.type.ui.regular,
    color: 'rgba(246,242,234,0.74)',
    textAlign: 'center',
    fontSize: 13,
  },
  signInRow: { marginTop: 13 },
  signInButton: { minHeight: 48, alignSelf: 'center', justifyContent: 'center' },
  signInLabel: {
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 14,
    color: UI_TOKENS.color.ivory,
  },
  signInEmphasis: { alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  signInEmphasisText: {
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 14,
    color: UI_TOKENS.color.ivory,
  },
  signInUnderline: { width: '100%', height: 1, backgroundColor: UI_TOKENS.color.champagne, marginTop: 1 },
  privacy: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  privacyText: {
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 12.5,
    color: 'rgba(246,242,234,0.70)',
  },
});
