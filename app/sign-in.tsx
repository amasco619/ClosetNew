import { useState, useEffect, useRef } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, ScrollView, Platform,
  Pressable,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { BlurView } from 'expo-blur'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import * as Linking from 'expo-linking'
import * as Haptics from 'expo-haptics'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  FadeInDown,
  FadeInUp,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated'
import {
  signInWithEmail, signUpWithEmail, signInWithGoogle, signInWithApple,
  createSessionFromUrl,
  isValidEmail, validatePassword,
} from '../lib/auth'
import { NATIVE_OAUTH_CALLBACK_URL, isOAuthCallbackUrl } from '../lib/oauth-callback'
import { useApp } from '@/contexts/AppContext'
import Colors from '@/constants/colors'
import { AuthNotice } from '@/components/AuthNotice'
import { AppButton, type AppButtonHandle } from '@/components/AppButton'
import { LegalLinks } from '@/components/LegalLinks'
import { normalizeAuthError, type AuthError, type AuthErrorAction } from '@/lib/authErrors'

type Mode = 'sign-in' | 'sign-up'
type LoadingAction = null | 'google' | 'apple' | 'email'
type AuthSource = 'email' | 'google' | 'apple'

export default function SignInScreen() {
  const insets = useSafeAreaInsets()
  const { isAuthenticated, isGuest, wardrobeTotalCount } = useApp()
  const [mode, setMode] = useState<Mode>('sign-in')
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
  const scrollRef = useRef<ScrollView>(null)
  const emailButton = useRef<AppButtonHandle>(null)
  const googleButton = useRef<AppButtonHandle>(null)
  const appleButton = useRef<AppButtonHandle>(null)
  const [authActionDone, setAuthActionDone] = useState(false)

  // Guards the isAuthenticated effect so it only triggers navigation when the
  // user has actively pressed a sign-in button in this session. Without this,
  // a stale Supabase session restored from SecureStore on app boot would call
  // setIsAuthenticated(true) inside loadData() and auto-navigate the user away
  // from this screen before they have done anything intentional.
  const intentionalSignIn = useRef(false)

  // Prevents the Linking deep-link handler (below) from calling
  // createSessionFromUrl while openAuthSessionAsync is already in flight for
  // the same URL.  Two concurrent calls compete for the Supabase processLock
  // and deadlock, leaving the spinner frozen indefinitely.
  const oauthInProgress = useRef(false)
  // Deduplicate: only process each deep-link URL once even if the Linking
  // event fires multiple times (e.g. app foregrounded twice with same URL).
  const handledDeepLink = useRef<string | null>(null)

  // Mount guard: redirect immediately if the screen is reached while already
  // authenticated (e.g. via a router.push from outside the intentional sign-in
  // flow). The effect below handles the normal post-sign-in redirect;
  // this one catches the edge case where the user was never meant to land here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (isAuthenticated) router.replace('/') }, [])

  useEffect(() => {
    if (isAuthenticated && intentionalSignIn.current && authActionDone) {
      if (router.canDismiss()) router.dismissAll()
      router.replace('/')
    }
  }, [isAuthenticated, authActionDone])

  // Ken Burns subtle motion on background
  const bgScale = useSharedValue(1)
  useEffect(() => {
    bgScale.value = withRepeat(
      withTiming(1.07, { duration: 16000, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    )
  }, [bgScale])
  const animatedBgStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bgScale.value }],
  }))

  const url = Linking.useLinkingURL()
  useEffect(() => {
    if (!url) return
    if (oauthInProgress.current) return        // openAuthSessionAsync owns this
    if (url === handledDeepLink.current) return // already processed this URL
    if (!isOAuthCallbackUrl(url, NATIVE_OAUTH_CALLBACK_URL)) return
    handledDeepLink.current = url
    createSessionFromUrl(url, NATIVE_OAUTH_CALLBACK_URL).catch(console.error)
  }, [url])

  const clearErrors = () => {
    setEmailError(null)
    setPasswordError(null)
    setAuthError(null)
  }

  const switchMode = (m: Mode) => {
    Haptics.selectionAsync()
    setMode(m)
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
    const err = validatePassword(password)
    setPasswordError(err)
    return !err
  }

  const handleEmailSubmit = async () => {
    const validEmail = validateEmailField()
    const validPassword = validatePasswordField()
    if (!validEmail || !validPassword) return false

    setAuthError(null)
    setAuthErrorSource('email')
    setLoading('email')
    intentionalSignIn.current = true
    try {
      if (mode === 'sign-in') {
        await signInWithEmail(email, password)
        // Navigation is handled by the isAuthenticated effect above once
        // onAuthStateChange fires and loadUserDataFromDB finishes. Calling
        // router.replace('/') here would navigate before the DB load is
        // complete, causing a flash of the welcome screen.
      } else {
        await signUpWithEmail(email, password)
      }
    } catch (err: unknown) {
      setAuthError(normalizeAuthError(err))
      throw err
    } finally {
      setLoading(null)
    }
    return true
  }

  const handleGoogle = async () => {
    setAuthError(null)
    setAuthErrorSource('google')
    setLoading('google')
    intentionalSignIn.current = true
    oauthInProgress.current = true
    try {
      await signInWithGoogle()
    } catch (err: unknown) {
      const authError = normalizeAuthError(err)
      if (authError.code === 'oauth_cancelled') return false
      setAuthError(authError)
      throw err
    } finally {
      oauthInProgress.current = false
      setLoading(null)
    }
    return true
  }

  const handleApple = async () => {
    setAuthError(null)
    setAuthErrorSource('apple')
    setLoading('apple')
    intentionalSignIn.current = true
    oauthInProgress.current = true
    try {
      await signInWithApple()
    } catch (err: unknown) {
      const authError = normalizeAuthError(err)
      if (authError.code === 'oauth_cancelled') return false
      setAuthError(authError)
      throw err
    } finally {
      oauthInProgress.current = false
      setLoading(null)
    }
    return true
  }

  const handleAuthNoticeAction = (action: AuthErrorAction) => {
    if (action === 'reset-password') {
      router.push('/forgot-password')
    } else if (action === 'switch-to-sign-in') {
      switchMode('sign-in')
    } else if (authErrorSource === 'google') {
      googleButton.current?.press()
    } else if (authErrorSource === 'apple') {
      appleButton.current?.press()
    } else {
      emailButton.current?.press()
    }
  }

  const isSignIn = mode === 'sign-in'

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      {/* Atmospheric Background */}
      <Animated.View style={[StyleSheet.absoluteFill, animatedBgStyle]}>
        <Image
          source={require('../assets/images/closet.jpg')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      </Animated.View>

      {/* Deepened scrim — keeps auth form readable */}
      <LinearGradient
        colors={[Colors.navyScrimTop, Colors.navyScrimAuthMid, Colors.navyScrimAuthBottom]}
        locations={[0, 0.3, 0.82]}
        style={StyleSheet.absoluteFill}
      />

      {/* Back Navigation */}
      <View style={[styles.topNav, { paddingTop: Math.max(insets.top + 10, 36) }]}>
        <Pressable onPress={() => router.replace('/welcome')} hitSlop={12} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back">
          <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom + 28, 52) }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Brand Header */}
          <Animated.View entering={FadeInDown.delay(40).duration(280)} style={styles.headerGroup}>
            <Text style={styles.brandAtelier}>A M O D K A   A T E L I E R</Text>
            <Text style={styles.title}>Amodka</Text>
            <Text style={styles.tagline}>Your quiet-luxury stylist in your pocket.</Text>
          </Animated.View>

          {/* Social Auth */}
          <View style={styles.socialStack}>
            <Animated.View entering={FadeInDown.delay(100).duration(280)} style={styles.socialWrapper}>
              <AppButton
                testID="sign-in-google"
                actionRef={googleButton}
                label="Continue with Google"
                loadingLabel="Signing in…"
                successLabel="Welcome back"
                successHoldMs={350}
                onDone={() => setAuthActionDone(true)}
                onPress={handleGoogle}
                disabled={loading !== null && loading !== 'google'}
                variant="secondary"
                buttonStyle={styles.socialButton}
                labelStyle={styles.socialText}
                leadingAccessory={<Ionicons name="logo-google" size={18} color="#FFFFFF" />}
              />
            </Animated.View>
            <Animated.View entering={FadeInDown.delay(160).duration(280)} style={styles.socialWrapper}>
              <AppButton
                testID="sign-in-apple"
                actionRef={appleButton}
                label="Continue with Apple"
                loadingLabel="Signing in…"
                successLabel="Welcome back"
                successHoldMs={350}
                onDone={() => setAuthActionDone(true)}
                onPress={handleApple}
                disabled={loading !== null && loading !== 'apple'}
                variant="secondary"
                buttonStyle={[styles.socialButton, styles.socialButtonApple]}
                labelStyle={styles.socialText}
                leadingAccessory={<Ionicons name="logo-apple" size={20} color={Colors.secondary} />}
              />
            </Animated.View>
          </View>

          {/* Divider */}
          <Animated.View entering={FadeInDown.delay(200).duration(280)} style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>or</Text>
            <View style={styles.dividerLine} />
          </Animated.View>

          {/* Sign in / Create account tabs */}
          <Animated.View entering={FadeInDown.delay(220).duration(280)} style={styles.tabContainer}>
            <TouchableOpacity onPress={() => switchMode('sign-in')} activeOpacity={0.82} style={styles.tab} accessibilityRole="button">
              <Text style={[styles.tabLabel, isSignIn && styles.tabLabelActive]}>Sign in</Text>
              {isSignIn && <View style={styles.activeIndicator} />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => switchMode('sign-up')} activeOpacity={0.82} style={styles.tab} accessibilityRole="button">
              <Text style={[styles.tabLabel, !isSignIn && styles.tabLabelActive]}>Create account</Text>
              {!isSignIn && <View style={styles.activeIndicator} />}
            </TouchableOpacity>
          </Animated.View>

          {isGuest && wardrobeTotalCount > 0 && (
            <View style={styles.guestDataNotice}>
              <Text style={styles.guestDataNoticeText}>
                {isSignIn
                  ? `Signing in to an existing account won't keep the ${wardrobeTotalCount} ${wardrobeTotalCount === 1 ? 'piece' : 'pieces'} you added as a guest.`
                  : `Your ${wardrobeTotalCount} ${wardrobeTotalCount === 1 ? 'piece' : 'pieces'} will be added to your new account.`}
              </Text>
            </View>
          )}

          {/* Form */}
          <Animated.View entering={FadeInDown.delay(260).duration(280)} style={styles.formStack}>

            {/* Email */}
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Email address *</Text>
              <View style={[styles.glassInputContainer, emailFocused && styles.inputFocused, !!emailError && styles.inputError]}>
                <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
                <TextInput
                  style={styles.textInput}
                  placeholder="stylist@amodka.com"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  returnKeyType="next"
                  value={email}
                  onChangeText={value => { setAuthError(null); setEmail(value) }}
                  onFocus={() => setEmailFocused(true)}
                  onBlur={() => { setEmailFocused(false); validateEmailField() }}
                />
              </View>
              {emailError && <View style={styles.errorBox}><Text style={styles.errorText}>{emailError}</Text></View>}
            </View>

            {/* Password */}
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Password *</Text>
              <View style={[styles.glassInputContainer, passwordFocused && styles.inputFocused, !!passwordError && styles.inputError]}>
                <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
                <TextInput
                  style={[styles.textInput, styles.textInputFlex]}
                  placeholder="••••••••••••"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={() => emailButton.current?.press()}
                  value={password}
                  onChangeText={value => { setAuthError(null); setPassword(value) }}
                  onFocus={() => setPasswordFocused(true)}
                  onBlur={() => { setPasswordFocused(false); validatePasswordField() }}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(v => !v)}
                  style={styles.eyeBtn}
                  hitSlop={8}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color="rgba(255,255,255,0.4)" />
                </TouchableOpacity>
              </View>
              {mode === 'sign-up' && (
                <View style={styles.passwordRules}>
                  {([
                    { met: password.length >= 8, label: 'At least 8 characters' },
                    { met: /[A-Z]/.test(password), label: 'One uppercase letter' },
                    { met: /[0-9]/.test(password), label: 'One number' },
                  ] as { met: boolean; label: string }[]).map(({ met, label }) => (
                    <View key={label} style={styles.ruleRow}>
                      <Ionicons name={met ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={met ? Colors.secondary : 'rgba(255,255,255,0.35)'} />
                      <Text style={[styles.ruleText, met && styles.ruleMet]}>{label}</Text>
                    </View>
                  ))}
                </View>
              )}
              {passwordError && <View style={styles.errorBox}><Text style={styles.errorText}>{passwordError}</Text></View>}
            </View>

          </Animated.View>

          {authError && (
            <AuthNotice
              error={authError}
              onAction={handleAuthNoticeAction}
              onLayout={event => {
                scrollRef.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: true })
              }}
            />
          )}

          {/* Submit */}
          <Animated.View entering={FadeInUp.delay(300).duration(280)} style={styles.submitContainer}>
            <AppButton
              testID="sign-in-submit"
              actionRef={emailButton}
              label={isSignIn ? 'Sign in' : 'Create account'}
              loadingLabel={isSignIn ? 'Signing in…' : 'Creating account…'}
              successLabel={isSignIn ? 'Welcome back' : 'Account created'}
              successHoldMs={isSignIn ? 350 : 650}
              onDone={() => setAuthActionDone(true)}
              onPress={handleEmailSubmit}
              disabled={loading !== null && loading !== 'email'}
              variant="primaryOnDark"
              buttonStyle={styles.submitBtn}
            />
          </Animated.View>

          {/* Forgot password */}
          {isSignIn && (
            <AppButton
              testID="forgot-password-link"
              label="Forgot password?"
              onPress={() => router.push('/forgot-password')}
              variant="text"
              size="compact"
              labelStyle={styles.forgotText}
              buttonStyle={styles.forgotBtn}
            />
          )}
          <LegalLinks tone="light" />

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.primary,
  },
  flex: { flex: 1 },
  topNav: {
    paddingHorizontal: 20,
    zIndex: 10,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.glassBorderWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  headerGroup: {
    marginBottom: 28,
  },
  brandAtelier: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10,
    color: Colors.secondary,
    letterSpacing: 4.5,
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 34,
    color: '#FFFFFF',
    letterSpacing: -0.8,
    marginBottom: 4,
  },
  tagline: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: 'rgba(255,255,255,0.65)',
    letterSpacing: -0.1,
  },
  socialStack: {
    gap: 12,
    marginBottom: 24,
  },
  socialWrapper: {
    width: '100%',
    height: 52,
  },
  socialButton: {
    width: '100%',
    height: 52,
    borderRadius: 16,
    backgroundColor: Colors.glassSurface,
    borderWidth: 1,
    borderColor: Colors.glassBorderWhite,
  },
  socialButtonApple: {
    backgroundColor: Colors.glassSurfaceGold,
    borderColor: Colors.glassBorder,
  },
  socialText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  dividerLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: 'rgba(255,255,255,0.35)',
    paddingHorizontal: 16,
  },
  tabContainer: {
    flexDirection: 'row',
    gap: 24,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
    marginBottom: 24,
  },
  tab: {
    paddingBottom: 12,
    position: 'relative',
  },
  tabLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    color: 'rgba(255,255,255,0.40)',
  },
  tabLabelActive: {
    fontFamily: 'Inter_700Bold',
    color: '#FFFFFF',
  },
  activeIndicator: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    height: 2,
    borderRadius: 1,
    backgroundColor: Colors.secondary,
  },
  formStack: {
    gap: 4,
  },
  guestDataNotice: {
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  guestDataNoticeText: {
    color: 'rgba(255,255,255,0.78)',
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 18,
  },
  fieldBlock: {
    marginBottom: 18,
    gap: 8,
  },
  fieldLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: 'rgba(255,255,255,0.80)',
    letterSpacing: 0.2,
  },
  glassInputContainer: {
    width: '100%',
    height: 54,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputFocused: {
    borderColor: Colors.secondary,
  },
  inputError: {
    borderColor: Colors.blush,
  },
  textInput: {
    height: '100%',
    paddingHorizontal: 18,
    fontFamily: 'Inter_500Medium',
    fontSize: 16,
    color: '#FFFFFF',
    flex: 1,
  },
  textInputFlex: {
    flex: 1,
  },
  eyeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passwordRules: {
    gap: 6,
    marginTop: 4,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ruleText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: 'rgba(255,255,255,0.35)',
  },
  ruleMet: {
    color: Colors.secondary,
  },
  errorBox: {
    backgroundColor: 'rgba(212,96,90,0.18)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(212,96,90,0.3)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 4,
  },
  errorText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#FFCCCB',
  },
  submitContainer: {
    marginTop: 4,
    marginBottom: 4,
  },
  submitBtn: {
    height: 56,
    borderRadius: 16,
    shadowColor: Colors.secondary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  forgotBtn: {
    alignSelf: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  forgotText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#F6F2EA',
  },
})
