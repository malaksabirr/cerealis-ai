import type { TextStyle } from 'react-native';

/**
 * Typographies du web : Manrope (titres) et Inter (texte), chargées en graisses statiques
 * (@expo-google-fonts) car les polices variables sont mal gérées par Android.
 * Avec une police personnalisée, la graisse passe par la famille, pas par `fontWeight`.
 */
export const fonts = {
  displayBold: 'Manrope_700Bold',
  displayExtraBold: 'Manrope_800ExtraBold',
  displaySemi: 'Manrope_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
} as const;

export const type = {
  hero: { fontFamily: fonts.displayExtraBold, fontSize: 34, lineHeight: 40, letterSpacing: -0.6 },
  display: { fontFamily: fonts.displayBold, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  title: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  heading: { fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16 },
  overline: { fontFamily: fonts.bodySemi, fontSize: 11.5, lineHeight: 14, letterSpacing: 0.9, textTransform: 'uppercase' },
  kpi: { fontFamily: fonts.displayBold, fontSize: 30, lineHeight: 34, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  number: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;
