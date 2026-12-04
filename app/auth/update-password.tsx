import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { isLoaded } from 'expo-font'
import * as Haptics from 'expo-haptics'
import Svg, { Path } from 'react-native-svg'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  createPasswordRecoverySessionFromUrl,
  updatePassword,
  validatePassword,
} from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { prepareRecoverySession } from '../../lib/emailRecovery'
import { dismissAllIfPossible } from '../../lib/navigation'
import { AppButton, type AppButtonHandle } from '@/components/AppButton'
import { getUiTypeStyles, UI_TOKENS } from '@/constants/uiTokens'

export default function UpdatePasswordScreen() {
  const insets = useSafeAreaInsets()
  const submitButton = useRef<AppButtonHandle>(null)
  const callback = useLocalSearchParams<{
    code?: string
    type?: string
    error?: string
    error_description?: string
  }>()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null)
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [recoveryResult, setRecoveryResult] = useState<{
    callbackKey: string;
    status: 'ready' | 'invalid';
  } | null>(null)
  const callbackKey = JSON.stringify([callback.code, callback.type, callback.error])
  const recoveryStatus = recoveryResult?.callbackKey === callbackKey ? recoveryResult.status : 'preparing'
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [newFocused, setNewFocused] = useState(false)
  const [confirmFocused, setConfirmFocused] = useState(false)
  const reduceMotion = useReducedMotion()
  const hangerRotation = useSharedValue(0)
  const type = getUiTypeStyles(isLoaded('CormorantGaramond_500Medium'), Platform.OS)
  const hangerStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${hangerRotation.value}deg` }],
  }))

  useEffect(() => {
    let active = true
    async function prepare() {
      await prepareRecoverySession(
        { code: callback.code, type: callback.type, error: callback.error },
        createPasswordRecoverySessionFromUrl,
        () => supabase.auth.getClaims(),
      )
      if (active) setRecoveryResult({ callbackKey, status: 'ready' })
    }
    prepare().catch(() => {
      if (active) setRecoveryResult({ callbackKey, status: 'invalid' })
    })
    return () => { active = false }
  }, [callback.code, callback.error, callback.type, callbackKey])

  useEffect(() => {
    if (recoveryStatus !== 'invalid') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissAllIfPossible(router)
      router.replace('/sign-in')
      return true
    })
    return () => sub.remove()
  }, [recoveryStatus])

  const requestAnotherLink = () => {
    dismissAllIfPossible(router)
    router.replace('/forgot-password')
  }
  const validateNewPassword = () => {
    const error = validatePassword(newPassword)
    setNewPasswordError(error)
    return !error
  }
  const validateConfirmPassword = () => {
    if (confirmPassword !== newPassword) {
      setConfirmPasswordError('Passwords do not match.')
      return false
    }
    setConfirmPasswordError(null)
    return true
  }
  const handleSubmit = async () => {
    if (recoveryStatus !== 'ready' || loading) return false
    const validNew = validateNewPassword()
    const validConfirm = validateConfirmPassword()
    if (!validNew || !validConfirm) return false
    setAuthError(null)
    setLoading(true)
    try {
      await updatePassword(newPassword)
    } catch (err: any) {
      setAuthError(err.message?.replace('[updatePassword] ', '') ?? 'Something went wrong.')
      throw err
    } finally {
      setLoading(false)
    }
    return true
  }
  const rules = useMemo(() => [
    { met: newPassword.length >= 8, label: 'At least 8 characters' },
    { met: /[A-Z]/.test(newPassword), label: 'One uppercase letter' },
    { met: /[0-9]/.test(newPassword), label: 'One number' },
  ], [newPassword])
  const announced = useRef(new Set<string>())
  useEffect(() => {
    for (const rule of rules) {
      if (rule.met && !announced.current.has(rule.label)) {
        announced.current.add(rule.label)
        AccessibilityInfo.announceForAccessibility(`${rule.label} met`)
      }
      if (!rule.met) announced.current.delete(rule.label)
    }
  }, [rules])
  const showRules = newFocused || newPassword.length > 0

  useEffect(() => {
    if (!success) return
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    if (reduceMotion) return
    hangerRotation.value = withSequence(
      withTiming(8, { duration: 160, easing: Easing.out(Easing.quad) }),
      withTiming(-5, { duration: 240, easing: Easing.inOut(Easing.quad) }),
      withTiming(2, { duration: 180, easing: Easing.inOut(Easing.quad) }),
      withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) }),
    )
  }, [hangerRotation, reduceMotion, success])

  if (success) {
    return (
      <View style={styles.screen}>
        <StatusBar style="light" />
        <Image source={require('../../assets/images/closet.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['rgba(14,17,22,0.4)', 'rgba(14,17,22,0.84)', UI_TOKENS.color.ink]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
        <View style={[styles.resultContent, { paddingTop: insets.top + 25, paddingBottom: Math.max(insets.bottom + 24, 34) }]}>
          <Text style={styles.eyebrow}>AMODKA ATELIER</Text>
          <View style={styles.resultBody}>
            <View testID="password-updated-hanger" style={styles.hangerStage}>
              <Animated.View style={[styles.hangerPivot, hangerStyle]}>
                <View style={styles.hangerArtwork}>
                  <Svg width={72} height={72} viewBox="0 0 72 72" accessibilityLabel="Hanger">
                    <Path
                      d="M36 12 C31 12 29 18 34 20 L36 21 M36 21 L10 43.5 C7.5 45.8 9 50 12.5 50 H59.5 C63 50 64.5 45.8 62 43.5 L36 21"
                      fill="none"
                      stroke={UI_TOKENS.color.champagne}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <Path
                      d="M16 47 H56"
                      fill="none"
                      stroke={UI_TOKENS.color.ink}
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    />
                  </Svg>
                </View>
              </Animated.View>
            </View>
            <Text style={[styles.heading, styles.successHeading, { fontFamily: type.display.fontFamily }]}>Password updated</Text>
            <Text style={styles.bodyText}>Your password has been updated. You can now use your new password to sign in.</Text>
            <AppButton
              label="Go to my wardrobe"
              onPress={() => router.replace('/(tabs)')}
              variant="primaryOnDark"
              buttonStyle={styles.submitButton}
            />
          </View>
        </View>
      </View>
    )
  }

  if (recoveryStatus !== 'ready') {
    return (
      <View style={styles.screen}>
        <StatusBar style="light" />
        <Image source={require('../../assets/images/closet.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['rgba(14,17,22,0.4)', 'rgba(14,17,22,0.84)', UI_TOKENS.color.ink]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
        <View style={[styles.resultContent, { paddingTop: insets.top + 25, paddingBottom: Math.max(insets.bottom + 24, 34) }]}>
          <Text style={styles.eyebrow}>AMODKA ATELIER</Text>
          <View style={styles.resultBody}>
            {recoveryStatus === 'preparing' ? (
              <>
                <Text style={[styles.heading, { fontFamily: type.display.fontFamily }]}>Verifying your link</Text>
                <Text style={styles.bodyText}>Checking your recovery link...</Text>
              </>
            ) : (
              <>
                <Text style={[styles.heading, { fontFamily: type.display.fontFamily }]}>Recovery link unavailable</Text>
                <Text style={styles.bodyText}>This password recovery link is invalid or has expired.</Text>
                <AppButton
                  label="Request another link"
                  onPress={requestAnotherLink}
                  variant="primaryOnDark"
                  size="compact"
                  buttonStyle={styles.requestLink}
                />
              </>
            )}
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.heroBand}>
          <Image source={require('../../assets/images/closet.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={['rgba(14,17,22,0.35)', 'rgba(14,17,22,0.78)', UI_TOKENS.color.ink]} locations={[0, 0.58, 1]} style={StyleSheet.absoluteFill} />
          <View style={[styles.heroContent, { paddingTop: insets.top + 10 }]}>
            <AppButton
              testID="update-password-back"
              label=""
              accessibilityLabel="Back"
              variant="text"
              size="compact"
              buttonStyle={[styles.backButton, { top: insets.top + 10 }]}
              leadingAccessory={<Ionicons name="chevron-back" size={22} color={UI_TOKENS.color.ivory} />}
              onPress={() => router.back()}
            />
            <Text style={styles.eyebrow}>AMODKA ATELIER</Text>
            <Text style={[styles.heading, { fontFamily: type.display.fontFamily }]}>Set a new password</Text>
            <Text style={styles.subtitle}>Choose a password for your account.</Text>
          </View>
        </View>
        <ScrollView
          contentContainerStyle={[styles.formContent, { paddingBottom: Math.max(insets.bottom + 24, 34) }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.fieldBlock}>
            <Text style={styles.label}>New password</Text>
            <View style={[styles.inputRow, newFocused && styles.inputFocused, newPasswordError && styles.inputError]}>
              <TextInput
                testID="update-password-new"
                style={styles.inputInner}
                value={newPassword}
                onChangeText={setNewPassword}
                onBlur={() => { setNewFocused(false); validateNewPassword() }}
                onFocus={() => setNewFocused(true)}
                secureTextEntry={!showNew}
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="next"
                placeholder="Choose a password"
                placeholderTextColor="rgba(246,242,234,0.58)"
              />
              <AppButton
                testID="update-password-toggle-new"
                label=""
                accessibilityLabel={showNew ? 'Hide password' : 'Show password'}
                variant="text"
                size="compact"
                buttonStyle={styles.eyeButton}
                leadingAccessory={<Ionicons name={showNew ? 'eye-off-outline' : 'eye-outline'} size={20} color="rgba(246,242,234,0.78)" />}
                onPress={() => setShowNew(value => !value)}
              />
            </View>
            {showRules && (
              <View style={styles.passwordRules} accessibilityLabel="Password requirements">
                {rules.map(({ met, label }) => (
                  <View key={label} style={styles.ruleRow} accessibilityLiveRegion="polite">
                    <View style={[styles.ruleRing, met && styles.ruleRingMet]}>{met && <Ionicons name="checkmark" size={12} color={UI_TOKENS.color.ink} />}</View>
                    <Text style={[styles.ruleText, met && styles.ruleMet]}>{label}</Text>
                  </View>
                ))}
              </View>
            )}
            {newPasswordError && <View style={styles.errorRow} accessibilityRole="alert"><Ionicons name="alert-circle-outline" size={16} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{newPasswordError}</Text></View>}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Confirm password</Text>
            <View style={[styles.inputRow, confirmFocused && styles.inputFocused, confirmPasswordError && styles.inputError]}>
              <TextInput
                testID="update-password-confirm"
                style={styles.inputInner}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                onBlur={() => { setConfirmFocused(false); validateConfirmPassword() }}
                onFocus={() => setConfirmFocused(true)}
                secureTextEntry={!showConfirm}
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={() => submitButton.current?.press()}
                placeholder="Enter it again"
                placeholderTextColor="rgba(246,242,234,0.58)"
              />
              <AppButton
                testID="update-password-toggle-confirm"
                label=""
                accessibilityLabel={showConfirm ? 'Hide password' : 'Show password'}
                variant="text"
                size="compact"
                buttonStyle={styles.eyeButton}
                leadingAccessory={<Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={20} color="rgba(246,242,234,0.78)" />}
                onPress={() => setShowConfirm(value => !value)}
              />
            </View>
            {confirmPasswordError && <View style={styles.errorRow} accessibilityRole="alert"><Ionicons name="alert-circle-outline" size={16} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{confirmPasswordError}</Text></View>}
          </View>

          <AppButton
            testID="update-password-submit"
            actionRef={submitButton}
            label="Update password"
            loadingLabel="Resetting…"
            successLabel="Password updated"
            onPress={handleSubmit}
            onDone={() => setSuccess(true)}
            successHoldMs={650}
            variant="primaryOnDark"
            buttonStyle={styles.submitButton}
            disabled={loading}
            errorLabel="Could not update the password"
          />
          {authError && <View style={[styles.errorRow, styles.authError]} accessibilityRole="alert"><Ionicons name="alert-circle-outline" size={16} color={UI_TOKENS.color.errorOnDark} /><Text style={styles.errorText}>{authError}</Text></View>}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI_TOKENS.color.ink },
  flex: { flex: 1 },
  heroBand: { height: 224, position: 'relative', overflow: 'hidden' },
  heroContent: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 24, paddingBottom: 16 },
  backButton: { position: 'absolute', left: 18, width: 44, height: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: UI_TOKENS.color.champagne, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12, letterSpacing: 3.6, marginBottom: 7 },
  heading: { color: UI_TOKENS.color.ivory, fontSize: 34, lineHeight: 39, fontWeight: '500', marginBottom: 4 },
  subtitle: { color: 'rgba(246,242,234,0.88)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 22 },
  formContent: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 22 },
  fieldBlock: { gap: 8, marginBottom: 18 },
  label: { color: 'rgba(246,242,234,0.92)', fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  inputRow: { height: 56, flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(246,242,234,0.22)', backgroundColor: UI_TOKENS.color.inkRaised, overflow: 'hidden' },
  inputFocused: { borderColor: UI_TOKENS.color.champagne, borderWidth: 1.5 },
  inputError: { borderColor: UI_TOKENS.color.errorOnDark },
  inputInner: { flex: 1, height: 56, paddingHorizontal: 15, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 16, color: UI_TOKENS.color.ivory },
  eyeButton: { width: 44, height: 44, minHeight: 44, paddingHorizontal: 0 },
  passwordRules: { gap: 5, marginTop: 1 },
  ruleRow: { minHeight: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleRing: { width: 16, height: 16, borderWidth: 1, borderColor: 'rgba(246,242,234,0.54)', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  ruleRingMet: { borderColor: UI_TOKENS.color.champagne, backgroundColor: UI_TOKENS.color.champagne },
  ruleText: { color: 'rgba(246,242,234,0.78)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12.5 },
  ruleMet: { color: UI_TOKENS.color.ivory },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 1 },
  errorText: { flex: 1, color: UI_TOKENS.color.errorOnDark, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13.5, lineHeight: 19 },
  authError: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(242,184,191,0.35)', backgroundColor: 'rgba(242,184,191,0.08)' },
  submitButton: { width: '100%', height: 56 },
  resultContent: { flex: 1, paddingHorizontal: 24, justifyContent: 'space-between' },
  resultBody: { marginTop: 'auto', marginBottom: 'auto', alignItems: 'flex-start' },
  hangerStage: { width: 72, height: 72, alignSelf: 'center', marginBottom: 20 },
  hangerPivot: { position: 'absolute', left: 36, top: 11, width: 0, height: 0 },
  hangerArtwork: { position: 'absolute', left: -36, top: -11, width: 72, height: 72 },
  successHeading: { fontSize: 30, lineHeight: 36, alignSelf: 'stretch' },
  bodyText: { color: 'rgba(246,242,234,0.9)', fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 23, marginBottom: 24 },
  requestLink: { minHeight: 48, alignSelf: 'flex-start' },
})
