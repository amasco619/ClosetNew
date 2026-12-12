import { useMemo, useState, type ReactNode } from 'react';
import {
  FlatList,
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  useReducedMotion,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { UI_TOKENS } from '@/constants/uiTokens';
import Colors from '@/constants/colors';
import {
  colourSwatch,
  JEWELLERY_PICKER_GROUP_BY_SUBTYPE,
  type JewelleryPickerGroup,
} from '@/shared/garmentVocabulary';
import { GarmentTile } from '@/components/GarmentTile';
import { GarmentGlyph } from '@/components/GarmentGlyphs';
import type { WardrobeItem } from '@/constants/types';
import { wardrobeItemNameInSentence, wardrobeItemNameLabel } from '@/lib/displayLabels';
import { isTransparentGarmentImage } from '@/lib/garmentImage';

export type OutfitBoardSlotKey =
  | 'dress' | 'top' | 'bottom' | 'shoes' | 'layer' | 'bag' | 'jewellery' | 'headwear';
export type OutfitBoardSelection = Record<Exclude<OutfitBoardSlotKey, 'jewellery'>, string | null> & {
  jewellery: string[];
};

export const OUTFIT_BOARD_SLOTS: {
  key: OutfitBoardSlotKey;
  label: string;
  category: WardrobeItem['category'];
  optional?: boolean;
}[] = [
  { key: 'dress', label: 'Dress', category: 'dress' },
  { key: 'top', label: 'Top', category: 'top' },
  { key: 'bottom', label: 'Bottom', category: 'bottom' },
  { key: 'shoes', label: 'Shoes', category: 'shoes', optional: true },
  { key: 'layer', label: 'Layer', category: 'outerwear', optional: true },
  { key: 'bag', label: 'Bag', category: 'bag', optional: true },
  { key: 'jewellery', label: 'Jewellery', category: 'jewelry', optional: true },
  { key: 'headwear', label: 'Headwear', category: 'jewelry', optional: true },
];

const PICKER_COLUMNS = 3;
const PICKER_ROW_HEIGHT = 172;
export const MAX_JEWELLERY_PIECES = 6;
const JEWELLERY_GROUP_ORDER: JewelleryPickerGroup[] = ['Ears', 'Neck', 'Wrist', 'Hands', 'Other'];

type PickerRow =
  | { kind: 'heading'; key: string; group: JewelleryPickerGroup }
  | { kind: 'items'; key: string; items: WardrobeItem[] };

function slotIds(selection: OutfitBoardSelection, slot: OutfitBoardSlotKey): string[] {
  const value = selection[slot];
  return Array.isArray(value) ? value : value ? [value] : [];
}

interface OutfitBoardProps {
  mode: 'edit' | 'view';
  items: readonly WardrobeItem[];
  selection: OutfitBoardSelection;
  activeSlot?: OutfitBoardSlotKey | null;
  onToggleSlot?(slot: OutfitBoardSlotKey): void;
  onRemove?(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  coOrdControls?: ReactNode;
}

function itemName(item: WardrobeItem) {
  return wardrobeItemNameLabel(item.colorFamily, item.subType);
}

export function OutfitBoard({
  mode,
  items,
  selection,
  activeSlot = null,
  onToggleSlot,
  onRemove,
  coOrdControls,
}: OutfitBoardProps) {
  const reduceMotion = useReducedMotion();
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
  const itemsFor = (slot: OutfitBoardSlotKey) =>
    slotIds(selection, slot).map(id => items.find(item => item.id === id))
      .filter((item): item is WardrobeItem => Boolean(item));
  const itemFor = (slot: OutfitBoardSlotKey) => itemsFor(slot)[0];
  const selectedItems = OUTFIT_BOARD_SLOTS
    .flatMap(slot => itemsFor(slot.key));
  const summary = selectedItems.map(item =>
    wardrobeItemNameInSentence(item.colorFamily, item.subType),
  ).join(', ') || 'none yet';

  const renderSlot = (slot: (typeof OUTFIT_BOARD_SLOTS)[number], compact = false) => {
    const selected = itemFor(slot.key);
    const selectedForSlot = itemsFor(slot.key);
    const selectionLabel = slot.key === 'jewellery' && selectedForSlot.length > 1
      ? `${selectedForSlot.length} pieces`
      : selected ? itemName(selected) : slot.label;
    const expanded = activeSlot === slot.key;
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
            <GarmentGlyph
              name={slot.key}
              accessibilityLabel={slot.label}
              size={24}
              color={UI_TOKENS.color.navy}
            />
          </View>
        )}
        {!compact && <Text numberOfLines={1} style={styles.baseName}>{itemName(selected)}</Text>}
      </>
    ) : (
      <>
        <GarmentGlyph
          name={slot.key}
          accessibilityLabel={slot.label}
          size={24}
          color={UI_TOKENS.color.navy}
        />
        {!compact && <Text numberOfLines={1} style={styles.baseLabel}>{slot.label}</Text>}
        <Ionicons name="add" size={18} color={UI_TOKENS.color.bronze} />
      </>
    );
    return (
      <View key={slot.key} style={[styles.slotBlock, compact && styles.optionalSlot]}>
        {mode === 'edit' ? (
          <Pressable
            testID={`check-my-look-slot-${slot.key}`}
            accessibilityRole="button"
            accessibilityLabel={`${slot.label}: ${selected ? selectionLabel : 'Choose from wardrobe'}`}
            accessibilityState={{ expanded }}
            onPress={() => onToggleSlot?.(slot.key)}
            style={({ pressed }) => [...tileStyle, pressed && styles.pressed]}
          >
            {tileContent}
          </Pressable>
        ) : (
          <View style={tileStyle}>{tileContent}</View>
        )}
        {compact && (
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.optionalName}>
            {selectionLabel}
          </Text>
        )}
        {selected && mode === 'edit' && (
          <Pressable
            testID={`check-my-look-remove-${slot.key}`}
            accessibilityRole="button"
            accessibilityLabel={slot.key === 'jewellery'
              ? `Remove ${itemName(selected)} from Jewellery`
              : `Remove ${slot.label}`}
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
        {mode === 'edit' && !selected && (
          <View
            testID={`check-my-look-remove-placeholder-${slot.key}`}
            accessible={false}
            style={styles.removePlaceholder}
          />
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
    : OUTFIT_BOARD_SLOTS.slice(3).filter(slot => slotIds(selection, slot.key).length > 0);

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

interface OutfitPickerProps {
  slot: (typeof OUTFIT_BOARD_SLOTS)[number];
  candidates: readonly WardrobeItem[];
  selectedIds: readonly string[];
  onSelect(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  onClear(slot: OutfitBoardSlotKey, item: WardrobeItem): void;
  onClose(): void;
}

export function OutfitPicker({
  slot,
  candidates,
  selectedIds,
  onSelect,
  onClear,
  onClose,
}: OutfitPickerProps) {
  const reduceMotion = useReducedMotion();
  const [searchText, setSearchText] = useState('');
  const multiSelect = slot.key === 'jewellery';
  const selected = candidates.find(item => selectedIds.includes(item.id));
  const filteredItems = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase();
    if (!query) return candidates;
    return candidates.filter(item =>
      `${itemName(item)} ${item.colorFamily}`.toLocaleLowerCase().includes(query),
    );
  }, [candidates, searchText]);
  const groupedRows = useMemo<PickerRow[]>(() => {
    if (!multiSelect) return [];
    return JEWELLERY_GROUP_ORDER.flatMap(group => {
      const matching = filteredItems.filter(item => {
        const subtype = item.subType.trim().toLowerCase().replace(/[\s_]+/g, '-');
        return (JEWELLERY_PICKER_GROUP_BY_SUBTYPE[subtype] ?? 'Other') === group;
      });
      if (!matching.length) return [];
      const rows: PickerRow[] = [{ kind: 'heading', key: `heading-${group}`, group }];
      for (let index = 0; index < matching.length; index += PICKER_COLUMNS) {
        const rowItems = matching.slice(index, index + PICKER_COLUMNS);
        rows.push({ kind: 'items', key: `${group}-${rowItems[0].id}`, items: rowItems });
      }
      return rows;
    });
  }, [filteredItems, multiSelect]);
  const pickerTitle = slot.key === 'shoes' ? 'Choose shoes'
    : slot.key === 'bottom' ? 'Choose bottoms'
      : slot.key === 'jewellery' ? 'Choose jewellery'
        : slot.key === 'headwear' ? 'Choose headwear'
          : `Choose a ${slot.label.toLowerCase()}`;
  const renderPickerItem = (item: WardrobeItem) => {
    const isSelected = selectedIds.includes(item.id);
    const disabled = multiSelect && !isSelected && selectedIds.length >= MAX_JEWELLERY_PIECES;
    return (
      <Pressable
        key={item.id}
        testID={`check-my-look-item-${item.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${itemName(item)}${isSelected ? ', selected' : ''}`}
        accessibilityState={{ selected: isSelected, disabled }}
        disabled={disabled}
        onPress={() => {
          if (multiSelect) {
            onSelect(slot.key, item);
          } else {
            if (!isSelected) onSelect(slot.key, item);
            onClose();
          }
        }}
        style={({ pressed }) => [styles.pickerGridItem, pressed && styles.pressed]}
      >
        {isTransparentGarmentImage(item.photoUri) ? (
          <GarmentTile
            uri={item.photoUri}
            colorFamily={item.colorFamily}
            variant="grid"
            accessibilityLabel={`${itemName(item)} cut-out`}
            isCutout
            style={styles.pickerThumbnail}
          />
        ) : (
          <View
            style={[
              styles.pickerColorTile,
              { backgroundColor: colourSwatch(item.colorFamily) },
            ]}
          >
            <GarmentGlyph
              name={slot.key}
              accessibilityLabel={slot.label}
              size={24}
              color={UI_TOKENS.color.ink}
            />
          </View>
        )}
        <Text numberOfLines={2} ellipsizeMode="tail" style={styles.pickerItemName}>
          {itemName(item)}
        </Text>
        {isSelected && (
          <View style={styles.pickerSelectedBadge} pointerEvents="none">
            <Ionicons name="checkmark" size={15} color={UI_TOKENS.color.ivory} />
          </View>
        )}
      </Pressable>
    );
  };
  const renderItem = ({ item }: ListRenderItemInfo<WardrobeItem>) => renderPickerItem(item);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={styles.pickerLayer}
      entering={reduceMotion ? undefined : FadeIn.duration(250)}
      exiting={reduceMotion ? undefined : FadeOut.duration(250)}
    >
      <Pressable
        testID="check-my-look-picker-scrim"
        accessibilityRole="button"
        accessibilityLabel="Close piece picker"
        style={styles.pickerScrim}
        onPress={onClose}
      />
      <Animated.View
        testID="check-my-look-picker"
        style={styles.pickerPanel}
        entering={reduceMotion ? undefined : SlideInDown.duration(250)}
        exiting={reduceMotion ? undefined : SlideOutDown.duration(250)}
      >
        <View style={styles.pickerHeader}>
          <View style={styles.pickerHeadingCopy}>
            <Text accessibilityRole="header" style={styles.pickerTitle}>{pickerTitle}</Text>
            <Text style={styles.pickerCount}>{candidates.length} pieces</Text>
          </View>
          {selected && !multiSelect && (
            <Pressable
              testID="check-my-look-picker-clear"
              accessibilityRole="button"
              accessibilityLabel={`Clear ${slot.label}`}
              onPress={() => {
                onClear(slot.key, selected);
                onClose();
              }}
              style={styles.pickerTextButton}
            >
              <Text style={styles.pickerActionText}>Clear</Text>
            </Pressable>
          )}
          <Pressable
            testID="check-my-look-picker-close"
            accessibilityRole="button"
            accessibilityLabel="Close piece picker"
            onPress={onClose}
            style={styles.pickerTextButton}
          >
            <Text style={styles.pickerActionText}>{multiSelect ? 'Done' : 'Close'}</Text>
          </Pressable>
        </View>
        <TextInput
          testID="check-my-look-picker-search"
          accessibilityLabel="Search by name or colour"
          placeholder="Search by name or colour"
          placeholderTextColor={UI_TOKENS.color.muted}
          value={searchText}
          onChangeText={setSearchText}
          returnKeyType="search"
          style={styles.pickerSearch}
        />
        {multiSelect && selectedIds.length >= MAX_JEWELLERY_PIECES && (
          <Text testID="check-my-look-jewellery-cap" style={styles.pickerLimit}>
            That is the most we can check at once: six pieces.
          </Text>
        )}
        {filteredItems.length ? (
          multiSelect ? (
            <FlatList
              data={groupedRows}
              renderItem={({ item: row }) => row.kind === 'heading' ? (
                <Text
                  testID={`check-my-look-jewellery-group-${row.group.toLowerCase()}`}
                  accessibilityRole="header"
                  style={styles.pickerGroupHeading}
                >
                  {row.group}
                </Text>
              ) : (
                <View style={styles.pickerGridRow}>
                  {row.items.map(item => renderPickerItem(item))}
                </View>
              )}
              keyExtractor={row => row.key}
              style={styles.pickerList}
              contentContainerStyle={styles.pickerListContent}
              initialNumToRender={12}
              windowSize={5}
              removeClippedSubviews
              scrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              extraData={selectedIds}
            />
          ) : (
            <FlatList
              data={filteredItems as WardrobeItem[]}
              renderItem={renderItem}
              keyExtractor={item => item.id}
              numColumns={PICKER_COLUMNS}
              columnWrapperStyle={styles.pickerGridRow}
              style={styles.pickerList}
              contentContainerStyle={styles.pickerListContent}
              getItemLayout={(_data, index) => ({
                length: PICKER_ROW_HEIGHT,
                offset: PICKER_ROW_HEIGHT * index,
                index,
              })}
              initialNumToRender={12}
              windowSize={5}
              removeClippedSubviews
              scrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              extraData={selectedIds}
            />
          )
        ) : (
          <Text testID="check-my-look-picker-empty" style={styles.pickerEmpty}>
            No matching pieces.
          </Text>
        )}
      </Animated.View>
    </Animated.View>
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
  baseTile: { height: 124, padding: 7, borderRadius: 15 },
  optionalTile: { width: 68, height: 68, padding: 5, borderRadius: 34 },
  emptyTile: { borderWidth: 1, borderStyle: 'dashed', borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.ivory },
  filledTile: { borderWidth: 1, borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.sand },
  baseImage: { width: '100%', height: 76, borderRadius: 10 },
  optionalImage: { width: 58, height: 58, borderRadius: 30 },
  imageFallback: { width: '100%', height: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: UI_TOKENS.color.sand },
  optionalFallback: { width: 58, height: 58, borderRadius: 30 },
  baseLabel: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  baseName: { width: '100%', color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13, textAlign: 'center' },
  optionalName: {
    width: 68, color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12, textAlign: 'center',
  },
  removePlaceholder: { width: 44, height: 44 },
  removeButton: {
    width: 44, height: 44, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 22, borderWidth: 1, borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.ivory,
  },
  pickerLayer: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  pickerScrim: { ...StyleSheet.absoluteFill, backgroundColor: Colors.overlay },
  pickerPanel: {
    height: '70%',
    paddingTop: 12,
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: UI_TOKENS.color.ivory,
    elevation: 18,
  },
  pickerHeader: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4 },
  pickerHeadingCopy: { flex: 1 },
  pickerTitle: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 17 },
  pickerCount: { color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12 },
  pickerTextButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  pickerActionText: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  pickerGroupHeading: {
    marginTop: 8, marginBottom: 6, color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 12,
  },
  pickerLimit: {
    marginBottom: 4, color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular, fontSize: 12,
  },
  pickerSearch: {
    minHeight: 48, marginTop: 8, marginBottom: 10, paddingHorizontal: 14,
    borderWidth: 1, borderColor: UI_TOKENS.color.border, borderRadius: 14,
    color: UI_TOKENS.color.ink, backgroundColor: UI_TOKENS.color.sand,
    fontFamily: UI_TOKENS.type.ui.regular, fontSize: 14,
  },
  pickerListContent: { paddingTop: 4, paddingBottom: 20 },
  pickerList: { flex: 1 },
  pickerGridRow: { justifyContent: 'space-between' },
  pickerGridItem: {
    width: '31.2%', minWidth: 96, height: PICKER_ROW_HEIGHT - 12,
    alignItems: 'center', gap: 6, marginBottom: 12,
  },
  pickerThumbnail: { width: '100%', aspectRatio: 1, borderRadius: 14 },
  pickerColorTile: {
    width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, borderWidth: 1, borderColor: UI_TOKENS.color.border,
  },
  pickerItemName: {
    width: '100%', color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13, lineHeight: 17, textAlign: 'center',
  },
  pickerSelectedBadge: {
    position: 'absolute', top: 6, right: 6, width: 26, height: 26,
    alignItems: 'center', justifyContent: 'center', borderRadius: 13,
    backgroundColor: UI_TOKENS.color.navy,
  },
  pickerEmpty: {
    marginTop: 24, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 14, textAlign: 'center',
  },
  optionalHeading: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  optionalRow: { flexDirection: 'row', gap: 8, paddingRight: 6, alignItems: 'flex-start' },
  viewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pressed: { opacity: 0.82 },
});
