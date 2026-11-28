export const UI_TOKENS = {
  color: {
    ink: '#0E1116',
    inkRaised: '#151A22',
    navy: '#101A2B',
    ivory: '#F6F2EA',
    sand: '#EDE6D9',
    champagne: '#CDB48E',
    gold: '#B8935A',
    bronze: '#7A5C2E',
    bordeaux: '#6E2433',
    verdictWorks: '#2F5D46',
    errorOnDark: '#F2B8BF',
    text: '#14161B',
    body: '#2E3138',
    muted: '#5E5A52',
    border: '#B9B2A4',
  },
  type: {
    display: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 32,
      fontWeight: '500' as const,
    },
    ui: {
      regular: 'Inter_400Regular',
      medium: 'Inter_500Medium',
      semibold: 'Inter_600SemiBold',
    },
  },
  spacing: {
    x1: 4,
    x2: 8,
    x3: 12,
    x4: 16,
    x5: 20,
    x6: 24,
    x8: 32,
    x10: 40,
    x12: 48,
  },
  radius: {
    button: 16,
    card: 20,
    cardLarge: 24,
  },
  motion: {
    press: 120,
    labelShift: 350,
    success: 250,
    successHold: 650,
    stitchLoop: 1800,
  },
  easing: {
    linear: 'linear',
    easeOut: [0, 0, 0.2, 1] as const,
    easeInOut: [0.42, 0, 0.58, 1] as const,
  },
} as const;

/** Provides token typography with platform-native fallbacks before fonts load. */
export function getUiTypeStyles(fontsLoaded = true, platform = 'ios') {
  const sans = fontsLoaded ? UI_TOKENS.type.ui.regular : platform === 'ios' ? 'System' : 'sans-serif';
  return {
    display: {
      ...UI_TOKENS.type.display,
      fontFamily: fontsLoaded ? UI_TOKENS.type.display.fontFamily : platform === 'ios' ? 'Georgia' : 'serif',
    },
    body: { fontFamily: sans, fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
    label: {
      fontFamily: fontsLoaded ? UI_TOKENS.type.ui.semibold : sans,
      fontSize: 16, fontWeight: '600' as const,
    },
    caption: { fontFamily: sans, fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  };
}

export const UI_TYPE_STYLES = getUiTypeStyles();
