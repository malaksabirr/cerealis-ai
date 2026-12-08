import { AppText, Badge, Card, CardHeader, EmptyState, ErrorState, InfoRow, LoadingState } from '@/components/ui';
import { useDrift } from '@/hooks/useData';
import { cutoffLabel, fmtDate } from '@/utils/format';

/** Alertes PSI servies par /drift : dérive des entrées, pas une mesure de précision du modèle. */
export function DriftAlerts() {
  const drift = useDrift();
  const d = drift.data;
  return (
    <Card>
      <CardHeader title="Alertes : dérive des données" subtitle={d ? `Suivi calculé le ${fmtDate(d.generated_at)}` : undefined} />
      {drift.isError && !d ? <ErrorState error={drift.error} onRetry={() => drift.refetch()} retrying={drift.isFetching} />
        : !d ? <LoadingState label="Chargement des alertes" />
          : !d.windows?.length ? <EmptyState icon="activity" title="Aucun suivi disponible" />
            : (
              <>
                {d.windows.map((w) => (
                  <InfoRow key={w.cutoff} label={`Coupure ${cutoffLabel(w.cutoff)} : ${w.n_alert} variable(s) en alerte, ${w.n_watch} à surveiller`}
                    value={<Badge tone={w.alert ? 'warning' : 'success'} label={w.alert ? 'Alerte' : 'Pas d’alerte'} />} />
                ))}
                <AppText variant="caption" tone="muted">
                  Une dérive signale des conditions inhabituelles, pas une dégradation mesurée du modèle. {d.performance_monitoring}
                </AppText>
              </>
            )}
    </Card>
  );
}
