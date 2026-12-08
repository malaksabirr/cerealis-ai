import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { Chips } from '@/components/ui';
import { useCampaigns } from '@/hooks/useData';

interface Value { campaign: number | undefined; setCampaign: (c: number) => void }

const Ctx = createContext<Value>({ campaign: undefined, setCampaign: () => undefined });

/** Campagne choisie, partagée par l'accueil et la carte. `undefined` = campagne en cours du serveur. */
export function CampaignProvider({ children }: { children: ReactNode }) {
  const [campaign, setCampaign] = useState<number | undefined>(undefined);
  const value = useMemo(() => ({ campaign, setCampaign }), [campaign]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCampaignSelection = () => useContext(Ctx);

/** Sélecteur alimenté par /campaigns ; masqué si la liste est indisponible. */
export function CampaignChips() {
  const { campaign, setCampaign } = useCampaignSelection();
  const { data } = useCampaigns();
  if (!data?.length) return null;
  const sorted = [...data].sort((a, b) => b.campaign - a.campaign);
  return (
    <Chips label="Campagne" value={campaign ?? sorted[0]?.campaign} onChange={setCampaign}
      options={sorted.map((c) => ({ value: c.campaign, label: c.status === 'in_progress' ? `${c.label} · en cours` : c.label }))} />
  );
}
