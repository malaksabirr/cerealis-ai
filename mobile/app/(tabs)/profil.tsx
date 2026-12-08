import Constants from 'expo-constants';
import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, Button, Card, CardHeader, InfoRow, Screen } from '@/components/ui';
import { ServerStatusCard } from '@/features/status/ServerStatusCard';
import { useRefresh } from '@/hooks/useRefresh';
import { baseUrlCheck } from '@/services/config';
import { setOnboardingDone } from '@/storage/preferences';
import { spacing } from '@/theme';

/** À propos. Lot 1 : configuration et présentation ; méthodologie et sources au lot 3. */
export default function AboutScreen() {
  const refresh = useRefresh();
  const replayOnboarding = async () => {
    await setOnboardingDone(false);
    router.replace('/onboarding');
  };

  return (
    <Screen title="À propos" subtitle="CEREALIS Mobile" {...refresh}>
      <ServerStatusCard />
      <Card>
        <CardHeader title="Application" />
        <InfoRow label="Version de l'application" value={Constants.expoConfig?.version ?? '—'} />
        <InfoRow label="Serveur (proxy nginx)" value={baseUrlCheck.ok ? baseUrlCheck.url : 'Non configuré'} />
        <InfoRow label="Clé API dans l'application" value="Aucune (ajoutée par le serveur)" last />
        {!baseUrlCheck.ok ? (
          <View style={{ paddingTop: spacing.sm }}>
            <AppText variant="small" tone="danger">
              {baseUrlCheck.reason}
            </AppText>
          </View>
        ) : null}
      </Card>
      <Card>
        <CardHeader title="Méthodologie et sources" subtitle="Objectif, sources, champion et challenger, limites" />
        <AppText variant="small" tone="muted">
          En cours d'intégration (/metadata, /model, /data-quality).
        </AppText>
      </Card>
      <Button label="Revoir la présentation" icon="play-circle" variant="secondary" onPress={replayOnboarding} />
    </Screen>
  );
}
