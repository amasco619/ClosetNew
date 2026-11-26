import { useEffect, useRef, useState } from 'react'
import {
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { StatusBar } from 'expo-status-bar'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { isLoaded } from 'expo-font'
import Svg, { Path, Rect } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { requestPasswordReset, isValidEmail } from '../lib/auth'
import { dismissAllIfPossible } from '@/lib/navigation'
import { AppButton, type AppButtonHandle } from '@/components/AppButton'
import { getUiTypeStyles, UI_TOKENS } from '@/constants/uiTokens'

export default function ForgotPasswordScreen() {
  const insets = useSafeAreaInsets()
  const submitButton = useRef<AppButtonHandle>(null)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [focused, setFocused] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const type = getUiTypeStyles(isLoaded('CormorantGaramond_500Medium'), Platform.OS)

  const goToSignIn = () => {
    dismissAllIfPossible(router)
    router.replace('/sign-in')
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissAllIfPossible(router)
      router.replace('/sign-in')
      return true
    })
    return () => sub.remove()
  }, [])
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const validateEmail = () => {
    if (!email.trim()) {
      setEmailError('Email address is required.')
      return false
    }
    if (!isValidEmail(email)) {
      setEmailError('Enter a valid email address.')
      return false
    }
    setEmailError(null)
    return true
  }
  const handleSubmit = async () => {
    if (!validateEmail()) return false
    setAuthError(null)
    setLoading(true)
    try {
      await requestPasswordReset(email)
    } catch (err: any) {
      setAuthError(err.message?.replace('[requestPasswordReset] ', '') ?? 'Something went wrong.')
      throw err
    } finally {
      setLoading(false)
    }
    return true
  }
  const handleSuccess = () => {
    setSuccess(true)
    setCooldown(30)
  }

  if (success) {
    return (
      <View style={styles.container}>
        <StatusBar style="light" />
        <Image source={require('../assets/images/closet.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['rgba(14,17,22,0.42)', 'rgba(14,17,22,0.84)', UI_TOKENS.color.ink]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
        <View style={[styles.successContent, { paddingTop: insets.top + 18, paddingBottom: Math.max(insets.bottom + 24, 34) }]}>
          <View style={styles.successBody}>
            <Svg width={64} height={56} viewBox="0 0 64 56" accessibilityLabel="Envelope">
              <Rect x="5" y="8" width="54" height="40" rx="5" fill="none" stroke={UI_TOKENS.color.champagne} strokeWidth="1.5" />
              <Path d="M7 12L32 31L57 12" fill="none" stroke={UI_TOKENS.color.champagne} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <Text style={[styles.heading, styles.successHeading, { fontFamily: type.display.fontFamily }]}>Check your email</Text>
            <Text style={styles.successText}>
              If an account exists for {email.trim().toLowerCase()}, we have sent a reset link. It can take a minute to arrive.
            </Text>
            <AppButton
              testID="forgot-password-back-to-sign-in"
              label="Back to sign in"
              variant="secondary"
              buttonStyle={styles.secondaryButton}
              labelStyle={styles.secondaryLabel}
              onPress={goToSignIn}
            />
            <AppButton
              testID="forgot-password-resend"
              actionRef={submitButton}
              label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend link'}
              loadingLabel="Sending…"
              successLabel="Link sent"
              onPress={handleSubmit}
              onDone={handleSuccess}
              successHoldMs={650}
              variant="text"
              disabled={cooldown > 0 || loading}
              labelStyle={styles.resendLabel}
              buttonStyle={styles.resendButton}
            />
            {authError && <View style={styles.errorRow} accessibilityRole="alert"><Ionicons name="alert-circle-outline" size={16} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{authError}</Text></View>}
          </View>
          <View style={styles.bottomBrand}><Text style={styles.eyebrow}>AMODKA ATELIER</Text></View>
        </View>
        <AppButton
          testID="forgot-password-back"
          label=""
          accessibilityLabel="Back"
          variant="text"
          size="compact"
          leadingAccessory={<Ionicons name="chevron-back" size={22} color={UI_TOKENS.color.ivory} />}
          style={[styles.backButton, { top: insets.top + 8 }]}
          buttonStyle={styles.backButtonControl}
          onPress={goToSignIn}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={0}>
        <View style={styles.heroBand}>
          <Image source={require('../assets/images/closet.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={['rgba(14,17,22,0.35)', 'rgba(14,17,22,0.78)', UI_TOKENS.color.ink]} locations={[0, 0.58, 1]} style={StyleSheet.absoluteFill} />
          <View style={[styles.heroContent, { paddingTop: insets.top + 10 }]}>
            <Text style={styles.eyebrow}>AMODKA ATELIER</Text>
            <Text style={[styles.heading, { fontFamily: type.display.fontFamily }]}>Reset your password</Text>
            <Text style={styles.subtitle}>Enter your email and we&apos;ll send you a link to reset it.</Text>
          </View>
          <AppButton
            testID="forgot-password-back"
            label=""
            accessibilityLabel="Back"
            variant="text"
            size="compact"
            leadingAccessory={<Ionicons name="chevron-back" size={22} color={UI_TOKENS.color.ivory} />}
            style={[styles.backButton, { top: insets.top + 8 }]}
            buttonStyle={styles.backButtonControl}
            onPress={goToSignIn}
          />
        </View>
        <ScrollView
          contentContainerStyle={[styles.formContent, { paddingBottom: Math.max(insets.bottom + 24, 34) }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Email address</Text>
            <TextInput
              testID="forgot-password-email"
              style={[styles.input, focused && styles.inputFocused, emailError && styles.inputError]}
              value={email}
              onChangeText={value => { setEmail(value); setAuthError(null) }}
              onBlur={() => { setFocused(false); validateEmail() }}
              onFocus={() => setFocused(true)}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              autoCorrect={false}
              returnKeyType="send"
              onSubmitEditing={() => submitButton.current?.press()}
              placeholder="name@example.com"
              placeholderTextColor="rgba(246,242,234,0.58)"
            />
            {emailError && <View style={styles.errorRow}><Ionicons name="alert-circle-outline" size={16} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{emailError}</Text></View>}
          </View>
          <AppButton
            testID="forgot-password-submit"
            actionRef={submitButton}
            label="Send reset link"
            loadingLabel="Sending…"
            successLabel="Link sent"
            onPress={handleSubmit}
            onDone={handleSuccess}
            successHoldMs={650}
            variant="primaryOnDark"
            buttonStyle={styles.submitButton}
            disabled={loading}
            accessibilityLabel="Send reset link"
            errorLabel="Could not send the reset link"
          />
          {authError && <View style={[styles.errorRow, styles.authError]} accessibilityRole="alert"><Ionicons name="alert-circle-outline" size={16} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{authError}</Text></View>}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: UI_TOKENS.color.ink },
  flex: { flex: 1 },
  heroBand: { height: 224, position: 'relative', overflow: 'hidden' },
  heroContent: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 24, paddingBottom: 17 },
  backButton: {
    position: 'absolute', left: 16, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(14,17,22,0.4)', alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', zIndex: 2,
  },
  backButtonControl: { width: 44, height: 44, minHeight: 44, paddingHorizontal: 0 },
  eyebrow: { color: UI_TOKENS.color.champagne, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12, letterSpacing: 3.6, marginBottom: 7 },
  heading: { color: UI_TOKENS.color.ivory, fontSize: 34, lineHeight: 39, fontWeight: '500', marginBottom: 4 },
  subtitle: { color: 'rgba(246,242,234,0.88)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 22 },
  formContent: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 24 },
  fieldBlock: { gap: 8, marginBottom: 20 },
  label: { color: 'rgba(246,242,234,0.92)', fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  input: { height: 56, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(246,242,234,0.22)', backgroundColor: UI_TOKENS.color.inkRaised, paddingHorizontal: 15, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 16, color: UI_TOKENS.color.ivory },
  inputFocused: { borderColor: UI_TOKENS.color.champagne, borderWidth: 1.5 },
  inputError: { borderColor: UI_TOKENS.color.errorOnDark },
  submitButton: { width: '100%', height: 56 },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 8 },
  errorText: { flex: 1, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13.5, lineHeight: 19, color: UI_TOKENS.color.errorOnDark },
  authError: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(242,184,191,0.35)', backgroundColor: 'rgba(242,184,191,0.08)' },
  successContent: { flex: 1, paddingHorizontal: 24, justifyContent: 'space-between' },
  successBody: { alignItems: 'flex-start', marginTop: 'auto', marginBottom: 'auto' },
  successHeading: { marginTop: 23, marginBottom: 10 },
  successText: { color: 'rgba(246,242,234,0.9)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 23, marginBottom: 24, maxWidth: 340 },
  secondaryButton: { width: '100%', height: 54, borderColor: 'rgba(246,242,234,0.46)', marginBottom: 6 },
  secondaryLabel: { color: UI_TOKENS.color.ivory },
  resendButton: { minHeight: 48, alignSelf: 'center' },
  resendLabel: { color: UI_TOKENS.color.ivory, textDecorationLine: 'underline', textDecorationColor: UI_TOKENS.color.champagne },
  bottomBrand: { alignItems: 'center', paddingVertical: 8 },
})
