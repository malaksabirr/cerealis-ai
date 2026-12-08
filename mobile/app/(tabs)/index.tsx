import { LogoMark } from '@/components/brand/LogoMark';
import { Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { CampaignChips, useCampaignSelection } from '@/features/campaign/CampaignContext';
import { DashboardContent } from '@/features/dashboard/DashboardContent';
import { useOverview } from '@/hooks/useData';
import { useRefresh } from '@/hooks/useRefresh';

export default function HomeScreen() {
  const { campaign } = useCampaignSelection();
  const overview = useOverview(campaign);
  const refresh = useRefresh();

  return (
    <Screen title="CEREALIS AI" subtitle="Anticipate. Understand. Act." right={<LogoMark size={44} />} {...refresh}>
      <CampaignChips />
      {overview.isError ? (
        <Card><ErrorState error={overview.error} onRetry={() => overview.refetch()} retrying={overview.isFetching} /></Card>
      ) : null}
      {overview.data ? <DashboardContent data={overview.data} /> : overview.isPending ? <Card><LoadingState label="Chargement du tableau de bord" lines={6} /></Card> : null}
    </Screen>
  );
}
