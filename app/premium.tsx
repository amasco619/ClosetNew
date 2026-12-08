import { AccessibilityInfo, Linking, StyleSheet, Text, View, ScrollView, Pressable, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import SwipeToDismiss from '@/components/SwipeToDismiss';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useApp } from '@/contexts/AppContext';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { ApiRequestError, authenticatedApiRequest } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';
import { AppButton } from '@/components/AppButton';
import { UI_TOKENS } from '@/constants/uiTokens';
import {
  CHECK_LOOK_FREE_VERDICTS_PER_DAY,
  CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY,
} from '@/constants/checkLookConfig';
import * as React from 'react';
import {
  type BillingPlan,
  type BillingPlanOption,
  RevenueCatBillingError,
  getBillingAvailability,
  getBillingErrorCategory,
  getBillingPlans,
  presentRevenueCatCustomerCenter,
  purchaseBillingPlan,
  restoreBillingPurchases,
  setRevenueCatIdentity,
} from '@/lib/revenuecat';

const PREMIUM_PREVIEW_ENABLED = false;
const PREMIUM_PREVIEW_STATES = [
  'Loading', 'Ready', 'Purchasing', 'Verified', 'Pending', 'Cancelled', 'Failed',
  'Restore busy', 'Restore not verified', 'Premium active', 'Fallback',
  'Not signed in', 'Entitlement unavailable',
] as const;
type PremiumPreviewState = typeof PREMIUM_PREVIEW_STATES[number];
const PREMIUM_THEME_VARIANT: 'dark' | 'ivory' = 'ivory';
const PREMIUM_THEMES = {
  dark: {
    statusBar: 'light' as const,
    background: UI_TOKENS.color.ink,
    text: UI_TOKENS.color.ivory,
    textSoft: '#D7D1C6',
    muted: '#C5C0B7',
    accent: UI_TOKENS.color.champagne,
    hairline: 'rgba(205, 180, 142, 0.32)',
    subtleLine: 'rgba(246, 242, 234, 0.16)',
    selection: 'rgba(205, 180, 142, 0.10)',
    errorLine: 'rgba(110, 36, 51, 0.92)',
    errorText: '#E8DDD5',
    skeleton: '#252A31',
    handle: UI_TOKENS.color.champagne,
    shadow: UI_TOKENS.color.ink,
    primaryButtonVariant: 'primaryOnDark' as const,
    secondaryButtonText: UI_TOKENS.color.ivory,
    secondaryButtonBorder: UI_TOKENS.color.champagne,
  },
  ivory: {
    statusBar: 'dark' as const,
    background: '#F6F2EA',
    text: UI_TOKENS.color.ink,
    textSoft: '#33363D',
    muted: UI_TOKENS.color.muted,
    accent: UI_TOKENS.color.bronze,
    hairline: UI_TOKENS.color.border,
    subtleLine: 'rgba(14, 17, 22, 0.12)',
    selection: UI_TOKENS.color.sand,
    errorLine: UI_TOKENS.color.bordeaux,
    errorText: '#5F2630',
    skeleton: '#E7E0D5',
    handle: UI_TOKENS.color.bronze,
    shadow: UI_TOKENS.color.ink,
    primaryButtonVariant: 'primary' as const,
    secondaryButtonText: UI_TOKENS.color.navy,
    secondaryButtonBorder: UI_TOKENS.color.border,
  },
} as const;
const PREMIUM_THEME = PREMIUM_THEMES[PREMIUM_THEME_VARIANT];

