import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppText, Button, Card, Chips, ErrorState, LoadingState, Picker, Screen } from '@/components/ui';
import { ForecastResult } from '@/features/forecast/ForecastResult';
import { useCampaigns, useForecast, useProvinces } from '@/hooks/useData';
import { useRefresh } from '@/hooks/useRefresh';
import type { Crop, Cutoff, ForecastRequest, Role } from '@/types/api';
import { CROP_LABELS, cutoffLabel } from '@/utils/format';

export default function ForecastScreen() {
  const params = useLocalSearchParams<{ unitId?: string }>();
  const provinces = useProvinces();
  const campaigns = useCampaigns();
  const refresh = useRefresh();
  const [unitId, setUnitId] = useState<string | null>(null);
  const [campaignId, setCampaignId] = useState<number | undefined>();
  const [cutoffChoice, setCutoff] = useState<string | undefined>();
  const [crop, setCrop] = useState<Crop>('cereals');
  const [role, setRole] = useState<Role>('champion');
  const [request, setRequest] = useState<ForecastRequest | null>(null);
  const forecast = useForecast(request);

  useEffect(() => {
    if (params.unitId) {
      setUnitId(params.unitId);
      setRequest(null);
    }
  }, [params.unitId]);

  const usable = (campaigns.data ?? []).filter((c) => c.available_cutoffs.length).sort((a, b) => b.campaign - a.campaign);
  const campaign = usable.find((c) => c.campaign === campaignId) ?? usable[0];
  const cutoff = cutoffChoice && campaign?.available_cutoffs.includes(cutoffChoice)
    ? cutoffChoice
    : campaign?.default_cutoff ?? campaign?.available_cutoffs[campaign.available_cutoffs.length - 1];
  const unit = provinces.data?.find((p) => p.unit_id === unitId && p.modeled);
  const loadError = provinces.error ?? campaigns.error;

  // tout changement de paramètre efface le résultat affiché : il ne correspondrait plus au formulaire
  function change<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setRequest(null);
    };
  }

  const submit = () => {
    if (!unit || !campaign || !cutoff) return;
    const next: ForecastRequest = { unit_id: unit.unit_id, campaign: campaign.campaign, cutoff: cutoff as Cutoff, crop, role, explain: true };
    if (JSON.stringify(next) === JSON.stringify(request)) forecast.refetch();
    else setRequest(next);
  };

  return (
    <Screen title="Prévision" subtitle="Unité, campagne, date de coupure" {...refresh}>
      <Card>
        {loadError && !(provinces.data && campaigns.data) ? (
          <ErrorState error={loadError} onRetry={() => { provinces.refetch(); campaigns.refetch(); }} retrying={provinces.isFetching || campaigns.isFetching} />
        ) : !provinces.data || !campaigns.data ? (
          <LoadingState label="Chargement des choix" lines={4} />
        ) : (
          <>
            <Picker label="1. Unité territoriale" value={unitId} onChange={change<string>(setUnitId)}
              options={provinces.data.map((p) => ({
                value: p.unit_id,
                label: p.name,
                detail: p.modeled ? p.region : `Non modélisée${p.exclusion_reason ? ` : ${p.exclusion_reason}` : ''}`,
                disabled: !p.modeled,
              }))} />
            <AppText variant="overline" tone="subtle">2. Campagne</AppText>
            <Chips<number> label="Campagne" value={campaign?.campaign} onChange={change<number>(setCampaignId)} options={usable.map((c) => ({ value: c.campaign, label: c.label }))} />
            <AppText variant="overline" tone="subtle">3. Date de coupure</AppText>
            <Chips<string> label="Date de coupure" value={cutoff} onChange={change<string>(setCutoff)} options={(campaign?.available_cutoffs ?? []).map((c) => ({ value: c, label: cutoffLabel(c) }))} />
            <AppText variant="overline" tone="subtle">Culture</AppText>
            <Chips<Crop> label="Culture" value={crop} onChange={change<Crop>(setCrop)} options={(['cereals', 'soft_wheat', 'durum_wheat', 'barley'] as Crop[]).map((c) => ({ value: c, label: CROP_LABELS[c] ?? c }))} />
            <AppText variant="overline" tone="subtle">Modèle</AppText>
            <Chips<Role> label="Modèle" value={role} onChange={change<Role>(setRole)} options={[{ value: 'champion', label: 'Champion (officiel)' }, { value: 'challenger', label: 'Challenger (non retenu)' }]} />
            <AppText variant="caption" tone="muted">
              {role === 'champion'
                ? 'Moyenne historique provinciale : la météo et la coupure ne changent pas sa prévision.'
                : 'Forêt aléatoire contrainte : modèle de comparaison, jamais le modèle déployé.'}
            </AppText>
            <Button label="Demander la prévision" icon="send" onPress={submit} disabled={!unit || !campaign || !cutoff} loading={!!request && forecast.isFetching} fullWidth />
          </>
        )}
      </Card>

      {request && forecast.isError ? <Card><ErrorState error={forecast.error} onRetry={() => forecast.refetch()} retrying={forecast.isFetching} /></Card> : null}
      {request && forecast.isPending ? <Card><LoadingState label="Calcul de la prévision" lines={4} /></Card> : null}
      {request && forecast.data ? (
        <>
          <ForecastResult data={forecast.data} receivedAt={forecast.dataUpdatedAt} />
          <Button label="Historique et météo de l'unité" icon="bar-chart-2" variant="secondary" fullWidth
            onPress={() => router.push({ pathname: '/unite/[unitId]', params: { unitId: forecast.data.unit_id } })} />
        </>
      ) : null}
    </Screen>
  );
}
