import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Colors from '@/constants/colors';
import type { GarmentGroup, WardrobeItem } from '@/constants/types';
import { confirmedCoOrdPairs, coOrdPairKey, selectedCoOrdPair, shouldSuggestCoOrd } from '@/lib/coOrdSets';

interface Props {
  ownerId: string;
  items: WardrobeItem[];
  groups: readonly GarmentGroup[];
  onLink(top: WardrobeItem, bottom: WardrobeItem): Promise<void>;
  onChanged(): void;
}

export function CoOrdLinkControls({ ownerId, items, groups, onLink, onChanged }: Props) {
  const [declined, setDeclined] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const storageKey = `amodka:co-ord-declined:${ownerId}`;
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(value => {
      const parsed: unknown = value ? JSON.parse(value) : [];
      if (!Array.isArray(parsed) || parsed.some(key => typeof key !== 'string')) throw Error('Invalid pairs');
      if (active) setDeclined(parsed);
    }).catch(() => {
      // Do not re-prompt if remembered choices could not be read.
      if (active) setError('Your saved choices could not be loaded. You can still link this pair.');
    });
    return () => { active = false; };
  }, [storageKey]);
  const pair = selectedCoOrdPair(items);
  if (!pair || confirmedCoOrdPairs(items, groups).length) return null;
  const pairKey = coOrdPairKey(...pair);
  const suggest = declined !== null && !declined.includes(pairKey) && shouldSuggestCoOrd(...pair);
  async function choose(link: boolean) {
    if (busy.current || !pair) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      if (link) {
        await onLink(...pair);
        onChanged();
      } else {
        const next = [...new Set([...(declined ?? []), pairKey])];
        await AsyncStorage.setItem(storageKey, JSON.stringify(next));
        setDeclined(next);
      }
    } catch {
      setError(link ? 'This pair could not be linked. Please try again.'
        : 'Your choice could not be saved. Please try again.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <View style={styles.container}>
    {suggest && <Text style={styles.text}>Is this a co-ord set?</Text>}
    {suggest ? <View style={styles.row}>
      <Pressable testID="co-ord-yes" accessibilityRole="button" disabled={pending}
        accessibilityState={{ disabled: pending }} style={styles.chip} onPress={() => { void choose(true); }}>
        <Text style={styles.text}>{pending ? 'Saving…' : 'Yes'}</Text>
      </Pressable>
      <Pressable testID="co-ord-no" accessibilityRole="button" disabled={pending}
        accessibilityState={{ disabled: pending }} style={styles.chip} onPress={() => { void choose(false); }}>
        <Text style={styles.text}>No</Text>
      </Pressable>
    </View> : <Pressable
      testID="co-ord-yes"
      accessibilityRole="button"
      accessibilityLabel="Wearing these as a matching set?"
      disabled={pending}
      accessibilityState={{ disabled: pending }}
      style={styles.manualLink}
      onPress={() => { void choose(true); }}
    >
      <Text style={styles.manualLinkText}>
        {pending ? 'Saving…' : 'Wearing these as a matching set?'}
      </Text>
    </Pressable>}
    {error && <Text accessibilityRole="alert" style={styles.text}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { paddingTop: 8, paddingBottom: 4, gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderColor: Colors.border, borderRadius: 20, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  manualLink: { alignSelf: 'flex-start', minHeight: 38, justifyContent: 'center', paddingHorizontal: 2 },
  manualLinkText: { color: Colors.textSecondary, fontSize: 12, textDecorationLine: 'underline' },
  text: { color: Colors.textSecondary, fontSize: 14 },
});
