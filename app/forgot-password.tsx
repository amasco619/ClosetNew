import { useState, useEffect, useRef } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, ScrollView, Platform,
  BackHandler,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { requestPasswordReset, isValidEmail } from '../lib/auth'
import { dismissAllIfPossible } from '../lib/navigation'
import { AppButton, type AppButtonHandle } from '@/components/AppButton'

export default function ForgotPasswordScreen() {
  const submitButton = useRef<AppButtonHandle>(null)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [focused, setFocused] = useState(false)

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

  if (success) {
    return (
      <View style={styles.successContainer}>
        <StatusBar style="dark" />
        <TouchableOpacity
          onPress={goToSignIn}
          style={styles.backBtn}
          activeOpacity={0.82}
          accessibilityLabel="Back to sign in"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={22} color="#101826" />
        </TouchableOpacity>
        <Text style={styles.heading}>Reset your password</Text>
        <Text style={styles.successText}>
          If this address can receive a reset link, check the inbox for {email.trim().toLowerCase()}.
          {'\n\n'}
          Follow the link to set a new password if it arrives.
        </Text>
        <AppButton label="Back to sign in" onPress={goToSignIn} variant="text"
          size="compact" buttonStyle={styles.backLink} labelStyle={styles.backLinkText} />
      </View>
    )
  }

  return (
    <>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          onPress={goToSignIn}
          style={styles.backBtn}
          activeOpacity={0.82}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={22} color="#101826" />
        </TouchableOpacity>

        <Text style={styles.heading}>Reset your password</Text>
        <Text style={styles.subheading}>
          Enter your email and we will send you a link to reset your password.
        </Text>

        <View style={styles.fieldBlock}>
          <Text style={styles.label}>
            Email address <Text style={styles.asterisk}>*</Text>
          </Text>
          <TextInput
            style={[
              styles.input,
              focused && styles.inputFocused,
              emailError && styles.inputError,
            ]}
            value={email}
            onChangeText={setEmail}
            onBlur={() => { setFocused(false); validateEmail() }}
            onFocus={() => setFocused(true)}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={() => submitButton.current?.press()}
            placeholderTextColor="#8AA39B"
          />
          {emailError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{emailError}</Text>
            </View>
          )}
        </View>

        <AppButton
          testID="forgot-password-submit"
          actionRef={submitButton}
          label="Send reset link"
          loadingLabel="Sending…"
          successLabel="Link sent"
          onPress={handleSubmit}
          onDone={() => setSuccess(true)}
          successHoldMs={650}
          variant="primary"
          buttonStyle={styles.submitBtn}
          disabled={loading}
          accessibilityLabel="Send reset link"
          errorLabel="Could not send the reset link"
        />

        {authError && (
          <View style={[styles.errorBox, styles.authErrorBox]}>
            <Text style={styles.errorText}>{authError}</Text>
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#F5F3F0' },
  successContainer: {
    flex: 1,
    backgroundColor: '#F5F3F0',
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 48,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    marginLeft: -8,
  },
  heading: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 24,
    fontWeight: '600',
    color: '#101826',
    marginBottom: 12,
  },
  subheading: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    fontWeight: '400',
    color: '#8AA39B',
    lineHeight: 24,
    marginBottom: 32,
  },
  successText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    color: '#8AA39B',
    lineHeight: 24,
    marginBottom: 32,
  },
  backLink: {
    paddingVertical: 12,
    alignSelf: 'flex-start',
    minHeight: 48,
    justifyContent: 'center',
  },
  backLinkText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#8AA39B',
  },
  fieldBlock: { marginBottom: 24 },
  label: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: '#101826',
    marginBottom: 8,
  },
  asterisk: { color: '#101826' },
  input: {
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D0B892',
    paddingHorizontal: 16,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    color: '#101826',
    backgroundColor: '#FFFFFF',
  },
  inputFocused: { borderColor: '#101826', borderWidth: 1.5 },
  inputError: { borderColor: '#EACFD3', borderWidth: 1.5 },
  errorBox: {
    backgroundColor: '#EACFD3',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
  },
  authErrorBox: { marginTop: 12 },
  errorText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#101826',
  },
  submitBtn: {
    height: 52,
    marginBottom: 16,
  },
})
