import { useMemo, useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import { rs } from '@/lib/responsive';
import { wardrobeValueLabel } from '@/constants/wardrobeLabels';
import { COLOR_FAMILY_OPTIONS } from '@/constants/colorFamilyOptions';
import {
  FABRIC_OPTIONS,
  FABRIC_GROUPS,
  fabricOptionLabel,
} from '@/constants/fabricOptions';
import { MAX_PRINT_COLOURS, colourSwatch } from '@/shared/garmentVocabulary';

const titleCase = (value: string) => {
  const label = wardrobeValueLabel(value);
  return label.charAt(0).toUpperCase() + label.slice(1);
};

function FieldRow({
  label,
  value,
  required = false,
  optional = false,
  notSure = false,
  disabled = false,
  expanded = false,
  testID,
  onPress,
}: {
  label: string;
  value?: string;
  required?: boolean;
  optional?: boolean;
  notSure?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  const currentValue = notSure ? 'Not sure' : value ? titleCase(value) : 'Choose';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${currentValue}`}
      accessibilityState={{ expanded, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.fieldRow,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={styles.fieldLabel}>
        {label}{required && <Text style={styles.required}> *</Text>}
        {optional && <Text style={styles.optional}> (optional)</Text>}
      </Text>
      <Text
        numberOfLines={1}
        style={[
          styles.fieldValue,
          !notSure && !value && styles.unsetValue,
        ]}
      >
        {currentValue}
      </Text>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textSecondary} />
    </Pressable>
  );
}

function SheetFrame({
  visible,
  title,
  testID,
  children,
  footer,
  onClose,
}: {
  visible: boolean;
  title: string;
  testID: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      testID={`${testID}-modal`}
      visible={visible}
      transparent
      statusBarTranslucent
      presentationStyle="overFullScreen"
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.stage}>
        <Pressable
          testID={`${testID}-backdrop`}
          accessibilityRole="button"
          accessibilityLabel="Close panel"
          style={styles.scrim}
          onPress={onClose}
        />
        <View
          testID={`${testID}-sheet`}
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}
        >
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
            <Pressable
              testID={`${testID}-close`}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
          {children}
          {footer}
        </View>
      </View>
    </Modal>
  );
}

function ColourPanel({
  visible,
  label,
  multiple,
  value,
  values,
  notSure,
  disabled,
  testID,
  onSelect,
  onToggle,
  onNotSure,
  onClose,
}: {
  visible: boolean;
  label: string;
  multiple: boolean;
  value?: string;
  values: readonly string[];
  notSure: boolean;
  disabled: boolean;
  testID: string;
  onSelect?: (colour: string) => void;
  onToggle: (colour: string) => void;
  onNotSure: () => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame
      visible={visible}
      title={label}
      testID={testID}
      onClose={onClose}
      footer={multiple ? (
        <Pressable
          testID={`${testID}-done`}
          accessibilityRole="button"
          onPress={onClose}
          style={styles.doneButton}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      ) : undefined}
    >
      <ScrollView
        testID={`${testID}-content`}
        style={styles.panelScroll}
        contentContainerStyle={styles.panelContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {multiple && (
          <Pressable
            testID={`${testID}-not-sure`}
            accessibilityRole="button"
            accessibilityState={{ selected: notSure }}
            disabled={disabled}
            onPress={onNotSure}
            style={[styles.notSureOption, notSure && styles.optionSelected, disabled && styles.disabled]}
          >
            <Text style={[styles.notSureText, notSure && styles.optionSelectedText]}>Not sure</Text>
            {notSure && <Ionicons name="checkmark" size={18} color={Colors.white} />}
          </Pressable>
        )}
        <View style={styles.colourGrid}>
          {COLOR_FAMILY_OPTIONS.map(colour => {
            const selected = multiple ? values.includes(colour) : value === colour;
            const atLimit = multiple && values.length >= MAX_PRINT_COLOURS && !selected;
            return (
              <Pressable
                key={colour}
                testID={`${testID}-option-${colour}`}
                accessibilityRole="button"
                accessibilityLabel={`${label === 'Colour' ? 'Colour' : label}, ${titleCase(colour)}`}
                accessibilityState={{ selected, disabled: atLimit || disabled }}
                disabled={atLimit || disabled}
                onPress={() => multiple ? onToggle(colour) : onSelect?.(colour)}
                style={[styles.colourOption, (atLimit || disabled) && styles.disabled]}
              >
                <View style={[styles.swatchRing, selected && styles.swatchRingSelected]}>
                  <View style={[styles.swatch, { backgroundColor: colourSwatch(colour) }]} />
                  {selected && (
                    <View style={styles.swatchCheck}>
                      <Ionicons name="checkmark" size={12} color={Colors.white} />
                    </View>
                  )}
                </View>
                <Text numberOfLines={2} style={styles.colourName}>{titleCase(colour)}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SheetFrame>
  );
}

export function ColourPickerField({
  label,
  value,
  values = [],
  notSure = false,
  multiple = false,
  required = false,
  optional = false,
  disabled = false,
  testID = 'colour-field',
  onSelect,
  onToggle,
  onNotSure,
}: {
  label: string;
  value?: string;
  values?: readonly string[];
  notSure?: boolean;
  multiple?: boolean;
  required?: boolean;
  optional?: boolean;
  disabled?: boolean;
  testID?: string;
  onSelect?: (colour: string) => void;
  onToggle?: (colour: string) => void;
  onNotSure?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const displayValue = multiple
    ? values.map(titleCase).join(', ')
    : value;
  return (
    <>
      <FieldRow
        testID={testID}
        label={label}
        value={displayValue}
        required={required}
        optional={optional}
        notSure={notSure}
        disabled={disabled}
        expanded={visible}
        onPress={() => setVisible(true)}
      />
      <ColourPanel
        visible={visible}
        label={label}
        multiple={multiple}
        value={value}
        values={values}
        notSure={notSure}
        disabled={disabled}
        testID={`${testID}-panel`}
        onSelect={colour => {
          onSelect?.(colour);
          setVisible(false);
        }}
        onToggle={colour => {
          if (multiple && onToggle && (values.includes(colour) || values.length < MAX_PRINT_COLOURS)) {
            onToggle(colour);
          }
        }}
        onNotSure={() => onNotSure?.()}
        onClose={() => setVisible(false)}
      />
    </>
  );
}

export function OptionPickerField({
  label,
  value,
  notSure = false,
  options,
  optional = false,
  disabled = false,
  testID,
  onSelect,
  onNotSure,
  confirmation,
}: {
  label: string;
  value?: string;
  notSure?: boolean;
  options: readonly { value: string; label: string }[];
  optional?: boolean;
  disabled?: boolean;
  testID: string;
  onSelect: (value: string) => void | boolean;
  onNotSure?: () => void;
  confirmation?: {
    title: string;
    message: string;
    detail: string;
    confirmLabel: string;
    keepLabel: string;
    onConfirm: () => void;
    onKeep: () => void;
  } | null;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <FieldRow
        testID={testID}
        label={label}
        value={value ? options.find(option => option.value === value)?.label ?? titleCase(value) : undefined}
        notSure={notSure}
        optional={optional}
        disabled={disabled}
        expanded={visible}
        onPress={() => setVisible(true)}
      />
      <SheetFrame
        visible={visible}
        title={label}
        testID={`${testID}-panel`}
        onClose={() => setVisible(false)}
      >
        <ScrollView
          testID={`${testID}-panel-options`}
          style={styles.optionScroll}
          contentContainerStyle={styles.panelContent}
          showsVerticalScrollIndicator={false}
        >
          {confirmation && (
            <View testID={`${testID}-confirmation`} style={styles.confirmationCard}>
              <Text style={styles.confirmationTitle}>{confirmation.title}</Text>
              <Text style={styles.confirmationMessage}>{confirmation.message}</Text>
              <Text style={styles.confirmationDetail}>{confirmation.detail}</Text>
              <Pressable
                testID={`${testID}-confirm-change`}
                accessibilityRole="button"
                onPress={() => {
                  confirmation.onConfirm();
                  setVisible(false);
                }}
                style={styles.confirmationPrimary}
              >
                <Text style={styles.confirmationPrimaryText}>{confirmation.confirmLabel}</Text>
              </Pressable>
              <Pressable
                testID={`${testID}-keep-current`}
                accessibilityRole="button"
                onPress={confirmation.onKeep}
                style={styles.confirmationTextButton}
              >
                <Text style={styles.confirmationText}>{confirmation.keepLabel}</Text>
              </Pressable>
            </View>
          )}
          {!confirmation && optional && onNotSure && (
            <Pressable
              testID={`${testID}-panel-not-sure`}
              accessibilityRole="button"
              accessibilityState={{ selected: notSure }}
              disabled={disabled}
              onPress={() => {
                onNotSure();
                setVisible(false);
              }}
              style={[styles.optionRow, notSure && styles.optionRowSelected, disabled && styles.disabled]}
            >
              <Text style={[styles.optionLabel, notSure && styles.optionLabelSelected]}>Not sure</Text>
              {notSure && <Ionicons name="checkmark" size={18} color={Colors.white} />}
            </Pressable>
          )}
          {!confirmation && options.map(option => {
            const selected = value === option.value;
            return (
              <Pressable
                key={option.value}
                testID={`${testID}-panel-option-${option.value}`}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${option.label}`}
                accessibilityState={{ selected }}
                disabled={disabled}
                onPress={() => {
                  if (onSelect(option.value) !== false) setVisible(false);
                }}
                style={[styles.optionRow, selected && styles.optionRowSelected, disabled && styles.disabled]}
              >
                <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>{option.label}</Text>
                {selected && <Ionicons name="checkmark" size={18} color={Colors.white} />}
              </Pressable>
            );
          })}
        </ScrollView>
      </SheetFrame>
    </>
  );
}

