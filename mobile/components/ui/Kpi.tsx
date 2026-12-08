import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';

export function Kpi({ label, value, unit, detail }: { label: string; value: string; unit?: string; detail?: string }) {
  return (
    <Card style={styles.card} accessible accessibilityLabel={`${label} : ${value} ${unit ?? ''}. ${detail ?? ''}`}>
      <AppText variant="overline" tone="subtle">{label}</AppText>
      <View style={styles.row}>
        <AppText variant="kpi" numberOfLines={1} adjustsFontSizeToFit style={styles.value}>{value}</AppText>
        {unit && value !== '—' ? <AppText variant="caption" tone="muted">{unit}</AppText> : null}
      </View>
      {detail ? <AppText variant="caption" tone="muted">{detail}</AppText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, flexBasis: '46%', gap: spacing.xs, padding: spacing.md },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  value: { flexShrink: 1 },
});
