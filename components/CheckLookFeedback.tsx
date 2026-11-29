import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { UI_TOKENS } from '@/constants/uiTokens';
import { FEEDBACK_REASON_CHIPS, sendLookFeedback, type FeedbackReason } from '@/lib/checkLookClient';

export default function CheckLookFeedback({
  requestId,
  previewOnly = false,
}: {
  requestId: string;
  previewOnly?: boolean;
}) {
  const [thumb, setThumb] = useState<'up' | 'down' | null>(null);
  const [reason, setReason] = useState<FeedbackReason | null>(null);
  const [showReasons, setShowReasons] = useState(false);
  // Serialise taps so a slow first request cannot overwrite the latest choice.
  const queue = useRef(Promise.resolve());
  function send(value: 'up' | 'down', chip: FeedbackReason | null) {
    if (previewOnly) return;
    queue.current = queue.current.catch(() => {}).then(() => sendLookFeedback(requestId, value, chip));
  }
  function choose(value: 'up' | 'down') {
    setThumb(value); setReason(null); setShowReasons(value === 'down');
    send(value, null);
  }
  return (
    <View testID="check-look-feedback" style={styles.container}>
      {previewOnly && <Text style={styles.note}>Preview only — feedback isn’t sent.</Text>}
      <View style={styles.row}>
        {(['up', 'down'] as const).map(value => (
            <Pressable key={value} testID={`check-look-thumb-${value}`} accessibilityRole="button"
            accessibilityLabel={value === 'up' ? 'Helpful verdict' : 'Unhelpful verdict'}
            accessibilityState={{ selected: thumb === value }} onPress={() => choose(value)}
            style={[styles.thumb, thumb === value && styles.selected]}>
            <Feather name={value === 'up' ? 'thumbs-up' : 'thumbs-down'} size={18} color={UI_TOKENS.color.ink} />
          </Pressable>
        ))}
      </View>
      {showReasons && (
        <View>
          <Text style={styles.note}>This helps us improve Check my look.</Text>
          <View style={styles.row}>
            {FEEDBACK_REASON_CHIPS.map(([value, label]) => (
              <Pressable key={value} testID={`check-look-reason-${value}`} accessibilityRole="button"
                accessibilityState={{ selected: reason === value }}
                onPress={() => { setReason(value); send('down', value); }}
                style={[styles.chip, reason === value && styles.selected]}>
                <Text style={styles.label}>{label}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" testID="check-look-feedback-skip"
              onPress={() => setShowReasons(false)} style={styles.chip}>
              <Text style={styles.label}>Skip</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { marginTop: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: 24, borderWidth: 1, borderColor: UI_TOKENS.color.border },
  selected: { borderColor: UI_TOKENS.color.navy, backgroundColor: UI_TOKENS.color.sand },
  note: { color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13, marginVertical: 10 },
  chip: { borderColor: UI_TOKENS.color.border, borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 10, minHeight: 48, justifyContent: 'center' },
  label: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
});