export function FabricPickerField({
  value,
  notSure = false,
  required = false,
  optional = false,
  disabled = false,
  testID = 'fabric-field',
  onSelect,
  onNotSure,
}: {
  value?: string;
  notSure?: boolean;
  required?: boolean;
  optional?: boolean;
  disabled?: boolean;
  testID?: string;
  onSelect: (fabric: string) => void;
  onNotSure: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');

  const available = useMemo(
    () => new Set<string>(FABRIC_OPTIONS),
    [],
  );
  const closePanel = () => {
    setVisible(false);
    setQuery('');
  };
  const matching = (fabric: string) => {
    const label = fabricOptionLabel(fabric);
    const search = query.trim().toLowerCase();
    return available.has(fabric) && (!search ||
      fabric.toLowerCase().includes(search) ||
      label.toLowerCase().includes(search));
  };
  const visibleGroups = FABRIC_GROUPS
    .map(group => ({ ...group, values: group.values.filter(matching) }))
    .filter(group => group.values.length > 0);
  const searchResults = visibleGroups.flatMap(group => group.values);

  const selectFabric = (fabric: string) => {
    onSelect(fabric);
    closePanel();
  };
  const notSureOption = (
    <Pressable
      testID={`${testID}-panel-not-sure`}
      accessibilityRole="button"
      accessibilityState={{ selected: notSure }}
      disabled={disabled}
      onPress={() => {
        onNotSure();
        closePanel();
      }}
      style={[styles.notSureOption, notSure && styles.optionSelected, disabled && styles.disabled]}
    >
      <Text style={[styles.notSureText, notSure && styles.optionSelectedText]}>Not sure</Text>
      {notSure && <Ionicons name="checkmark" size={18} color={Colors.white} />}
    </Pressable>
  );

  return (
    <>
      <FieldRow
        testID={testID}
        label="Fabric"
        value={value ? fabricOptionLabel(value) : undefined}
        required={required}
        optional={optional}
        notSure={notSure}
        disabled={disabled}
        expanded={visible}
        onPress={() => setVisible(true)}
      />
      <SheetFrame
        visible={visible}
        title="Fabric"
        testID={`${testID}-panel`}
        onClose={closePanel}
        footer={notSureOption}
      >
        <TextInput
          testID={`${testID}-search`}
          accessibilityLabel="Search fabrics"
          placeholder="Search fabrics"
          placeholderTextColor={Colors.textLight}
          editable={!disabled}
          value={query}
          onChangeText={setQuery}
          style={styles.search}
          returnKeyType="search"
        />
        <ScrollView
          testID={`${testID}-results`}
          style={styles.fabricResults}
          contentContainerStyle={styles.fabricResultsContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {query.trim() ? (
            searchResults.length ? (
              <View style={styles.fabricGrid}>
                {searchResults.map(fabric => (
                  <FabricOption
                    key={fabric}
                    fabric={fabric}
                    selected={value === fabric}
                    disabled={disabled}
                    testID={`${testID}-panel-option-${fabric}`}
                    onPress={() => selectFabric(fabric)}
                  />
                ))}
              </View>
            ) : (
              <Text testID={`${testID}-empty`} style={styles.emptyResults}>No fabric matches</Text>
            )
          ) : (
            visibleGroups.map(group => (
              <View key={group.title} style={styles.fabricGroup}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.fabricGrid}>
                  {group.values.map(fabric => (
                    <FabricOption
                      key={fabric}
                      fabric={fabric}
                      selected={value === fabric}
                      disabled={disabled}
                      testID={`${testID}-panel-option-${fabric}`}
                      onPress={() => selectFabric(fabric)}
                    />
                  ))}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </SheetFrame>
    </>
  );
}

function FabricOption({
  fabric,
  selected,
  disabled = false,
  testID,
  onPress,
}: {
  fabric: string;
  selected: boolean;
  disabled?: boolean;
  testID: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Fabric, ${fabricOptionLabel(fabric)}`}
      accessibilityState={{ selected }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.fabricOption, selected && styles.fabricOptionSelected, disabled && styles.disabled]}
    >
      <Text style={[styles.fabricName, selected && styles.fabricNameSelected]}>
        {fabricOptionLabel(fabric)}
      </Text>
      {selected && <Ionicons name="checkmark" size={16} color={Colors.primary} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(16, 24, 38, 0.42)' },
  sheet: {
    maxHeight: '88%',
    minHeight: '48%',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: Colors.white,
    shadowColor: Colors.primary,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 14,
  },
  handle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, backgroundColor: Colors.border, marginBottom: 14 },
  sheetHeader: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontFamily: 'Inter_600SemiBold', fontSize: rs(18), color: Colors.primary },
  closeButton: { minWidth: 48, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  closeText: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.primary },
  fieldRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  fieldLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.textPrimary },
  required: { color: '#7A5C2E' },
  optional: { fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.textLight },
  fieldValue: { maxWidth: '50%', fontFamily: 'Inter_400Regular', fontSize: rs(14), color: Colors.textPrimary, textAlign: 'right' },
  unsetValue: { color: '#7A5C2E' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.55 },
  panelContent: { paddingTop: 12, paddingBottom: 12 },
  panelScroll: { flexShrink: 1 },
  notSureOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    marginBottom: 12,
  },
  notSureText: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.textPrimary },
  optionSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  optionSelectedText: { color: Colors.white },
  colourGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  colourOption: { width: '24%', minHeight: 82, alignItems: 'center', justifyContent: 'flex-start', paddingVertical: 4 },
  swatchRing: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  swatchRingSelected: { borderColor: Colors.primary },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: Colors.border },
  swatchCheck: {
    position: 'absolute',
    right: -2,
    bottom: -1,
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: Colors.primary,
  },
  colourName: { marginTop: 4, fontFamily: 'Inter_400Regular', fontSize: rs(11), lineHeight: rs(14), color: Colors.textPrimary, textAlign: 'center' },
  doneButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: Colors.primary, marginTop: 8 },
  doneText: { fontFamily: 'Inter_600SemiBold', fontSize: rs(14), color: Colors.white },
  search: {
    height: 48,
    marginTop: 10,
    marginBottom: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    fontFamily: 'Inter_400Regular',
    fontSize: rs(14),
    color: Colors.textPrimary,
  },
  optionScroll: { flexShrink: 1, maxHeight: 420 },
  optionRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    marginBottom: 8,
  },
  optionRowSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  optionLabel: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.textPrimary },
  optionLabelSelected: { color: Colors.white },
  confirmationCard: {
    marginBottom: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    gap: 8,
  },
  confirmationTitle: { fontFamily: 'Inter_600SemiBold', fontSize: rs(16), color: Colors.primary },
  confirmationMessage: { fontFamily: 'Inter_400Regular', fontSize: rs(13), lineHeight: 19, color: Colors.textSecondary },
  confirmationDetail: { fontFamily: 'Inter_500Medium', fontSize: rs(13), lineHeight: 19, color: Colors.textPrimary },
  confirmationPrimary: {
    minHeight: 44,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: Colors.primary,
  },
  confirmationPrimaryText: { fontFamily: 'Inter_600SemiBold', fontSize: rs(14), color: Colors.white },
  confirmationTextButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  confirmationText: { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.secondary },
  fabricResults: { flexShrink: 1 },
  fabricResultsContent: { paddingBottom: 8 },
  fabricGroup: { marginTop: 12 },
  groupTitle: { marginBottom: 8, fontFamily: 'Inter_600SemiBold', fontSize: rs(14), color: Colors.textPrimary },
  fabricGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  fabricOption: {
    width: '48.5%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.white,
  },
  fabricOptionSelected: { borderBottomColor: Colors.primary, backgroundColor: Colors.primary + '08' },
  fabricName: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: rs(13), color: Colors.textPrimary },
  fabricNameSelected: { fontFamily: 'Inter_600SemiBold', color: Colors.primary },
  emptyResults: { paddingVertical: 30, fontFamily: 'Inter_400Regular', fontSize: rs(14), color: Colors.textSecondary, textAlign: 'center' },
});
