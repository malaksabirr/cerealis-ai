import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';

import { api } from '@/services/api';
import type { ForecastRequest } from '@/types/api';

export const useCampaigns = () => useQuery({ queryKey: ['campaigns'], queryFn: ({ signal }) => api.campaigns(signal) });

/** `campaign` absent : le serveur choisit la campagne en cours. */
export const useOverview = (campaign?: number) =>
  useQuery({
    queryKey: ['overview', campaign ?? 'current'],
    queryFn: ({ signal }) => api.overview(campaign, signal),
    placeholderData: keepPreviousData,
  });

export const useProvinces = () => useQuery({ queryKey: ['provinces'], queryFn: ({ signal }) => api.provinces(undefined, signal) });

export const useProvince = (unitId: string | null) =>
  useQuery({ queryKey: ['province', unitId], queryFn: ({ signal }) => api.province(unitId!, signal), enabled: !!unitId });

export const useGeoUnits = () =>
  useQuery({ queryKey: ['geo-units'], queryFn: ({ signal }) => api.geoUnits(signal), staleTime: Infinity });

export const useClimate = (unitId: string | null, campaign?: number) =>
  useQuery({ queryKey: ['climate', unitId, campaign ?? 'current'], queryFn: ({ signal }) => api.climate(unitId, campaign, signal) });

export const useDrift = () => useQuery({ queryKey: ['drift'], queryFn: ({ signal }) => api.drift(signal) });

/** POST /forecast traité comme une lecture (même requête, même réponse) : mise en cache par paramètres. */
export const useForecast = (request: ForecastRequest | null) =>
  useQuery({ queryKey: ['forecast', request], queryFn: ({ signal }) => api.forecast(request!, signal), enabled: !!request });

const forecastQuery = (request: ForecastRequest) => ({
  queryKey: ['forecast', request],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.forecast(request, signal),
});

/** Une requête /forecast par campagne (même cache que `useForecast`). */
export const useForecasts = (requests: ForecastRequest[]) => useQueries({ queries: requests.map(forecastQuery) });
