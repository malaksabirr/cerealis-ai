import { useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { AppText } from '@/components/ui/AppText';
import { colors, spacing } from '@/theme';
import { fmt } from '@/utils/format';
import { niceMax } from '@/utils/scale';

export interface Series { name: string; color: string; values: (number | null | undefined)[]; dashed?: boolean }

const LEFT = 30;
const BOTTOM = 18;
const TOP = 8;

export interface Range { lower: number; upper: number }

/**
 * Courbes SVG. Une valeur absente interrompt la courbe : aucune interpolation.
 * Toucher le graphique affiche les valeurs de la campagne la plus proche.
 */
export function LineChart({ labels, series, ranges, height = 180, unit = 'qx/ha' }: {
  labels: string[]; series: Series[]; ranges?: (Range | null)[]; height?: number; unit?: string;
}) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const n = labels.length;
  const index = picked !== null && picked < n ? picked : n - 1;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)), ...(ranges ?? []).map((r) => r?.upper ?? 0)));
  const innerW = Math.max(0, width - LEFT - 8);
  const x = (i: number) => LEFT + (n <= 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (v: number) => TOP + (1 - v / max) * (height - TOP - BOTTOM);
  const path = (values: Series['values']) => {
    let d = '';
    let pen = false;
    values.forEach((v, i) => {
      if (v === null || v === undefined) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const onPress = (e: GestureResponderEvent) => {
    if (n > 1 && innerW > 0) setPicked(Math.max(0, Math.min(n - 1, Math.round(((e.nativeEvent.locationX - LEFT) / innerW) * (n - 1)))));
  };
  const every = Math.max(1, Math.ceil(n / 5));
  const range = ranges?.[index];
  const readout = n
    ? `${labels[index]} : ${series.map((s) => `${s.name} ${fmt(s.values[index])}`).join(' · ')}${range ? ` · intervalle ${fmt(range.lower)} à ${fmt(range.upper)}` : ''} ${unit}`
    : '';

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && n > 0 ? (
        <Pressable onPress={onPress} accessibilityLabel={`Graphique. ${readout}`}>
          <View pointerEvents="none">
            <Svg width={width} height={height}>
              {[0, 0.5, 1].map((t) => (
                <Line key={t} x1={LEFT} x2={width - 8} y1={y(max * t)} y2={y(max * t)} stroke={colors.border} />
              ))}
              {[0, 0.5, 1].map((t) => (
                <SvgText key={t} x={LEFT - 4} y={y(max * t) + 3} fontSize={10} fill={colors.textMuted} textAnchor="end">{fmt(max * t, 0)}</SvgText>
              ))}
              {labels.map((l, i) => ((n - 1 - i) % every === 0 ? (
                <SvgText key={`${l}-${i}`} x={x(i)} y={height - 4} fontSize={10} fill={colors.textMuted} textAnchor={i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle'}>{l}</SvgText>
              ) : null))}
              <Line x1={x(index)} x2={x(index)} y1={TOP} y2={height - BOTTOM} stroke={colors.borderStrong} strokeDasharray="3 3" />
              {ranges?.map((r, i) => (r ? (
                <Line key={`range-${i}`} x1={x(i)} x2={x(i)} y1={y(r.lower)} y2={y(r.upper)} stroke={colors.forecast} strokeWidth={6} strokeOpacity={0.25} />
              ) : null))}
              {series.map((s) => (
                <Path key={s.name} d={path(s.values)} stroke={s.color} strokeWidth={2.2} fill="none" strokeDasharray={s.dashed ? '6 4' : undefined} />
              ))}
              {series.flatMap((s) => s.values.map((v, i) => (v === null || v === undefined ? null : (
                <Circle key={`${s.name}-${i}`} cx={x(i)} cy={y(v)} r={i === index ? 4 : 2} fill={s.color} />
              ))))}
            </Svg>
          </View>
        </Pressable>
      ) : null}
      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.name} style={styles.key}>
            <View style={[styles.swatch, { backgroundColor: s.color }]} />
            <AppText variant="caption" tone="muted">{s.name}{s.dashed ? ' (pointillés)' : ''}</AppText>
          </View>
        ))}
      </View>
      <AppText variant="caption" tone="default" accessibilityLiveRegion="polite">{readout}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginVertical: spacing.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 10, height: 10, borderRadius: 3 },
});
