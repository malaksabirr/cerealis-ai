import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/theme';
import { AppText } from './AppText';

/** Ligne « libellé : valeur ». Une valeur absente s'affiche « — », jamais inventée. */
export function InfoRow({ label, value, last = false }: { label: string; value: ReactNode; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.sep]} accessible accessibilityLabel={typeof value === 'string' ? `${label} : ${value}` : undefined}>
      <AppText variant="small" tone="muted" style={styles.label}>
        {label}
      </AppText>
      {typeof value === 'string' || typeof value === 'number' ? (
        <AppText variant="smallStrong" style={styles.value} selectable>
          {value === '' ? '—' : value}
        </AppText>
      ) : (
        <View style={styles.valueNode}>{value ?? <AppText variant="smallStrong">—</AppText>}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  label: { flex: 1 },
  value: { flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  valueNode: { flexShrink: 1, alignItems: 'flex-end' },
});
