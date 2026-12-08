import { Text, type TextProps } from 'react-native';

import { colors, type, type TypeVariant } from '@/theme';

type Tone = 'default' | 'muted' | 'subtle' | 'primary' | 'accent' | 'danger' | 'warning' | 'onDark' | 'onDarkMuted';

const TONES: Record<Tone, string> = {
  default: colors.text,
  muted: colors.textMuted,
  subtle: colors.textSubtle,
  primary: colors.primary,
  accent: colors.accent,
  danger: colors.danger,
  warning: colors.warning,
  onDark: colors.textOnDark,
  onDarkMuted: colors.textOnDarkMuted,
};

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
}

/** Texte typé du design system. Respecte la taille de police choisie par l'utilisateur (plafonnée à ×1,6). */
export function AppText({ variant = 'body', tone = 'default', style, maxFontSizeMultiplier = 1.6, ...rest }: AppTextProps) {
  return <Text {...rest} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[type[variant], { color: TONES[tone] }, style]} />;
}
