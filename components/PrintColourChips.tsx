import { Pressable, StyleSheet, Text, View } from 'react-native';
import Colors from '@/constants/colors';
import { COLOR_FAMILY_OPTIONS } from '@/constants/colorFamilyOptions';
import { wardrobeValueLabel } from '@/constants/wardrobeLabels';

export function PrintColourChips({
  selected,
  notSure,
  disabled = false,
  testIDPrefix,
  onToggle,
  onNotSure,
}: {
  selected: readonly string[];
  notSure: boolean;
  disabled?: boolean;
  testIDPrefix: string;
  onToggle(colour: string): void;
  onNotSure(): void;
}) {
  return (
    <View style={styles.row}>
      {COLOR_FAMILY_OPTIONS.map(colour => {
        const active = selected.includes(colour);
        return (
          <Pressable
            key={colour}
            testID={`${testIDPrefix}-${colour}`}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            disabled={disabled || (!active && selected.length >= 3)}
            onPress={() => onToggle(colour)}
            style={[styles.chip, active && styles.active, !active && selected.length >= 3 && styles.disabled]}
          >
            <Text style={[styles.text, active && styles.activeText]}>
              {wardrobeValueLabel(colour)}
            </Text>
          </Pressable>
        );
      })}
      <Pressable
        testID={`${testIDPrefix}-not-sure`}
        accessibilityRole="button"
        accessibilityState={{ selected: notSure }}
        disabled={disabled}
        onPress={onNotSure}
        style={[styles.chip, notSure && styles.active]}
      >
        <Text style={[styles.text, notSure && styles.activeText]}>Not sure</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 },
  chip: {
    paddingHorizontal: 11, paddingVertical: 7, borderRadius: 18,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white,
  },
  active: { borderColor: Colors.primary, backgroundColor: Colors.primary },
  disabled: { opacity: 0.45 },
  text: { color: Colors.textSecondary, fontSize: 12, textTransform: 'capitalize' },
  activeText: { color: Colors.white },
});
