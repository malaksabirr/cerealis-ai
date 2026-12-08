import { Card, EmptyState, Screen } from '@/components/ui';

export default function MonitoringScreen() {
  return (
    <Screen title="Monitoring" subtitle="Dérive des données (PSI)">
      <Card>
        <EmptyState
          icon="activity"
          title="En cours d'intégration"
          message="Indicateurs de dérive PSI (/drift) : variables concernées et niveau d'alerte. Une dérive des données n'est pas une baisse avérée de performance."
        />
      </Card>
    </Screen>
  );
}
