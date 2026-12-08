import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ChoroplethMap } from '@/components/map/ChoroplethMap';
import { AppText, Button, Card, Chips, EmptyState, ErrorState, InfoRow, LoadingState, Screen } from '@/components/ui';
import { CampaignChips, useCampaignSelection } from '@/features/campaign/CampaignContext';
import { useGeoUnits, useOverview, useProvinces } from '@/hooks/useData';
import { useRefresh } from '@/hooks/useRefresh';
import { colors, fonts, HIT, radius, spacing } from '@/theme';
import type { MapRow } from '@/types/api';
import { fmt, fmtSigned } from '@/utils/format';
import { KIND_LABELS, normalize } from '@/utils/scale';

const openUnit = (unitId: string) => router.push({ pathname: '/unite/[unitId]', params: { unitId } });

export default function MapScreen() {
  const [view, setView] = useState<'map' | 'list'>('map');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const { campaign } = useCampaignSelection();
  const overview = useOverview(campaign);
  const geo = useGeoUnits();
  const provinces = useProvinces();
  const refresh = useRefresh();

  const rows = useMemo(() => new Map<string, MapRow>((overview.data?.map ?? []).map((r) => [r.unit_id, r])), [overview.data]);
  const filtered = useMemo(() => {
    const q = normalize(query);
    return (provinces.data ?? []).filter((p) => !q || normalize(`${p.name} ${p.region} ${p.members.join(' ')}`).includes(q));
  }, [provinces.data, query]);
  const row = selected ? rows.get(selected) : undefined;

  return (
    <Screen title="Carte" subtitle="Unités territoriales harmonisées (UPH), distinctes du découpage administratif actuel" {...refresh}>
      <Chips<'map' | 'list'> label="Affichage" value={view} onChange={setView} options={[{ value: 'map', label: 'Carte' }, { value: 'list', label: 'Liste' }]} />
      <CampaignChips />
      {overview.data ? (
        <AppText variant="small" tone="muted">
          {overview.data.campaign.label} · {overview.data.mode === 'observed' ? 'rendements observés' : 'prévisions du champion'} (qx/ha)
        </AppText>
      ) : null}
      {overview.isError ? <Card><ErrorState error={overview.error} onRetry={() => overview.refetch()} retrying={overview.isFetching} /></Card> : null}

      {view === 'map' ? (
        <>
          <Card>
            {geo.isError ? <ErrorState error={geo.error} onRetry={() => geo.refetch()} retrying={geo.isFetching} />
              : geo.data && overview.data ? (
                <ChoroplethMap geo={geo.data} rows={overview.data.map} legend={overview.data.legend} selected={selected} onSelect={setSelected} />
              ) : geo.isPending || overview.isPending ? <LoadingState label="Chargement de la carte" lines={5} />
                : <EmptyState icon="map" title="Carte indisponible" message="Les valeurs de la campagne n'ont pas pu être chargées." />}
          </Card>
          {row ? (
            <Card>
              <AppText variant="heading">{row.name}</AppText>
              <AppText variant="caption" tone="muted">{row.region}</AppText>
              <InfoRow label={KIND_LABELS[row.kind] ?? row.kind} value={row.value_qx_ha === null ? '—' : `${fmt(row.value_qx_ha)} qx/ha`} />
              <InfoRow label="Écart à la moyenne historique" value={fmtSigned(row.delta_vs_hist_pct, 1, ' %')} last />
              {row.note ? <AppText variant="caption" tone="warning">{row.note}</AppText> : null}
              <Button label="Voir le détail" icon="arrow-right" onPress={() => openUnit(row.unit_id)} fullWidth />
            </Card>
          ) : geo.data && overview.data ? <AppText variant="caption" tone="subtle">Touchez une unité pour l’afficher.</AppText> : null}
        </>
      ) : (
        <>
          <TextInput value={query} onChangeText={setQuery} placeholder="Rechercher une unité, une région, une province" placeholderTextColor={colors.textSubtle}
            style={styles.search} autoCorrect={false} accessibilityLabel="Rechercher une unité" />
          <Card>
            {provinces.isError ? <ErrorState error={provinces.error} onRetry={() => provinces.refetch()} retrying={provinces.isFetching} />
              : provinces.isPending ? <LoadingState label="Chargement des unités" lines={6} />
                : filtered.length === 0 ? <EmptyState icon="search" title="Aucune unité trouvée" />
                  : filtered.map((p, i) => {
                    const r = rows.get(p.unit_id);
                    return (
                      <Pressable key={p.unit_id} onPress={() => openUnit(p.unit_id)} accessibilityRole="button" style={[styles.item, i > 0 && styles.sep]}>
                        <View style={styles.flex}>
                          <AppText variant="bodyStrong">{p.name}</AppText>
                          <AppText variant="caption" tone="muted">{p.region}{p.modeled ? '' : ' · non modélisée'}</AppText>
                        </View>
                        <View style={styles.right}>
                          <AppText variant="number">{fmt(r?.value_qx_ha)}</AppText>
                          <AppText variant="caption" tone="subtle">{r ? KIND_LABELS[r.kind] ?? r.kind : '—'}</AppText>
                        </View>
                      </Pressable>
                    );
                  })}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  search: { minHeight: HIT, paddingHorizontal: spacing.md, borderRadius: radius.control, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, fontFamily: fonts.body, fontSize: 15, color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2, minHeight: HIT },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
