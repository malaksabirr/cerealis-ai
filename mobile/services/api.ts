/**
 * Points d'accès de l'API CEREALIS utilisés par le mobile (routes réelles de FastAPI).
 * Les écrans n'appellent jamais `http` directement : ils passent par ces fonctions, via les
 * hooks de `hooks/`.
 */
import type {
  Campaign, Climate, Drift, ForecastRequest, ForecastResponse, Health, Metadata, Overview, Province, ProvinceDetail, UnitCollection,
} from '@/types/api';
import { SLOW_TIMEOUT_MS } from './config';
import { http, type HttpClient } from './http';

export function createApi(client: HttpClient) {
  return {
    /** Publique (seule route sans clé côté API). */
    health: (signal?: AbortSignal) => client.get<Health>('/health', { signal }),
    metadata: (signal?: AbortSignal) => client.get<Metadata>('/metadata', { signal }),
    campaigns: (signal?: AbortSignal) => client.get<Campaign[]>('/campaigns', { signal }),
    provinces: (q?: string, signal?: AbortSignal) => client.get<Province[]>('/provinces', { params: { q }, signal }),
    overview: (campaign?: number, signal?: AbortSignal) =>
      client.get<Overview>('/overview', { params: { campaign, role: 'champion' }, signal, timeoutMs: SLOW_TIMEOUT_MS }),
    geoUnits: (signal?: AbortSignal) => client.get<UnitCollection>('/geo/units', { signal, timeoutMs: SLOW_TIMEOUT_MS }),
    province: (unitId: string, signal?: AbortSignal) => client.get<ProvinceDetail>(`/provinces/${encodeURIComponent(unitId)}`, { signal }),
    climate: (unitId: string | null, campaign?: number, signal?: AbortSignal) =>
      client.get<Climate>('/climate', { params: { unit_id: unitId, campaign }, signal, timeoutMs: SLOW_TIMEOUT_MS }),
    drift: (signal?: AbortSignal) => client.get<Drift>('/drift', { signal }),
    forecast: (body: ForecastRequest, signal?: AbortSignal) => client.post<ForecastResponse>('/forecast', body, { signal }),
  };
}

export type Api = ReturnType<typeof createApi>;

export const api: Api = createApi(http);
