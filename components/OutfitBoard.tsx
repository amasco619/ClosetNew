import { useState, type ReactNode } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import {
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { UI_TOKENS } from '@/constants/uiTokens';
import { GarmentTile } from '@/components/GarmentTile';
import type { WardrobeItem } from '@/constants/types';
import { wardrobeItemDisplayName } from '@/constants/wardrobeLabels';
import { isTransparentGarmentImage } from '@/lib/garmentImage';

export type OutfitBoardSlotKey =
  | 'dress' | 'top' | 'bottom' | 'shoes' | 'layer' | 'bag' | 'jewellery' | 'headwear';
export type OutfitBoardSelection = Record<OutfitBoardSlotKey, string | null>;

export const OUTFIT_BOARD_SLOTS: {
  key: OutfitBoardSlotKey;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  category: WardrobeItem['category'];
  optional?: boolean;
}[] = [
  { key: 'dress', label: 'Dress', icon: 'shirt-outline', category: 'dress' },
  { key: 'top', label: 'Top', icon: 'shirt-outline', category: 'top' },
  { key: 'bottom', label: 'Bottom', icon: 'reorder-two-outline', category: 'bottom' },
  { key: 'shoes', label: 'Shoes', icon: 'footsteps-outline', category: 'shoes', optional: true },
  { key: 'layer', label: 'Layer', icon: 'layers-outline', category: 'outerwear', optional: true },
  { key: 'bag', label: 'Bag', icon: 'bag-handle-outline', category: 'bag', optional: true },
  { key: 'jewellery', label: 'Jewellery', icon: 'diamond-outline', category: 'jewelry', optional: true },
  { key: 'headwear', label: 'Headwear', icon: 'sunny-outline', category: 'jewelry', optional: true },
];

const CANDIDATE_ROW_HEIGHT = 48;
const CANDIDATE_LIST_HEIGHT = CANDIDATE_ROW_HEIGHT * 5.5;
const CANDIDATE_WINDOW_BUFFER = 2;

interface OutfitBoardProps {
  mode: 'edit' | 'view';
  items: readonly WardrobeItem[];
  selection: OutfitBoardSelection;
  activeSlot?: OutfitBoardSlotKey | null;
  candidatesFor?(slot: OutfitBoardSlotKey): readonly WardrobeItem[];
  onToggleSlot?(slot: OutfitBoardSlotKey): void;
  onToggleItem?(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  onRemove?(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  coOrdControls?: ReactNode;
}

function itemName(item: WardrobeItem) {
  return wardrobeItemDisplayName(item.colorFamily, item.subType);
}

export function OutfitBoard({
  mode,
  items,
  selection,
  activeSlot = null,
  candidatesFor,
  onToggleSlot,
  onToggleItem,
  onRemove,
  coOrdControls,
}: OutfitBoardProps) {
  const reduceMotion = useReducedMotion();
  const [candidateScrollPosition, setCandidateScrollPosition] = useState<{
    slot: OutfitBoardSlotKey | null;
    offset: number;
  }>({ slot: null, offset: 0 });
  const candidateScrollOffset = candidateScrollPosition.slot === activeSlot
    ? candidateScrollPosition.offset : 0;
  const animateBoardChange = () => {
    if (!reduceMotion) {
      LayoutAnimation.configureNext({
        duration: 200,
        create: { type: 'easeInEaseOut', property: 'opacity' },
        update: { type: 'easeInEaseOut', property: 'scaleY' },
        delete: { type: 'easeInEaseOut', property: 'opacity' },
      });
    }
  };
  const itemFor = (slot: OutfitBoardSlotKey) => {
    const id = selection[slot];
    return id ? items.find(item => item.id === id) : undefined;
  };
  const selectedItems = OUTFIT_BOARD_SLOTS
    .map(slot => itemFor(slot.key))
    .filter((item): item is WardrobeItem => Boolean(item));
  const summary = selectedItems.map(itemName).join(', ') || 'none yet';

  const renderSlot = (slot: (typeof OUTFIT_BOARD_SLOTS)[number], compact = false) => {
    const selected = itemFor(slot.key);
    const expanded = activeSlot === slot.key;
    const candidates = candidatesFor?.(slot.key) ?? [];
    const candidateListOverflows = candidates.length * CANDIDATE_ROW_HEIGHT > CANDIDATE_LIST_HEIGHT;
    const visibleStart = candidateListOverflows
      ? Math.max(0, Math.floor(candidateScrollOffset / CANDIDATE_ROW_HEIGHT) - CANDIDATE_WINDOW_BUFFER)
      : 0;
    const visibleEnd = candidateListOverflows
      ? Math.min(
        candidates.length,
        Math.ceil((candidateScrollOffset + CANDIDATE_LIST_HEIGHT) / CANDIDATE_ROW_HEIGHT) +
          CANDIDATE_WINDOW_BUFFER,
      )
      : candidates.length;
    const visibleCandidates = candidates.slice(visibleStart, visibleEnd);
    const tileStyle = [
      styles.slotTile,
      compact ? styles.optionalTile : styles.baseTile,
      selected ? styles.filledTile : styles.emptyTile,
    ];
    const tileContent = selected ? (
      <>
        {selected.photoUri ? (
          <GarmentTile
            uri={selected.photoUri}
            colorFamily={selected.colorFamily}
            variant={compact ? 'list' : 'preview'}
            accessibilityLabel={`${itemName(selected)} cut-out`}
            isCutout={isTransparentGarmentImage(selected.photoUri)}
            style={compact ? styles.optionalImage : styles.baseImage}
          />
        ) : (
          <View style={[styles.imageFallback, compact && styles.optionalFallback]}>
            <Ionicons name={slot.icon} size={compact ? 20 : 24} color={UI_TOKENS.color.navy} />
          </View>
        )}
        <Text numberOfLines={1} style={compact ? styles.optionalName : styles.baseName}>
          {itemName(selected)}
        </Text>
      </>
    ) : (
      <>
        <Ionicons name={slot.icon} size={compact ? 20 : 24} color={UI_TOKENS.color.navy} />
        <Text numberOfLines={1} style={compact ? styles.optionalLabel : styles.baseLabel}>
          {slot.label}
        </Text>
        <Ionicons name="add" size={18} color={UI_TOKENS.color.bronze} />
      </>
    );
    return (
      <View key={slot.key} style={[styles.slotBlock, compact && styles.optionalSlot]}>
        {mode === 'edit' ? (
          <Pressable
            testID={`check-my-look-slot-${slot.key}`}
            accessibilityRole="button"
            accessibilityLabel={`${slot.label}: ${selected ? itemName(selected) : 'Choose from wardrobe'}`}
            accessibilityState={{ expanded }}
            onPress={() => {
              animateBoardChange();
              onToggleSlot?.(slot.key);
            }}
            style={({ pressed }) => [...tileStyle, pressed && styles.pressed]}
          >
            {tileContent}
          </Pressable>
        ) : (
          <View style={tileStyle}>{tileContent}</View>
        )}
        {selected && mode === 'edit' && (
          <Pressable
            testID={`check-my-look-remove-${slot.key}`}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${slot.label}`}
            hitSlop={2}
            onPress={() => {
              animateBoardChange();
              onRemove?.(slot.key, selected);
            }}
            style={styles.removeButton}
          >
            <Ionicons name="close" size={16} color={UI_TOKENS.color.muted} />
          </Pressable>
        )}
        {expanded && mode === 'edit' && (
          <View style={styles.candidateList}>
            {candidateListOverflows && (
              <Text
                testID={`check-my-look-candidate-count-${slot.key}`}
                style={styles.candidateCount}
              >
                Showing {Math.floor(CANDIDATE_LIST_HEIGHT / CANDIDATE_ROW_HEIGHT)} of {candidates.length}, scroll for more
              </Text>
            )}
            <ScrollView
              testID={`check-my-look-candidate-scroll-${slot.key}`}
              style={candidateListOverflows ? styles.candidateScroll : undefined}
              contentContainerStyle={styles.candidateScrollContent}
              nestedScrollEnabled={candidateListOverflows}
              scrollEnabled={candidateListOverflows}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={candidateListOverflows}
              keyboardShouldPersistTaps="handled"
              onScroll={candidateListOverflows ? event => {
                const rowOffset = Math.floor(
                  event.nativeEvent.contentOffset.y / CANDIDATE_ROW_HEIGHT,
                ) * CANDIDATE_ROW_HEIGHT;
                setCandidateScrollPosition(current =>
                  current.slot === slot.key && current.offset === rowOffset
                    ? current
                    : { slot: slot.key, offset: rowOffset },
                );
              } : undefined}
            >
              {visibleStart > 0 && (
                <View
                  testID={`check-my-look-candidate-spacer-top-${slot.key}`}
                  style={{ height: visibleStart * CANDIDATE_ROW_HEIGHT }}
                />
              )}
              {candidates.length ? visibleCandidates.map(item => {
                const isSelected = selected?.id === item.id;
                return (
                  <Pressable
                    key={item.id}
                    testID={`check-my-look-item-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${itemName(item)}${isSelected ? ', selected' : ''}`}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      animateBoardChange();
                      onToggleItem?.(slot.key, item);
                    }}
                    style={({ pressed }) => [
                      styles.candidate,
                      isSelected && styles.candidateSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={[styles.selectionDot, isSelected && styles.selectionDotSelected]}>
                      {isSelected && <View style={styles.selectionDotInner} />}
                    </View>
                    {isTransparentGarmentImage(item.photoUri) && (
                      <GarmentTile
                        uri={item.photoUri}
                        colorFamily={item.colorFamily}
                        variant="list"
                        accessibilityLabel={`${itemName(item)} cut-out`}
                        isCutout
                        style={styles.candidateThumbnail}
                      />
                    )}
                    <Text numberOfLines={1} style={styles.candidateName}>{itemName(item)}</Text>
                  </Pressable>
                );
              }) : (
                <Text style={styles.emptySlot}>
                  {slot.key === 'headwear'
                    ? 'No headwear in your wardrobe yet.'
                    : `No ${slot.label.toLowerCase()} pieces in your wardrobe yet.`}
                </Text>
              )}
              {visibleEnd < candidates.length && (
                <View
                  testID={`check-my-look-candidate-spacer-bottom-${slot.key}`}
                  style={{ height: (candidates.length - visibleEnd) * CANDIDATE_ROW_HEIGHT }}
                />
              )}
            </ScrollView>
          </View>
        )}
      </View>
    );
  };

  const baseSlots = mode === 'edit'
    ? OUTFIT_BOARD_SLOTS.slice(0, 3)
    : selection.dress
      ? OUTFIT_BOARD_SLOTS.slice(0, 1)
      : OUTFIT_BOARD_SLOTS.slice(1, 3);
  const optionalSlots = mode === 'edit'
    ? OUTFIT_BOARD_SLOTS.slice(3)
    : OUTFIT_BOARD_SLOTS.slice(3).filter(slot => selection[slot.key]);

  return (
    <View
      testID="check-my-look-outfit-board"
      style={styles.board}
    >
      <Text
        accessibilityRole="text"
        accessibilityLabel={`Selected pieces: ${summary}`}
        style={styles.accessibilitySummary}
      >
        Selected pieces: {summary}
      </Text>
      {mode === 'edit' ? (
        <>
          <View style={styles.baseRow}>
            {renderSlot(OUTFIT_BOARD_SLOTS[0])}
            <Text style={styles.orLabel}>or</Text>
            <View style={styles.separates}>
              {renderSlot(OUTFIT_BOARD_SLOTS[1])}
              {renderSlot(OUTFIT_BOARD_SLOTS[2])}
            </View>
          </View>
          {coOrdControls}
          <Text style={styles.optionalHeading}>Add to the look, optional</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.optionalRow}
          >
            {optionalSlots.map(slot => renderSlot(slot, true))}
          </ScrollView>
        </>
      ) : (
        <View style={styles.viewRow}>
          {baseSlots.map(slot => itemFor(slot.key) && renderSlot(slot))}
          {optionalSlots.map(slot => renderSlot(slot, true))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    marginTop: 12,
    padding: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: UI_TOKENS.color.border,
    borderRadius: 20,
    backgroundColor: UI_TOKENS.color.ivory,
    gap: 12,
  },
  accessibilitySummary: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
  baseRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  separates: { flex: 2.1, flexDirection: 'row', gap: 6 },
  orLabel: { color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  slotBlock: { minWidth: 0, flex: 1, gap: 5 },
  optionalSlot: { flex: 0, width: 78, alignItems: 'center' },
  slotTile: { alignItems: 'center', justifyContent: 'center', gap: 5, overflow: 'hidden' },
  baseTile: { minHeight: 124, padding: 7, borderRadius: 15 },
  optionalTile: { width: 68, minHeight: 68, padding: 5, borderRadius: 34 },
  emptyTile: { borderWidth: 1, borderStyle: 'dashed', borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.ivory },
  filledTile: { borderWidth: 1, borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.sand },
  baseImage: { width: '100%', height: 76, borderRadius: 10 },
  optionalImage: { width: 58, height: 58, borderRadius: 30 },
  imageFallback: { width: '100%', height: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: UI_TOKENS.color.sand },
  optionalFallback: { width: 58, height: 58, borderRadius: 30 },
  baseLabel: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  baseName: { width: '100%', color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13, textAlign: 'center' },
  optionalLabel: { maxWidth: 70, color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  optionalName: { width: 78, color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13, textAlign: 'center' },
  removeButton: {
    width: 44, height: 44, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 22, borderWidth: 1, borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.ivory,
  },
  candidateList: { width: '100%', marginTop: 2, padding: 5, borderRadius: 12, backgroundColor: UI_TOKENS.color.sand },
  candidateScroll: { height: CANDIDATE_LIST_HEIGHT },
  candidateScrollContent: { flexGrow: 0 },
  candidateCount: {
    marginBottom: 4, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13,
  },
  candidate: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderRadius: 10 },
  candidateSelected: { backgroundColor: UI_TOKENS.color.ivory },
  selectionDot: { width: 17, height: 17, marginRight: 8, borderRadius: 9, borderWidth: 1.5, borderColor: UI_TOKENS.color.muted, alignItems: 'center', justifyContent: 'center' },
  selectionDotSelected: { borderColor: UI_TOKENS.color.navy },
  selectionDotInner: { width: 9, height: 9, borderRadius: 5, backgroundColor: UI_TOKENS.color.navy },
  candidateThumbnail: { width: 34, height: 34, marginRight: 8, borderRadius: 9 },
  candidateName: { flex: 1, color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  emptySlot: { paddingHorizontal: 8, paddingVertical: 10, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  optionalHeading: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  optionalRow: { flexDirection: 'row', gap: 8, paddingRight: 6, alignItems: 'flex-start' },
  viewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pressed: { opacity: 0.82 },
});
