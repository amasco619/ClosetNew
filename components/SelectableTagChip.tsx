import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Colors from '@/constants/colors';

export function SelectableTagChip({
  children,
  selected,
  onPress,
  testID,
  style,
  textStyle,
  selectedStyle,
  selectedTextStyle,
  disabled = false,
}: {
  children: ReactNode;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  selectedStyle?: StyleProp<ViewStyle>;
  selectedTextStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[style, selected && styles.selected, selected && styles.selectedLayout, selected && selectedStyle]}
    >
      {selected ? (
        <>
          <Ionicons name="checkmark" size={14} color={Colors.textOnDark} />
          <Text style={[styles.baseText, textStyle, styles.selectedLabel, selectedTextStyle]}>{children}</Text>
        </>
      ) : (
        <Text style={textStyle}>{children}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  selectedLayout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  baseText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  selected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  selectedLabel: { color: Colors.textOnDark },
});
