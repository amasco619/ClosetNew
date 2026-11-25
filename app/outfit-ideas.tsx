import { useMemo, useState } from 'react';
import {
  StyleSheet, Text, View, ScrollView, Pressable, Platform, Image,
  Modal, TextInput, KeyboardAvoidingView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApp } from '@/contexts/AppContext';
import { computeNextSmartBuy, generateRecommendedOutfitGroups, UIRecommendedOutfitGroup, WardrobeSlot } from '@/constants/wardrobeBlueprint';
import { OutfitSet, ReactionType, OccasionTag } from '@/constants/types';
import Colors from '@/constants/colors';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { wardrobeValueLabel } from '@/constants/wardrobeLabels';
import { AppButton } from '@/components/AppButton';

const CATEGORY_LABELS: Record<string, string> = {
  top: 'Top',
  bottom: 'Bottom',
  dress: 'Dress',
  shoes: 'Shoes',
  outerwear: 'Outerwear',
  bag: 'Bag',
  jewelry: wardrobeValueLabel('jewelry'),
};

const STYLE_GOAL_LABELS: Record<string, string> = {
  youthful: 'Youthful', elevated: 'Elevated', minimal: 'Minimal',
  romantic: 'Romantic', bold: 'Bold', classic: 'Classic',
};

function SlotChip({ slot }: { slot: WardrobeSlot }) {
  const owned = slot.status === 'owned';
  return (
    <View style={styles.slotChip}>
      <View style={styles.slotImageWrap}>
        <Image source={slot.sampleImage} style={styles.slotImage} resizeMode="cover" />
        <View style={[styles.statusDot, owned ? styles.statusDotOwned : styles.statusDotNeeded]}>
          <Ionicons
            name={owned ? 'checkmark' : 'add'}
            size={8}
            color={Colors.white}
          />
        </View>
      </View>
      <Text style={styles.slotCategory} numberOfLines={1}>
        {CATEGORY_LABELS[slot.category]}
      </Text>
      <Text style={styles.slotLabel} numberOfLines={2}>
        {slot.label}
      </Text>
      <View style={[styles.slotStatusBadge, owned ? styles.slotStatusOwned : styles.slotStatusNeeded]}>
        <Text style={[styles.slotStatusText, { color: owned ? Colors.success : Colors.warning }]}>
          {owned ? 'Owned' : 'Needed'}
        </Text>
      </View>
    </View>
  );
}

function inferGroupScenario(group: UIRecommendedOutfitGroup): OccasionTag {
  const hay = `${group.label} ${group.vibe ?? ''}`.toLowerCase();
  if (/work|office|interview|meeting|board/.test(hay)) return 'work';
  if (/wedding/.test(hay)) return 'wedding';
  if (/event|gala|cocktail|night|evening/.test(hay)) return 'event';
  if (/date/.test(hay)) return 'date-casual';
  if (/travel|trip|holiday/.test(hay)) return 'travel';
  return 'casual';
}

/** Build a synthetic OutfitSet from a recipe group's owned slots so the
 *  shared reaction / wear-tracking handlers can consume it. Returns null
 *  when the group has fewer than two owned pieces — there's nothing
 *  meaningful to learn from a one-piece "outfit". */
function groupAsOutfitSet(group: UIRecommendedOutfitGroup): OutfitSet | null {
  const ownedSlots = group.slots.filter(s => s.status === 'owned' && s.matchedItemId);
  if (ownedSlots.length < 2) return null;
  return {
    id: group.id,
    scenario: inferGroupScenario(group),
    components: ownedSlots.map(s => ({
      category: s.category,
      subType: s.subType,
      colorFamily: s.colorFamily,
      owned: true,
      matchedItemId: s.matchedItemId,
    })),
  };
}

interface OutfitGroupCardProps {
  group: UIRecommendedOutfitGroup;
  index: number;
  displayLabel: string;
  isSaved: boolean;
  onToggleSave: () => void;
  onRename: () => void;
  compact?: boolean;
  reaction?: ReactionType | null;
  wornToday?: boolean;
  wornEntryId?: string | null;
  onReact?: (outfit: OutfitSet, type: ReactionType) => void;
  onLogWear?: (outfit: OutfitSet) => void;
  onUndoWear?: (entryId: string) => void;
}

