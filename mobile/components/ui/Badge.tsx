import { StyleSheet, View } from 'react-native';

import type { Role } from '@/types/api';
import { ROLE_LABELS } from '@/utils/models';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'champion' | 'challenger';

const TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  neutral: { bg: colors.sageSoft, fg: colors.textMuted },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.infoSoft, fg: colors.info },
  champion: { bg: colors.championSoft, fg: colors.champion },
  challenger: { bg: colors.challengerSoft, fg: colors.challenger },
};

export function Badge({ label, tone = 'neutral', dot = false }: { label: string; tone?: BadgeTone; dot?: boolean }) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {dot ? <View style={[styles.dot, { backgroundColor: t.fg }]} /> : null}
      <AppText variant="caption" style={{ color: t.fg }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

/** Étiquette de rôle : le challenger n'est jamais présenté comme le modèle déployé. */
export function RoleBadge({ role, long = true }: { role: Role; long?: boolean }) {
  return <Badge tone={role} label={long ? ROLE_LABELS[role].long : ROLE_LABELS[role].short} />;
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
