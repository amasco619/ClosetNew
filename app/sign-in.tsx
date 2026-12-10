import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { StatusBar } from 'expo-status-bar'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import * as Linking from 'expo-linking'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Haptics from 'expo-haptics'
import { Ionicons } from '@expo/vector-icons'
import { isLoaded } from 'expo-font'
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import {
  signInWithEmail, signUpWithEmail, signInWithGoogle, signInWithApple,
  createSessionFromUrl,
  isValidEmail, validatePassword,
} from '../lib/auth'
import { NATIVE_OAUTH_CALLBACK_URL, isOAuthCallbackUrl } from '../lib/oauth-callback'
import { useApp } from '@/contexts/AppContext'
import { AuthNotice } from '@/components/AuthNotice'
import { AppButton, type AppButtonHandle } from '@/components/AppButton'
import { LegalLinks } from '@/components/LegalLinks'
import { normalizeAuthError, type AuthError, type AuthErrorAction } from '@/lib/authErrors'
import { getUiTypeStyles, UI_TOKENS } from '@/constants/uiTokens'
import {
  arrivalSeenKey,
  consumeFreshSignIn,
  isArrivalCeremonyDue,
  logArrival,
  markFreshSignIn,
  requestArrivalCover,
} from '@/lib/arrivalCeremony'
import {
  AUTH_RETURN_TO_STORAGE_KEY,
  safeAuthReturnTo,
} from '@/lib/checkMyLookGate'
import { hasRequiredOnboardingFields } from '../shared/profile-personalization'

type Mode = 'sign-in' | 'sign-up'
type LoadingAction = null | 'google' | 'apple' | 'email'
type AuthSource = 'email' | 'google' | 'apple'
const SIGN_IN_FOOTER_FIXED_HEIGHT = 66

