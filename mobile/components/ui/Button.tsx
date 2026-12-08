import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { colors, fonts, HIT, radius, spacing } from '@/theme';
import { AppText } from './AppText';

type Variant = 'primary' | 'secondary' | 'ghost' | 'onDark';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: ComponentProps<typeof Feather>['name'];
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  fullWidth?: boolean;
}

const V: Record<Variant, { bg: string; bgPressed: string; fg: string; border?: string }> = {
  primary: { bg: colors.primary, bgPressed: colors.primaryPressed, fg: colors.onPrimary },
  secondary: { bg: colors.card, bgPressed: colors.bgSunken, fg: colors.primary, border: colors.borderStrong },
  ghost: { bg: 'transparent', bgPressed: colors.sageSoft, fg: colors.primary },
  onDark: { bg: '#E9BC4D', bgPressed: '#D9A93A', fg: '#0B1A16' },
};

export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, accessibilityHint, fullWidth }: ButtonProps) {
  const v = V[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: pressed ? v.bgPressed : v.bg, borderColor: v.border ?? 'transparent', opacity: inactive ? 0.55 : 1 },
        fullWidth && styles.full,
      ]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : icon ? <Feather name={icon} size={18} color={v.fg} /> : null}
      <AppText variant="bodyStrong" style={{ color: v.fg, fontFamily: fonts.bodySemi }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: HIT + 4,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.control,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
  },
  full: { alignSelf: 'stretch' },
});
