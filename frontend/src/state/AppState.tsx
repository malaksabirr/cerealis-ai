import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useCampaigns } from "../api/hooks";
import type { Campaign, Role } from "../api/types";

interface AppState {
  campaign: number | undefined;
  setCampaign: (c: number) => void;
  role: Role;
  setRole: (r: Role) => void;
  campaigns: Campaign[];
  currentCampaign: Campaign | undefined;
}

const Ctx = createContext<AppState | null>(null);
const KEY = "cerealis:prefs";

function readPrefs(): { campaign?: number; role?: Role } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { data: campaigns = [] } = useCampaigns();
  const prefs = readPrefs();
  const [campaign, setCampaign] = useState<number | undefined>(prefs.campaign);
  const [role, setRole] = useState<Role>(prefs.role ?? "champion");

  useEffect(() => {
    if (!campaigns.length) return;
    if (campaign === undefined || !campaigns.some((c) => c.campaign === campaign)) {
      // défaut : campagne la plus récente (en cours si disponible)
      setCampaign(campaigns[campaigns.length - 1]!.campaign);
    }
  }, [campaigns, campaign]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ campaign, role }));
    } catch {
      /* ignore */
    }
  }, [campaign, role]);

  const value = useMemo<AppState>(
    () => ({
      campaign,
      setCampaign,
      role,
      setRole,
      campaigns,
      currentCampaign: campaigns.find((c) => c.campaign === campaign),
    }),
    [campaign, role, campaigns],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppState hors AppStateProvider");
  return v;
}
