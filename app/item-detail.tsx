import { useEffect, useRef, useState } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SwipeToDismiss from '@/components/SwipeToDismiss';
import { AppButton } from '@/components/AppButton';
import { SelectableTagChip } from '@/components/SelectableTagChip';
import { ColourPickerField, FabricPickerField, OptionPickerField } from '@/components/WardrobePickerFields';
import { GarmentTile } from '@/components/GarmentTile';
import { useApp } from '@/contexts/AppContext';
import { useDialog } from '@/contexts/LuxuryFeedbackContext';
import type { ItemCategory, WardrobeItem } from '@/constants/types';
import {
  FITS, NECKLINES, OCCASION_PICKER_OPTIONS, PATTERNS, PATTERN_SCALES,
  PICKER_SUBTYPES_BY_CATEGORY, SEASON_PICKER_OPTIONS,
  SLEEVE_LENGTHS,
} from '@/shared/garmentVocabulary';
import { wardrobeCategoryLabel, wardrobeValueLabel } from '@/constants/wardrobeLabels';
import { manualSubtypeOptions } from '@/constants/manualSubtypeOptions';
import {
  changedWardrobeEditFields, categoryChangeClearedFields, categoryChangeUpdates,
  stageWardrobeCorrection, wardrobeEditUpdates, wardrobeFieldAppliesTo,
  WARDROBE_FIELD_LABELS,
} from '@/lib/wardrobeSemantics';
import { savedItemEditFeedback, SAVED_EDIT_FIELD_LABELS } from '@/lib/savedItemEditFeedback';
import { savedEditPhotoHeight } from '@/shared/savedEditLayout';
import { wardrobeItemAccessibilityLabel, wardrobeItemNameLabel } from '@/lib/displayLabels';
import Colors from '@/constants/colors';
import { rs } from '@/lib/responsive';

const CATEGORY_OPTIONS: { value: ItemCategory; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'dress', label: 'Dress' },
  { value: 'outerwear', label: 'Outerwear' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'bag', label: 'Bag' },
  { value: 'jewelry', label: 'Jewellery & accessories' },
];

const OCCASION_LABELS: Record<string, string> = {
  'date-casual': 'Date · Day',
  'date-dressy': 'Date Night',
  'traditional-event': 'Traditional',
  'night-out': 'Night Out',
};

