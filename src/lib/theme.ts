import { Easing } from 'react-native-reanimated';
import { DynamicColorIOS, PlatformColor, useColorScheme, type ColorValue } from 'react-native';

import tokens from './palette.json';

/**
 * Accounted's design tokens (app/globals.css and .claude/rules/design.md in
 * the server repo), so the app reads as the same product: editorial
 * monochrome, paper-white surfaces, hairline borders, serif headlines.
 * Status colors are data-only: numbers, exception chips and the one ochre
 * attention sentence, never chrome.
 */
const palette = tokens as Record<keyof typeof tokens, string[]>;
type Token = keyof typeof palette;

/** The Android color resource plugins/with-theme-colors.js generates for a token. */
const resource = (token: string) => `@color/accounted_${token.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;

/** Theme-aware colors for styles; iOS and Android resolve light/dark natively. */
export const colors = Object.fromEntries(
  Object.entries(palette).map(([k, [light, dark]]) => [
    k,
    process.env.EXPO_OS === 'ios' ? DynamicColorIOS({ light, dark }) : process.env.EXPO_OS === 'android' ? PlatformColor(resource(k)) : light,
  ]),
) as Record<Token, ColorValue>;

/** Plain hex for places that cannot take a dynamic color (SVG icons). */
export function useHex(): Record<Token, string> {
  const dark = useColorScheme() === 'dark';
  return Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, v[dark ? 1 : 0]])) as Record<Token, string>;
}

export const fonts = {
  display: 'HedvigLettersSerif_400Regular', // single weight: never bold it
  body: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
};

// Radius ladder: pill for controls, 12 for panels/sheets, 8 for surfaces and fields, 4 for leaves.
export const radius = { pill: 999, panel: 12, surface: 8, leaf: 4 } as const;

// Spacing scale 4/8/12/16/24/32/40/48 only.
export const space = (n: 1 | 2 | 3 | 4 | 6 | 8 | 10 | 12) => n * 4;

// Text scale: 13 labels (sentence case), 12.5 meta/attn, 13 body, 15 lead, plus display sizes.
export const type = {
  label: { fontFamily: fonts.medium, fontSize: 13, color: colors.mutedForeground },
  meta: { fontFamily: fonts.body, fontSize: 12.5, color: colors.mutedForeground },
  body: { fontFamily: fonts.body, fontSize: 15, color: colors.foreground },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, color: colors.foreground },
  lead: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.mutedForeground },
  title: { fontFamily: fonts.medium, fontSize: 15, color: colors.foreground },
  display: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, color: colors.foreground, letterSpacing: -0.4 },
  number: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: colors.foreground, fontVariant: ['tabular-nums' as const] },
};

// Motion (web: --ease-emphasized for entry, 150ms state / 300ms layout, no bounce).
export const motion = {
  emphasized: Easing.bezier(0.23, 1, 0.32, 1),
  out: Easing.bezier(0.25, 0.46, 0.45, 0.94),
  fast: 150,
  base: 300,
  stagger: 50,
};
