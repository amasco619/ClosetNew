import type { TextStyle } from "react-native";

export const UI_COLORS = {
  ink: "#0E1116",
  navy: "#101A2B",
  ivory: "#F6F2EA",
  sand: "#EDE6D9",
  champagne: "#CDB48E",
  gold: "#B8935A",
  bronze: "#7A5C2E",
  bordeaux: "#6E2433",
  text: "#14161B",
  body: "#2E3138",
  muted: "#5E5A52",
  border: "#B9B2A4",
} as const;

export const UI_SPACING = {
  x1: 4,
  x2: 8,
  x3: 12,
  x4: 16,
  x6: 24,
  x8: 32,
  x10: 40,
  x12: 48,
} as const;

export const UI_RADIUS = {
  button: 16,
  card: [20, 24] as const,
} as const;

export const UI_MOTION = {
  durations: {
    quick: 120,
    standard: 350,
    reveal: 650,
    threadLoop: 1800,
  },
  easing: {
    easeOut: [0.16, 1, 0.3, 1] as const,
    easeInOut: [0.65, 0, 0.35, 1] as const,
  },
} as const;

export const UI_TYPOGRAPHY: {
  display: TextStyle;
  uiRegular: TextStyle;
  uiMedium: TextStyle;
  uiSemibold: TextStyle;
} = {
  display: {
    fontFamily: "CormorantGaramond_500Medium",
    fontSize: 32,
    fontWeight: "500",
  },
  uiRegular: {
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    fontWeight: "400",
  },
  uiMedium: {
    fontFamily: "Inter_500Medium",
    fontSize: 16,
    fontWeight: "500",
  },
  uiSemibold: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    fontWeight: "600",
  },
};
