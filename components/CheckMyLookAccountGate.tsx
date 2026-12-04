import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/components/AppButton';
import Colors from '@/constants/colors';
import { CHECK_LOOK_FREE_VERDICTS_PER_DAY } from '@/constants/checkLookConfig';
import { UI_TOKENS } from '@/constants/uiTokens';
import { lookHeadingFontFamily } from '@/lib/lookHeadingTypography';
import { CHECK_MY_LOOK_GATE_COPY } from '@/lib/checkMyLookGate';

interface CheckMyLookAccountGateProps {
  visible: boolean;
  onDismiss(): void;
  onCreateAccount(): void;
  onLogIn(): void;
}

export function CheckMyLookAccountGate({
  visible,
  onDismiss,
  onCreateAccount,
  onLogIn,
}: CheckMyLookAccountGateProps) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      testID="check-my-look-account-gate-modal"
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      presentationStyle="overFullScreen"
      animationType="slide"
      onRequestClose={onDismiss}
    >
      <View style={styles.stage}>
        <Pressable
          testID="check-my-look-account-gate-backdrop"
          accessibilityRole="button"
          accessibilityLabel="Close account sign-in message"
          style={styles.scrim}
          onPress={onDismiss}
        />
        <View
          testID="check-my-look-account-gate-sheet"
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}
        >
          <View style={styles.handle} />
          <Text
            accessibilityRole="header"
            style={[styles.title, { fontFamily: lookHeadingFontFamily(28) }]}
          >
            {CHECK_MY_LOOK_GATE_COPY.title}
          </Text>
          <Text style={styles.body}>{CHECK_MY_LOOK_GATE_COPY.body}</Text>
          <Text style={styles.allowance}>
            Free includes {CHECK_LOOK_FREE_VERDICTS_PER_DAY} look checks a day.
          </Text>
          <AppButton
            testID="check-my-look-create-account"
            label="Create account"
            onPress={onCreateAccount}
            variant="primary"
            size="regular"
            buttonStyle={styles.primaryButton}
          />
          <Pressable
            testID="check-my-look-log-in"
            accessibilityRole="button"
            onPress={onLogIn}
            style={styles.textButton}
          >
            <Text style={styles.logInText}>Log in</Text>
          </Pressable>
          <Pressable
            testID="check-my-look-not-now"
            accessibilityRole="button"
            onPress={onDismiss}
            style={styles.notNowButton}
          >
            <Text style={styles.notNowText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: Colors.overlay },
  sheet: {
    height: '45%',
    minHeight: 340,
    paddingHorizontal: 24,
    paddingTop: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: UI_TOKENS.color.ivory,
    shadowColor: UI_TOKENS.color.ink,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 14,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: UI_TOKENS.color.border,
    marginBottom: 18,
  },
  title: { color: UI_TOKENS.color.ink, fontSize: 28, lineHeight: 34 },
  body: {
    marginTop: 8,
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  allowance: {
    marginTop: 10,
    marginBottom: 16,
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  primaryButton: { minHeight: 52, borderRadius: 16 },
  textButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  logInText: {
    color: UI_TOKENS.color.bronze,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 14,
  },
  notNowButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  notNowText: {
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
  },
});
