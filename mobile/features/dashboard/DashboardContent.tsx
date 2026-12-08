import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { LineChart } from '@/components/charts/LineChart';
import { RainBars } from '@/components/charts/RainBars';
import { AppText, Badge, Button, Card, CardHeader, EmptyState, InfoRow, Kpi, RoleBadge } from '@/components/ui';
import { DriftAlerts } from '@/features/dashboard/DriftAlerts';
import { useMetadata } from '@/hooks/useServer';
import { colors, HIT, spacing } from '@/theme';
import type { Overview } from '@/types/api';
import { cutoffLabel, fmt, fmtDate, fmtInt, fmtPct, fmtSigned } from '@/utils/format';
import { modelLabel } from '@/utils/models';

export function DashboardContent({ data }: { data: Overview }) {
  const metadata = useMetadata();
  const { national_yield: ny, rain_index: rain, production, top_unit } = data.kpis;
  const observed = data.mode === 'observed';

  return (
    <>
      <View style={styles.wrap}>
        <Badge tone={observed ? 'info' : 'warning'} label={observed ? 'Données observées' : 'Prévision'} />
        <Badge label={`${data.campaign.label} · coupure ${cutoffLabel(data.cutoff)}`} />
      </View>

      <View style={styles.grid}>
        <Kpi label="Rendement national" value={fmt(ny.value_qx_ha)} unit="qx/ha"
          detail={ny.delta_pct === null ? 'Comparaison indisponible' : `${fmtSigned(ny.delta_pct, 1, ' %')} vs ${ny.previous_label}`} />
        <Kpi label={production.kind === 'indicative' ? 'Production indicative' : 'Production observée'} value={fmt(production.value_mt, 2)} unit="Mt" detail="Unités modélisées" />
        <Kpi label="Indice pluviométrique" value={fmtPct(rain.ratio_pct)} detail={`Normale = 100 % · ${rain.label}`} />
        <Kpi label="Unités harmonisées" value={fmtInt(metadata.data?.n_units)} detail={metadata.data ? `dont ${fmtInt(metadata.data.n_modeled_units)} modélisées` : undefined} />
      </View>

      <DriftAlerts />

      <View style={styles.wrap}>
        <Button label="Faire une prévision" icon="trending-up" onPress={() => router.push('/(tabs)/prevision')} />
        <Button label="Explorer les unités" icon="map" variant="secondary" onPress={() => router.push('/(tabs)/carte')} />
      </View>

      <Card>
        <CardHeader title="Évolution du rendement national" subtitle="Observé, prédit hors échantillon puis prévisions (champion)" />
        {data.trend.length ? (
          <LineChart labels={data.trend.map((t) => t.label)} series={[
            { name: 'Observé', color: colors.observed, values: data.trend.map((t) => t.observed_qx_ha) },
            { name: 'Prédit', color: colors.forecast, dashed: true, values: data.trend.map((t) => t.predicted_qx_ha) },
          ]} />
        ) : <EmptyState title="Aucune série disponible" />}
      </Card>

      <Card>
        <CardHeader title="Météo de la campagne" subtitle={`Pluie mensuelle jusqu'au ${fmtDate(data.weather.through)}`} />
        {data.weather.monthly.length ? (
          <RainBars months={data.weather.monthly.map((m) => ({ label: m.label, value: m.rain_mm, normal: m.clim_mm, complete: m.complete }))} />
        ) : <EmptyState icon="cloud-off" title="Aucun mois disponible" />}
        <InfoRow label="Jours de chaleur au remplissage" value={fmt(data.weather.heat_days_grain_filling)} last />
      </Card>

      {data.weather.impact ? (
        <Card>
          <CardHeader title="Signal météo" subtitle="Écart du modèle météo à la référence" right={<RoleBadge role="challenger" long={false} />} />
          <InfoRow label="Écart national" value={fmtSigned(data.weather.impact.value_pct, 1, ' %')} />
          <InfoRow label="Fiabilité à cette coupure" last
            value={<Badge tone={data.weather.impact.reliable ? 'success' : 'warning'} label={data.weather.impact.reliable ? 'Bat la référence au backtest' : 'Non fiable'} />} />
          <AppText variant="caption" tone="subtle">{data.weather.impact.method}</AppText>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Faits saillants" subtitle="Calculés par le serveur" />
        {data.insights.length ? data.insights.map((i) => (
          <View key={i.id} style={styles.insight}>
            <View style={[styles.dot, { backgroundColor: i.tone === 'positive' ? colors.success : i.tone === 'negative' ? colors.danger : colors.textSubtle }]} />
            <AppText variant="small" style={styles.flex}>{i.text}</AppText>
          </View>
        )) : <EmptyState title="Aucun fait saillant" />}
      </Card>

      <Card>
        <CardHeader title="Meilleures unités" subtitle={top_unit ? `En tête : ${top_unit.name}` : undefined} />
        {data.top5.length ? data.top5.map((u, i) => (
          <Pressable key={u.unit_id} style={styles.top} accessibilityRole="button"
            onPress={() => router.push({ pathname: '/unite/[unitId]', params: { unitId: u.unit_id } })}>
            <AppText variant="smallStrong" tone="accent" style={styles.rank}>{i + 1}</AppText>
            <AppText variant="small" style={styles.flex}>{u.name}</AppText>
            <AppText variant="number">{fmt(u.value_qx_ha)} qx/ha</AppText>
          </Pressable>
        )) : <EmptyState title="Aucune valeur pour cette campagne" />}
      </Card>

      <Card>
        <CardHeader title="Modèle champion" right={<RoleBadge role="champion" long={false} />} />
        <InfoRow label="Modèle officiel" value={modelLabel(data.champion_model)} />
        <InfoRow label="Entraîné jusqu'à" value={data.model.trained_through} />
        <InfoRow label="Erreur moyenne au test" value={`${fmt(data.model.test_mae_qx_ha, 2)} qx/ha`} />
        <InfoRow label="Statistiques jusqu'à" value={data.freshness.stats_through} />
        <InfoRow label="Météo jusqu'au" value={fmtDate(data.freshness.weather_through)} last />
      </Card>

      <AppText variant="caption" tone="subtle">{ny.method}</AppText>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  insight: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: HIT },
  rank: { width: 16 },
});
