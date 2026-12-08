import { useState } from 'react';

import { LineChart } from '@/components/charts/LineChart';
import { RainBars } from '@/components/charts/RainBars';
import { AppText, Badge, Card, CardHeader, Chips, EmptyState, ErrorState, InfoRow, LoadingState, RoleBadge } from '@/components/ui';
import { useCampaignSelection } from '@/features/campaign/CampaignContext';
import { useCampaigns, useClimate, useForecast, useForecasts, useOverview } from '@/hooks/useData';
import { colors } from '@/theme';
import type { ProvinceDetail } from '@/types/api';
import { CROP_LABELS, cutoffLabel, fmt, fmtDate, fmtPct, fmtSigned } from '@/utils/format';
import { KIND_LABELS } from '@/utils/scale';

/** Prévision du champion pour la campagne choisie, comparée au national. */
export function UnitForecastCard({ unitId, modeled, reason }: { unitId: string; modeled: boolean; reason: string | null }) {
  const { campaign } = useCampaignSelection();
  const forecast = useForecast(modeled ? { unit_id: unitId, campaign, crop: 'cereals', role: 'champion', explain: false } : null);
  const overview = useOverview(campaign);
  const f = forecast.data;
  const national = overview.data && f && overview.data.campaign.campaign === f.campaign ? overview.data.kpis.national_yield : null;
  // on ne compare que des valeurs de même nature (observé/observé ou prévu/prévu)
  const unitValue = national ? (national.kind === 'observed' ? f?.observed_qx_ha : f?.prediction_qx_ha) ?? null : null;
  const gap = national?.value_qx_ha && unitValue !== null ? (unitValue / national.value_qx_ha - 1) * 100 : null;

  return (
    <Card>
      <CardHeader title="Prévision de rendement" subtitle={f ? `${f.campaign_label} · coupure ${cutoffLabel(f.cutoff)}` : undefined} right={<RoleBadge role="champion" long={false} />} />
      {!modeled ? <EmptyState icon="slash" title="Unité non modélisée" message={reason ?? 'Aucune prévision disponible.'} />
        : forecast.isError ? <ErrorState error={forecast.error} onRetry={() => forecast.refetch()} retrying={forecast.isFetching} />
          : !f ? <LoadingState label="Chargement de la prévision" />
            : (
              <>
                <AppText variant="kpi" tone={f.prediction_qx_ha === null ? 'muted' : 'accent'}>
                  {fmt(f.prediction_qx_ha)} <AppText variant="small" tone="muted">qx/ha prédits</AppText>
                </AppText>
                <Badge tone={f.kind === 'forecast' ? 'warning' : 'info'} label={KIND_LABELS[f.kind] ?? f.kind} />
                <InfoRow label={f.interval ? `Intervalle ${fmtPct(f.interval.level * 100)}` : 'Intervalle'}
                  value={f.interval ? `${fmt(f.interval.lower_qx_ha)} à ${fmt(f.interval.upper_qx_ha)}` : 'Non fourni'} />
                <InfoRow label="Observé" value={f.observed_qx_ha === null ? 'Non publié' : `${fmt(f.observed_qx_ha)} qx/ha`} />
                <InfoRow label={national ? `National (${national.kind === 'observed' ? 'observé' : 'prévu'})` : 'National'}
                  value={national ? `${fmt(national.value_qx_ha)} qx/ha` : '—'} />
                <InfoRow label="Écart unité / national" value={fmtSigned(gap, 1, ' %')} last />
              </>
            )}
    </Card>
  );
}

/** Historique observé de l'unité, avec la série nationale (céréales) quand elle recouvre les mêmes campagnes. */
export function UnitHistoryCard({ detail }: { detail: ProvinceDetail }) {
  const [crop, setCrop] = useState('cereals');
  const overview = useOverview();
  const crops = Object.keys(detail.history);
  const current = crops.includes(crop) ? crop : crops[0];
  const points = current ? detail.history[current] ?? [] : [];
  const national = new Map((overview.data?.kpis.national_yield.series ?? []).map((s) => [s.label, s.value_qx_ha]));
  const flagged = points.filter((p) => !p.is_valid).length;

  return (
    <Card>
      <CardHeader title="Historique des rendements" subtitle="Valeurs observées (qx/ha)" />
      {current ? <Chips<string> label="Culture" value={current} onChange={setCrop} options={crops.map((c) => ({ value: c, label: CROP_LABELS[c] ?? c }))} /> : null}
      {points.length ? (
        <LineChart labels={points.map((p) => p.label)} series={[
          { name: 'Unité', color: colors.observed, values: points.map((p) => (p.is_valid ? p.yield_qx_ha : null)) },
          ...(current === 'cereals' && national.size ? [{ name: 'National', color: colors.info, values: points.map((p) => national.get(p.label) ?? null) }] : []),
        ]} />
      ) : <EmptyState title="Aucun historique publié" />}
      {flagged ? <AppText variant="caption" tone="warning">{flagged} campagne(s) écartée(s) par le contrôle qualité, non tracée(s).</AppText> : null}
      {detail.series_breaks.length ? <AppText variant="caption" tone="subtle">Ruptures de série : {detail.series_breaks.join(', ')}</AppText> : null}
    </Card>
  );
}

