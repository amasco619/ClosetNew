import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Colors from '@/constants/colors';
import type { GarmentGroup, WardrobeItem } from '@/constants/types';
import { confirmedCoOrdPairs, coOrdPairKey, selectedCoOrdPair, shouldSuggestCoOrd } from '@/lib/coOrdSets';
import { AppButton } from '@/components/AppButton';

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
    if (busy.current || !pair) return false;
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
      return true;
    } catch {
      setError(link ? 'This pair could not be linked. Please try again.'
        : 'Your choice could not be saved. Please try again.');
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <View style={styles.container}>
    {suggest && <Text style={styles.text}>Is this a co-ord set?</Text>}
    {suggest ? <View style={styles.row}>
      <AppButton
        testID="co-ord-yes"
        label="Yes"
        loadingLabel="Saving…"
        onPress={() => choose(true)}
        disabled={pending}
        busy={pending}
        variant="secondary"
        size="compact"
        buttonStyle={styles.chip}
      />
      <AppButton
        testID="co-ord-no"
        label="No"
        onPress={() => choose(false)}
        disabled={pending}
        variant="secondary"
        size="compact"
        buttonStyle={styles.chip}
      />
    </View> : <AppButton
      testID="co-ord-yes"
      accessibilityLabel="Wearing these as a matching set?"
      label="Wearing these as a matching set?"
      loadingLabel="Saving…"
      onPress={() => choose(true)}
      disabled={pending}
      busy={pending}
      variant="text"
      size="compact"
      style={styles.manualLink}
      buttonStyle={styles.manualLinkButton}
    />}
    {error && <Text accessibilityRole="alert" style={styles.text}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { paddingTop: 8, paddingBottom: 4, gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderColor: Colors.border, borderRadius: 16, height: 48, minHeight: 48, paddingHorizontal: 16 },
  manualLink: { alignSelf: 'flex-start' },
  manualLinkButton: { height: 48, minHeight: 48, borderRadius: 16, paddingHorizontal: 2 },
  text: { color: Colors.textSecondary, fontSize: 14 },
});
