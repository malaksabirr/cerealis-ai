import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Card, CardHeader, ErrorState, InfoRow, LoadingState } from '@/components/ui';
import { useHealth, useMetadata } from '@/hooks/useServer';
import { baseUrlCheck } from '@/services/config';
import { describeError } from '@/services/errors';
import { colors, spacing } from '@/theme';
import { fmtDate, fmtInt } from '@/utils/format';
import { modelLabel } from '@/utils/models';

/**
 * État de la connexion : /health (route publique) puis /metadata (protégée, donc la preuve
 * que nginx ajoute bien la clé). Toutes les valeurs viennent de l'API.
 */
export function ServerStatusCard() {
  const health = useHealth();
  const metadata = useMetadata();

  return (
    <Card>
      <CardHeader
        title="Connexion au serveur"
        subtitle={baseUrlCheck.ok ? baseUrlCheck.url : 'URL non configurée'}
        right={
          health.data ? (
            <Badge dot tone={health.data.status === 'ok' ? 'success' : 'warning'} label={health.data.status === 'ok' ? 'En ligne' : 'Dégradé'} />
          ) : health.isError ? (
            <Badge dot tone="danger" label="Hors ligne" />
          ) : null
        }
      />

      {baseUrlCheck.ok && baseUrlCheck.warning ? (
        <View style={styles.warning}>
          <AppText variant="caption" tone="warning">
            {baseUrlCheck.warning}
          </AppText>
        </View>
      ) : null}

      {health.isPending ? (
        <LoadingState label="Vérification du serveur" />
      ) : health.isError ? (
        <ErrorState error={health.error} onRetry={() => health.refetch()} retrying={health.isFetching} />
      ) : (
        <View>
          <InfoRow label="Champion · modèle officiel" value={modelLabel(health.data.champion_model)} />
          <InfoRow label="Challenger · non retenu" value={modelLabel(health.data.challenger_model)} />
          <InfoRow label="Version du registre" value={health.data.registry_version === null ? '—' : `v${health.data.registry_version}`} />
          <InfoRow label="Statistiques jusqu'à" value={health.data.stats_through ?? '—'} />
          <InfoRow label="Météo jusqu'au" value={fmtDate(health.data.weather_through)} last={health.data.errors.length === 0} />
          {health.data.errors.length > 0 ? (
            <View style={styles.errors}>
              <AppText variant="overline" tone="warning">
                Signalé par le serveur
              </AppText>
              {health.data.errors.map((e) => (
                <AppText key={e} variant="small" tone="muted">
                  • {e}
                </AppText>
              ))}
            </View>
          ) : null}
        </View>
      )}

      <View style={styles.divider} />

      <AppText variant="overline" tone="subtle">
        Proxy sécurisé (clé ajoutée côté serveur)
      </AppText>
      {metadata.isPending ? (
        <LoadingState lines={2} label="Vérification du proxy" />
      ) : metadata.isError ? (
        <View style={styles.proxyError}>
          <Badge dot tone="danger" label={describeError(metadata.error).title} />
          <AppText variant="small" tone="muted">
            {describeError(metadata.error).message}
          </AppText>
          {describeError(metadata.error).hint ? (
            <AppText variant="caption" tone="subtle">
              {describeError(metadata.error).hint}
            </AppText>
          ) : null}
        </View>
      ) : (
        <View>
          <InfoRow label="Accès aux routes protégées" value={<Badge dot tone="success" label="Opérationnel" />} />
          <InfoRow label="Plateforme" value={`${metadata.data.app} ${metadata.data.version}`} />
          <InfoRow
            label="Unités territoriales harmonisées"
            value={`${fmtInt(metadata.data.n_units)} (dont ${fmtInt(metadata.data.n_modeled_units)} modélisées)`}
          />
          <InfoRow label="Campagne en cours" value={metadata.data.current_campaign} last />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  warning: { backgroundColor: colors.warningSoft, borderRadius: 10, padding: spacing.sm + 2, marginBottom: spacing.sm },
  errors: { gap: spacing.xs, paddingTop: spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.lg },
  proxyError: { gap: spacing.xs, paddingTop: spacing.sm },
});
