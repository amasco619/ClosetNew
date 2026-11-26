import { StyleSheet, Text, View } from 'react-native'
import Colors from '@/constants/colors'

export function HomeGreeting({ name }: { name?: string | null }) {
  const safeName = name?.trim()
  return (
    <View>
      <Text style={styles.greeting}>{safeName ? 'Welcome back,' : 'Welcome back'}</Text>
      {!!safeName && <Text style={styles.name}>{safeName}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  greeting: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textLight, letterSpacing: 0.8, textTransform: 'uppercase' },
  name: { fontFamily: 'Inter_700Bold', fontSize: 30, color: Colors.primary, letterSpacing: -0.8, marginTop: 2 },
})
