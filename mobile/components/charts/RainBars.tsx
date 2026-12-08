import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { colors, palette, spacing } from '@/theme';
import { fmt } from '@/utils/format';

export interface RainMonth { label: string; value: number | null; normal: number | null; complete: boolean }

/** Pluie mensuelle (barre) face à la normale (repère). */
export function RainBars({ months }: { months: RainMonth[] }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.value ?? 0, m.normal ?? 0]));
  return (
    <View style={styles.list}>
      {months.map((m) => (
        <View key={m.label} style={styles.row} accessible
          accessibilityLabel={`${m.label} : ${fmt(m.value, 0)} millimètres, normale ${fmt(m.normal, 0)}${m.complete ? '' : ', mois incomplet'}`}>
          <AppText variant="caption" tone="muted" style={styles.label}>{m.label}{m.complete ? '' : ' *'}</AppText>
          <View style={styles.track}>
            {m.value !== null ? <View style={[styles.bar, { width: `${(m.value / max) * 100}%` }]} /> : null}
            {m.normal !== null ? <View style={[styles.normal, { left: `${(m.normal / max) * 99}%` }]} /> : null}
          </View>
          <AppText variant="caption" style={styles.value}>{fmt(m.value, 0)} / {fmt(m.normal, 0)}</AppText>
        </View>
      ))}
      <AppText variant="caption" tone="subtle">Barre : campagne · repère : normale (mm){months.some((m) => !m.complete) ? ' · * mois incomplet' : ''}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs + 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { width: 62 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.skeleton },
  bar: { height: 10, borderRadius: 5, backgroundColor: palette.sky700 },
  normal: { position: 'absolute', top: -2, width: 3, height: 14, borderRadius: 2, backgroundColor: palette.wheat600 },
  value: { width: 66, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
