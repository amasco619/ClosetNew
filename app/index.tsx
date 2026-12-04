import { useEffect, useRef } from 'react';
import { router } from 'expo-router';
import { View, StyleSheet, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '@/contexts/AppContext';
import Colors from '@/constants/colors';
import * as Linking from 'expo-linking';
import { createSessionFromUrl } from '../lib/auth';
import { NATIVE_OAUTH_CALLBACK_URL, isOAuthCallbackUrl } from '../lib/oauth-callback';
import { AmodkaErrorState } from '@/components/AmodkaErrorState';
import { reportError } from '@/shared/observability';

import { hasRequiredOnboardingFields } from '../shared/profile-personalization';
import { UI_TOKENS } from '@/constants/uiTokens';
import { hideArrivalSplash, logArrival } from '@/lib/arrivalCeremony';
import {
  AUTH_RETURN_TO_STORAGE_KEY,
  safeAuthReturnTo,
} from '@/lib/checkMyLookGate';

export default function IndexScreen() {
  const { profile, appReady, isLoading, startupError, retryInitialization, isAuthenticated } = useApp();
  const authReturnHandled = useRef(false);

  useEffect(() => {
    logArrival('app-index-render', { backgroundColor: UI_TOKENS.color.ivory });
  }, []);

  useEffect(() => {
    logArrival('app-ready-state', { appReady, isLoading });
    if (!isLoading) logArrival('is-loading-false', { appReady });
  }, [appReady, isLoading]);

  useEffect(() => {
    if (!startupError) return;
    logArrival('full-screen-view-background', {
      route: 'app-index-startup-error',
      backgroundColor: UI_TOKENS.color.ivory,
    });
  }, [startupError]);

  const url = Linking.useLinkingURL();
  useEffect(() => {
    if (url && isOAuthCallbackUrl(url, NATIVE_OAUTH_CALLBACK_URL)) {
      createSessionFromUrl(url, NATIVE_OAUTH_CALLBACK_URL).catch(error =>
        reportError(error, 'oauth_callback', { dependency: 'supabase_auth' }),
      );
    }
  }, [url]);

  useEffect(() => {
    if (!appReady) return;

    if (startupError) return;

    const navigateTo = (path: string) => {
      logArrival('router-replace', { source: 'app-index', target: path });
      router.replace(path as Parameters<typeof router.replace>[0]);
    };

    let cancelled = false;
    void (async () => {
      if (isAuthenticated && !authReturnHandled.current) {
        let pendingReturnTo: string | null = null;
        try {
          pendingReturnTo = await AsyncStorage.getItem(AUTH_RETURN_TO_STORAGE_KEY);
        } catch {
          // Continue through the ordinary signed-in route if local storage is unavailable.
        }
        const returnTo = safeAuthReturnTo(pendingReturnTo);
        if (cancelled) return;
        if (returnTo) {
          authReturnHandled.current = true;
          await AsyncStorage.removeItem(AUTH_RETURN_TO_STORAGE_KEY).catch(() => {});
          if (!cancelled) navigateTo(returnTo);
          return;
        }
      }
      if (cancelled) return;
      if (isAuthenticated) {
        if (profile.onboardingComplete && hasRequiredOnboardingFields(profile)) {
          navigateTo('/(tabs)');
        } else {
          navigateTo('/onboarding');
        }
        return;
      }

      if (profile.isGuest) {
        if (profile.onboardingComplete && hasRequiredOnboardingFields(profile)) {
          navigateTo('/(tabs)');
        } else {
          navigateTo('/onboarding?guest=true');
        }
        return;
      }

      navigateTo('/welcome');
    })();
    return () => { cancelled = true; };
  }, [appReady, startupError, isAuthenticated, profile]);

  if (startupError) {
    return (
      <View style={styles.container} onLayout={() => hideArrivalSplash('startup-error-drawn')}>
        <AmodkaErrorState type="network" onRetry={retryInitialization} />
      </View>
    );
  }

  return (
    <View
      style={styles.container}
      accessible={!appReady}
      accessibilityRole={!appReady ? 'progressbar' : undefined}
      accessibilityLabel={!appReady ? 'Preparing your wardrobe' : undefined}
      accessibilityLiveRegion={!appReady ? 'polite' : undefined}
      aria-live={!appReady ? 'polite' : undefined}
    >
      <View style={styles.content}>
        <Text style={styles.wordmark}>
          Amodka
        </Text>
        <View style={styles.accent} />
        <Text style={styles.tagline}>
          Your quiet-luxury stylist in your pocket
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: UI_TOKENS.color.ivory,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
  },
  wordmark: {
    fontFamily: 'Inter_700Bold',
    fontSize: 30,
    letterSpacing: -0.8,
    color: Colors.primary,
  },
  accent: {
    width: 32,
    height: 1.5,
    backgroundColor: Colors.secondary,
    marginTop: 10,
  },
  tagline: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    letterSpacing: 0,
    color: Colors.textSecondary,
    marginTop: 12,
  },
});