const COMPARISON_GROUPS = [
  {
    title: 'Your looks',
    rows: [
      { feature: 'Looks per occasion', free: '2', premium: '4' },
      { feature: 'Occasions', free: 'The core set', premium: 'Adds 6 more', detail: 'Adds Interview, Wedding, Traditional, Travel, Resort and Night Out.' },
    ],
  },
  {
    title: 'Your wardrobe',
    rows: [
      { feature: 'Pieces styled', free: '30', premium: '2,000' },
      { feature: 'Photo clean-up', free: '20 in total', premium: 'Unlimited' },
    ],
  },
  {
    title: 'Your insights',
    rows: [
      {
        feature: 'Deep Diagnostics',
        free: 'Not included',
        premium: 'Included',
        detail: 'Wardrobe health score, colour palette analysis, scenario coverage and priority gaps.',
      },
      { feature: 'Wear Log', free: '7 days', premium: 'Full history', detail: 'Includes cost per wear.' },
      { feature: 'Blueprint', free: 'Basic', premium: 'Adds more', detail: 'Close matches and shopping guidance.' },
      { feature: 'Pair learning', free: 'Not included', premium: 'Included', detail: 'Learns which pieces you love together.' },
    ],
  },
];

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const sheetScrollTopRef = React.useRef(0);
  const {
    isPremium, isAuthenticated, authenticatedUserId, entitlementUnavailable, refreshPremiumEntitlement,
  } = useApp();
  const [billingUserId, setBillingUserId] = React.useState<string | null>(null);
  const [plans, setPlans] = React.useState<BillingPlanOption[]>([]);
  const [serverBillingReady, setServerBillingReady] = React.useState(false);
  const [billingReadinessRetry, setBillingReadinessRetry] = React.useState(0);
  const [selectedPlan, setSelectedPlan] = React.useState<BillingPlan>('monthly');
  const [loadingPlans, setLoadingPlans] = React.useState(false);
  const [working, setWorking] = React.useState(false);
  const [billingMessage, setBillingMessage] = React.useState<string | null>(null);
  const [billingMessageIsError, setBillingMessageIsError] = React.useState(false);
  const [showStoreSubscriptionsLink, setShowStoreSubscriptionsLink] = React.useState(false);
  const [previewState, setPreviewState] = React.useState<PremiumPreviewState>('Loading');
  const [previewOutcome, setPreviewOutcome] = React.useState<'Verified' | 'Pending' | 'Cancelled' | 'Failed'>('Verified');
  const previewPlans = __DEV__ && PREMIUM_PREVIEW_ENABLED ? [
    {
      plan: 'monthly' as const, productId: 'preview-monthly', localizedPrice: '$0.00',
      trialDescription: null, package: { product: { price: 1, currencyCode: 'USD' } },
    },
    {
      plan: 'annual' as const, productId: 'preview-annual', localizedPrice: '$0.00',
      trialDescription: null, package: { product: { price: 8, currencyCode: 'USD' } },
    },
  ] as BillingPlanOption[] : [];
  const visiblePlans = __DEV__ && PREMIUM_PREVIEW_ENABLED &&
    (previewState === 'Ready' || previewState === 'Purchasing') ? previewPlans : plans;
  const displayPremium = __DEV__ && PREMIUM_PREVIEW_ENABLED
    ? previewState === 'Premium active'
    : isPremium;
  const displayAuthenticated = __DEV__ && PREMIUM_PREVIEW_ENABLED
    ? previewState !== 'Not signed in'
    : isAuthenticated;
  const selectedPlanRef = React.useRef(selectedPlan);
  const currentIdentityRef = React.useRef({
    userId: isAuthenticated ? authenticatedUserId : null,
    generation: 0,
  });
  const currentUserId = isAuthenticated ? authenticatedUserId : null;
  React.useLayoutEffect(() => {
    if (currentIdentityRef.current.userId !== currentUserId) {
      currentIdentityRef.current = {
        userId: currentUserId,
        generation: currentIdentityRef.current.generation + 1,
      };
    }
  }, [currentUserId]);
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const availability = __DEV__ && PREMIUM_PREVIEW_ENABLED
    ? { available: false, reason: 'expo_go' as const }
    : getBillingAvailability();

  const isCurrentBillingIdentity = React.useCallback((userId: string, generation: number) =>
    currentIdentityRef.current.userId === userId &&
    currentIdentityRef.current.generation === generation, []);

  const assertAuthenticatedBillingIdentity = React.useCallback(async (userId: string, generation: number) => {
    if (!isCurrentBillingIdentity(userId, generation)) {
      throw new RevenueCatBillingError('identity_changed');
    }
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || session?.user.id !== userId || !isCurrentBillingIdentity(userId, generation)) {
      throw new RevenueCatBillingError('identity_changed');
    }
  }, [isCurrentBillingIdentity]);

  const isServerBillingReady = async (): Promise<boolean> => {
    try {
      const response = await authenticatedApiRequest('GET', '/api/user/billing/readiness');
      const readiness: unknown = await response.json();
      return typeof readiness === 'object' && readiness !== null &&
        'ready' in readiness && readiness.ready === true;
    } catch {
      return false;
    }
  };

  React.useEffect(() => {
    let mounted = true;
    const identityGeneration = currentIdentityRef.current.generation;
    const expectedUserId = authenticatedUserId;
    const loadPlans = async () => {
      if (__DEV__ && PREMIUM_PREVIEW_ENABLED) {
        setLoadingPlans(false);
        return;
      }
      if (!isAuthenticated || !expectedUserId) {
        setBillingUserId(null);
        setPlans([]);
        setServerBillingReady(false);
        setLoadingPlans(false);
        setBillingMessage('Sign in to your Amodka account to subscribe or restore purchases.');
        setBillingMessageIsError(false);
        return;
      }
      setLoadingPlans(true);
      setServerBillingReady(false);
      setBillingMessage(null);
      try {
        const userId = expectedUserId;
        setBillingUserId(userId);
        await assertAuthenticatedBillingIdentity(userId, identityGeneration);
        const serverReady = await isServerBillingReady();
        await assertAuthenticatedBillingIdentity(userId, identityGeneration);
        if (!serverReady) {
          if (!mounted || !isCurrentBillingIdentity(userId, identityGeneration)) return;
          setPlans([]);
          setBillingMessage('Amodka billing is not currently ready. Purchases are disabled until billing setup is complete. Please try again later.');
          setBillingMessageIsError(true);
          return;
        }
        if (!mounted || !isCurrentBillingIdentity(userId, identityGeneration)) return;
        setServerBillingReady(true);
        await setRevenueCatIdentity(userId);
        const options = await getBillingPlans(userId);
        if (!mounted || !isCurrentBillingIdentity(userId, identityGeneration)) return;
        setBillingUserId(userId);
        setPlans(options);
        if (!options.some(option => option.plan === selectedPlanRef.current) && options.length) {
          selectedPlanRef.current = options[0].plan;
          setSelectedPlan(options[0].plan);
        }
        if (!options.length) {
          setBillingMessage('Subscription plans are not configured for this store yet.');
        }
      } catch (error) {
        if (!mounted || !expectedUserId ||
            !isCurrentBillingIdentity(expectedUserId, identityGeneration)) return;
        const category = getBillingErrorCategory(error);
        if (category === 'identity_changed') return;
        const unavailableReason = getBillingAvailability().reason;
        const message = category === 'wrong_account'
          ? 'This RevenueCat subscription is associated with another Amodka account. Sign in to the original account or contact support.'
          : category === 'unavailable'
          ? unavailableReason === 'expo_go'
            ? 'Purchases are available in a native development or store build, not Expo Go.'
            : unavailableReason === 'missing_configuration'
              ? 'Store subscriptions are not configured in this app build yet.'
              : 'Purchases are temporarily unavailable. Please try again later.'
          : category === 'configuration'
            ? 'Subscription configuration is incomplete. Please try again later.'
            : category === 'network'
              ? 'We couldn’t load store pricing. Check your connection and try again.'
              : 'Subscription plans could not be loaded. Please try again.';
        setPlans([]);
        setBillingMessage(message);
        setBillingMessageIsError(category !== 'unavailable');
      } finally {
        if (mounted && expectedUserId &&
            isCurrentBillingIdentity(expectedUserId, identityGeneration)) setLoadingPlans(false);
      }
    };
    void loadPlans();
    return () => { mounted = false; };
  }, [isAuthenticated, authenticatedUserId, billingReadinessRetry, assertAuthenticatedBillingIdentity, isCurrentBillingIdentity]);

  const reconcileThenCheckServerAccess = async (userId: string, generation: number) => {
    await assertAuthenticatedBillingIdentity(userId, generation);
    try {
      await authenticatedApiRequest('POST', '/api/user/entitlements/reconcile');
    } catch (error) {
      await assertAuthenticatedBillingIdentity(userId, generation);
      if (error instanceof ApiRequestError && error.status === 409) {
        throw new RevenueCatBillingError('wrong_account');
      }
      throw error;
    }
    await assertAuthenticatedBillingIdentity(userId, generation);
    // Give RevenueCat webhook/entitlement reconciliation a short opportunity to
    // update the existing authoritative entitlement endpoint. Never grant
    // access from the local SDK's CustomerInfo or reconciliation response.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await assertAuthenticatedBillingIdentity(userId, generation);
      const hasPremium = await refreshPremiumEntitlement();
      await assertAuthenticatedBillingIdentity(userId, generation);
      if (hasPremium) return true;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000));
    }
    return false;
  };

  const handlePurchase = async (): Promise<boolean> => {
    if (!billingUserId || !isAuthenticated || billingUserId !== authenticatedUserId) {
      setBillingMessage('Sign in to your Amodka account before subscribing.');
      setBillingMessageIsError(true);
      return false;
    }
    if (!serverBillingReady) {
      setBillingMessage('Amodka billing is not currently ready. Purchases are disabled until billing setup is complete. Please try again later.');
      setBillingMessageIsError(true);
      return false;
    }
    const identityGeneration = currentIdentityRef.current.generation;
    setWorking(true);
    setBillingMessage('Your purchase is being processed securely.');
    setBillingMessageIsError(false);
    try {
      await assertAuthenticatedBillingIdentity(billingUserId, identityGeneration);
      const serverReady = await isServerBillingReady();
      await assertAuthenticatedBillingIdentity(billingUserId, identityGeneration);
      if (!serverReady) {
        setServerBillingReady(false);
        setPlans([]);
        setBillingMessage('Amodka billing is not currently ready. No purchase was started. Please try again later.');
        setBillingMessageIsError(true);
        return false;
      }
      await assertAuthenticatedBillingIdentity(billingUserId, identityGeneration);
      const result = await purchaseBillingPlan(billingUserId, selectedPlan, plans);
      if (!isCurrentBillingIdentity(billingUserId, identityGeneration)) return false;
      const serverPremium = await reconcileThenCheckServerAccess(billingUserId, identityGeneration);
      if (!isCurrentBillingIdentity(billingUserId, identityGeneration)) return false;
      if (serverPremium) {
        setBillingMessage('Premium is active on your Amodka account.');
        return true;
      } else if (result === 'pending') {
        setBillingMessage('The store is still processing this purchase. Premium will appear after account verification completes.');
      } else {
        setBillingMessage('Purchase received. Premium access is being verified by Amodka and may take a moment to appear.');
      }
      return false;
    } catch (error) {
      const category = getBillingErrorCategory(error);
      if (category === 'identity_changed') {
        return false;
      } else if (category === 'cancelled') {
        setBillingMessage('Purchase cancelled. No changes were made.');
        setBillingMessageIsError(false);
      } else if (category === 'pending') {
        setBillingMessage('The store marked this payment as pending. Premium will appear after the store completes it and Amodka verifies access.');
        setBillingMessageIsError(false);
      } else if (category === 'wrong_account') {
        setBillingMessage('This store purchase is associated with another Amodka account. Sign in to that account or contact support; it has not been transferred.');
        setBillingMessageIsError(true);
      } else if (category === 'unavailable') {
        setBillingMessage('Purchases are unavailable in this app environment. Use a native development or store build.');
        setBillingMessageIsError(true);
      } else {
        setBillingMessage('The purchase could not be completed. Please try again or restore an existing subscription.');
        setBillingMessageIsError(true);
      }
      return false;
    } finally {
      setWorking(false);
    }
  };

  const handleRestore = async () => {
    if (!billingUserId || !isAuthenticated || billingUserId !== authenticatedUserId) {
      setBillingMessage('Sign in to your Amodka account before restoring purchases.');
      setBillingMessageIsError(true);
      return;
    }
    const identityGeneration = currentIdentityRef.current.generation;
    setWorking(true);
    setBillingMessage('Checking store purchases for this Amodka account…');
    setBillingMessageIsError(false);
    try {
      await assertAuthenticatedBillingIdentity(billingUserId, identityGeneration);
      const serverReady = await isServerBillingReady();
      await assertAuthenticatedBillingIdentity(billingUserId, identityGeneration);
      if (!serverReady) {
        setServerBillingReady(false);
        setPlans([]);
        setBillingMessage('Amodka billing is not currently ready. Restore is temporarily unavailable. Please try again later.');
        setBillingMessageIsError(true);
        return;
      }
      await assertAuthenticatedBillingIdentity(billingUserId, identityGeneration);
      await restoreBillingPurchases(billingUserId);
      if (!isCurrentBillingIdentity(billingUserId, identityGeneration)) return;
      if (await reconcileThenCheckServerAccess(billingUserId, identityGeneration)) {
        if (!isCurrentBillingIdentity(billingUserId, identityGeneration)) return;
        setBillingMessage('Your Premium subscription has been restored and verified.');
      } else {
        setBillingMessage('The store restore completed, but Amodka has not verified Premium access yet. Please try again shortly.');
        setBillingMessageIsError(true);
      }
    } catch (error) {
      const category = getBillingErrorCategory(error);
      if (category === 'identity_changed') return;
      setBillingMessage(category === 'wrong_account'
        ? 'This purchase is associated with another Amodka account. It has not been transferred; sign in to the original account or contact support.'
        : category === 'unavailable'
          ? 'Restore is unavailable in this app environment. Use a native development or store build.'
          : 'Purchases could not be restored. Check your connection and try again.');
      setBillingMessageIsError(true);
    } finally {
      setWorking(false);
    }
  };

  const handleCustomerCenter = async () => {
    if (!billingUserId || !isAuthenticated || billingUserId !== authenticatedUserId) return;
    const identityGeneration = currentIdentityRef.current.generation;
    setShowStoreSubscriptionsLink(false);
    setWorking(true);
    try {
      await presentRevenueCatCustomerCenter(billingUserId);
      if (!isCurrentBillingIdentity(billingUserId, identityGeneration)) return;
      await reconcileThenCheckServerAccess(billingUserId, identityGeneration);
    } catch (error) {
      if (getBillingErrorCategory(error) === 'identity_changed') return;
      const category = getBillingErrorCategory(error);
      setShowStoreSubscriptionsLink(category === 'unavailable' || category === 'failed');
      setBillingMessage(category === 'wrong_account'
        ? 'This store purchase is associated with another Amodka account. Contact support for help.'
        : 'Subscription management is temporarily unavailable. Please try again later.');
      setBillingMessageIsError(true);
    } finally {
      setWorking(false);
    }
  };

  const openStoreSubscriptions = async () => {
    if (!storeSubscriptionsUrl) return;
    try {
      await Linking.openURL(storeSubscriptionsUrl);
    } catch {
      setBillingMessage('The store subscription page could not be opened. Please try again.');
      setBillingMessageIsError(false);
    }
  };

  const reduceMotion = useReducedMotion();
  const entering = (delay: number) => reduceMotion ? undefined : FadeInDown.delay(delay).duration(350);
  const monthlyOption = visiblePlans.find(option => option.plan === 'monthly');
  const annualOption = visiblePlans.find(option => option.plan === 'annual');
  const monthlyProduct = monthlyOption?.package.product;
  const annualProduct = annualOption?.package.product;
  const annualSavingsPercent = monthlyProduct && annualProduct &&
    Number.isFinite(monthlyProduct.price) && monthlyProduct.price > 0 &&
    Number.isFinite(annualProduct.price) && annualProduct.price > 0 &&
    monthlyProduct.currencyCode === annualProduct.currencyCode
    ? (1 - annualProduct.price / (monthlyProduct.price * 12)) * 100
    : null;
  const showAnnualSavings = annualSavingsPercent !== null && annualSavingsPercent >= 5;
  const purchaseWorking = working && billingMessage === 'Your purchase is being processed securely.';
  const restoreWorking = working && billingMessage === 'Checking store purchases for this Amodka account…';
  const storeName = Platform.OS === 'ios' ? 'App Store' : Platform.OS === 'android' ? 'Google Play' : null;
  const storeSubscriptionsUrl = Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : Platform.OS === 'android' ? 'https://play.google.com/store/account/subscriptions' : null;
  const canManageSubscription = (__DEV__ && PREMIUM_PREVIEW_ENABLED) ||
    (availability.available && isAuthenticated);
  const fallbackMessage = isAuthenticated && !loadingPlans && availability.reason !== 'expo_go' &&
    ((!serverBillingReady && billingMessage?.includes('billing is not currently ready')) ||
      billingMessage?.includes('couldn’t load store pricing') ||
      billingMessage?.includes('Purchases are temporarily unavailable') ||
      billingMessage?.includes('Store subscriptions are not configured') ||
      billingMessage?.includes('Subscription plans are not configured') ||
      billingMessage?.includes('Subscription plans could not be loaded') ||
      billingMessage?.includes('Subscription configuration is incomplete'));
  const showExpoGoNote = __DEV__ && availability.reason === 'expo_go';
  const previewPurchase = async () => {
    setPreviewState('Purchasing');
    await new Promise(resolve => setTimeout(resolve, 2000));
    setPreviewState(previewOutcome);
  };
  const previewRestore = async () => {
    setPreviewState('Restore busy');
    await new Promise(resolve => setTimeout(resolve, 1200));
    setPreviewState('Restore not verified');
  };
  const previewMessage: Partial<Record<PremiumPreviewState, string>> = __DEV__ && PREMIUM_PREVIEW_ENABLED ? {
    Verified: 'Premium access has been verified for this preview.',
    Pending: 'The store is still processing this preview purchase.',
    Cancelled: 'Purchase cancelled. No charge was made in this preview.',
    Failed: 'This preview purchase failed. No billing action was made.',
    'Restore busy': 'Checking restore status in preview…',
    'Restore not verified': 'The preview restore completed, but access is not verified.',
    Fallback: 'Premium can’t be reached right now. Preview only.',
    'Entitlement unavailable': 'We couldn’t verify your current access with Amodka. Preview only.',
  } : {};
  const billingPresentation = billingMessage?.startsWith('Purchase cancelled.')
    ? 'No charge was made.'
    : billingMessage;
  const visibleBillingPresentation = !__DEV__ && billingPresentation?.includes('not Expo Go')
    ? null
    : billingPresentation;
  React.useEffect(() => {
    if (!billingMessage) return;
    if (billingMessageIsError ||
        billingMessage.startsWith('Premium is active') ||
        billingMessage.includes('restored and verified')) {
      AccessibilityInfo.announceForAccessibility(billingPresentation ?? billingMessage);
    }
  }, [billingMessage, billingMessageIsError, billingPresentation]);

  return (
    <SwipeToDismiss
      scrollTopRef={sheetScrollTopRef}
      backgroundColor={PREMIUM_THEME.background}
      handleColor={PREMIUM_THEME.handle}
      shadowColor={PREMIUM_THEME.shadow}
    >
      <StatusBar style={PREMIUM_THEME.statusBar} />
      <View
        testID="premium-screen-container"
        style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            style={styles.closeBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close Premium"
          >
            <Ionicons name="close" size={24} color={PREMIUM_THEME.text} />
          </Pressable>
        </View>

        {__DEV__ && PREMIUM_PREVIEW_ENABLED && (
          <View style={styles.previewControls}>
            <Text style={styles.previewLabel}>PREVIEW, not real</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.previewChips}>
              {PREMIUM_PREVIEW_STATES.map(state => (
                <Pressable
                  key={state}
                  accessibilityRole="button"
                  accessibilityState={{ selected: previewState === state }}
                  accessibilityLabel={`Preview state: ${state}`}
                  onPress={() => setPreviewState(state)}
                  style={[styles.previewChip, previewState === state && styles.previewChipSelected]}
                >
                  <Text style={[styles.previewChipText, previewState === state && styles.previewChipTextSelected]}>{state}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.previewOutcomeRow}>
              <Text style={styles.previewOutcomeLabel}>Purchase result</Text>
              {(['Verified', 'Pending', 'Cancelled', 'Failed'] as const).map(outcome => (
                <Pressable
                  key={outcome}
                  accessibilityRole="button"
                  accessibilityState={{ selected: previewOutcome === outcome }}
                  onPress={() => setPreviewOutcome(outcome)}
                  style={[styles.previewOutcome, previewOutcome === outcome && styles.previewOutcomeSelected]}
                >
                  <Text style={styles.previewOutcomeText}>{outcome}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <ScrollView
          testID="premium-plan-scroll"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          scrollEventThrottle={16}
          onScroll={event => {
            sheetScrollTopRef.current = Math.max(0, event.nativeEvent.contentOffset.y);
          }}
        >
          <Animated.View entering={entering(40)} style={styles.header}>
            <Text style={styles.eyebrow}>AMODKA PREMIUM</Text>
            <Text accessibilityRole="header" style={styles.headerTitle}>Your full atelier.</Text>
            <Text style={styles.headerSubtitle}>
              More looks, a verdict that tells you why, and your whole wardrobe.
            </Text>
          </Animated.View>

          {!displayPremium && (
            <Animated.View entering={entering(100)} style={styles.leadBlock}>
              <Text accessibilityRole="header" style={styles.leadTitle}>Check my look</Text>
              <View style={styles.leadCard}>
                <View style={styles.leadCardRow}>
                  <Text style={styles.columnLabel}>FREE</Text>
                  <Text style={styles.leadDetail}>
                    {CHECK_LOOK_FREE_VERDICTS_PER_DAY} checks a day, a verdict with the reason shown once
                  </Text>
                </View>
                <View style={styles.leadCardRow}>
                  <Text style={styles.columnLabel}>PREMIUM</Text>
                  <Text style={styles.leadDetail}>
                    {CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY} checks a day, with the reason, a safe swap from your own wardrobe, and the stylist’s question when it is unsure
                  </Text>
                </View>
              </View>
            </Animated.View>
          )}

          {!displayPremium && COMPARISON_GROUPS.map((group, groupIndex) => (
            <Animated.View
              key={group.title}
              entering={entering(150 + groupIndex * 70)}
              style={styles.comparisonGroup}
            >
              <Text style={styles.groupTitle}>{group.title}</Text>
              <View style={styles.tableHeader} accessible={false}>
                <Text style={[styles.tableColumnLabel, styles.featureColumn]}>FEATURE</Text>
                <Text style={[styles.tableColumnLabel, styles.freeColumn]}>FREE</Text>
                <Text style={[styles.tableColumnLabel, styles.premiumColumn]}>PREMIUM</Text>
              </View>
              {group.rows.map(row => (
                <View
                  key={row.feature}
                  accessible
                  accessibilityLabel={`${row.feature}, Free ${row.free}, Premium ${row.premium}${row.detail ? `, ${row.detail}` : ''}`}
                  style={styles.comparisonRow}
                >
                  <View style={styles.tableValueRow}>
                    <Text style={[styles.featureName, styles.featureColumn]}>{row.feature}</Text>
                    <Text
                      accessibilityLabel={row.free === 'Not included' ? 'Not included' : undefined}
                      style={[styles.comparisonValue, styles.freeColumn]}
                    >
                      {row.free === 'Not included' ? '—' : row.free}
                    </Text>
                    <View style={[styles.premiumValueWrap, styles.premiumColumn]}>
                      {row.premium === 'Included' && <Ionicons name="checkmark" size={15} color={PREMIUM_THEME.accent} />}
                      <Text style={styles.premiumValue}>
                        {row.premium === 'Included' ? 'Included' : row.premium}
                      </Text>
                    </View>
                  </View>
                  {row.detail ? <Text style={styles.rowDetail}>{row.detail}</Text> : null}
                </View>
              ))}
            </Animated.View>
          ))}

          {displayPremium ? (
            <Animated.View entering={entering(100)} style={styles.activePanel}>
              <Text accessibilityRole="header" style={styles.activeTitle}>Premium is active</Text>
              {visibleBillingPresentation && !working && !(__DEV__ && PREMIUM_PREVIEW_ENABLED) && (
                <View style={[styles.stateMessage, billingMessageIsError && styles.errorState]}>
                  <Text style={billingMessageIsError ? styles.errorMessage : styles.planHint}>
                    {visibleBillingPresentation}
                  </Text>
                </View>
              )}
              {__DEV__ && PREMIUM_PREVIEW_ENABLED ? (
                <AppButton
                  label="Manage subscription"
                  onPress={() => { setPreviewState('Ready'); return false; }}
                  variant="secondary"
                  size="compact"
                  testID="premium-manage-preview"
                  buttonStyle={styles.manageButton}
                  labelStyle={{ color: PREMIUM_THEME.secondaryButtonText }}
                />
              ) : availability.available && isAuthenticated ? (
                <AppButton
                  label="Manage subscription"
                  loadingLabel="Opening subscription management..."
                  onPress={() => { void handleCustomerCenter(); return false; }}
                  variant="secondary"
                  size="compact"
                  testID="premium-manage"
                  busy={working}
                  disabled={!billingUserId || billingUserId !== authenticatedUserId}
                  buttonStyle={styles.manageButton}
                  labelStyle={{ color: PREMIUM_THEME.secondaryButtonText }}
                />
              ) : null}
              {canManageSubscription && storeName && (
                <Text style={styles.subscriptionManagementNote}>
                  Manage or cancel in your {storeName} settings.
                </Text>
              )}
              {showStoreSubscriptionsLink && storeSubscriptionsUrl && (
                <AppButton
                  label="Open store subscriptions"
                  testID="premium-open-store-subscriptions"
                  onPress={() => { void openStoreSubscriptions(); return false; }}
                  variant="text"
                  size="compact"
                  buttonStyle={styles.storeSubscriptionsButton}
                  labelStyle={styles.storeSubscriptionsLink}
                />
              )}
            </Animated.View>
          ) : (
            <>
              {(__DEV__ && PREMIUM_PREVIEW_ENABLED ? previewState === 'Loading' : loadingPlans) ? (
                <View style={styles.planSection} accessibilityLabel="Loading subscription plans">
                  <View style={styles.planSkeleton} />
                  <View style={styles.planSkeleton} />
                </View>
              ) : (__DEV__ && PREMIUM_PREVIEW_ENABLED
                ? previewState === 'Ready' || previewState === 'Purchasing'
                : visiblePlans.length > 0) ? (
                <View style={styles.planSection}>
                  {visiblePlans.map(option => {
                    const selected = selectedPlan === option.plan;
                    const period = option.plan === 'monthly' ? 'month' : 'year';
                    return (
                      <Pressable
                        key={option.productId}
                        accessibilityRole="radio"
                        accessibilityLabel={`${option.plan === 'monthly' ? 'Monthly' : 'Annual'}, ${option.localizedPrice} per ${period}${option.trialDescription ? `, ${option.trialDescription}` : ''}`}
                        accessibilityState={{ checked: selected, selected, disabled: working }}
                        disabled={working}
                        onPress={() => {
                          selectedPlanRef.current = option.plan;
                          setSelectedPlan(option.plan);
                        }}
                        style={[styles.planOption, selected && styles.selectedPlanOption]}
                      >
                        <View style={[styles.radio, selected && styles.radioSelected]}>
                          {selected && <View style={styles.radioDot} />}
                        </View>
                        <View style={styles.planCopy}>
                          <View style={styles.planNameRow}>
                            <Text style={styles.planName}>{option.plan === 'monthly' ? 'Monthly' : 'Annual'}</Text>
                          </View>
                          {option.trialDescription ? (
                            <Text style={styles.trialText}>{option.trialDescription}</Text>
                          ) : null}
                        </View>
                        <View style={styles.priceCopy}>
                          {option.plan === 'annual' && showAnnualSavings && (
                            <Text
                              accessibilityLabel={`Save ${Math.round(annualSavingsPercent ?? 0)} percent`}
                              style={styles.savingsText}
                            >
                              Save {Math.round(annualSavingsPercent ?? 0)}%
                            </Text>
                          )}
                          <Text style={styles.localizedPrice}>{option.localizedPrice}</Text>
                          <Text style={styles.pricePeriod}>per {period}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (__DEV__ && PREMIUM_PREVIEW_ENABLED && previewState === 'Fallback') || fallbackMessage ? (
                <View style={styles.fallbackPanel}>
                  <Text accessibilityRole="header" style={styles.fallbackTitle}>Premium can’t be reached right now.</Text>
                  <Text style={styles.fallbackDetail}>Please check again in a moment.</Text>
                  <AppButton
                    label="Check again"
                    testID="premium-check-again"
                    onPress={() => {
                      if (__DEV__ && PREMIUM_PREVIEW_ENABLED) { setPreviewState('Ready'); return; }
                      setBillingReadinessRetry(value => value + 1);
                    }}
                    variant="text"
                    size="compact"
                    buttonStyle={styles.inlineButton}
                    labelStyle={styles.inlineButtonLabel}
                  />
                </View>
              ) : (__DEV__ && PREMIUM_PREVIEW_ENABLED &&
                previewMessage[previewState] && previewState !== 'Entitlement unavailable') ? (
                <View style={[styles.stateMessage, previewState === 'Failed' && styles.errorState]}>
                  <Text style={previewState === 'Failed' ? styles.errorMessage : styles.planHint}>
                    {previewMessage[previewState]}
                  </Text>
                </View>
              ) : availability.reason === 'expo_go' || !displayAuthenticated ? null : (
                <View style={[styles.stateMessage, billingMessageIsError && styles.errorState]}>
                  <Text style={billingMessageIsError ? styles.errorMessage : styles.planHint}>
                    {visibleBillingPresentation ?? (
                      availability.reason === 'missing_configuration'
                        ? 'Store subscriptions are not configured in this app build yet.'
                        : 'Subscription plans are currently unavailable.'
                    )}
                  </Text>
                  {!serverBillingReady && isAuthenticated && !loadingPlans &&
                    billingMessage?.includes('billing is not currently ready') && (
                      <AppButton
                        label="Check billing availability again"
                        onPress={() => setBillingReadinessRetry(value => value + 1)}
                        variant="text"
                        size="compact"
                        buttonStyle={styles.inlineButton}
                        labelStyle={styles.inlineButtonLabel}
                      />
                    )}
                </View>
              )}

              {visibleBillingPresentation && !(__DEV__ && PREMIUM_PREVIEW_ENABLED) && plans.length > 0 && (
                <View style={[styles.stateMessage, billingMessageIsError && styles.errorState]}>
                  <Text style={billingMessageIsError ? styles.errorMessage : styles.planHint}>
                    {visibleBillingPresentation}
                  </Text>
                </View>
              )}
              {showExpoGoNote && !(__DEV__ && PREMIUM_PREVIEW_ENABLED) && (
                <Text style={styles.expoNote}>
                  Purchases are available in a native development or store build, not Expo Go.
                </Text>
              )}
            </>
          )}

          {((!(__DEV__ && PREMIUM_PREVIEW_ENABLED) && entitlementUnavailable) ||
            (__DEV__ && PREMIUM_PREVIEW_ENABLED && previewState === 'Entitlement unavailable')) && (
            <View style={styles.stateMessage}>
              <Text style={styles.planHint}>
                We couldn’t verify your current access with Amodka. Premium access is unavailable until verification succeeds.
              </Text>
              <AppButton
                label="Check again"
                testID="premium-check-again"
                onPress={() => {
                  if (__DEV__ && PREMIUM_PREVIEW_ENABLED) { setPreviewState('Ready'); return; }
                  void refreshPremiumEntitlement();
                }}
                variant="text"
                size="compact"
                disabled={working}
                buttonStyle={styles.inlineButton}
                labelStyle={styles.inlineButtonLabel}
              />
            </View>
          )}
          {!displayAuthenticated && !displayPremium && (
            <View style={styles.signInPanel}>
              <Text style={styles.signInNote}>Sign in to your Amodka account to subscribe or restore purchases.</Text>
              <AppButton
                label="Sign in"
                testID="premium-sign-in"
                onPress={() => router.push('/sign-in')}
                variant="secondary"
                size="compact"
                buttonStyle={styles.signInButton}
                labelStyle={{ color: PREMIUM_THEME.secondaryButtonText }}
              />
            </View>
          )}
          <View style={styles.scrollEndSpace} />
        </ScrollView>

        <View
          testID="premium-sticky-footer"
          style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) + (Platform.OS === 'web' ? 34 : 0) }]}
        >
          {!displayPremium && (
            <>
              {((__DEV__ && PREMIUM_PREVIEW_ENABLED &&
                  (previewState === 'Ready' || previewState === 'Purchasing')) ||
                (!(__DEV__ && PREMIUM_PREVIEW_ENABLED) && isAuthenticated &&
                  !fallbackMessage && (loadingPlans || plans.length > 0))) && (
                <>
                  {(() => {
                    const selectedOption = visiblePlans.find(option => option.plan === selectedPlan);
                    if (!selectedOption) return null;
                    const planName = selectedPlan === 'monthly' ? 'Monthly' : 'Annual';
                    const period = selectedPlan === 'monthly' ? 'month' : 'year';
                    return (
                      <Text
                        accessibilityLabel={`${planName}, ${selectedOption.localizedPrice} per ${period}`}
                        style={styles.selectedPlanPrice}
                      >
                        {planName} · {selectedOption.localizedPrice} per {period}
                      </Text>
                    );
                  })()}
                  <AppButton
                    label={__DEV__ && PREMIUM_PREVIEW_ENABLED
                      ? 'Preview purchase — no charge'
                      : `Continue with ${selectedPlan} Premium`}
                    testID="premium-purchase"
                    loadingLabel={__DEV__ && PREMIUM_PREVIEW_ENABLED
                      ? 'Preview purchase…'
                      : loadingPlans ? 'Loading plans…' : 'Processing...'}
                    successLabel="Premium is active"
                    successHoldMs={650}
                    onPress={__DEV__ && PREMIUM_PREVIEW_ENABLED ? previewPurchase : handlePurchase}
                    variant={PREMIUM_THEME.primaryButtonVariant}
                    size="regular"
                    busy={__DEV__ && PREMIUM_PREVIEW_ENABLED
                      ? previewState === 'Purchasing'
                      : purchaseWorking || loadingPlans}
                    disabled={__DEV__ && PREMIUM_PREVIEW_ENABLED
                      ? previewState !== 'Ready'
                      : working || loadingPlans || !serverBillingReady || billingUserId !== authenticatedUserId || !plans.length}
                    buttonStyle={styles.purchaseButton}
                  />
                  {(() => {
                    const selectedOption = visiblePlans.find(option => option.plan === selectedPlan);
                    const period = selectedPlan === 'monthly' ? 'month' : 'year';
                    const price = selectedOption?.localizedPrice;
                    const store = Platform.OS === 'ios'
                      ? 'App Store'
                      : Platform.OS === 'android' ? 'Google Play' : 'store';
                    return price ? (
                      <Text style={styles.renewalTerms}>
                        {__DEV__ && PREMIUM_PREVIEW_ENABLED
                          ? `${price} per ${period} — preview price, not a real offer.`
                          : `Auto-renews at ${price} per ${period} until cancelled. Manage or cancel in your ${store} settings.`}
                      </Text>
                    ) : null;
                  })()}
                </>
              )}
            </>
          )}
          <View style={styles.footerLinks}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Privacy Policy"
              disabled={working}
              onPress={() => router.push('/privacy-policy')}
              style={styles.footerLinkTarget}
            >
              <Text style={styles.footerLink}>Privacy Policy</Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Terms of Service"
              disabled={working}
              onPress={() => router.push('/terms-of-service')}
              style={styles.footerLinkTarget}
            >
              <Text style={styles.footerLink}>Terms of Service</Text>
            </Pressable>
            {availability.available && displayAuthenticated && !displayPremium &&
              ((__DEV__ && PREMIUM_PREVIEW_ENABLED &&
                (previewState === 'Ready' || previewState === 'Purchasing')) ||
                (!(__DEV__ && PREMIUM_PREVIEW_ENABLED) && plans.length > 0 && !fallbackMessage)) && (
              <AppButton
                label="Manage subscription"
                testID="premium-manage"
                onPress={() => {
                  if (__DEV__ && PREMIUM_PREVIEW_ENABLED) { setPreviewState('Premium active'); return false; }
                  void handleCustomerCenter();
                  return false;
                }}
                variant="text"
                size="compact"
                busy={working && !purchaseWorking && !restoreWorking}
                disabled={working}
                buttonStyle={styles.restoreButton}
                labelStyle={styles.footerLink}
              />
            )}
            <AppButton
              label="Restore purchases"
              testID="premium-restore"
              onPress={() => {
                if (__DEV__ && PREMIUM_PREVIEW_ENABLED) { void previewRestore(); return false; }
                void handleRestore();
                return false;
              }}
              loadingLabel="Restoring..."
              variant="text"
              size="compact"
              busy={__DEV__ && PREMIUM_PREVIEW_ENABLED
                ? previewState === 'Restore busy'
                : restoreWorking}
              disabled={(!displayAuthenticated && !(__DEV__ && PREMIUM_PREVIEW_ENABLED)) ||
                (working && !restoreWorking)}
              buttonStyle={styles.restoreButton}
              labelStyle={styles.footerLink}
            />
          </View>
        </View>
      </View>
    </SwipeToDismiss>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PREMIUM_THEME.background },
  topBar: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 4 },
  previewControls: {
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: PREMIUM_THEME.hairline,
  },
  previewLabel: {
    color: PREMIUM_THEME.accent,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 11,
    letterSpacing: 1,
    marginBottom: 6,
  },
  previewChips: { flexDirection: 'row', gap: 7, paddingRight: 20 },
  previewChip: {
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PREMIUM_THEME.hairline,
    borderRadius: 17,
    backgroundColor: PREMIUM_THEME_VARIANT === 'ivory' ? '#FFFFFF' : PREMIUM_THEME.selection,
  },
  previewChipSelected: { backgroundColor: UI_TOKENS.color.navy, borderColor: UI_TOKENS.color.navy },
  previewChipText: { color: PREMIUM_THEME.text, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12 },
  previewChipTextSelected: { color: UI_TOKENS.color.ivory },
  previewOutcomeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 7 },
  previewOutcomeLabel: { color: PREMIUM_THEME.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12, marginRight: 2 },
  previewOutcome: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 22, borderWidth: 1, borderColor: PREMIUM_THEME.hairline },
  previewOutcomeSelected: { borderColor: UI_TOKENS.color.navy, backgroundColor: PREMIUM_THEME.selection },
  previewOutcomeText: { color: PREMIUM_THEME.text, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12 },
  closeBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: 24 },
  header: { paddingTop: 10, paddingBottom: 20 },
  eyebrow: {
    color: PREMIUM_THEME.accent,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 12,
    letterSpacing: 2,
    marginBottom: 12,
  },
  headerTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 38,
    fontWeight: '500',
    lineHeight: 44,
    includeFontPadding: false,
  },
  headerSubtitle: {
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 10,
    maxWidth: 340,
  },
  leadBlock: { marginBottom: 24 },
  leadTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 36,
    includeFontPadding: false,
    marginBottom: 12,
  },
  leadCard: {
    backgroundColor: PREMIUM_THEME_VARIANT === 'ivory' ? '#FFFFFF' : PREMIUM_THEME.selection,
    borderWidth: 1,
    borderColor: PREMIUM_THEME.hairline,
    borderRadius: UI_TOKENS.radius.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  leadCardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 5 },
  columnLabel: {
    color: PREMIUM_THEME.accent,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 11,
    letterSpacing: 1.4,
    width: 68,
    marginTop: 2,
  },
  leadDetail: {
    flex: 1,
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 0,
  },
  comparisonGroup: { marginBottom: 24 },
  groupTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 30,
    includeFontPadding: false,
    marginBottom: 12,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: PREMIUM_THEME.hairline,
  },
  tableColumnLabel: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 13,
    letterSpacing: 1,
  },
  featureColumn: { width: '48%', paddingRight: 8 },
  freeColumn: { width: '20%', paddingRight: 5 },
  premiumColumn: { width: '32%' },
  comparisonRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: PREMIUM_THEME.subtleLine,
  },
  tableValueRow: { flexDirection: 'row', alignItems: 'center' },
  featureName: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 15,
    lineHeight: 19,
  },
  comparisonValue: {
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 18,
  },
  premiumValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  premiumValue: {
    flex: 1,
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  rowDetail: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 5,
  },
  planSection: { marginTop: 2, marginBottom: 20 },
  planOption: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: PREMIUM_THEME.hairline,
    borderRadius: UI_TOKENS.radius.card,
    backgroundColor: PREMIUM_THEME_VARIANT === 'ivory' ? '#FFFFFF' : 'transparent',
  },
  selectedPlanOption: {
    borderColor: PREMIUM_THEME_VARIANT === 'ivory' ? UI_TOKENS.color.navy : PREMIUM_THEME.accent,
    borderWidth: PREMIUM_THEME_VARIANT === 'ivory' ? 2 : 1,
    backgroundColor: PREMIUM_THEME.selection,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: PREMIUM_THEME.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: PREMIUM_THEME.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PREMIUM_THEME.accent },
  planCopy: { flex: 1, minWidth: 0 },
  planNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planName: { color: PREMIUM_THEME.text, fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 15 },
  priceCopy: { alignItems: 'flex-end', maxWidth: '42%' },
  localizedPrice: { color: PREMIUM_THEME.text, fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 15 },
  pricePeriod: { color: PREMIUM_THEME.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12, marginTop: 2 },
  trialText: { color: PREMIUM_THEME.accent, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12, marginTop: 4 },
  savingsText: { color: PREMIUM_THEME.accent, fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 11, marginBottom: 3 },
  planSkeleton: {
    height: 72,
    borderRadius: UI_TOKENS.radius.card,
    borderWidth: 1,
    borderColor: PREMIUM_THEME.hairline,
    backgroundColor: PREMIUM_THEME.skeleton,
    marginBottom: 8,
  },
  stateMessage: {
    paddingVertical: 12,
    marginBottom: 12,
  },
  errorState: { borderLeftWidth: 2, borderLeftColor: PREMIUM_THEME.errorLine, paddingLeft: 12 },
  planHint: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  errorMessage: {
    color: PREMIUM_THEME.errorText,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  inlineButton: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 0 },
  inlineButtonLabel: { color: PREMIUM_THEME.accent },
  signInButton: { marginTop: 4, borderColor: PREMIUM_THEME.secondaryButtonBorder },
  signInPanel: { alignItems: 'center', marginTop: 6 },
  signInNote: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  fallbackPanel: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    backgroundColor: PREMIUM_THEME_VARIANT === 'ivory' ? UI_TOKENS.color.sand : 'transparent',
    borderRadius: UI_TOKENS.radius.card,
    borderTopWidth: 1,
    borderTopColor: PREMIUM_THEME.hairline,
    borderBottomWidth: 1,
    borderBottomColor: PREMIUM_THEME.hairline,
    marginVertical: 12,
  },
  fallbackTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 24,
    fontWeight: '500',
    lineHeight: 31,
    includeFontPadding: false,
  },
  fallbackDetail: {
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 5,
  },
  expoNote: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  activePanel: { paddingVertical: 20, borderTopWidth: 1, borderTopColor: PREMIUM_THEME.hairline },
  activeTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 30,
    fontWeight: '500',
    lineHeight: 36,
    includeFontPadding: false,
  },
  manageButton: { marginTop: 16, borderColor: PREMIUM_THEME.secondaryButtonBorder },
  subscriptionManagementNote: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
  },
  storeSubscriptionsButton: { alignSelf: 'flex-start', minHeight: 44, marginTop: 8, paddingHorizontal: 0 },
  storeSubscriptionsLink: {
    color: PREMIUM_THEME.accent,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
  scrollEndSpace: { height: 32 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: PREMIUM_THEME.background,
    borderTopWidth: 1,
    borderTopColor: PREMIUM_THEME.hairline,
  },
  renewalTerms: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 9,
  },
  selectedPlanPrice: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 8,
  },
  purchaseButton: { minHeight: 56 },
  footerLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  footerLinkTarget: { minHeight: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  footerLink: {
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  restoreButton: { minHeight: 48, paddingHorizontal: 8 },
});
