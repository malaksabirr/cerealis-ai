import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Card, CardHeader, EmptyState, InfoRow, RoleBadge } from '@/components/ui';
import { colors, spacing } from '@/theme';
import type { ForecastResponse } from '@/types/api';
import { CROP_LABELS, cutoffLabel, fmt, fmtDate, fmtDateTime, fmtPct, fmtSigned } from '@/utils/format';
import { modelLabel } from '@/utils/models';
import { KIND_LABELS } from '@/utils/scale';

export function ForecastResult({ data, receivedAt }: { data: ForecastResponse; receivedAt: number }) {
  const role = data.model.role;
  const contributions = data.explanation?.contributions ?? [];
  const maxDelta = Math.max(0.01, ...contributions.map((c) => Math.abs(c.delta_qx_ha)));

  return (
    <>
      <Card>
        <CardHeader title={data.unit_name} subtitle={`${data.campaign_label} · coupure ${cutoffLabel(data.cutoff)} · ${CROP_LABELS[data.crop] ?? data.crop}`} />
        <View style={styles.badges}>
          <RoleBadge role={role} />
          <Badge tone={data.kind === 'forecast' ? 'warning' : 'info'} label={KIND_LABELS[data.kind] ?? data.kind} />
        </View>
        {data.prediction_qx_ha === null ? (
          <EmptyState title="Pas de rendement prédit" message={`Motif : ${KIND_LABELS[data.kind] ?? data.kind}.`} />
        ) : (
          <View style={styles.big} accessible accessibilityLabel={`Rendement prédit : ${fmt(data.prediction_qx_ha)} quintaux par hectare`}>
            <AppText variant="overline" tone="subtle">Rendement prédit</AppText>
            <AppText variant="hero" tone={role === 'champion' ? 'primary' : 'accent'}>
              {fmt(data.prediction_qx_ha)} <AppText variant="body" tone="muted">qx/ha</AppText>
            </AppText>
          </View>
        )}
        <InfoRow label={data.interval ? `Intervalle ${fmtPct(data.interval.level * 100)}` : 'Intervalle'}
          value={data.interval ? `${fmt(data.interval.lower_qx_ha)} à ${fmt(data.interval.upper_qx_ha)} qx/ha` : 'Non fourni'} />
        <InfoRow label="Observé" value={data.observed_qx_ha === null ? 'Non publié' : `${fmt(data.observed_qx_ha)} qx/ha`} />
        <InfoRow label="Moyenne historique" value={`${fmt(data.hist_mean_qx_ha)} qx/ha`} />
        <InfoRow label="Dernière valeur connue" value={`${fmt(data.last_value_qx_ha)} qx/ha`} />
        <InfoRow label="Campagnes d'historique" value={String(data.history_n)} last />
        <AppText variant="caption" tone="subtle">{data.interval_note}</AppText>
      </Card>

      <Card>
        <CardHeader title="Explication" />
        {data.explanation ? (
          <View style={styles.list}>
            <AppText variant="small" tone="muted">{data.explanation.description}</AppText>
            {contributions.map((c) => (
              <View key={c.feature} accessible accessibilityLabel={`${c.label} : ${fmtSigned(c.delta_qx_ha, 2)} quintaux par hectare`}>
                <View style={styles.line}>
                  <AppText variant="caption" style={styles.flex}>{c.label}{c.value === null ? '' : ` (${fmt(c.value)} ; médiane ${fmt(c.reference)})`}</AppText>
                  <AppText variant="smallStrong" tone={c.delta_qx_ha >= 0 ? 'primary' : 'danger'}>{fmtSigned(c.delta_qx_ha, 2)}</AppText>
                </View>
                <View style={[styles.bar, { width: `${(Math.abs(c.delta_qx_ha) / maxDelta) * 100}%`, backgroundColor: c.delta_qx_ha >= 0 ? colors.success : colors.danger }]} />
              </View>
            ))}
          </View>
        ) : (
          <EmptyState icon="help-circle" title="Pas d'explication" message="Le serveur n'explique que les prévisions de campagnes non publiées." />
        )}
      </Card>

      <Card>
        <CardHeader title="Modèle utilisé" />
        <InfoRow label="Modèle" value={modelLabel(data.model.model)} />
        <InfoRow label="Entraîné jusqu'à" value={data.model.trained_through} />
        <InfoRow label="Erreur au test (modèle)" value={`${fmt(data.model.test_mae_qx_ha, 2)} qx/ha`} />
        <InfoRow label="Erreur au test (moyenne historique)" value={`${fmt(data.model.baseline_test_mae_qx_ha, 2)} qx/ha`} />
        <InfoRow label="Météo utilisée jusqu'au" value={fmtDate(data.weather_used_through)} />
        <InfoRow label="Réponse reçue le" value={fmtDateTime(new Date(receivedAt).toISOString())} last />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  big: { paddingVertical: spacing.md },
  list: { gap: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  bar: { height: 6, borderRadius: 3, marginTop: spacing.xxs },
});