/** Nombre de campagnes récentes comparées (une requête par campagne, sous la limite du proxy). */
const COMPARED = 10;

/** Rendement observé face à la prévision du champion, campagne par campagne (céréales). */
export function UnitComparisonCard({ unitId }: { unitId: string }) {
  const campaigns = useCampaigns();
  const recent = (campaigns.data ?? []).filter((c) => c.available_cutoffs.length)
    .sort((a, b) => a.campaign - b.campaign).slice(-COMPARED);
  const results = useForecasts(recent.map((c) => ({ unit_id: unitId, campaign: c.campaign, crop: 'cereals', role: 'champion', explain: false })));
  const rows = results.flatMap((r) => (r.data ? [r.data] : []));
  const failed = results.find((r) => r.isError);
  const error = campaigns.error ?? failed?.error;
  const loading = campaigns.isPending || results.some((r) => r.isPending);
  const intervals = rows.filter((r) => r.interval).length;
  const retry = () => { campaigns.refetch(); results.filter((r) => r.isError).forEach((r) => r.refetch()); };

  return (
    <Card>
      <CardHeader title="Observé et prévu" subtitle="Céréales · champion (moyenne historique), qx/ha" right={<RoleBadge role="champion" long={false} />} />
      {error ? <ErrorState error={error} onRetry={retry} />
        : loading ? <LoadingState label="Chargement des campagnes" />
          : !rows.some((r) => r.prediction_qx_ha !== null || r.observed_qx_ha !== null) ? <EmptyState title="Aucune valeur pour cette unité" />
            : (
              <>
                <LineChart labels={rows.map((r) => r.campaign_label)}
                  series={[
                    { name: 'Observé', color: colors.observed, values: rows.map((r) => r.observed_qx_ha) },
                    { name: 'Prévu', color: colors.forecast, dashed: true, values: rows.map((r) => r.prediction_qx_ha) },
                  ]}
                  ranges={rows.map((r) => (r.interval ? { lower: r.interval.lower_qx_ha, upper: r.interval.upper_qx_ha } : null))} />
                <AppText variant="caption" tone="subtle">
                  Campagnes publiées : prévision hors échantillon (backtest). {intervals
                    ? `Bandes verticales : intervalle fourni pour ${intervals} campagne(s) sur ${rows.length}.`
                    : 'Aucun intervalle fourni.'}
                </AppText>
              </>
            )}
    </Card>
  );
}

/** Pluie et températures de la campagne face à la climatologie. */
export function UnitWeatherCard({ unitId }: { unitId: string }) {
  const { campaign } = useCampaignSelection();
  const climate = useClimate(unitId, campaign);
  const c = climate.data;
  return (
    <Card>
      <CardHeader title="Météo de la campagne" subtitle={c ? `${c.label} · normale : ${c.climatology}` : undefined} />
      {climate.isError ? <ErrorState error={climate.error} onRetry={() => climate.refetch()} retrying={climate.isFetching} />
        : !c ? <LoadingState label="Chargement de la météo" />
          : !c.monthly.length ? <EmptyState icon="cloud-off" title="Aucune météo pour cette campagne" />
            : (
              <>
                <RainBars months={c.monthly.map((m) => ({ label: m.label, value: m.rain, normal: m.rain_clim, complete: m.complete }))} />
                <AppText variant="overline" tone="subtle">Température maximale moyenne (°C) / normale</AppText>
                {c.monthly.map((m, i) => (
                  <InfoRow key={m.month} label={m.label} value={`${fmt(m.tmax)} / ${fmt(m.tmax_clim)}`} last={i === c.monthly.length - 1} />
                ))}
                <AppText variant="caption" tone="subtle">{c.source} · jusqu’au {fmtDate(c.weather_through)}</AppText>
              </>
            )}
    </Card>
  );
}
