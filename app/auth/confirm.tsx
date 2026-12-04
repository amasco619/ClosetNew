import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { createEmailConfirmationSessionFromUrl } from '../../lib/auth'
import { NATIVE_EMAIL_CONFIRMATION_URL } from '../../lib/oauth-callback'
import { AppButton } from '@/components/AppButton'
import { logArrival } from '@/lib/arrivalCeremony'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  AUTH_RETURN_TO_STORAGE_KEY,
  safeAuthReturnTo,
  type CheckMyLookReturnTo,
} from '@/lib/checkMyLookGate'

export default function EmailConfirmationScreen() {
  const callback = useLocalSearchParams<{
    code?: string
    type?: string
    returnTo?: string
  }>()
  const [error, setError] = useState<string | null>(null)
  const [returnTo, setReturnTo] = useState('/')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let destination: CheckMyLookReturnTo | '/' = safeAuthReturnTo(callback.returnTo) ?? '/'
      if (destination === '/') {
        try {
          destination = safeAuthReturnTo(await AsyncStorage.getItem(AUTH_RETURN_TO_STORAGE_KEY)) ?? '/'
        } catch {
          // Fall back to the ordinary route if the pending destination is unavailable.
        }
      }
      if (cancelled) return
      setReturnTo(destination)
      const query = new URLSearchParams()
      if (callback.code) query.set('code', callback.code)
      if (callback.type) query.set('type', callback.type)
      await createEmailConfirmationSessionFromUrl(
        `${NATIVE_EMAIL_CONFIRMATION_URL}?${query.toString()}`,
      )
      if (destination !== '/') {
        await AsyncStorage.removeItem(AUTH_RETURN_TO_STORAGE_KEY).catch(() => {})
      }
      if (cancelled) return
      logArrival('router-replace', { source: 'email-confirmation-success', target: destination })
      router.replace(destination)
    })().catch(() => {
      if (!cancelled) setError('This confirmation link is invalid or has expired.')
    })
    return () => { cancelled = true }
  }, [callback.code, callback.returnTo, callback.type])

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      {error ? (
        <>
          <Text style={styles.label}>{error}</Text>
          <AppButton
            label="Back to sign in or request a new link"
            onPress={() => {
              logArrival('router-replace', { source: 'email-confirmation-error', target: '/sign-in' })
              router.replace(returnTo === '/'
                ? '/sign-in'
                : { pathname: '/sign-in', params: { returnTo } })
            }}
            variant="text"
            size="compact"
            buttonStyle={styles.linkButton}
            labelStyle={styles.label}
          />
        </>
      ) : (
        <>
          <ActivityIndicator color="#D0B892" size="large" />
          <Text style={styles.label}>Confirming your email...</Text>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F3F0',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    padding: 24,
  },
  label: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '400',
    color: '#101826',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  linkButton: { minHeight: 48, paddingHorizontal: 8, alignSelf: 'center' },
})