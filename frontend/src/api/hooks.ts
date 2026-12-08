import { useMutation, useQuery } from "@tanstack/react-query";
import { apiGet, apiPost } from "./client";
import type {
  Campaign, Climate, ForecastResponse, Health, Metadata, Overview, Progressive, Province, Role, ScenarioResult, Twins,
} from "./types";

const STALE = 5 * 60 * 1000;

export const useHealth = () =>
  useQuery({ queryKey: ["health"], queryFn: () => apiGet<Health>("/health"), staleTime: 30_000, refetchInterval: 60_000 });

export const useMetadata = () => useQuery({ queryKey: ["metadata"], queryFn: () => apiGet<Metadata>("/metadata"), staleTime: STALE });

export const useCampaigns = () => useQuery({ queryKey: ["campaigns"], queryFn: () => apiGet<Campaign[]>("/campaigns"), staleTime: STALE });

export const useProvinces = () => useQuery({ queryKey: ["provinces"], queryFn: () => apiGet<Province[]>("/provinces"), staleTime: STALE });

export const useGeoUnits = () =>
  useQuery({ queryKey: ["geo-units"], queryFn: () => apiGet<GeoJSON.FeatureCollection>("/geo/units"), staleTime: Infinity });

export const useGeoAdm2 = () =>
  useQuery({ queryKey: ["geo-adm2"], queryFn: () => apiGet<GeoJSON.FeatureCollection>("/geo/adm2"), staleTime: Infinity });

export const useOverview = (campaign: number | undefined, role: Role, cutoff?: string) =>
  useQuery({
    queryKey: ["overview", campaign, role, cutoff],
    queryFn: () => apiGet<Overview>("/overview", { campaign, role, cutoff }),
    enabled: campaign !== undefined,
    staleTime: STALE,
    placeholderData: (prev) => prev,
  });

export interface ForecastArgs { unit_id: string; campaign?: number; crop?: string; cutoff?: string | null; role?: Role }

export const useForecast = (args: ForecastArgs | null) =>
  useQuery({
    queryKey: ["forecast", args],
    queryFn: () => apiPost<ForecastResponse>("/forecast", { ...args, cutoff: args?.cutoff || null, explain: true }),
    enabled: !!args?.unit_id,
    staleTime: STALE,
    retry: (n, e) => n < 1 && !(e && "status" in e && [404, 409, 422].includes((e as { status: number }).status)),
  });

export const useProgressive = (unit_id: string | null, campaign: number | undefined, crop: string, role: Role) =>
  useQuery({
    queryKey: ["progressive", unit_id, campaign, crop, role],
    queryFn: () => apiGet<Progressive>("/forecast/progressive", { unit_id: unit_id!, campaign, crop, role }),
    enabled: !!unit_id && campaign !== undefined,
    staleTime: STALE,
  });

export const useTwins = (unit_id: string | null, campaign: number | undefined, cutoff?: string | null, k = 5) =>
  useQuery({
    queryKey: ["twins", unit_id, campaign, cutoff, k],
    queryFn: () => apiGet<Twins>("/twins", { unit_id: unit_id ?? undefined, campaign, cutoff: cutoff ?? undefined, k }),
    enabled: campaign !== undefined,
    staleTime: STALE,
  });

export const useClimate = (unit_id: string | null, campaign: number | undefined) =>
  useQuery({
    queryKey: ["climate", unit_id, campaign],
    queryFn: () => apiGet<Climate>("/climate", { unit_id: unit_id ?? undefined, campaign }),
    enabled: campaign !== undefined,
    staleTime: STALE,
  });

export interface ScenarioArgs {
  unit_id: string; campaign?: number; crop?: string; cutoff?: string | null; role: Role; rain_pct: number; temp_c: number;
  preset?: string | null;
}

export const useScenario = () =>
  useMutation({ mutationFn: (args: ScenarioArgs) => apiPost<ScenarioResult>("/scenarios", { ...args, cutoff: args.cutoff || null }) });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const useJson = <T = any>(key: string, path: string, params?: Record<string, string | number | undefined>) =>
  useQuery({ queryKey: [key, params], queryFn: () => apiGet<T>(path, params), staleTime: STALE });