function OutfitGroupCard({
  group, index, displayLabel, isSaved, onToggleSave, onRename, compact,
  reaction, wornToday, wornEntryId, onReact, onLogWear, onUndoWear,
}: OutfitGroupCardProps) {
  const neededCount = group.slots.filter(s => s.status === 'needed').length;
  const renamed = displayLabel !== group.label;
  const reactableOutfit = groupAsOutfitSet(group);

  return (
    <Animated.View entering={FadeInDown.delay(index * 60).duration(400)} style={[
      styles.groupCard,
      group.isComplete && styles.groupCardComplete,
      compact && styles.groupCardCompact,
    ]}>
      <View style={styles.groupHeader}>
        <View style={styles.groupLabelRow}>
          <View style={styles.labelSide}>
            <View style={[styles.lookBadge, group.isComplete && styles.lookBadgeComplete]}>
              <Text style={[styles.lookBadgeText, group.isComplete && styles.lookBadgeTextComplete]} numberOfLines={1}>
                {displayLabel}
              </Text>
            </View>
            {renamed ? (
              <Text style={styles.originalLabel} numberOfLines={1}>
                orig. {group.label}
              </Text>
            ) : null}
          </View>
          <View style={styles.headerActions}>
            {group.isComplete ? (
              <View style={styles.completePill}>
                <Ionicons name="checkmark-circle" size={13} color={Colors.success} />
                <Text style={styles.completePillText}>Ready</Text>
              </View>
            ) : (
              <Text style={styles.missingText}>
                {neededCount} to go
              </Text>
            )}
            {isSaved ? (
              <Pressable onPress={onRename} hitSlop={8} style={styles.iconBtn}>
                <Ionicons name="pencil" size={15} color={Colors.secondary} />
              </Pressable>
            ) : null}
            <Pressable onPress={onToggleSave} hitSlop={8} style={styles.iconBtn}>
              <Ionicons
                name={isSaved ? 'heart' : 'heart-outline'}
                size={20}
                color={isSaved ? Colors.secondary : Colors.textSecondary}
              />
            </Pressable>
          </View>
        </View>
        {group.vibe ? (
          <View style={styles.vibeRow}>
            <Ionicons name="sparkles-outline" size={11} color={Colors.secondary} />
            <Text style={styles.vibeText}>{group.vibe}</Text>
          </View>
        ) : null}
        {group.rationale ? (
          <Text style={styles.rationaleText}>{group.rationale}</Text>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.slotsRow}
      >
        {group.slots.map(slot => (
          <SlotChip key={slot.id} slot={slot} />
        ))}
      </ScrollView>

      {reactableOutfit && (onReact || onLogWear) ? (
        <View style={styles.feedbackRow}>
          {onLogWear && onUndoWear ? (
            wornToday ? (
              <Pressable
                style={styles.undoWearBtn}
                onPress={() => wornEntryId && onUndoWear(wornEntryId)}
              >
                <Ionicons name="return-up-back-outline" size={13} color={Colors.textSecondary} />
                <Text style={styles.undoWearText}>Worn — undo</Text>
              </Pressable>
            ) : (
              <Pressable
                style={styles.logWearBtn}
                onPress={() => { Haptics.selectionAsync(); onLogWear(reactableOutfit); }}
              >
                <Ionicons name="calendar-outline" size={13} color={Colors.white} />
                <Text style={styles.logWearText}>Wore today</Text>
              </Pressable>
            )
          ) : null}
          {onReact ? (
            <View style={styles.reactionRow}>
              <Pressable
                style={[styles.reactionBtn, reaction === 'love' && styles.reactionBtnLove]}
                onPress={() => { Haptics.selectionAsync(); onReact(reactableOutfit, 'love'); }}
                hitSlop={6}
              >
                <Ionicons
                  name={reaction === 'love' ? 'heart' : 'heart-outline'}
                  size={15}
                  color={reaction === 'love' ? '#DC2626' : Colors.textSecondary}
                />
              </Pressable>
              <Pressable
                style={[styles.reactionBtn, reaction === 'not-today' && styles.reactionBtnSkip]}
                onPress={() => { Haptics.selectionAsync(); onReact(reactableOutfit, 'not-today'); }}
                hitSlop={6}
              >
                <Ionicons
                  name={reaction === 'not-today' ? 'close-circle' : 'close-circle-outline'}
                  size={15}
                  color={reaction === 'not-today' ? Colors.textSecondary : Colors.textLight}
                />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

export default function OutfitIdeasScreen() {
  const insets = useSafeAreaInsets();
  const {
    recommendationSlots, profile,
    savedLooks, toggleSavedLook, isLookSaved, renameSavedLook, getSavedLookName,
    reactToOutfit, getOutfitReaction, logWear, undoWear, isWornToday, wearHistory,
  } = useApp();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const groups = generateRecommendedOutfitGroups(recommendationSlots);
  const remaining = groups.filter(g => !g.isComplete).length;
  const completed = groups.filter(g => g.isComplete).length;
  const nextBuy = computeNextSmartBuy(recommendationSlots);

  const styleLabel = profile.styleGoalPrimary
    ? STYLE_GOAL_LABELS[profile.styleGoalPrimary]
    : 'Classic';

  // Preserve user-saved order (newest first) and drop saved entries that no
  // longer match any currently visible look (e.g. style goal changed).
  const savedGroups = useMemo(() => {
    const byId = new Map(groups.map(g => [g.id, g]));
    return savedLooks
      .map(s => byId.get(s.id))
      .filter((g): g is UIRecommendedOutfitGroup => !!g);
  }, [groups, savedLooks]);

  const [renameTarget, setRenameTarget] = useState<UIRecommendedOutfitGroup | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const openRename = (group: UIRecommendedOutfitGroup) => {
    setRenameTarget(group);
    setRenameValue(getSavedLookName(group.id, group.label));
  };

  const closeRename = () => setRenameTarget(null);

  const confirmRename = () => {
    if (!renameTarget) return;
    renameSavedLook(renameTarget.id, renameValue);
    closeRename();
  };

  const resetRename = () => {
    if (!renameTarget) return;
    renameSavedLook(renameTarget.id, '');
    closeRename();
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + webTopInset }]}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={Colors.primary} />
        </Pressable>
        <Text style={styles.topBarTitle}>Outfit Ideas</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Animated.View entering={FadeInDown.delay(0).duration(400)} style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryBlock}>
              <Text style={styles.summaryNumber}>{remaining}</Text>
              <Text style={styles.summaryLabel}>Ideas remaining</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryBlock}>
              <Text style={[styles.summaryNumber, { color: Colors.success }]}>{completed}</Text>
              <Text style={styles.summaryLabel}>Looks complete</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryBlock}>
              <Text style={styles.summaryNumber}>{groups.length}</Text>
              <Text style={styles.summaryLabel}>Total looks</Text>
            </View>
          </View>
          <View style={styles.styleTagRow}>
            <Ionicons name="sparkles" size={13} color={Colors.secondary} />
            <Text style={styles.styleTag}>
              {profile.styleGoalPrimary
                ? `Curated for your ${styleLabel} style`
                : `Showing ${styleLabel} staples — set a style goal in your profile to personalise`}
              {profile.styleGoalSecondary
                ? ` + ${STYLE_GOAL_LABELS[profile.styleGoalSecondary]}`
                : ''}
            </Text>
          </View>
        </Animated.View>

        {savedGroups.length > 0 ? (
          <>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="heart" size={16} color={Colors.secondary} />
              <Text style={styles.sectionTitle}>Saved Looks</Text>
              <View style={styles.savedCountPill}>
                <Text style={styles.savedCountText}>{savedGroups.length}</Text>
              </View>
            </View>
            <Text style={styles.sectionSubtitle}>
              Your favourites — tap the pencil to rename, or the heart to unsave.
            </Text>
            {savedGroups.map((group, index) => {
              const synth = groupAsOutfitSet(group);
              const fp = synth ? synth.components.map(c => c.matchedItemId).filter(Boolean).sort().join('|') : '';
              const wornEntry = synth ? wearHistory.find(e => e.outfitFingerprint === fp && e.date === new Date().toISOString().slice(0, 10)) : undefined;
              return (
                <OutfitGroupCard
                  key={`saved-${group.id}`}
                  group={group}
                  index={index}
                  displayLabel={getSavedLookName(group.id, group.label)}
                  isSaved
                  onToggleSave={() => toggleSavedLook(group.id)}
                  onRename={() => openRename(group)}
                  reaction={synth ? getOutfitReaction(synth) : null}
                  wornToday={synth ? isWornToday(synth) : false}
                  wornEntryId={wornEntry?.id ?? null}
                  onReact={reactToOutfit}
                  onLogWear={logWear}
                  onUndoWear={undoWear}
                />
              );
            })}
          </>
        ) : null}

        {nextBuy ? (
          <Animated.View entering={FadeInDown.delay(40).duration(400)}>
            <Pressable
              onPress={() => router.push({ pathname: '/blueprint', params: { highlight: nextBuy.slot.id } })}
              style={({ pressed }) => [styles.smartBuyCard, pressed && { opacity: 0.9 }]}
            >
              <View style={styles.smartBuyHeader}>
                <Ionicons name="flash" size={13} color={Colors.secondary} />
                <Text style={styles.smartBuyKicker}>Your next smart buy</Text>
              </View>
              <View style={styles.smartBuyBody}>
                <Image source={nextBuy.slot.sampleImage} style={styles.smartBuyImage} resizeMode="cover" />
                <View style={styles.smartBuyTextCol}>
                  <Text style={styles.smartBuyTitle} numberOfLines={2}>
                    Add a {nextBuy.slot.label}
                  </Text>
                  <Text style={styles.smartBuySub} numberOfLines={2}>
                    {nextBuy.isDirectUnlock
                      ? `Unlocks ${nextBuy.unlocks} more look${nextBuy.unlocks !== 1 ? 's' : ''} instantly`
                      : `Featured in ${nextBuy.appearsIn} look${nextBuy.appearsIn !== 1 ? 's' : ''} you're building`}
                  </Text>
                  <View style={styles.smartBuyCta}>
                    <Text style={styles.smartBuyCtaText}>See in blueprint</Text>
                    <Ionicons name="arrow-forward" size={13} color={Colors.secondary} />
                  </View>
                </View>
              </View>
            </Pressable>
          </Animated.View>
        ) : null}

        <Text style={[styles.sectionTitle, savedGroups.length > 0 && styles.sectionTitleSpaced]}>
          Your Curated Looks
        </Text>
        <Text style={styles.sectionSubtitle}>
          Acquire all pieces in a look to unlock it from your wardrobe. Tap the heart to save a favourite.
        </Text>

        {groups.map((group, index) => {
          const saved = isLookSaved(group.id);
          const synth = groupAsOutfitSet(group);
          const fp = synth ? synth.components.map(c => c.matchedItemId).filter(Boolean).sort().join('|') : '';
          const wornEntry = synth ? wearHistory.find(e => e.outfitFingerprint === fp && e.date === new Date().toISOString().slice(0, 10)) : undefined;
          return (
            <OutfitGroupCard
              key={group.id}
              group={group}
              index={index}
              displayLabel={saved ? getSavedLookName(group.id, group.label) : group.label}
              isSaved={saved}
              onToggleSave={() => toggleSavedLook(group.id)}
              onRename={() => openRename(group)}
              reaction={synth ? getOutfitReaction(synth) : null}
              wornToday={synth ? isWornToday(synth) : false}
              wornEntryId={wornEntry?.id ?? null}
              onReact={reactToOutfit}
              onLogWear={logWear}
              onUndoWear={undoWear}
            />
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal
        visible={renameTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={closeRename}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={closeRename} />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename look</Text>
            {renameTarget ? (
              <Text style={styles.modalSubtitle}>Original: {renameTarget.label}</Text>
            ) : null}
            <TextInput
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="My Saturday Uniform"
              placeholderTextColor={Colors.textLight}
              style={styles.modalInput}
              autoFocus
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={confirmRename}
            />
            <View style={styles.modalActionsRow}>
              <AppButton label="Reset" onPress={resetRename} variant="text" size="compact" buttonStyle={styles.modalAppSecondaryBtn} />
              <View style={{ flex: 1 }} />
              <AppButton label="Cancel" onPress={closeRename} variant="text" size="compact" buttonStyle={styles.modalAppSecondaryBtn} />
              <AppButton label="Save" onPress={confirmRename} variant="primary" size="compact" buttonStyle={styles.modalAppPrimaryBtn} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginBottom: 4,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topBarTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    color: Colors.primary,
    letterSpacing: -0.3,
  },

  scrollContent: { paddingHorizontal: 20, paddingTop: 4 },

  summaryCard: {
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 18,
    marginBottom: 24,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginBottom: 14,
  },
  summaryBlock: { alignItems: 'center', flex: 1 },
  summaryNumber: {
    fontFamily: 'Inter_700Bold',
    fontSize: 28,
    color: Colors.secondary,
    letterSpacing: -1,
  },
  summaryLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  summaryDivider: { width: 1, height: 36, backgroundColor: Colors.border },
  styleTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 12,
  },
  styleTag: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: Colors.textSecondary,
  },

  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  savedCountPill: {
    backgroundColor: Colors.secondary + '18',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 2,
  },
  savedCountText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: Colors.secondary,
  },
  smartBuyCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1.5,
    borderColor: Colors.secondary + '40',
  },
  smartBuyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
  },
  smartBuyKicker: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: Colors.secondary,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  smartBuyBody: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  smartBuyImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: Colors.border,
  },
  smartBuyTextCol: { flex: 1 },
  smartBuyTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
    color: Colors.primary,
    letterSpacing: -0.2,
  },
  smartBuySub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 3,
    lineHeight: 17,
  },
  smartBuyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  smartBuyCtaText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: Colors.secondary,
  },

  sectionTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
    color: Colors.primary,
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  sectionTitleSpaced: { marginTop: 8 },
  sectionSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
    marginBottom: 16,
  },

  groupCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  groupCardComplete: {
    borderColor: Colors.success + '60',
    backgroundColor: Colors.success + '06',
  },
  groupCardCompact: {},

  groupHeader: { marginBottom: 14 },
  vibeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  vibeText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: Colors.secondary,
    letterSpacing: 0.2,
  },
  rationaleText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 17,
    marginTop: 6,
  },
  groupLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  labelSide: { flex: 1, minWidth: 0 },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  originalLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10,
    color: Colors.textLight,
    marginTop: 3,
    fontStyle: 'italic',
  },

  lookBadge: {
    backgroundColor: Colors.secondary + '18',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  lookBadgeComplete: { backgroundColor: Colors.success + '18' },
  lookBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: Colors.secondary,
  },
  lookBadgeTextComplete: { color: Colors.success },

  completePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.success + '15',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  completePillText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: Colors.success,
  },
  missingText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
  },

  slotsRow: { gap: 10, paddingRight: 4 },

  slotChip: {
    width: 110,
    backgroundColor: Colors.background,
    borderRadius: 12,
    overflow: 'hidden',
  },
  slotImageWrap: {
    width: 110,
    height: 100,
    backgroundColor: Colors.border,
    position: 'relative',
  },
  slotImage: { width: 110, height: 100 },
  statusDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDotOwned: { backgroundColor: Colors.success },
  statusDotNeeded: { backgroundColor: Colors.warning },

  slotCategory: {
    fontFamily: 'Inter_500Medium',
    fontSize: 9,
    color: Colors.textLight,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  slotLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: Colors.primary,
    paddingHorizontal: 8,
    paddingTop: 2,
    lineHeight: 15,
  },
  slotStatusBadge: {
    marginHorizontal: 8,
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  slotStatusOwned: { backgroundColor: Colors.success + '18' },
  slotStatusNeeded: { backgroundColor: Colors.warning + '18' },
  slotStatusText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 9,
  },

  // ── Rename modal ──────────────────────────────────────────────────────
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 20,
  },
  modalTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 17,
    color: Colors.primary,
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  modalInput: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    color: Colors.primary,
    backgroundColor: Colors.background,
  },
  modalActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    gap: 8,
  },
  modalAppSecondaryBtn: { height: 38, minHeight: 38, borderRadius: 16, paddingHorizontal: 12 },
  modalAppPrimaryBtn: { height: 38, minHeight: 38, borderRadius: 16, paddingHorizontal: 18 },
  modalSecondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalSecondaryText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: Colors.textSecondary,
  },
  modalPrimaryBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalPrimaryText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: Colors.white,
  },

  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: Colors.secondary + '15',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
    color: Colors.primary,
    letterSpacing: -0.4,
    marginBottom: 10,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 24,
  },
  emptyButton: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  emptyButtonText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: Colors.white,
  },
  feedbackRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12,
    borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 8,
  },
  logWearBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: Colors.primary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18,
  },
  logWearText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.white },
  undoWearBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: Colors.success + '18', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18,
  },
  undoWearText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary },
  reactionRow: { flexDirection: 'row', gap: 6 },
  reactionBtn: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border,
  },
  reactionBtnLove: { backgroundColor: '#FEE2E2', borderColor: '#FECACA' },
  reactionBtnSkip: { backgroundColor: Colors.background, borderColor: Colors.textLight },
});
