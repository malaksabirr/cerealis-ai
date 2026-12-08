import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card, ErrorState, InfoRow, LoadingState } from '@/components/ui';
import { UnitComparisonCard, UnitForecastCard, UnitHistoryCard, UnitWeatherCard } from '@/features/units/UnitCards';
import { useProvince } from '@/hooks/useData';
import { useRefresh } from '@/hooks/useRefresh';
import { colors, spacing } from '@/theme';
import { fmtInt } from '@/utils/format';

export default function UnitScreen() {
  const { unitId } = useLocalSearchParams<{ unitId: string }>();
  const province = useProvince(unitId ?? null);
  const { refreshing, onRefresh } = useRefresh();
  const [showEvidence, setShowEvidence] = useState(false);
  const p = province.data;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
      <Stack.Screen options={{ title: p?.name ?? 'Unité territoriale' }} />
      {province.isError ? <Card><ErrorState error={province.error} onRetry={() => province.refetch()} retrying={province.isFetching} /></Card> : null}
      {province.isPending ? <Card><LoadingState label="Chargement de l'unité" lines={5} /></Card> : null}
      {p ? (
        <>
          <View style={styles.head}>
            <AppText variant="title" accessibilityRole="header">{p.name}</AppText>
            <AppText variant="small" tone="muted">{p.region} · unité territoriale harmonisée</AppText>
            <Badge tone={p.modeled ? 'success' : 'warning'} label={p.modeled ? 'Modélisée' : 'Non modélisée'} />
          </View>
          <Card>
            <InfoRow label="Provinces regroupées" value={p.members.join(', ')} />
            <InfoRow label="Superficie médiane" value={`${fmtInt(p.median_area_ha)} ha`} last />
            {showEvidence ? <AppText variant="caption" tone="muted">{p.evidence}</AppText> : null}
            <Button label={showEvidence ? "Masquer l'harmonisation" : "Voir l'harmonisation"} variant="ghost" onPress={() => setShowEvidence((v) => !v)} />
          </Card>
          <UnitForecastCard unitId={p.unit_id} modeled={p.modeled} reason={p.exclusion_reason} />
          {p.modeled ? <UnitComparisonCard unitId={p.unit_id} /> : null}
          <UnitHistoryCard detail={p} />
          <UnitWeatherCard unitId={p.unit_id} />
          {p.modeled ? (
            <Button label="Prévision détaillée" icon="trending-up" fullWidth onPress={() => router.push({ pathname: '/(tabs)/prevision', params: { unitId: p.unit_id } })} />
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  head: { gap: spacing.xs },
});
