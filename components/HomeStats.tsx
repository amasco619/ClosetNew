import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import Colors from '@/constants/colors';
import { Skeleton } from '@/components/Skeleton';
import { rs } from '@/lib/responsive';

export type HomeStat = 'items' | 'ready-outfits' | 'outfit-ideas';

type HomeStatsProps = {
  wardrobeDataComplete: boolean;
  showSkeletons: boolean;
  itemCount: number;
  totalCount: number;
  readyOutfits: number;
  outfitIdeas: number;
  onSelect: (stat: HomeStat) => void;
  onCardLayout?: (stat: HomeStat, height: number) => void;
};

const STAT_CARDS: {
  key: HomeStat;
  label: string;
  value: (props: HomeStatsProps) => number;
}[] = [
  { key: 'items', label: 'Items', value: props => props.itemCount },
  { key: 'ready-outfits', label: 'Ready Outfits', value: props => props.readyOutfits },
  { key: 'outfit-ideas', label: 'Outfit Ideas', value: props => props.outfitIdeas },
];

export function HomeStats(props: HomeStatsProps) {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View style={styles.statsRow}>
      {STAT_CARDS.map(card => (
        <Pressable
          key={card.key}
          testID={`home-stat-card-${card.key}`}
          style={({ pressed }) => [styles.statCard, pressed && styles.cardPressed]}
          onPress={() => props.onSelect(card.key)}
          onLayout={event => props.onCardLayout?.(card.key, event.nativeEvent.layout.height)}
        >
          <View style={styles.numberSlot}>
            {props.wardrobeDataComplete && !props.showSkeletons && (
              <Animated.Text
                entering={reduceMotion ? undefined : FadeIn.duration(150)}
                testID={`home-stat-value-${card.key}`}
                style={styles.statNumber}
              >
                {card.value(props)}
              </Animated.Text>
            )}
            <Skeleton
              testID={`home-stat-skeleton-${card.key}`}
              visible={props.showSkeletons || !props.wardrobeDataComplete}
              width={58}
              height={30}
              borderRadius={6}
              style={styles.statSkeleton}
            />
          </View>
          {card.key === 'items' && props.wardrobeDataComplete && props.totalCount > props.itemCount && (
            <Text style={styles.statTotal}>of {props.totalCount} total</Text>
          )}
          <Text style={styles.statLabel}>{card.label}</Text>
        </Pressable>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  statCard: {
    flex: 1,
    height: 118,
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.primary,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardPressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  numberSlot: { width: 80, height: 36, alignItems: 'center', justifyContent: 'center' },
  statNumber: { fontFamily: 'Inter_700Bold', fontSize: rs(28), color: Colors.primary, letterSpacing: -0.5 },
  statSkeleton: { position: 'absolute' },
  statTotal: {
    fontFamily: 'Inter_400Regular',
    fontSize: rs(10),
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 12,
  },
  statLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: rs(11),
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 14,
    textAlign: 'center',
  },
});
