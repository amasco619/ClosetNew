import { QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Linking from "expo-linking";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LuxuryFeedbackProvider } from "@/components/LuxuryFeedbackProvider";
import { queryClient } from "@/lib/query-client";
import { AppProvider, useApp } from "@/contexts/AppContext";
import { createSessionFromUrl } from "@/lib/auth";
import {
  NATIVE_OAUTH_CALLBACK_URL,
  buildOAuthRelayUrl,
  isOAuthCallbackUrl,
} from "@/lib/oauth-callback";
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { CormorantGaramond_500Medium } from "@expo-google-fonts/cormorant-garamond";
import { StatusBar } from "expo-status-bar";
import { migrateStorage } from "@/lib/database";
import { migrateWeatherStorage } from "@/constants/weather";
import { reportError } from "@/shared/observability";
import { useStartupFontDeadline } from "@/shared/startup-fonts";
import { bulkStagingDirectoryUri, sweepOldStagedPhotos } from "@/lib/bulkPhotoStaging";
import { dismissAllIfPossible } from "@/lib/navigation";
import { AddedLooksSheetHost } from "@/components/AddedLooksSheet";
import { ThemeProvider, DefaultTheme } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { UI_TOKENS } from "@/constants/uiTokens";
import { ArrivalDoors } from "@/components/ArrivalDoors";
import {
  arrivalSeenKey,
  consumeFreshSignIn,
  currentHomePaintKey,
  hideArrivalSplash,
  isArrivalCeremonyDue,
  logArrival,
  pushDeferredArrivalDestination,
  subscribeHomeFirstPaint,
} from "@/lib/arrivalCeremony";

SplashScreen.preventAutoHideAsync();

const FADE_OPTIONS = {
  animation: 'fade' as const,
  animationDuration: Platform.select({ android: 220, default: 220 }),
  animationTypeForReplace: 'push' as const,
};

const MODAL_OPTIONS = {
  presentation: 'modal' as const,
  animation: Platform.select({
    android: 'slide_from_bottom' as const,
    default: 'default' as const,
  }),
};

const arrivalNavigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: UI_TOKENS.color.ivory,
  },
};

function ArrivalCeremonyHost() {
  const {
    appReady,
    isLoading,
    isAuthenticated,
    authenticatedUserId,
    profile,
  } = useApp();
  const [homePaintKey, setHomePaintKey] = useState(currentHomePaintKey);
  const [doorsVisible, setDoorsVisible] = useState(false);
  const handledHomeKey = useRef<string | null>(null);
  const accountKey = authenticatedUserId
    ? `account:${authenticatedUserId}`
    : profile.isGuest ? 'guest' : 'signed-out';

  useEffect(() => subscribeHomeFirstPaint(setHomePaintKey), []);

  useEffect(() => {
    if (!appReady || isLoading || !homePaintKey || homePaintKey !== accountKey) return;
    if (handledHomeKey.current === homePaintKey) return;
    handledHomeKey.current = homePaintKey;

    const freshSignIn = Boolean(
      isAuthenticated &&
      authenticatedUserId &&
      consumeFreshSignIn(authenticatedUserId),
    );
    const finishWithoutCeremony = () => {
      pushDeferredArrivalDestination(path => router.push(path as Parameters<typeof router.push>[0]));
    };

    if (!isArrivalCeremonyDue({
      userId: authenticatedUserId,
      isGuest: profile.isGuest,
      freshSignIn,
      alreadySeen: false,
    })) {
      logArrival('doors-not-due', { accountKey, freshSignIn, isGuest: profile.isGuest });
      finishWithoutCeremony();
      return;
    }

    const seenKey = arrivalSeenKey(authenticatedUserId!);
    void AsyncStorage.getItem(seenKey).then(async value => {
      const due = isArrivalCeremonyDue({
        userId: authenticatedUserId,
        isGuest: profile.isGuest,
        freshSignIn,
        alreadySeen: value === '1',
      });
      if (!due) {
        logArrival('doors-not-due', { accountKey, alreadySeen: value === '1' });
        finishWithoutCeremony();
        return;
      }
      // Record at start so an interrupted animation is not replayed on this device.
      await AsyncStorage.setItem(seenKey, '1');
      logArrival('doors-due', { accountKey });
      setDoorsVisible(true);
    }).catch(error => {
      logArrival('doors-storage-error', { accountKey, message: String(error) });
      finishWithoutCeremony();
    });
  }, [accountKey, appReady, authenticatedUserId, homePaintKey, isAuthenticated, isLoading, profile.isGuest]);

  if (!doorsVisible) return null;
  return (
    <ArrivalDoors
      onDone={() => {
        setDoorsVisible(false);
        const destination = pushDeferredArrivalDestination(
          path => router.push(path as Parameters<typeof router.push>[0]),
        );
        logArrival('doors-on-done', { destination });
      }}
    />
  );
}