export default function SignInScreen() {
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ returnTo?: string; mode?: string }>()
  const navigation = useNavigation()
  const returnTo = safeAuthReturnTo(params.returnTo) ?? '/'
  const initialMode = (Array.isArray(params.mode) ? params.mode[0] : params.mode) === 'sign-up'
    ? 'sign-up'
    : 'sign-in'
  const { isAuthenticated, isGuest, authenticatedUserId, wardrobeTotalCount, profile } = useApp()
  const [mode, setMode] = useState<Mode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [authError, setAuthError] = useState<AuthError | null>(null)
  const [authErrorSource, setAuthErrorSource] = useState<AuthSource>('email')
  const [loading, setLoading] = useState<LoadingAction>(null)
  const [emailFocused, setEmailFocused] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  const [authActionDone, setAuthActionDone] = useState(false)
  const scrollRef = useRef<ScrollViewInstance>(null)
  const emailButton = useRef<AppButtonHandle>(null)
  const googleButton = useRef<AppButtonHandle>(null)
  const appleButton = useRef<AppButtonHandle>(null)
  const intentionalSignIn = useRef(false)
  const signInNavigationStarted = useRef(false)
  const authSuccessAt = useRef<number | null>(null)
  const oauthInProgress = useRef(false)
  const handledDeepLink = useRef<string | null>(null)
  const announcedRules = useRef(new Set<string>())
  const footerLayout = useRef({ y: 0, height: 0 })
  const reduceMotion = useReducedMotion()
  const type = getUiTypeStyles(isLoaded('CormorantGaramond_500Medium'), Platform.OS)
  const heroHeight = useSharedValue(184)
  const compactHeroHeight = Math.max(72, insets.top + 54)
  const keyboardFooterHeight = SIGN_IN_FOOTER_FIXED_HEIGHT + Math.max(insets.bottom, 10)

  useEffect(() => {
    logArrival('full-screen-view-background', {
      route: 'sign-in',
      backgroundColor: UI_TOKENS.color.ink,
      heroBackgroundColor: UI_TOKENS.color.ink,
    });
  }, []);

  // The first render guards routes reached with an already-restored session.
  useEffect(() => {
    if (!isAuthenticated || signInNavigationStarted.current) return;
    signInNavigationStarted.current = true;
    const targetPath = returnTo === '/' && profile.onboardingComplete && hasRequiredOnboardingFields(profile)
      ? '/(tabs)'
      : returnTo;
    navigation.setOptions({
      animation: reduceMotion ? 'none' : 'fade',
      animationDuration: reduceMotion ? 0 : 150,
    });
    void AsyncStorage.removeItem(AUTH_RETURN_TO_STORAGE_KEY).catch(() => {});
    logArrival('cover-skipped', { reason: 'not-due', source: 'restore', target: targetPath });
    logArrival('router-replace', { source: 'sign-in-restored-session', target: targetPath });
    router.replace(targetPath);
    // Existing mount-only restored-session guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!isAuthenticated || !intentionalSignIn.current || !authActionDone || signInNavigationStarted.current) return
    signInNavigationStarted.current = true
    void (async () => {
      const successAt = authSuccessAt.current ?? Date.now()
      const userId = authenticatedUserId && !isGuest ? authenticatedUserId : null
      const targetPath = returnTo === '/' && profile.onboardingComplete && hasRequiredOnboardingFields(profile)
        ? '/(tabs)'
        : returnTo;
      if (userId) markFreshSignIn(userId, successAt)

      let mode: 'ceremony' | 'crossfade' = 'crossfade'
      const homeDestination = returnTo === '/'
      const eligibleForCeremony = Boolean(userId && profile.onboardingComplete && homeDestination)
      if (userId && eligibleForCeremony) {
        let alreadySeen = true
        try {
          alreadySeen = (await AsyncStorage.getItem(arrivalSeenKey(userId))) === '1'
        } catch {
          logArrival('doors-storage-read-failed', { source: 'sign-in' })
        }
        if (isArrivalCeremonyDue({
          userId,
          isGuest: false,
          freshSignIn: true,
          alreadySeen,
        })) {
          try {
            // Persist at the start of the ceremony, before any route change.
            await AsyncStorage.setItem(arrivalSeenKey(userId), '1')
            mode = 'ceremony'
          } catch {
            logArrival('arrival-storage-write-failed', { source: 'sign-in' })
            consumeFreshSignIn(userId)
          }
        } else {
          consumeFreshSignIn(userId)
        }
      } else if (userId && profile.onboardingComplete) {
        consumeFreshSignIn(userId)
      }

      if (mode === 'ceremony') {
        await requestArrivalCover({
          owner: userId,
          mode,
          source: 'sign-in',
          targetPath: returnTo,
          signInSuccessAt: successAt,
        })
      } else {
        navigation.setOptions({
          animation: reduceMotion ? 'none' : 'fade',
          animationDuration: reduceMotion ? 0 : 150,
        })
        logArrival('cover-skipped', {
          reason: 'not-due',
          source: 'sign-in',
          target: targetPath,
        })
      }
      if (router.canDismiss()) router.dismissAll()
      void AsyncStorage.removeItem(AUTH_RETURN_TO_STORAGE_KEY).catch(() => {})
      logArrival('router-replace', {
        source: 'sign-in-success',
        target: mode === 'ceremony' ? returnTo : targetPath,
        msSinceAuthSuccess: Math.max(0, Date.now() - successAt),
      })
      router.replace(mode === 'ceremony' ? returnTo : targetPath)
    })()
    // The intentional auth-success transition is the only route trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, authActionDone, returnTo])

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      setKeyboardVisible(true)
      heroHeight.value = withTiming(compactHeroHeight, { duration: reduceMotion ? 0 : 250 })
    })
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      setKeyboardVisible(false)
      heroHeight.value = withTiming(184, { duration: reduceMotion ? 0 : 250 })
    })
    const debugShow = __DEV__ ? Keyboard.addListener('keyboardDidShow', event => {
      const windowHeight = Dimensions.get('window').height
      const keyboardHeight = event.endCoordinates?.height ?? 0
      const { y, height } = footerLayout.current
      console.info('[auth-keyboard]', {
        windowHeight,
        keyboardHeight,
        footerOffset: Math.round(windowHeight - y - height),
      })
    }) : null
    return () => { show.remove(); hide.remove(); debugShow?.remove() }
  }, [compactHeroHeight, heroHeight, reduceMotion])
  const heroStyle = useAnimatedStyle(() => ({ height: heroHeight.value }))
  useEffect(() => {
    if (!keyboardVisible) return
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: passwordFocused ? 80 : 0, animated: false })
    }, 50)
    return () => clearTimeout(timer)
  }, [emailFocused, keyboardVisible, passwordFocused])

  const url = Linking.useLinkingURL()
  useEffect(() => {
    if (!url || oauthInProgress.current || url === handledDeepLink.current) return
    if (!isOAuthCallbackUrl(url, NATIVE_OAUTH_CALLBACK_URL)) return
    handledDeepLink.current = url
    createSessionFromUrl(url, NATIVE_OAUTH_CALLBACK_URL).catch(console.error)
  }, [url])

  const clearErrors = () => {
    setEmailError(null)
    setPasswordError(null)
    setAuthError(null)
  }
  const switchMode = (next: Mode) => {
    Haptics.selectionAsync()
    setMode(next)
    clearErrors()
  }
  const validateEmailField = () => {
    if (!email.trim()) { setEmailError('Email address is required.'); return false }
    if (!isValidEmail(email)) { setEmailError('Enter a valid email address.'); return false }
    setEmailError(null)
    return true
  }
  const validatePasswordField = () => {
    if (mode === 'sign-in') {
      if (!password) { setPasswordError('Password is required.'); return false }
      setPasswordError(null)
      return true
    }
    const error = validatePassword(password)
    setPasswordError(error)
    return !error
  }
  const handleEmailSubmit = async () => {
    const validEmail = validateEmailField()
    const validPassword = validatePasswordField()
    if (!validEmail || !validPassword) return false
    logArrival('auth-tap', { action: mode === 'sign-in' ? 'sign-in' : 'create-account' })
    setAuthError(null)
    setAuthErrorSource('email')
    setLoading('email')
    intentionalSignIn.current = true
    try {
      if (mode === 'sign-in') await signInWithEmail(email, password)
      else await signUpWithEmail(email, password)
      authSuccessAt.current = Date.now()
      logArrival('auth-success', { action: mode === 'sign-in' ? 'sign-in' : 'create-account' })
    } catch (error: unknown) {
      setAuthError(normalizeAuthError(error))
      throw error
    } finally {
      setLoading(null)
    }
    return true
  }
  const handleGoogle = async () => {
    logArrival('auth-tap', { action: 'google-sign-in' })
    setAuthError(null)
    setAuthErrorSource('google')
    setLoading('google')
    intentionalSignIn.current = true
    oauthInProgress.current = true
    try {
      await signInWithGoogle()
      authSuccessAt.current = Date.now()
      logArrival('auth-success', { action: 'google-sign-in' })
    } catch (error: unknown) {
      const normalized = normalizeAuthError(error)
      if (normalized.code === 'oauth_cancelled') return false
      setAuthError(normalized)
      throw error
    } finally {
      oauthInProgress.current = false
      setLoading(null)
    }
    return true
  }
  const handleApple = async () => {
    logArrival('auth-tap', { action: 'apple-sign-in' })
    setAuthError(null)
    setAuthErrorSource('apple')
    setLoading('apple')
    intentionalSignIn.current = true
    oauthInProgress.current = true
    try {
      await signInWithApple()
      authSuccessAt.current = Date.now()
      logArrival('auth-success', { action: 'apple-sign-in' })
    } catch (error: unknown) {
      const normalized = normalizeAuthError(error)
      if (normalized.code === 'oauth_cancelled') return false
      setAuthError(normalized)
      throw error
    } finally {
      oauthInProgress.current = false
      setLoading(null)
    }
    return true
  }
  const handleAuthNoticeAction = (action: AuthErrorAction) => {
    if (action === 'reset-password') router.push('/forgot-password')
    else if (action === 'switch-to-sign-in') switchMode('sign-in')
    else if (authErrorSource === 'google') googleButton.current?.press()
    else if (authErrorSource === 'apple') appleButton.current?.press()
    else emailButton.current?.press()
  }

  const isSignIn = mode === 'sign-in'
  const rules = useMemo(() => [
    { met: password.length >= 8, label: 'At least 8 characters' },
    { met: /[A-Z]/.test(password), label: 'One uppercase letter' },
    { met: /[0-9]/.test(password), label: 'One number' },
  ], [password])
  useEffect(() => {
    for (const rule of rules) {
      if (rule.met && !announcedRules.current.has(rule.label)) {
        announcedRules.current.add(rule.label)
        AccessibilityInfo.announceForAccessibility(`${rule.label} met`)
      }
      if (!rule.met) announcedRules.current.delete(rule.label)
    }
  }, [rules])

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        <Animated.View style={[styles.heroBand, heroStyle]}>
          <Image source={require('../assets/images/closet.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient
            colors={['rgba(14,17,22,0.35)', 'rgba(14,17,22,0.78)', UI_TOKENS.color.ink]}
            locations={[0, 0.58, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.heroContent, { paddingTop: insets.top + (keyboardVisible ? 6 : 12) }]}>
            {!keyboardVisible && (
              <>
                <Text style={styles.eyebrow}>AMODKA ATELIER</Text>
                <Text style={[styles.title, { fontFamily: type.display.fontFamily }]}>
                  {isSignIn ? 'Welcome back.' : 'Create your account.'}
                </Text>
                <Text style={styles.subtitle}>
                  {isSignIn ? 'Sign in to see your wardrobe and your looks.' : 'Save your wardrobe and keep it in sync.'}
                </Text>
              </>
            )}
          </View>
          <AppButton
            testID="sign-in-back"
            label=""
            accessibilityLabel="Back"
            variant="text"
            size="compact"
            leadingAccessory={<Ionicons name="chevron-back" size={22} color={UI_TOKENS.color.ivory} />}
            style={[styles.backButton, { top: insets.top + 8 }]}
            buttonStyle={styles.backButtonControl}
            onPress={() => {
              if (returnTo !== '/') {
                void AsyncStorage.removeItem(AUTH_RETURN_TO_STORAGE_KEY).catch(() => {})
                router.replace(returnTo)
              } else {
                router.replace('/welcome')
              }
            }}
          />
        </Animated.View>

        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[styles.scrollBody, { paddingBottom: keyboardVisible ? keyboardFooterHeight : 14 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {!keyboardVisible && (
            <View style={styles.tabs}>
              {(['sign-in', 'sign-up'] as const).map(tab => {
                const active = mode === tab
                return (
                  <AppButton
                    key={tab}
                    testID={`sign-in-tab-${tab}`}
                    label={tab === 'sign-in' ? 'Sign in' : 'Create account'}
                    accessibilityLabel={tab === 'sign-in' ? 'Sign in tab' : 'Create account tab'}
                    variant="text"
                    onPress={() => switchMode(tab)}
                    buttonStyle={[styles.tabButton, active ? styles.tabButtonActive : styles.tabButtonInactive]}
                    labelStyle={[styles.tabLabel, active && styles.tabLabelActive]}
                  />
                )
              })}
            </View>
          )}

          {!keyboardVisible && isGuest && wardrobeTotalCount > 0 && (
            <View style={styles.guestNotice}>
              <Text style={styles.guestNoticeText}>
                {isSignIn
                  ? `Signing in to an existing account won't keep the ${wardrobeTotalCount} ${wardrobeTotalCount === 1 ? 'piece' : 'pieces'} you added as a guest.`
                  : `Your ${wardrobeTotalCount} ${wardrobeTotalCount === 1 ? 'piece' : 'pieces'} will be added to your new account.`}
              </Text>
            </View>
          )}

          <Animated.View key={mode} entering={reduceMotion ? undefined : FadeIn.duration(200)} style={styles.formStack}>
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Email address</Text>
              <View style={[styles.inputWrap, emailFocused && styles.inputFocused, !!emailError && styles.inputError]}>
                <TextInput
                  testID="sign-in-email"
                  style={styles.textInput}
                  placeholder="name@example.com"
                  placeholderTextColor="rgba(246,242,234,0.58)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="emailAddress"
                  autoCorrect={false}
                  returnKeyType="next"
                  value={email}
                  onChangeText={value => { setAuthError(null); setEmail(value) }}
                  onFocus={() => { setEmailFocused(true); if (keyboardVisible) scrollRef.current?.scrollTo({ y: 0, animated: false }) }}
                  onBlur={() => { setEmailFocused(false); validateEmailField() }}
                />
              </View>
              {emailError && <View style={styles.fieldError}><Ionicons name="alert-circle-outline" size={15} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{emailError}</Text></View>}
            </View>

            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Password</Text>
              <View style={[styles.inputWrap, passwordFocused && styles.inputFocused, !!passwordError && styles.inputError]}>
                <TextInput
                  testID="sign-in-password"
                  style={[styles.textInput, styles.passwordInput]}
                  placeholder="Enter your password"
                  placeholderTextColor="rgba(246,242,234,0.58)"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete={isSignIn ? 'password' : 'new-password'}
                  textContentType={isSignIn ? 'password' : 'newPassword'}
                  returnKeyType="done"
                  onSubmitEditing={() => emailButton.current?.press()}
                  value={password}
                  onChangeText={value => { setAuthError(null); setPassword(value) }}
                  onFocus={() => { setPasswordFocused(true); if (keyboardVisible) scrollRef.current?.scrollTo({ y: 80, animated: false }) }}
                  onBlur={() => { setPasswordFocused(false); validatePasswordField() }}
                />
                <AppButton
                  testID="sign-in-toggle-password"
                  label=""
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  variant="text"
                  size="compact"
                  buttonStyle={styles.eyeButton}
                  leadingAccessory={<Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color="rgba(246,242,234,0.78)" />}
                  onPress={() => setShowPassword(value => !value)}
                />
              </View>
              {mode === 'sign-up' && (passwordFocused || password.length > 0) && (
                <View style={styles.passwordRules} accessibilityLabel="Password requirements">
                  {rules.map(({ met, label }) => (
                    <View key={label} style={styles.ruleRow} accessibilityLiveRegion="polite">
                      <View style={[styles.ruleRing, met && styles.ruleRingMet]}>
                        {met && <Ionicons name="checkmark" size={12} color={UI_TOKENS.color.ink} />}
                      </View>
                      <Text style={[styles.ruleText, met && styles.ruleMet]}>{label}</Text>
                    </View>
                  ))}
                </View>
              )}
              {passwordError && <View style={styles.fieldError}><Ionicons name="alert-circle-outline" size={15} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{passwordError}</Text></View>}
              {isSignIn && !keyboardVisible && (
                <AppButton
                  testID="forgot-password-link"
                  label="Forgot password?"
                  onPress={() => router.push('/forgot-password')}
                  variant="text"
                  size="compact"
                  labelStyle={styles.forgotText}
                  buttonStyle={styles.forgotButton}
                />
              )}
            </View>
          </Animated.View>

          {authError && (
            <AuthNotice
              error={authError}
              onAction={handleAuthNoticeAction}
              onLayout={event => scrollRef.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: true })}
            />
          )}

        </ScrollView>

        <View
          testID="sign-in-sticky-footer"
          onLayout={event => {
            const { y, height } = event.nativeEvent.layout
            footerLayout.current = { y, height }
          }}
          style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          <AppButton
            testID="sign-in-submit"
            actionRef={emailButton}
            label={isSignIn ? 'Sign in' : 'Create account'}
            loadingLabel={isSignIn ? 'Signing in…' : 'Creating account…'}
            successLabel={isSignIn ? 'Welcome back' : 'Account created'}
            successHoldMs={isSignIn ? 400 : 650}
            holdSuccessUntilUnmount={isSignIn}
            onDone={() => setAuthActionDone(true)}
            onPress={handleEmailSubmit}
            disabled={loading !== null && loading !== 'email'}
            variant="primaryOnDark"
            buttonStyle={styles.submitButton}
          />
          {!keyboardVisible && (isSignIn ? (
            <LegalLinks tone="light" />
          ) : (
            <Text style={styles.agreement}>
              By creating an account you agree to{' '}
              <Text onPress={() => router.push('/terms-of-service')} accessibilityRole="link" style={styles.agreementLink}>Terms of Service</Text>
              {' '}and{' '}
              <Text onPress={() => router.push('/privacy-policy')} accessibilityRole="link" style={styles.agreementLink}>Privacy Policy</Text>.
            </Text>
          ))}
          {!keyboardVisible && (
            <View style={styles.socialBlock}>
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerLabel}>or continue with</Text>
                <View style={styles.dividerLine} />
              </View>
              <View style={styles.socialRow}>
                <AppButton
                  testID="sign-in-google"
                  actionRef={googleButton}
                  label="Google"
                  loadingLabel="Signing in…"
                  successLabel="Welcome back"
                  successHoldMs={isSignIn ? 400 : 350}
                  holdSuccessUntilUnmount={isSignIn}
                  onDone={() => setAuthActionDone(true)}
                  onPress={handleGoogle}
                  disabled={loading !== null && loading !== 'google'}
                  variant="secondary"
                  style={styles.socialButtonWrap}
                  buttonStyle={styles.socialButton}
                  labelStyle={styles.socialLabel}
                  leadingAccessory={<Ionicons name="logo-google" size={18} color={UI_TOKENS.color.ivory} />}
                />
                <AppButton
                  testID="sign-in-apple"
                  actionRef={appleButton}
                  label="Apple"
                  loadingLabel="Signing in…"
                  successLabel="Welcome back"
                  successHoldMs={isSignIn ? 400 : 350}
                  holdSuccessUntilUnmount={isSignIn}
                  onDone={() => setAuthActionDone(true)}
                  onPress={handleApple}
                  disabled={loading !== null && loading !== 'apple'}
                  variant="secondary"
                  style={styles.socialButtonWrap}
                  buttonStyle={styles.socialButton}
                  labelStyle={styles.socialLabel}
                  leadingAccessory={<Ionicons name="logo-apple" size={19} color={UI_TOKENS.color.ivory} />}
                />
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: UI_TOKENS.color.ink },
  flex: { flex: 1 },
  heroBand: { position: 'relative', overflow: 'hidden', backgroundColor: UI_TOKENS.color.ink },
  heroContent: { flex: 1, paddingHorizontal: 24, justifyContent: 'flex-end', paddingBottom: 15 },
  backButton: {
    position: 'absolute', left: 16, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(14,17,22,0.4)', alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', zIndex: 2,
  },
  backButtonControl: { width: 44, height: 44, minHeight: 44, paddingHorizontal: 0 },
  eyebrow: { color: UI_TOKENS.color.champagne, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12, letterSpacing: 3.6, marginBottom: 5 },
  title: { color: UI_TOKENS.color.ivory, fontSize: 34, lineHeight: 39, fontWeight: '500', marginBottom: 2 },
  subtitle: { color: 'rgba(246,242,234,0.88)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 21 },
  scrollBody: { paddingHorizontal: 24, paddingTop: 8 },
  tabs: { flexDirection: 'row', height: 48, borderBottomWidth: 1, borderBottomColor: 'rgba(246,242,234,0.16)', marginBottom: 17 },
  tabButton: { flex: 1, height: 48, minHeight: 48, borderRadius: 0, position: 'relative', paddingHorizontal: 8 },
  tabLabel: { color: 'rgba(246,242,234,0.78)', fontSize: 15, fontWeight: '500' },
  tabLabelActive: { color: UI_TOKENS.color.ivory, fontWeight: '600' },
  tabButtonActive: { borderBottomWidth: 2, borderBottomColor: UI_TOKENS.color.champagne },
  tabButtonInactive: { borderBottomWidth: 2, borderBottomColor: 'transparent' },
  guestNotice: { marginBottom: 12, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 12, backgroundColor: 'rgba(246,242,234,0.08)', borderWidth: 1, borderColor: 'rgba(246,242,234,0.17)' },
  guestNoticeText: { color: 'rgba(246,242,234,0.88)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12, lineHeight: 17 },
  formStack: { gap: 13 },
  fieldBlock: { gap: 7 },
  fieldLabel: { color: 'rgba(246,242,234,0.92)', fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  inputWrap: {
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(246,242,234,0.22)',
    backgroundColor: UI_TOKENS.color.inkRaised,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputFocused: { borderColor: UI_TOKENS.color.champagne, borderWidth: 1.5 },
  inputError: { borderColor: UI_TOKENS.color.errorOnDark },
  textInput: { flex: 1, height: '100%', paddingHorizontal: 15, color: UI_TOKENS.color.ivory, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 16 },
  passwordInput: { paddingRight: 2 },
  eyeButton: { width: 44, height: 44, minHeight: 44, paddingHorizontal: 0 },
  fieldError: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  errorText: { color: UI_TOKENS.color.errorOnDark, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13.5, flexShrink: 1 },
  passwordRules: { gap: 5, marginTop: 1 },
  ruleRow: { minHeight: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleRing: { width: 16, height: 16, borderWidth: 1, borderColor: 'rgba(246,242,234,0.54)', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  ruleRingMet: { borderColor: UI_TOKENS.color.champagne, backgroundColor: UI_TOKENS.color.champagne },
  ruleText: { color: 'rgba(246,242,234,0.78)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12.5 },
  ruleMet: { color: UI_TOKENS.color.ivory },
  forgotButton: { minHeight: 48, alignSelf: 'flex-end', marginTop: -5, marginRight: -8 },
  forgotText: { color: 'rgba(246,242,234,0.92)', fontSize: 13 },
  socialBlock: { marginTop: 15, paddingBottom: 8 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  dividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(246,242,234,0.18)' },
  dividerLabel: { color: 'rgba(246,242,234,0.76)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12.5 },
  socialRow: { flexDirection: 'row', gap: 12 },
  socialButtonWrap: { flex: 1 },
  socialButton: { width: '100%', height: 52, minHeight: 52, borderColor: 'rgba(246,242,234,0.36)', borderRadius: 14 },
  socialLabel: { color: UI_TOKENS.color.ivory, fontSize: 14 },
  stickyFooter: { backgroundColor: UI_TOKENS.color.ink, paddingTop: 9, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: 'rgba(246,242,234,0.1)' },
  submitButton: { height: 56, borderRadius: 15 },
  agreement: { color: 'rgba(246,242,234,0.82)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12.5, lineHeight: 17, textAlign: 'center', marginTop: 7 },
  agreementLink: { color: UI_TOKENS.color.ivory, textDecorationLine: 'underline', textDecorationColor: UI_TOKENS.color.champagne },
})
