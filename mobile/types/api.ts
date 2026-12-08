/**
 * Types de l'API CEREALIS utilisés par le mobile.
 *
 * 1. Routes typées par Pydantic : types dérivés du schéma OpenAPI RÉEL (types/openapi.gen.ts,
 *    généré depuis types/openapi.json par `npm run gen:api`, lui-même exporté de
 *    `create_app().openapi()`). Ne pas les réécrire à la main.
 * 2. Routes qui renvoient un `dict` (19 sur 25, non décrites par l'OpenAPI) : contrat repris de
 *    frontend/src/api/types.ts, la référence utilisée par le web. Chaque type ajouté ici doit être
 *    vérifié contre le service Python correspondant (src/cerealis/api/services, routes).
 */
import type { components } from './openapi.gen';

type Schemas = components['schemas'];

// --- 1. Schémas OpenAPI ---------------------------------------------------------------------
export type Health = Schemas['Health'];
export type Metadata = Schemas['Metadata'];
export type Source = Schemas['Source'];
export type Province = Schemas['Province'];
export type Campaign = Schemas['Campaign'];
export type ForecastRequest = Schemas['ForecastRequest'];
export type ForecastResponseRaw = Schemas['ForecastResponse'];
export type Interval = Schemas['Interval'];
export type ScenarioRequest = Schemas['ScenarioRequest'];

export type Role = NonNullable<ForecastRequest['role']>;
export type Crop = NonNullable<ForecastRequest['crop']>;
export type Cutoff = NonNullable<ForecastRequest['cutoff']>;
export type CampaignStatus = Campaign['status'];

/** Corps d'erreur normalisé du backend (ErrorBody + champs ajoutés par les gestionnaires). */
export interface ApiErrorBody {
  detail: string;
  code?: string | null;
  errors?: { loc: (string | number)[]; msg: string }[];
}

// --- 2. Routes non typées par l'OpenAPI (contrat du front web) ------------------------------

/** Bloc `model` des réponses /overview et /forecast (dict côté serveur). */
export interface ModelInfo {
  role: Role;
  model: string;
  family: string;
  target_mode: string | null;
  registry_version: number | null;
  trained_through: string;
  test_mae_qx_ha: number | null;
  baseline_test_mae_qx_ha: number | null;
  interval: { level: number | null; calibrated: boolean; empirical_coverage: number | null; mean_width_qx_ha: number | null };
}

export interface Contribution {
  feature: string;
  label: string;
  family: string;
  value: number | null;
  reference: number;
  delta_qx_ha: number;
}

/** /forecast : le schéma OpenAPI laisse `model` et `explanation` en dict ; on les précise. */
export interface ForecastResponse extends Omit<ForecastResponseRaw, 'model' | 'explanation'> {
  model: ModelInfo;
  explanation: { method: string; description: string; prediction_qx_ha?: number; contributions: Contribution[] } | null;
}

// --- /overview (services/overview.py) --------------------------------------------------------
export interface MapRow {
  unit_id: string;
  name: string;
  region: string;
  value_qx_ha: number | null;
  predicted_qx_ha?: number | null;
  observed_qx_ha?: number | null;
  lower_qx_ha?: number | null;
  upper_qx_ha?: number | null;
  hist_mean_qx_ha?: number | null;
  delta_vs_hist_pct?: number | null;
  /** observed | missing | backtest | forecast | observed_only | insufficient_history | not_modeled */
  kind: string;
  note?: string | null;
}

export interface Legend { bins_qx_ha: number[]; colors: string[]; unit: string }

export interface Overview {
  campaign: { campaign: number; label: string; status: CampaignStatus };
  cutoff: string;
  cutoff_date: string | null;
  role: Role;
  mode: 'observed' | 'forecast';
  kpis: {
    national_yield: {
      value_qx_ha: number | null;
      kind: 'observed' | 'forecast';
      previous_value_qx_ha: number | null;
      previous_label: string;
      delta_pct: number | null;
      method: string;
      series: { label: string; value_qx_ha: number }[];
    };
    top_unit: { unit_id: string; name: string; value_qx_ha: number } | null;
    rain_index: { ratio_pct: number | null; label: string; rain_cum_mm: number | null; clim_mm: number | null; through: string | null; method: string };
    production: { value_mt: number | null; kind: 'observed' | 'indicative'; method: string };
  };
  map: MapRow[];
  legend: Legend;
  trend: { campaign: number; label: string; observed_qx_ha: number | null; predicted_qx_ha: number | null; kind: 'backtest' | 'forecast' }[];
  top5: { unit_id: string; name: string; value_qx_ha: number; hist_mean_qx_ha: number | null }[];
  weather: {
    rain_ratio_pct: number | null;
    label: string;
    monthly: { month: string; label: string; rain_mm: number; clim_mm: number; complete: boolean }[];
    through: string | null;
    heat_days_grain_filling: number | null;
    impact: { value_pct: number | null; challenger_qx_ha: number | null; reference_qx_ha: number | null; method: string; reliable: boolean } | null;
  };
  insights: { id: string; tone: 'positive' | 'negative' | 'neutral'; text: string }[];
  model: ModelInfo;
  champion_model: string;
  challenger_model: string | null;
  freshness: { stats_through: string; weather_through: string };
}

// --- /provinces/{unit_id} (routes/core.py) ---------------------------------------------------
export interface HistoryPoint {
  campaign: number;
  label: string;
  yield_qx_ha: number | null;
  area_ha: number | null;
  production_t: number | null;
  is_valid: boolean;
  qc_flags: string;
}

export interface ProvinceDetail {
  unit_id: string;
  name: string;
  region: string;
  members: string[];
  evidence: string;
  series_breaks: number[];
  modeled: boolean;
  exclusion_reason: string | null;
  median_area_ha: number;
  history: Record<string, HistoryPoint[]>;
}

// --- /climate (services/climate.py) ----------------------------------------------------------
export interface ClimateMonth {
  month: string;
  label: string;
  complete: boolean;
  rain: number | null;
  rain_clim: number | null;
  tmax: number | null;
  tmax_clim: number | null;
  heat_days: number | null;
  heat_days_clim: number | null;
}

export interface Climate {
  unit_id: string | null;
  scope: string;
  campaign: number;
  label: string;
  monthly: ClimateMonth[];
  weather_through: string;
  climatology: string;
  source: string;
}

// --- /geo/units (data/geo.py) ----------------------------------------------------------------
export type Ring = [number, number][];
export interface UnitFeature {
  type: 'Feature';
  properties: { unit_id: string; name: string; region?: string; members?: string[] };
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
}
export interface UnitCollection { type: 'FeatureCollection'; features: UnitFeature[] }

// --- /drift (pipeline/monitor.py, reports/drift.json) : champs utilisés par le mobile ----------
export interface DriftWindow {
  cutoff: string;
  labels: string[];
  n_alert: number;
  n_watch: number;
  alert: boolean;
}
export interface Drift {
  generated_at: string;
  performance_monitoring: string;
  windows: DriftWindow[];
}