function RootLayoutNav() {
  const { authSessionEnded } = useApp();
  const segments = useSegments();
  const routeKey = segments.join('/');
  const isIndexRoute = segments.length === 0 || segments[0] === 'index';
  const isHomeRoute = segments[0] === '(tabs)' &&
    (segments.length === 1 || segments[1] === 'index');

  useEffect(() => {
    if (!authSessionEnded) return;
    // A confirmed session end must remove every private route from history.
    dismissAllIfPossible(router);
    logArrival('router-replace', { source: 'expired-auth-session', target: '/sign-in' });
    router.replace("/sign-in");
  }, [authSessionEnded]);

  useEffect(() => {
    logArrival('root-layout-render', {
      rootBackground: UI_TOKENS.color.ivory,
      navigationBackground: arrivalNavigationTheme.colors.background,
      route: routeKey || '/',
    });
  }, [routeKey]);

  useEffect(() => {
    if (isIndexRoute || isHomeRoute) return;
    hideArrivalSplash(`route:${routeKey || 'unknown'}`);
  }, [isHomeRoute, isIndexRoute, routeKey]);

  return (
    <ThemeProvider value={arrivalNavigationTheme}>
      <Stack
        screenOptions={{
          headerBackTitle: "Back",
          headerShown: false,
          contentStyle: { backgroundColor: UI_TOKENS.color.ivory },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="welcome" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="refinements" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="personal-intelligence" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="add-item" options={{ headerShown: false, gestureEnabled: false, ...MODAL_OPTIONS }} />
        <Stack.Screen name="bulk-review" options={{ headerShown: false, gestureEnabled: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="premium" options={{ headerShown: false, ...MODAL_OPTIONS }} />
        <Stack.Screen name="item-detail" options={{ headerShown: false, ...MODAL_OPTIONS }} />
        <Stack.Screen name="choose-30" options={{ headerShown: false, ...MODAL_OPTIONS }} />
        <Stack.Screen name="outfit-ideas" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="sign-in" options={{
          headerShown: false,
          presentation: 'fullScreenModal',
          animation: 'fade',
          animationDuration: 300,
        }} />
        <Stack.Screen name="privacy-policy" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="terms-of-service" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="auth/confirm" options={{ headerShown: false, ...FADE_OPTIONS }} />
        <Stack.Screen name="auth/update-password" options={{ headerShown: false, ...FADE_OPTIONS }} />
      </Stack>
      <AddedLooksSheetHost />
      <ArrivalCeremonyHost />
    </ThemeProvider>
  );
}

function BulkPhotoStagingJanitor() {
  const { appReady, isLoading, startupError, dataUnavailable, wardrobeItems } = useApp();
  const sweptRef = useRef(false);

  useEffect(() => {
    if (sweptRef.current || !appReady || isLoading || startupError || dataUnavailable) return;
    const directoryUri = bulkStagingDirectoryUri(FileSystem.cacheDirectory);
    if (!directoryUri) return;
    sweptRef.current = true;
    void sweepOldStagedPhotos(directoryUri, {
      readDirectory: uri => FileSystem.readDirectoryAsync(uri),
      getInfo: async uri => {
        const info = await FileSystem.getInfoAsync(uri);
        if (!info.exists) return { exists: false };
        return {
          exists: true,
          size: info.size,
          modificationTime: info.modificationTime,
        };
      },
      delete: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
      protectedUris: new Set(wardrobeItems.map(item => item.photoUri)),
    }).catch(() => {
      sweptRef.current = false;
    });
  }, [appReady, isLoading, startupError, dataUnavailable, wardrobeItems]);

  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    CormorantGaramond_500Medium,
  });
  const fontDeadlineReached = useStartupFontDeadline(fontsLoaded, fontError);

  // One-shot storage key migration (Phase 5A.1 — AuraCloset → Amodka rebrand).
  // Must run before any component reads the renamed keys.
  useEffect(() => {
    migrateStorage().catch((error) => reportError(error, "storage_migration"));
    migrateWeatherStorage().catch((error) => reportError(error, "weather_migration"));
  }, []);

  // Expo Go OAuth relay — runs on the web page that loads inside
  // ASWebAuthenticationSession after Google/Apple auth completes.
  //
  // Flow: signInWithGoogle (native, Expo Go) passes
  //   redirectTo = "https://<domain>?nativeCallback=exp://<devserver>"
  // Supabase validates the base domain (strips query params) and redirects to:
  //   https://<domain>?nativeCallback=exp://<devserver>&code=xxx
  // That page loads here.  We immediately set window.location to the exp:// URL
  // so ASWebAuthenticationSession (callbackURLScheme = 'exp') can intercept it
  // and resolve openAuthSessionAsync in the native app.
  // detectSessionInUrl is disabled (lib/supabase.ts) while nativeCallback is
  // present so Supabase doesn't race to consume the PKCE code first.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const nativeCallback = params.get('nativeCallback');
    const code = params.get('code');
    if (!nativeCallback || !code) return;
    // Only relay to known app schemes — never open arbitrary URLs.
    const decoded = decodeURIComponent(nativeCallback);
    const type = params.get('type');
    const relayUrl = buildOAuthRelayUrl(decoded, code, type, window.location.host);
    if (!relayUrl) return;
    window.location.href = relayUrl;
  }, []);

  // Android cold-start deep-link handler.
  //
  // When the user taps "Sign in with Google", the app opens the full Chrome
  // browser via Linking.openURL and attaches a Linking.addEventListener to
  // catch the amodka:// callback.  That works as long as the app process
  // stays alive in the background.
  //
  // On memory-constrained Android devices the OS can kill the background app
  // process while Chrome is in the foreground.  When Google auth completes and
  // Chrome follows the amodka:// redirect, Android relaunches the app as a
  // fresh process — the Linking event listener in auth.ts is never attached.
  //
  // In that scenario Linking.getInitialURL() returns the deep-link URL at
  // startup.  We detect the OAuth params here and exchange the PKCE code,
  // giving the user a seamless sign-in even after a cold restart.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Linking.getInitialURL().then((url) => {
      if (!url) return;
      if (!isOAuthCallbackUrl(url, NATIVE_OAUTH_CALLBACK_URL)) return;
      createSessionFromUrl(url, NATIVE_OAUTH_CALLBACK_URL).catch((error) =>
        reportError(error, "oauth_callback", { dependency: "supabase_auth" }),
      );
    });
  }, []);

  if (!fontsLoaded && !fontError && !fontDeadlineReached) return null;

  return (
    <ErrorBoundary onError={(error, stackTrace) =>
      reportError(error, "react_render", { errorType: stackTrace ? "ReactError" : undefined })
    }>
      <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1, backgroundColor: UI_TOKENS.color.ivory }}>
          <KeyboardProvider>
            <AppProvider>
              <LuxuryFeedbackProvider>
                <StatusBar style="dark" />
                <BulkPhotoStagingJanitor />
                <RootLayoutNav />
              </LuxuryFeedbackProvider>
            </AppProvider>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
