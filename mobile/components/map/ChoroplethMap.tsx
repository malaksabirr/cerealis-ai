import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AppText } from '@/components/ui/AppText';
import { colors, spacing } from '@/theme';
import type { Legend, MapRow, UnitCollection } from '@/types/api';
import { projectUnits } from '@/utils/geo';
import { colorFor, legendLabels, NO_VALUE_COLOR } from '@/utils/scale';

/** Carte des UPH. La liste voisine reste l'alternative accessible. */
export function ChoroplethMap({ geo, rows, legend, selected, onSelect }: {
  geo: UnitCollection; rows: MapRow[]; legend: Legend; selected: string | null; onSelect: (unitId: string) => void;
}) {
  const [width, setWidth] = useState(0);
  const { height, paths } = useMemo(() => projectUnits(geo, width), [geo, width]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.unit_id, r])), [rows]);
  // l'unité sélectionnée est dessinée en dernier pour que son contour reste visible
  const ordered = [...paths].sort((a, b) => Number(a.unitId === selected) - Number(b.unitId === selected));

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {height > 0 ? (
        <Svg width={width} height={height} accessibilityLabel="Carte des unités territoriales harmonisées">
          {ordered.map((p) => (
            <Path key={p.unitId} d={p.d} fill={colorFor(byId.get(p.unitId)?.value_qx_ha, legend)} fillRule="evenodd"
              stroke={p.unitId === selected ? colors.text : colors.card} strokeWidth={p.unitId === selected ? 2 : 0.7}
              onPress={() => onSelect(p.unitId)} />
          ))}
        </Svg>
      ) : null}
      <View style={styles.legend}>
        {legendLabels(legend).map((l, i) => (
          <View key={l} style={styles.key}>
            <View style={[styles.swatch, { backgroundColor: legend.colors[i] }]} />
            <AppText variant="caption" tone="muted">{l}</AppText>
          </View>
        ))}
        <View style={styles.key}>
          <View style={[styles.swatch, { backgroundColor: NO_VALUE_COLOR }]} />
          <AppText variant="caption" tone="muted">Sans valeur</AppText>
        </View>
      </View>
      <AppText variant="caption" tone="subtle">{legend.unit} · limites : geoBoundaries (ODbL, © contributeurs OpenStreetMap)</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 12, height: 12, borderRadius: 3 },
});
