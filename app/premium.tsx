import { AccessibilityInfo, StyleSheet, Text, View, ScrollView, Pressable, Platform } from 'react-native';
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

const PREMIUM_THEME_VARIANT: 'dark' | 'ivory' = 'dark';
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
    background: UI_TOKENS.color.ivory,
    text: UI_TOKENS.color.ink,
    textSoft: '#33363D',
    muted: UI_TOKENS.color.muted,
    accent: UI_TOKENS.color.bronze,
    hairline: UI_TOKENS.color.border,
    subtleLine: 'rgba(14, 17, 22, 0.12)',
    selection: 'rgba(122, 92, 46, 0.08)',
    errorLine: 'rgba(110, 36, 51, 0.42)',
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
      { feature: 'Occasions', free: 'The core set', premium: 'Adds Interview, Wedding, Traditional, Travel, Resort, Night Out' },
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
        premium: 'Included: wardrobe health score, colour palette analysis, scenario coverage, priority gaps',
      },
      { feature: 'Wear Log', free: 'Last 7 days', premium: 'Full history and cost per wear' },
      { feature: 'Blueprint', free: 'Basic', premium: 'Adds close matches and shopping guidance' },
      { feature: 'Pair learning', free: 'Not included', premium: 'Included — learns which pieces you love together' },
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
  const availability = getBillingAvailability();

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
    setWorking(true);
    try {
      await presentRevenueCatCustomerCenter(billingUserId);
      if (!isCurrentBillingIdentity(billingUserId, identityGeneration)) return;
      await reconcileThenCheckServerAccess(billingUserId, identityGeneration);
    } catch (error) {
      if (getBillingErrorCategory(error) === 'identity_changed') return;
      const category = getBillingErrorCategory(error);
      setBillingMessage(category === 'wrong_account'
        ? 'This store purchase is associated with another Amodka account. Contact support for help.'
        : 'Subscription management is temporarily unavailable. Please try again later.');
      setBillingMessageIsError(true);
    } finally {
      setWorking(false);
    }
  };

  const reduceMotion = useReducedMotion();
  const entering = (delay: number) => reduceMotion ? undefined : FadeInDown.delay(delay).duration(350);
  const monthlyOption = plans.find(option => option.plan === 'monthly');
  const annualOption = plans.find(option => option.plan === 'annual');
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
  const fallbackMessage = isAuthenticated && !loadingPlans && availability.reason !== 'expo_go' &&
    ((!serverBillingReady && billingMessage?.includes('billing is not currently ready')) ||
      billingMessage?.includes('couldn’t load store pricing') ||
      billingMessage?.includes('Purchases are temporarily unavailable') ||
      billingMessage?.includes('Store subscriptions are not configured') ||
      billingMessage?.includes('Subscription plans are not configured') ||
      billingMessage?.includes('Subscription plans could not be loaded') ||
      billingMessage?.includes('Subscription configuration is incomplete'));
  const showExpoGoNote = __DEV__ && availability.reason === 'expo_go';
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
      <View style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}>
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

        <ScrollView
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

          {!isPremium && (
            <Animated.View entering={entering(100)} style={styles.leadBlock}>
              <View style={styles.leadRule} />
              <Text accessibilityRole="header" style={styles.leadTitle}>Check my look</Text>
              <View style={styles.leadComparison}>
                <View style={styles.leadColumn}>
                  <Text style={styles.columnLabel}>FREE</Text>
                  <Text style={styles.leadValue}>{CHECK_LOOK_FREE_VERDICTS_PER_DAY} checks a day</Text>
                  <Text style={styles.leadDetail}>A verdict only.</Text>
                </View>
                <View style={styles.leadDivider} />
                <View style={styles.leadColumn}>
                  <Text style={styles.columnLabel}>PREMIUM</Text>
                  <Text style={styles.leadValue}>{CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY} checks a day</Text>
                  <Text style={styles.leadDetail}>
                    The reason and a safe swap from your own wardrobe, and the stylist’s question when it is unsure.
                  </Text>
                </View>
              </View>
            </Animated.View>
          )}

          {!isPremium && COMPARISON_GROUPS.map((group, groupIndex) => (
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
                  accessibilityLabel={`${row.feature}, Free ${row.free}, Premium ${row.premium}`}
                  style={styles.comparisonRow}
                >
                  <Text style={[styles.featureName, styles.featureColumn]}>{row.feature}</Text>
                  <Text style={[styles.comparisonValue, styles.freeColumn]}>{row.free}</Text>
                  <View style={[styles.premiumValueWrap, styles.premiumColumn]}>
                    <Ionicons name="checkmark" size={13} color={PREMIUM_THEME.accent} />
                    <Text style={styles.premiumValue}>{row.premium}</Text>
                  </View>
                </View>
              ))}
            </Animated.View>
          ))}

          {isPremium ? (
            <Animated.View entering={entering(100)} style={styles.activePanel}>
              <Text accessibilityRole="header" style={styles.activeTitle}>Premium is active</Text>
              {visibleBillingPresentation && !working && (
                <View style={[styles.stateMessage, billingMessageIsError && styles.errorState]}>
                  <Text style={billingMessageIsError ? styles.errorMessage : styles.planHint}>
                    {visibleBillingPresentation}
                  </Text>
                </View>
              )}
              {availability.available && isAuthenticated && (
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
              )}
            </Animated.View>
          ) : (
            <>
              {loadingPlans ? (
                <View style={styles.planSection} accessibilityLabel="Loading subscription plans">
                  <View style={styles.planSkeleton} />
                  <View style={styles.planSkeleton} />
                </View>
              ) : plans.length > 0 ? (
                <View style={styles.planSection}>
                  {plans.map(option => {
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
                          <Text style={styles.planName}>{option.plan === 'monthly' ? 'Monthly' : 'Annual'}</Text>
                          {option.trialDescription ? (
                            <Text style={styles.trialText}>{option.trialDescription}</Text>
                          ) : null}
                        </View>
                        <View style={styles.priceCopy}>
                          {option.plan === 'annual' && showAnnualSavings && (
                            <Text style={styles.savingsText}>Save {Math.round(annualSavingsPercent ?? 0)} percent</Text>
                          )}
                          <Text style={styles.localizedPrice}>{option.localizedPrice}</Text>
                          <Text style={styles.pricePeriod}>per {period}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : fallbackMessage ? (
                <View style={styles.fallbackPanel}>
                  <Text accessibilityRole="header" style={styles.fallbackTitle}>Premium can’t be reached right now.</Text>
                  <Text style={styles.fallbackDetail}>Please check again in a moment.</Text>
                  <AppButton
                    label="Check again"
                    testID="premium-check-again"
                    onPress={() => { setBillingReadinessRetry(value => value + 1); }}
                    variant="text"
                    size="compact"
                    buttonStyle={styles.inlineButton}
                    labelStyle={styles.inlineButtonLabel}
                  />
                </View>
              ) : availability.reason === 'expo_go' || !isAuthenticated ? null : (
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

              {visibleBillingPresentation && plans.length > 0 && (
                <View style={[styles.stateMessage, billingMessageIsError && styles.errorState]}>
                  <Text style={billingMessageIsError ? styles.errorMessage : styles.planHint}>
                    {visibleBillingPresentation}
                  </Text>
                </View>
              )}
              {showExpoGoNote && (
                <Text style={styles.expoNote}>
                  Purchases are available in a native development or store build, not Expo Go.
                </Text>
              )}
            </>
          )}

          {entitlementUnavailable && (
            <View style={styles.stateMessage}>
              <Text style={styles.planHint}>
                We couldn’t verify your current access with Amodka. Premium access is unavailable until verification succeeds.
              </Text>
              <AppButton
                label="Check again"
                testID="premium-check-again"
                onPress={() => { void refreshPremiumEntitlement(); }}
                variant="text"
                size="compact"
                disabled={working}
                buttonStyle={styles.inlineButton}
                labelStyle={styles.inlineButtonLabel}
              />
            </View>
          )}
          <View style={styles.scrollEndSpace} />
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) + (Platform.OS === 'web' ? 34 : 0) }]}>
          {!isPremium && (
            <>
              {isAuthenticated && !fallbackMessage && (loadingPlans || plans.length > 0) && (
                <>
                  <AppButton
                    label={`Continue with ${selectedPlan} Premium`}
                    testID="premium-purchase"
                    loadingLabel={loadingPlans ? 'Loading plans…' : 'Processing...'}
                    successLabel="Premium is active"
                    successHoldMs={650}
                    onPress={handlePurchase}
                    variant={PREMIUM_THEME.primaryButtonVariant}
                    size="regular"
                    busy={purchaseWorking || loadingPlans}
                    disabled={working || loadingPlans || !serverBillingReady || billingUserId !== authenticatedUserId || !plans.length}
                    buttonStyle={styles.purchaseButton}
                  />
                  {(() => {
                    const selectedOption = plans.find(option => option.plan === selectedPlan);
                    const period = selectedPlan === 'monthly' ? 'month' : 'year';
                    const price = selectedOption?.localizedPrice;
                    const store = Platform.OS === 'ios'
                      ? 'App Store'
                      : Platform.OS === 'android' ? 'Google Play' : 'store';
                    return price ? (
                      <Text style={styles.renewalTerms}>
                        Auto-renews at {price} per {period} until cancelled. Manage or cancel in your {store} settings.
                      </Text>
                    ) : null;
                  })()}
                </>
              )}
              {!isAuthenticated && (
                <>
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
            {availability.available && isAuthenticated && !isPremium && (
              <AppButton
                label="Manage subscription"
                testID="premium-manage"
                onPress={() => { void handleCustomerCenter(); return false; }}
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
              onPress={() => { void handleRestore(); return false; }}
              loadingLabel="Restoring..."
              variant="text"
              size="compact"
              busy={restoreWorking}
              disabled={!isAuthenticated || (working && !restoreWorking)}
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
  closeBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: 24 },
  header: { paddingTop: 14, paddingBottom: 28 },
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
  leadBlock: {
    borderTopWidth: 1,
    borderTopColor: PREMIUM_THEME.accent,
    paddingTop: 20,
    paddingBottom: 28,
  },
  leadRule: { width: 28, height: 2, backgroundColor: PREMIUM_THEME.accent, marginBottom: 18 },
  leadTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 30,
    fontWeight: '500',
    lineHeight: 36,
    includeFontPadding: false,
    marginBottom: 18,
  },
  leadComparison: { flexDirection: 'row', gap: 16 },
  leadColumn: { flex: 1, minWidth: 0 },
  leadDivider: { width: 1, backgroundColor: PREMIUM_THEME.hairline, marginVertical: 4 },
  columnLabel: {
    color: PREMIUM_THEME.accent,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 11,
    letterSpacing: 1.4,
    marginBottom: 7,
  },
  leadValue: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 16,
    lineHeight: 22,
  },
  leadDetail: {
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  comparisonGroup: { marginBottom: 28 },
  groupTitle: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.display.fontFamily,
    fontSize: 24,
    fontWeight: '500',
    lineHeight: 30,
    includeFontPadding: false,
    marginBottom: 14,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: PREMIUM_THEME.accent,
  },
  tableColumnLabel: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 10,
    letterSpacing: 1,
  },
  featureColumn: { width: '44%', paddingRight: 8 },
  freeColumn: { width: '19%', paddingRight: 5 },
  premiumColumn: { width: '37%' },
  comparisonRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: PREMIUM_THEME.subtleLine,
  },
  featureName: {
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  comparisonValue: {
    color: PREMIUM_THEME.textSoft,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  premiumValueWrap: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  premiumValue: {
    flex: 1,
    color: PREMIUM_THEME.text,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
    lineHeight: 17,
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
  },
  selectedPlanOption: {
    borderColor: PREMIUM_THEME.accent,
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
  fallbackPanel: {
    paddingVertical: 22,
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
  signInNote: {
    color: PREMIUM_THEME.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 7,
  },
  signInButton: { marginTop: 4, borderColor: PREMIUM_THEME.secondaryButtonBorder },
});
