import { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Pressable, Platform, TextInput, ScrollView, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import SwipeToDismiss from '@/components/SwipeToDismiss';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { GarmentTile } from '@/components/GarmentTile';
import { useApp, subTypes, colorFamilies } from '@/contexts/AppContext';
import { useDialog } from '@/contexts/LuxuryFeedbackContext';
import type { Neckline } from '@/constants/types';
import Colors from '@/constants/colors';
import { wardrobeCategoryLabel, wardrobeValueLabel } from '@/constants/wardrobeLabels';
import { manualSubtypeOptions } from '@/constants/manualSubtypeOptions';
import { PrintColourChips } from '@/components/PrintColourChips';
import { AppButton } from '@/components/AppButton';
import * as Haptics from 'expo-haptics';
import { rs } from '../lib/responsive';

const NECKLINES: readonly Neckline[] = ['crew', 'v-neck', 'scoop', 'turtleneck', 'boat', 'square', 'halter', 'off-shoulder', 'collared'] as const;

const colorDots: Record<string, string> = {
  black: '#1a1a1a', white: '#f5f5f5', grey: '#8B8B8B', cream: '#FFFDD0',
  beige: '#D4C5A9', camel: '#C19A6B', brown: '#6B4226', khaki: '#BDB76B',
  mustard: '#C9A227', gold: '#C8A951', silver: '#BFC1C2',
  red: '#C0392B', maroon: '#800000', burgundy: '#7D2027',
  coral: '#FF7F50', orange: '#E67E22', yellow: '#F4C542',
  olive: '#556B2F', green: '#27AE60', mint: '#98D8B9', teal: '#1F7A7A',
  blue: '#3498DB', navy: '#1B2A4A',
  lavender: '#B57EDC', purple: '#7D3C98', pink: '#E8A0BF',
};

function formatCPW(price: number, wears: number): string {
  if (wears === 0) return '—';
  return (price / wears).toFixed(2);
}

export default function ItemDetailScreen() {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const sheetScrollTopRef = useRef(0);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { wardrobeItems, loadAllWardrobeItems, removeWardrobeItem, getItemWearCount, updateWardrobeItem } = useApp();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const item = wardrobeItems.find(i => i.id === id);
  const lookupAttempted = useRef<string | undefined>(undefined);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState(false);

  useEffect(() => {
    if (item || !id || lookupAttempted.current === id) return;
    lookupAttempted.current = id;
    setLookupLoading(true);
    setLookupError(false);
    loadAllWardrobeItems()
      .catch(() => setLookupError(true))
      .finally(() => setLookupLoading(false));
  }, [id, item, loadAllWardrobeItems]);

  const [editingPrice, setEditingPrice] = useState(false);
  const [priceInput, setPriceInput] = useState('');
  const [editingType, setEditingType] = useState(false);
  const [editingColor, setEditingColor] = useState(false);
  const [editingNeckline, setEditingNeckline] = useState(false);
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const correctionPending = useRef(false);

  const saveCorrection = async (
    updates: Parameters<typeof updateWardrobeItem>[1],
    onSaved: () => void,
  ) => {
    if (!id || correctionPending.current) return;
    correctionPending.current = true;
    setSavingCorrection(true);
    setCorrectionError(null);
    try {
      await updateWardrobeItem(id, updates);
      onSaved();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setCorrectionError('Your change wasn’t saved. Please try again.');
    } finally {
      correctionPending.current = false;
      setSavingCorrection(false);
    }
  };

  if (!item) {
    return (
      <View style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={Colors.primary} />
          </Pressable>
        </View>
        <View style={styles.emptyState}>
          {lookupLoading ? (
            <ActivityIndicator size="large" color={Colors.secondary} />
          ) : lookupError ? (
            <>
              <Ionicons name="cloud-offline-outline" size={42} color={Colors.textLight} />
              <Text style={styles.emptyText}>Item details could not be loaded</Text>
              <AppButton
                label="Try again"
                variant="primary"
                size="compact"
                buttonStyle={styles.retryLookup}
                onPress={async () => {
                  setLookupError(false);
                  setLookupLoading(true);
                  try {
                    await loadAllWardrobeItems();
                    return true;
                  } catch {
                    setLookupError(true);
                    return false;
                  } finally {
                    setLookupLoading(false);
                  }
                }}
              />
            </>
          ) : (
            <>
              <Ionicons name="alert-circle-outline" size={48} color={Colors.textLight} />
              <Text style={styles.emptyText}>Item not found</Text>
            </>
          )}
        </View>
      </View>
    );
  }

  const wearCount = getItemWearCount(item.id);
  const cpw = item.purchasePrice ? formatCPW(item.purchasePrice, wearCount) : null;
  const cpwInsight = (() => {
    if (cpw === null || cpw === '—') return null;
    const cpwNumber = parseFloat(cpw);
    if (cpwNumber <= 5) return `Excellent investment — only £${cpw} each time you wear this.`;
    if (cpwNumber <= 15) return `Good value at £${cpw} per wear. Keep reaching for it.`;
    return `At £${cpw} per wear, this piece has room to earn its keep.`;
  })();

  const handleDelete = async () => {
    const confirmed = await dialog.confirm({
      title: 'Remove this piece?',
      message: 'It will be removed from your wardrobe and its photo. Saved-look records and past wear history will not be deleted.',
      confirmLabel: 'Remove piece',
      cancelLabel: 'Keep it',
      tone: 'destructive',
    });
    if (!confirmed) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const complete = await removeWardrobeItem(item.id, item.photoUri);
    if (!complete) {
      dialog.notify({
        title: 'Removal could not be confirmed',
        message: 'Check your wardrobe before trying again. The wardrobe entry or photo cleanup may still need attention.',
      });
      return;
    }
    router.back();
  };

  const handleSavePrice = async () => {
    const parsed = parseFloat(priceInput.replace(/[^0-9.]/g, ''));
    if (!isNaN(parsed) && parsed > 0) {
      await saveCorrection({ purchasePrice: parsed }, () => setEditingPrice(false));
    } else if (priceInput === '') {
      await saveCorrection({ purchasePrice: undefined }, () => setEditingPrice(false));
    }
  };

  const startEditingPrice = () => {
    setPriceInput(item.purchasePrice ? String(item.purchasePrice) : '');
    setEditingPrice(true);
  };

  return (
    <SwipeToDismiss scrollTopRef={sheetScrollTopRef}>
    <StatusBar style="dark" />
    <View style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={styles.closeBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close item details"
        >
          <Ionicons name="close" size={24} color={Colors.primary} />
        </Pressable>
        <Pressable
          onPress={handleDelete}
          style={styles.closeBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Remove item"
        >
          <Ionicons name="trash-outline" size={22} color={Colors.error} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={event => {
          sheetScrollTopRef.current = Math.max(0, event.nativeEvent.contentOffset.y);
        }}
      >
        <GarmentTile
          uri={item.photoUri}
          storagePath={item.storagePath}
          colorFamily={item.colorFamily}
          variant="preview"
          style={styles.image}
          accessibilityLabel={`${wardrobeValueLabel(item.colorFamily)} ${item.subType} garment`}
        />

        <View style={styles.details}>
          {savingCorrection && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={Colors.secondary} />
              <Text style={{ color: Colors.textSecondary }}>Saving your change…</Text>
            </View>
          )}
          {correctionError && (
            <Text accessibilityRole="alert" style={{ color: Colors.error, marginBottom: 16 }}>{correctionError}</Text>
          )}
          <Pressable style={styles.itemTypeRow} onPress={() => setEditingType(v => !v)} hitSlop={6}>
            <Text style={styles.itemType}>{item.subType === 'stole' ? 'Stole' : item.subType.replace('-', ' ')}</Text>
            <Ionicons name={editingType ? 'chevron-up' : 'pencil-outline'} size={15} color={Colors.textSecondary} />
          </Pressable>
          {editingType && (
            <View style={styles.editChipsWrap}>
              {manualSubtypeOptions(item.category, subTypes[item.category]).map(st => (
                <Pressable
                  key={st}
                  disabled={savingCorrection}
                  style={[styles.editChip, item.subType === st && styles.editChipActive]}
                  onPress={() => {
                    void saveCorrection({ subType: st }, () => setEditingType(false));
                  }}
                >
                  <Text style={[styles.editChipText, item.subType === st && styles.editChipTextActive]}>{st === 'stole' ? 'Stole' : st.replace('-', ' ')}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Pressable style={styles.metaRow} onPress={() => setEditingColor(v => !v)} hitSlop={6}>
            <View style={[styles.dot, { backgroundColor: colorDots[item.colorFamily] || '#ccc' }]} />
            <Text style={styles.metaText}>{wardrobeValueLabel(item.colorFamily)}</Text>
            <Text style={styles.metaDivider}>|</Text>
            <Text style={styles.metaText}>{wardrobeCategoryLabel(item.category, item.subType)}</Text>
            <Ionicons name={editingColor ? 'chevron-up' : 'pencil-outline'} size={13} color={Colors.textSecondary} style={{ marginLeft: 4 }} />
          </Pressable>
          {editingColor && (
            <View style={styles.editChipsWrap}>
              {colorFamilies.map(cf => (
                <Pressable
                  key={cf}
                  disabled={savingCorrection}
                  style={[styles.editColorChip, item.colorFamily === cf && styles.editColorChipActive]}
                  onPress={() => {
                    void saveCorrection({ colorFamily: cf }, () => setEditingColor(false));
                  }}
                >
                  <View style={[styles.editColorDot, { backgroundColor: colorDots[cf] || '#ccc' }]} />
                  <Text style={[styles.editChipText, item.colorFamily === cf && styles.editChipTextActive]}>{wardrobeValueLabel(cf)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {(item.category === 'top' || item.category === 'dress' || item.category === 'outerwear') && item.neckline && (
            <View style={styles.tagsRow}>
              <View style={[styles.tag, styles.necklinePill]}>
                <Text style={[styles.tagText, styles.necklinePillText]}>{item.neckline.replace('-', ' ')}</Text>
              </View>
            </View>
          )}

          {(item.category === 'top' || item.category === 'dress' || item.category === 'outerwear') && (
            <View style={styles.necklineSection}>
              <Pressable style={styles.necklineRow} onPress={() => setEditingNeckline(v => !v)} hitSlop={6}>
                <Text style={styles.necklineSectionLabel}>Neckline</Text>
                <View style={styles.necklineValueRow}>
                  <Text style={styles.necklineValue}>
                    {item.neckline ? item.neckline.replace('-', ' ') : 'Tap to add'}
                  </Text>
                  <Ionicons name={editingNeckline ? 'chevron-up' : 'pencil-outline'} size={13} color={Colors.textSecondary} />
                </View>
              </Pressable>
              {editingNeckline && (
                <View style={styles.editChipsWrap}>
                  {NECKLINES.map(n => (
                    <Pressable
                      key={n}
                      disabled={savingCorrection}
                      style={[styles.editChip, item.neckline === n && styles.editChipActive]}
                      onPress={() => {
                        void saveCorrection({ neckline: item.neckline === n ? undefined : n }, () => setEditingNeckline(false));
                      }}
                    >
                      <Text style={[styles.editChipText, item.neckline === n && styles.editChipTextActive]}>{n.replace('-', ' ')}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

          {item.pattern && item.pattern !== 'solid' && (
            <View style={styles.necklineSection}>
              <Text style={styles.necklineSectionLabel}>Print colours</Text>
              <Text style={styles.metaText}>Choose up to three colours you can see in the print.</Text>
              <PrintColourChips
                testIDPrefix={`item-print-colour-${item.id}`}
                selected={item.printColors ?? []}
                notSure={item.confirmedFields?.includes('printColors') === true && item.printColors?.length === 0}
                disabled={savingCorrection}
                onToggle={colour => {
                  const current = item.printColors ?? [];
                  const next = current.includes(colour)
                    ? current.filter(value => value !== colour)
                    : current.length < 3 ? [...current, colour] : current;
                  void saveCorrection({ printColors: next.length ? next : undefined }, () => {});
                }}
                onNotSure={() => { void saveCorrection({ printColors: [] }, () => {}); }}
              />
              {correctionError && <Text style={styles.metaText}>{correctionError}</Text>}
            </View>
          )}

          {item.occasionTags.length > 0 && (
            <View style={styles.tagsRow}>
              {item.occasionTags.map(tag => (
                <View key={tag} style={styles.tag}>
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              ))}
            </View>
          )}
          {item.seasonTags.length > 0 && (
            <View style={styles.tagsRow}>
              {item.seasonTags.map(tag => (
                <View key={tag} style={[styles.tag, { backgroundColor: Colors.blush + '30' }]}>
                  <Text style={[styles.tagText, { color: Colors.primary }]}>{tag.replace('-', ' ')}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.statsCard}>
            <View style={styles.statItem}>
              <Ionicons name="repeat-outline" size={18} color={Colors.secondary} />
              <Text style={styles.statValue}>{wearCount}</Text>
              <Text style={styles.statLabel}>times worn</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Ionicons name="pricetag-outline" size={18} color={Colors.secondary} />
              {item.purchasePrice ? (
                <>
                  <Text style={styles.statValue}>
                    {cpw === '—' ? '—' : `£${cpw}`}
                  </Text>
                  <Text style={styles.statLabel}>cost per wear</Text>
                </>
              ) : (
                <>
                  <Text style={[styles.statValue, { color: Colors.textLight }]}>—</Text>
                  <Text style={styles.statLabel}>cost per wear</Text>
                </>
              )}
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Ionicons name="cash-outline" size={18} color={Colors.secondary} />
              {item.purchasePrice ? (
                <>
                  <Text style={styles.statValue}>£{item.purchasePrice.toFixed(0)}</Text>
                  <Text style={styles.statLabel}>paid</Text>
                </>
              ) : (
                <>
                  <Text style={[styles.statValue, { color: Colors.textLight }]}>—</Text>
                  <Text style={styles.statLabel}>paid</Text>
                </>
              )}
            </View>
          </View>

          {wearCount > 0 && item.purchasePrice && cpwInsight && (
            <View style={styles.cpwInsight}>
              <Ionicons name="sparkles" size={13} color={Colors.secondary} />
              <Text style={styles.cpwInsightText}>{cpwInsight}</Text>
            </View>
          )}

          <View style={styles.priceSection}>
            <Text style={styles.priceSectionLabel}>Purchase price</Text>
            {editingPrice ? (
              <View style={styles.priceEditRow}>
                <View style={styles.priceInputWrap}>
                  <Text style={styles.priceCurrencySymbol}>£</Text>
                  <TextInput
                    style={styles.priceTextInput}
                    value={priceInput}
                    onChangeText={setPriceInput}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={Colors.textLight}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={handleSavePrice}
                  />
                </View>
                <AppButton
                  disabled={savingCorrection}
                  busy={savingCorrection}
                  style={styles.priceSaveWrap}
                  buttonStyle={styles.priceSaveBtn}
                  label="Save"
                  onPress={handleSavePrice}
                  variant="primary"
                  size="compact"
                />
                <Pressable style={styles.priceCancelBtn} onPress={() => setEditingPrice(false)}>
                  <Ionicons name="close" size={16} color={Colors.textSecondary} />
                </Pressable>
              </View>
            ) : (
              <Pressable style={styles.priceDisplayRow} onPress={startEditingPrice}>
                <Text style={styles.priceDisplayValue}>
                  {item.purchasePrice ? `£${item.purchasePrice.toFixed(2)}` : 'Tap to add price'}
                </Text>
                <Ionicons name="pencil-outline" size={14} color={Colors.textSecondary} />
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
    </SwipeToDismiss>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', aspectRatio: 0.75, backgroundColor: Colors.border },
  details: { padding: 24, paddingBottom: 48 },
  itemTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemType: { fontFamily: 'Inter_700Bold', fontSize: rs(24), color: Colors.primary, textTransform: 'capitalize' },
  editChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  editChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  editChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  editChipText: { fontFamily: 'Inter_500Medium', fontSize: rs(12), color: Colors.textSecondary, textTransform: 'capitalize' },
  editChipTextActive: { color: Colors.white },
  editColorChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  editColorChipActive: { borderColor: Colors.secondary, backgroundColor: Colors.secondary + '12' },
  editColorDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 0.5, borderColor: Colors.border },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 0.5, borderColor: Colors.border },
  metaText: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.textSecondary, textTransform: 'capitalize' },
  metaDivider: { color: Colors.textLight },
  tagsRow: { flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: Colors.sage + '20' },
  tagText: { fontFamily: 'Inter_500Medium', fontSize: rs(12), color: Colors.sage, textTransform: 'capitalize' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: 'Inter_500Medium', fontSize: rs(16), color: Colors.textSecondary, marginTop: 12 },
  retryLookup: { marginTop: 14, height: 'auto', minHeight: 36, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 16 },

  statsCard: {
    flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 16,
    paddingVertical: 18, paddingHorizontal: 12, marginTop: 24,
    borderWidth: 1, borderColor: Colors.border,
  },
  statItem: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontFamily: 'Inter_700Bold', fontSize: rs(18), color: Colors.primary },
  statLabel: { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textSecondary, textAlign: 'center' },
  statDivider: { width: 1, backgroundColor: Colors.border, marginHorizontal: 8 },

  cpwInsight: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 7,
    backgroundColor: Colors.secondary + '12', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 11, marginTop: 12,
    borderWidth: 1, borderColor: Colors.secondary + '25',
  },
  cpwInsightText: { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.primary, flex: 1, lineHeight: 18 },

  necklinePill: { backgroundColor: Colors.secondary + '20' },
  necklinePillText: { color: Colors.primary, textTransform: 'capitalize' },
  necklineSection: { marginTop: 20 },
  necklineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  necklineSectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: rs(13), color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6 },
  necklineValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  necklineValue: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.primary, textTransform: 'capitalize' },
  priceSection: { marginTop: 24 },
  priceSectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: rs(13), color: Colors.textSecondary, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.6 },
  priceDisplayRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1,
    borderColor: Colors.border, paddingHorizontal: 16, paddingVertical: 14,
  },
  priceDisplayValue: { fontFamily: 'Inter_500Medium', fontSize: rs(15), color: Colors.primary },
  priceEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  priceInputWrap: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1,
    borderColor: Colors.secondary, paddingHorizontal: 14,
  },
  priceCurrencySymbol: { fontFamily: 'Inter_500Medium', fontSize: rs(16), color: Colors.textSecondary, marginRight: 4 },
  priceTextInput: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: rs(16), color: Colors.primary, paddingVertical: 13 },
  priceSaveWrap: { alignSelf: 'flex-start' },
  priceSaveBtn: { height: 'auto', minHeight: 41, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12 },
  priceCancelBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