function tokenLabel(value: string): string {
  return wardrobeValueLabel(value.replace(/-/g, ' '))
    .split(' ')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatCPW(price: number, wears: number): string {
  if (wears === 0) return '—';
  return (price / wears).toFixed(2);
}

export default function ItemDetailScreen() {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const sheetScrollTopRef = useRef(0);
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    wardrobeItems, loadAllWardrobeItems, removeWardrobeItem, getItemWearCount,
    updateWardrobeItem,
  } = useApp();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const item = wardrobeItems.find(candidate => candidate.id === id);
  const lookupAttempted = useRef<string | undefined>(undefined);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState(false);
  const [draftState, setDraftState] = useState<{ id: string; value: WardrobeItem } | null>(null);
  const [priceState, setPriceState] = useState<{ id: string; value: string } | null>(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [correctionErrorKind, setCorrectionErrorKind] = useState<string | null>(null);
  const [validationField, setValidationField] = useState<string | null>(null);
  const [pendingCategory, setPendingCategory] = useState<ItemCategory | null>(null);
  const discardPromptRef = useRef(false);
  const photoHeight = savedEditPhotoHeight(windowHeight);

  useEffect(() => {
    if (item || !id || lookupAttempted.current === id) return;
    lookupAttempted.current = id;
    setLookupLoading(true);
    setLookupError(false);
    loadAllWardrobeItems()
      .catch(() => setLookupError(true))
      .finally(() => setLookupLoading(false));
  }, [id, item, loadAllWardrobeItems]);

  const draft = item
    ? draftState?.id === item.id ? draftState.value : item
    : undefined;
  const priceInput = item
    ? priceState?.id === item.id ? priceState.value : item.purchasePrice ? String(item.purchasePrice) : ''
    : '';
  const parsedPrice = priceInput.trim() === '' ? undefined : Number(priceInput);
  const priceValid = parsedPrice === undefined ||
    (Number.isFinite(parsedPrice) && parsedPrice > 0 && parsedPrice <= 1_000_000_000);
  const priceChanged = Boolean(item && priceValid && !Object.is(parsedPrice, item.purchasePrice));
  const priceInputInvalid = !priceValid;
  const changedFields = item && draft ? changedWardrobeEditFields(item, draft) : [];
  const valueUpdates = item && draft ? wardrobeEditUpdates(item, draft) : {};
  const hasUnsavedChanges = changedFields.length > 0 || Object.keys(valueUpdates).length > 0 ||
    priceChanged || priceInputInvalid;
  const categoryNeedsSubtype = Boolean(item && draft && item.category !== draft.category && !draft.subType);

  const updateDraft = (updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>) => {
    if (!item || !draft || saving) return;
    setDraftState({ id: item.id, value: stageWardrobeCorrection(draft, updates) });
    setCorrectionError(null);
    setCorrectionErrorKind(null);
    setValidationField(null);
  };

  useEffect(() => navigation.addListener('beforeRemove', (event: { preventDefault: () => void; data: { action: unknown } }) => {
    if (correctionErrorKind === 'not-found-or-not-owner') return;
    if (!hasUnsavedChanges) return;
    event.preventDefault();
    if (discardPromptRef.current) return;
    discardPromptRef.current = true;
    void dialog.confirm({
      title: 'Discard your changes?',
      message: 'Your unsaved changes will be lost.',
      confirmLabel: 'Keep editing',
      cancelLabel: 'Discard',
    }).then(keepEditing => {
      discardPromptRef.current = false;
      if (keepEditing) return;
      setDraftState(null);
      setPriceState(null);
      requestAnimationFrame(() => navigation.dispatch(event.data.action));
    });
  }), [navigation, hasUnsavedChanges, dialog, correctionErrorKind]);

  if (!item || !draft) {
    return (
      <View style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}>
        <View style={styles.topBar}>
          <Pressable
            testID="item-detail-close"
            accessibilityRole="button"
            accessibilityLabel="Close item details"
            onPress={() => router.back()}
            style={styles.iconButton}
          >
            <Ionicons name="close" size={24} color={Colors.primary} />
          </Pressable>
        </View>
        <View style={styles.emptyState}>
          {lookupLoading ? (
            <Text style={styles.emptyText}>Loading item…</Text>
          ) : lookupError ? (
            <>
              <Text style={styles.emptyText}>Item details could not be loaded</Text>
              <AppButton
                label="Try again"
                variant="primary"
                size="compact"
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
            <Text style={styles.emptyText}>Item not found</Text>
          )}
        </View>
      </View>
    );
  }

  const wearCount = getItemWearCount(item.id);
  const cpw = item.purchasePrice ? formatCPW(item.purchasePrice, wearCount) : null;
  const saveDisabled = saving || !hasUnsavedChanges || !priceValid || categoryNeedsSubtype;
  const notFoundError = correctionErrorKind === 'not-found-or-not-owner';
  const isInvalidField = (field: string) => validationField === field;

  const handleDelete = async () => {
    const confirmed = await dialog.confirm({
      title: 'Remove this piece?',
      message: 'It will be removed from your wardrobe and its photo. Saved-look records and past wear history will not be deleted.',
      confirmLabel: 'Remove piece',
      cancelLabel: 'Keep it',
      tone: 'destructive',
    });
    if (!confirmed) return;
    const complete = await removeWardrobeItem(item.id, item.photoUri);
    if (!complete) {
      dialog.notify({
        title: 'Removal could not be confirmed',
        message: 'Check your wardrobe before trying again. The wardrobe entry or photo cleanup may still need attention.',
      });
      return;
    }
    setDraftState(null);
    router.back();
  };

  const handleCategorySelect = (category: string): boolean => {
    if (category === draft.category) return true;
    const cleared = categoryChangeClearedFields(draft, category);
    if (cleared.length) {
      setPendingCategory(category as ItemCategory);
      return false;
    }
    updateDraft(categoryChangeUpdates(draft, category as ItemCategory));
    return true;
  };

  const handleSubtypeSelect = (subType: string) => {
    const updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>> = { subType };
    for (const field of ['fabric', 'pattern', 'patternScale', 'printColors'] as const) {
      if (
        draft[field] !== undefined &&
        !wardrobeFieldAppliesTo(field, draft.category, subType, draft.pattern)
      ) (updates as Record<string, unknown>)[field] = undefined;
    }
    updateDraft(updates);
  };

  const toggleArrayValue = (field: 'occasionTags' | 'seasonTags', value: string) => {
    const current = draft[field];
    const next = current.includes(value as never)
      ? current.filter(entry => entry !== value)
      : [...current, value as never];
    updateDraft({ [field]: next });
  };

  const togglePrintColour = (colour: string) => {
    const current = draft.printColors ?? [];
    const next = current.includes(colour)
      ? current.filter(value => value !== colour)
      : current.length < 3 ? [...current, colour] : current;
    const confirmedFields = next.length
      ? [...new Set([...(draft.confirmedFields ?? []), 'printColors'])]
      : (draft.confirmedFields ?? []).filter(field => field !== 'printColors');
    updateDraft({ printColors: next.length ? next : undefined, confirmedFields });
  };

  const handleSave = async () => {
    if (saveDisabled) return false;
    const updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>> = { ...valueUpdates };
    if (priceChanged) updates.purchasePrice = parsedPrice;
    setSaving(true);
    setCorrectionError(null);
    setCorrectionErrorKind(null);
    setValidationField(null);
    try {
      await updateWardrobeItem(item.id, updates);
      setDraftState(null);
      setPriceState(null);
      return true;
    } catch (error) {
      const feedback = savedItemEditFeedback(error);
      setCorrectionErrorKind(feedback.kind);
      setValidationField(feedback.field ?? null);
      setCorrectionError(feedback.message);
      if (feedback.field === 'occasionTags' || feedback.field === 'seasonTags' || feedback.field === 'purchasePrice') {
        setDetailsExpanded(true);
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  const subtypeOptions = manualSubtypeOptions(
    draft.category,
    PICKER_SUBTYPES_BY_CATEGORY[draft.category],
  ).map(value => ({ value, label: tokenLabel(value) }));
  const typeLabel = wardrobeCategoryLabel(draft.category, draft.subType);
  const displayName = wardrobeItemNameLabel(draft.colorFamily, draft.subType);

  return (
    <SwipeToDismiss scrollTopRef={sheetScrollTopRef} onDismiss={() => router.back()}>
      <StatusBar style="dark" />
      <View style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}>
        <View style={styles.topBar}>
          <Pressable
            testID="item-detail-close"
            accessibilityRole="button"
            accessibilityLabel="Close item details"
            onPress={() => router.back()}
            style={styles.iconButton}
          >
            <Ionicons name="close" size={24} color={Colors.primary} />
          </Pressable>
          <Text style={styles.topTitle}>Edit item</Text>
          <Pressable
            testID="item-detail-delete"
            accessibilityRole="button"
            accessibilityLabel="Remove item"
            onPress={handleDelete}
            style={styles.iconButton}
          >
            <Ionicons name="trash-outline" size={20} color={Colors.error} />
          </Pressable>
        </View>

        <ScrollView
          testID="saved-item-editor-scroll"
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={event => {
            sheetScrollTopRef.current = Math.max(0, event.nativeEvent.contentOffset.y);
          }}
        >
          <GarmentTile
            uri={item.photoUri}
            storagePath={item.storagePath}
            colorFamily={draft.colorFamily}
            variant="preview"
            style={[styles.image, { height: photoHeight }]}
            accessibilityLabel={wardrobeItemAccessibilityLabel(draft.colorFamily, draft.subType)}
          />
          <Text style={styles.itemName}>{displayName}</Text>
          {draft.description ? <Text style={styles.description}>{draft.description}</Text> : null}
          <Text style={styles.categoryMeta}>{typeLabel}</Text>
          <Text style={styles.sourceHint}>
            We read these from your photo. Correct anything that looks wrong.
          </Text>

          <SectionLabel>THE BASICS</SectionLabel>
          <View style={styles.fieldGroup}>
            <View style={isInvalidField('category') && styles.invalidField}>
              <OptionPickerField
                testID="saved-item-category"
                label="Category"
                value={draft.category}
                options={CATEGORY_OPTIONS}
                onSelect={handleCategorySelect}
                confirmation={pendingCategory ? {
                  title: `Change to ${CATEGORY_OPTIONS.find(option => option.value === pendingCategory)?.label ?? tokenLabel(pendingCategory)}?`,
                  message: 'Changing the category clears fields that no longer apply.',
                  detail: (() => {
                    const labels = categoryChangeClearedFields(draft, pendingCategory)
                      .map(field => SAVED_EDIT_FIELD_LABELS[field] ?? WARDROBE_FIELD_LABELS[field] ?? tokenLabel(field));
                    return labels.length === 1
                      ? `${labels[0]} will be cleared.`
                      : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]} will be cleared.`;
                  })(),
                  confirmLabel: `Change to ${CATEGORY_OPTIONS.find(option => option.value === pendingCategory)?.label ?? tokenLabel(pendingCategory)}`,
                  keepLabel: `Keep ${CATEGORY_OPTIONS.find(option => option.value === draft.category)?.label ?? tokenLabel(draft.category)}`,
                  onConfirm: () => {
                    updateDraft(categoryChangeUpdates(draft, pendingCategory));
                    setPendingCategory(null);
                  },
                  onKeep: () => setPendingCategory(null),
                } : null}
              />
            </View>
            <View style={isInvalidField('subType') && styles.invalidField}>
              <OptionPickerField
                testID="saved-item-subtype"
                label="Subtype"
                value={draft.subType}
                options={subtypeOptions}
                onSelect={handleSubtypeSelect}
              />
            </View>
            <View style={isInvalidField('colorFamily') && styles.invalidField}>
              <ColourPickerField
                testID="saved-item-colour"
                label="Colour"
                value={draft.colorFamily}
                required
                onSelect={colour => updateDraft({ colorFamily: colour })}
              />
            </View>
          </View>

          {(wardrobeFieldAppliesTo('fabric', draft.category, draft.subType) ||
            wardrobeFieldAppliesTo('pattern', draft.category, draft.subType)) && (
            <>
              <SectionLabel>FABRIC AND PATTERN</SectionLabel>
              <View style={styles.fieldGroup}>
                {wardrobeFieldAppliesTo('fabric', draft.category, draft.subType) && (
                  <View style={isInvalidField('fabric') && styles.invalidField}>
                    <FabricPickerField
                      testID="saved-item-fabric"
                      value={draft.fabric}
                      notSure={draft.confirmedFields?.includes('fabric') === true && !draft.fabric}
                      optional
                      onSelect={fabric => updateDraft({ fabric: fabric as WardrobeItem['fabric'] })}
                      onNotSure={() => updateDraft({ fabric: undefined })}
                    />
                  </View>
                )}
                {wardrobeFieldAppliesTo('pattern', draft.category, draft.subType) && (
                  <View style={isInvalidField('pattern') && styles.invalidField}>
                    <OptionPickerField
                      testID="saved-item-pattern"
                      label="Pattern"
                      value={draft.pattern}
                      notSure={draft.confirmedFields?.includes('pattern') === true && !draft.pattern}
                      options={PATTERNS.map(value => ({ value, label: tokenLabel(value) }))}
                      optional
                      onSelect={pattern => updateDraft({
                        pattern: pattern as WardrobeItem['pattern'],
                        ...(pattern === 'solid' ? { patternScale: undefined, printColors: undefined } : {}),
                      })}
                      onNotSure={() => updateDraft({
                        pattern: undefined, patternScale: undefined, printColors: undefined,
                      })}
                    />
                  </View>
                )}
                {draft.pattern && draft.pattern !== 'solid' &&
                  wardrobeFieldAppliesTo('patternScale', draft.category, draft.subType, draft.pattern) && (
                    <>
                      <View style={isInvalidField('patternScale') && styles.invalidField}>
                        <OptionPickerField
                          testID="saved-item-pattern-scale"
                          label="Scale"
                          value={draft.patternScale}
                          notSure={draft.confirmedFields?.includes('patternScale') === true && !draft.patternScale}
                          options={PATTERN_SCALES.map(value => ({ value, label: tokenLabel(value) }))}
                          optional
                          onSelect={patternScale => updateDraft({ patternScale: patternScale as WardrobeItem['patternScale'] })}
                          onNotSure={() => updateDraft({ patternScale: undefined })}
                        />
                      </View>
                      <View style={isInvalidField('printColors') && styles.invalidField}>
                        <ColourPickerField
                          testID="saved-item-print-colours"
                          label="Print colours"
                          multiple
                          optional
                          values={draft.printColors ?? []}
                          notSure={draft.confirmedFields?.includes('printColors') === true && draft.printColors?.length === 0}
                          onSelect={() => {}}
                          onToggle={togglePrintColour}
                          onNotSure={() => updateDraft({
                            printColors: [],
                            confirmedFields: [...new Set([...(draft.confirmedFields ?? []), 'printColors'])],
                          })}
                        />
                      </View>
                    </>
                  )}
              </View>
            </>
          )}

          {(wardrobeFieldAppliesTo('fit', draft.category, draft.subType) ||
            wardrobeFieldAppliesTo('neckline', draft.category, draft.subType) ||
            wardrobeFieldAppliesTo('sleeveLength', draft.category, draft.subType)) && (
            <>
              <SectionLabel>CUT</SectionLabel>
              <View style={styles.fieldGroup}>
                {wardrobeFieldAppliesTo('fit', draft.category, draft.subType) && (
                  <View style={isInvalidField('fit') && styles.invalidField}>
                    <OptionPickerField
                      testID="saved-item-fit"
                      label="Fit"
                      value={draft.fit}
                      notSure={draft.confirmedFields?.includes('fit') === true && !draft.fit}
                      options={FITS.map(value => ({ value, label: tokenLabel(value) }))}
                      optional
                      onSelect={fit => updateDraft({ fit: fit as WardrobeItem['fit'] })}
                      onNotSure={() => updateDraft({ fit: undefined })}
                    />
                  </View>
                )}
                {wardrobeFieldAppliesTo('neckline', draft.category, draft.subType) && (
                  <View style={isInvalidField('neckline') && styles.invalidField}>
                    <OptionPickerField
                      testID="saved-item-neckline"
                      label="Neckline"
                      value={draft.neckline}
                      notSure={draft.confirmedFields?.includes('neckline') === true && !draft.neckline}
                      options={NECKLINES.map(value => ({ value, label: tokenLabel(value) }))}
                      optional
                      onSelect={neckline => updateDraft({ neckline: neckline as WardrobeItem['neckline'] })}
                      onNotSure={() => updateDraft({ neckline: undefined })}
                    />
                  </View>
                )}
                {wardrobeFieldAppliesTo('sleeveLength', draft.category, draft.subType) && (
                  <View style={isInvalidField('sleeveLength') && styles.invalidField}>
                    <OptionPickerField
                      testID="saved-item-sleeve-length"
                      label="Sleeve length"
                      value={draft.sleeveLength}
                      notSure={draft.confirmedFields?.includes('sleeveLength') === true && !draft.sleeveLength}
                      options={SLEEVE_LENGTHS.map(value => ({ value, label: tokenLabel(value) }))}
                      optional
                      onSelect={sleeveLength => updateDraft({ sleeveLength: sleeveLength as WardrobeItem['sleeveLength'] })}
                      onNotSure={() => updateDraft({ sleeveLength: undefined })}
                    />
                  </View>
                )}
              </View>
            </>
          )}

          <Pressable
            testID="saved-item-more-details"
            accessibilityRole="button"
            accessibilityState={{ expanded: detailsExpanded }}
            onPress={() => setDetailsExpanded(value => !value)}
            style={styles.moreDetails}
          >
            <View style={styles.moreDetailsCopy}>
              <Text style={styles.moreDetailsTitle}>More details</Text>
              <Text style={styles.moreDetailsSubtitle}>Occasions, seasons and price</Text>
            </View>
            <View style={styles.moreDetailsRight}>
              <Text style={styles.optionalText}>Optional</Text>
              <Ionicons name={detailsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textSecondary} />
            </View>
          </Pressable>
          {detailsExpanded && (
            <View style={styles.detailsPanel}>
              <SectionLabel>Occasions</SectionLabel>
              <View style={[styles.tagGrid, isInvalidField('occasionTags') && styles.invalidField]}>
                {OCCASION_PICKER_OPTIONS.map(tag => {
                  const selected = draft.occasionTags.includes(tag);
                  return (
                    <SelectableTagChip
                      key={tag}
                      testID={`saved-item-occasion-${tag}`}
                      selected={selected}
                      onPress={() => toggleArrayValue('occasionTags', tag)}
                      style={styles.tagOption}
                      textStyle={styles.tagOptionText}
                    >
                      {OCCASION_LABELS[tag] ?? tokenLabel(tag)}
                    </SelectableTagChip>
                  );
                })}
              </View>
              <SectionLabel>Seasons</SectionLabel>
              <View style={[styles.tagGrid, isInvalidField('seasonTags') && styles.invalidField]}>
                {SEASON_PICKER_OPTIONS.map(tag => {
                  const selected = draft.seasonTags.includes(tag);
                  return (
                    <SelectableTagChip
                      key={tag}
                      testID={`saved-item-season-${tag}`}
                      selected={selected}
                      onPress={() => toggleArrayValue('seasonTags', tag)}
                      style={styles.tagOption}
                      textStyle={styles.tagOptionText}
                    >
                      {tokenLabel(tag)}
                    </SelectableTagChip>
                  );
                })}
              </View>
              <SectionLabel>Purchase price</SectionLabel>
              <View style={isInvalidField('purchasePrice') && styles.invalidField}>
                <View style={styles.priceInputRow}>
                  <Text style={styles.currency}>£</Text>
                  <TextInput
                    testID="saved-item-purchase-price"
                    accessibilityLabel="Purchase price"
                    value={priceInput}
                    onChangeText={value => {
                      setPriceState({ id: item.id, value });
                      setCorrectionError(null);
                      setCorrectionErrorKind(null);
                      setValidationField(null);
                    }}
                    keyboardType="decimal-pad"
                    placeholder="Not set"
                    placeholderTextColor={Colors.textLight}
                    style={styles.priceInput}
                  />
                </View>
              </View>
            </View>
          )}

          {!hasUnsavedChanges && <Text testID="saved-item-no-changes" style={styles.noChanges}>No changes yet</Text>}
          {item.purchasePrice ? (
            <View style={styles.costPerWear}>
              <Text style={styles.costPerWearLabel}>Times worn</Text>
              <Text style={styles.costPerWearValue}>{wearCount}</Text>
              <View style={styles.costDivider} />
              <Text style={styles.costPerWearLabel}>Cost per wear</Text>
              <Text style={styles.costPerWearValue}>£{cpw}</Text>
            </View>
          ) : null}
          <View style={{ height: 28 }} />
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + (Platform.OS === 'web' ? 34 : 0) }]}>
          {correctionError && <Text accessibilityRole="alert" style={styles.errorText}>{correctionError}</Text>}
          {categoryNeedsSubtype && (
            <Text style={styles.errorText}>Choose a subtype before saving this category.</Text>
          )}
          {!priceValid && (
            <Text style={styles.errorText}>Enter a valid purchase price.</Text>
          )}
          {notFoundError ? (
            <AppButton
              testID="saved-item-back-to-wardrobe"
              label="Back to wardrobe"
              onPress={() => router.replace('/(tabs)/wardrobe')}
              variant="primary"
              buttonStyle={styles.saveButton}
            />
          ) : (
            <AppButton
              testID="saved-item-save"
              label="Save changes"
              loadingLabel="Saving changes…"
              successLabel="Saved"
              busy={saving}
              disabled={saveDisabled}
              onPress={handleSave}
              onDone={() => router.back()}
              variant="primary"
              successHoldMs={0}
              buttonStyle={styles.saveButton}
            />
          )}
        </View>
      </View>
    </SwipeToDismiss>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  topBar: {
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topTitle: { fontFamily: 'Inter_600SemiBold', fontSize: rs(17), color: Colors.primary },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 },
  image: {
    width: '100%',
    borderRadius: 16,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  itemName: {
    marginTop: 16,
    fontFamily: 'Inter_700Bold',
    fontSize: rs(25),
    color: Colors.primary,
  },
  description: { marginTop: 5, fontFamily: 'Inter_400Regular', fontSize: rs(14), color: Colors.textSecondary, lineHeight: 20 },
  categoryMeta: { marginTop: 6, marginBottom: 14, fontFamily: 'Inter_400Regular', fontSize: rs(13), color: Colors.textSecondary },
  sourceHint: { marginTop: 2, marginBottom: 8, fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.textLight, lineHeight: 18 },
  sectionLabel: {
    marginTop: 18,
    marginBottom: 9,
    fontFamily: 'Inter_600SemiBold',
    fontSize: rs(12),
    letterSpacing: 0.8,
    color: Colors.textSecondary,
  },
  fieldGroup: { gap: 8 },
  invalidField: { borderWidth: 2, borderColor: Colors.secondary, borderRadius: 12 },
  moreDetails: {
    minHeight: 56,
    marginTop: 18,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: Colors.white,
  },
  moreDetailsCopy: { flex: 1 },
  moreDetailsTitle: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.textPrimary },
  moreDetailsSubtitle: { marginTop: 2, fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.textSecondary },
  moreDetailsRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionalText: { fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.textLight },
  detailsPanel: { paddingTop: 6 },
  tagGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tagOption: {
    minHeight: 40,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  tagOptionText: { fontFamily: 'Inter_500Medium', fontSize: rs(12), color: Colors.textSecondary },
  priceInputRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: Colors.white,
  },
  currency: { marginRight: 8, fontFamily: 'Inter_500Medium', fontSize: rs(15), color: Colors.textSecondary },
  priceInput: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: rs(15), color: Colors.primary },
  errorText: { marginTop: 8, fontFamily: 'Inter_400Regular', fontSize: rs(13), color: Colors.error },
  noChanges: { marginTop: 14, textAlign: 'center', fontFamily: 'Inter_400Regular', fontSize: rs(13), color: Colors.textLight },
  costPerWear: {
    marginTop: 18,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  costPerWearLabel: { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textSecondary },
  costPerWearValue: { fontFamily: 'Inter_600SemiBold', fontSize: rs(14), color: Colors.primary },
  costDivider: { width: 1, height: 28, backgroundColor: Colors.border },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.background,
  },
  saveButton: { width: '100%', minHeight: 56, borderRadius: 16 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  emptyText: { fontFamily: 'Inter_500Medium', fontSize: rs(16), color: Colors.textSecondary, textAlign: 'center' },
});
