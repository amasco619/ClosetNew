import { useEffect, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { router } from 'expo-router'
import { supabase } from '../../lib/supabase'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { EMAIL_CONFIRMED_KEY } from '../../lib/auth'
import { AppButton } from '@/components/AppButton'
import { logArrival } from '@/lib/arrivalCeremony'
import {
  AUTH_RETURN_TO_STORAGE_KEY,
  safeAuthReturnTo,
  type CheckMyLookReturnTo,
} from '@/lib/checkMyLookGate'

export default function AuthCallback() {
  const [error, setError] = useState(false)
  const [returnTo, setReturnTo] = useState('/')
  useEffect(() => {
    let cancelled = false
    void (async () => {
      let destination: CheckMyLookReturnTo | '/' = '/'
      try {
        destination = safeAuthReturnTo(await AsyncStorage.getItem(AUTH_RETURN_TO_STORAGE_KEY)) ?? '/'
      } catch {
        // The normal signed-in route remains available if local storage fails.
      }
      const { data, error: claimsError } = await supabase.auth.getClaims()
      if (cancelled) return
      setReturnTo(destination)
      if (claimsError || !data?.claims) {
        setError(true)
        return
      }
      if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('type') === 'signup') {
        AsyncStorage.setItem(EMAIL_CONFIRMED_KEY, '1').catch(() => {})
      }
      if (destination !== '/') {
        await AsyncStorage.removeItem(AUTH_RETURN_TO_STORAGE_KEY).catch(() => {})
      }
      logArrival('router-replace', { source: 'auth-callback', target: destination })
      router.replace(destination)
    })().catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [])

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      {error ? (
        <>
          <Text style={styles.label}>This sign-in or confirmation link could not be completed.</Text>
          <AppButton
            label="Back to sign in or request a new link"
            onPress={() => {
              logArrival('router-replace', { source: 'auth-callback-error', target: '/sign-in' })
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
          <Text style={styles.label}>Signing you in...</Text>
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
  },
  label: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '400',
    color: '#101826',
    letterSpacing: 0.3,
  },
  linkButton: { minHeight: 48, paddingHorizontal: 8, alignSelf: 'center' },
})
