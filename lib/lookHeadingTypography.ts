import { isLoaded } from 'expo-font';
import { Platform } from 'react-native';
import { getUiTypeStyles, UI_TOKENS } from '@/constants/uiTokens';

export function lookHeadingFontFamily(fontSize: number): string {
  const fontsLoaded = isLoaded('CormorantGaramond_500Medium') && isLoaded('Inter_600SemiBold');
  if (!fontsLoaded) return getUiTypeStyles(false, Platform.OS).display.fontFamily;
  return fontSize >= 28 ? UI_TOKENS.type.display.fontFamily : UI_TOKENS.type.ui.semibold;
}
