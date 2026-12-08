// Contrat de l'API CEREALIS (miroir des réponses FastAPI).
export type Role = "champion" | "challenger";
export type Crop = "cereals" | "soft_wheat" | "durum_wheat" | "barley";
export type CampaignStatus = "observed" | "forecast" | "in_progress";

export interface Campaign {
  campaign: number;
  label: string;
  status: CampaignStatus;
  has_truth: boolean;
  available_cutoffs: string[];
  default_cutoff: string | null;
  backtest_period: "test" | "validation" | null;
}

export interface Source { name: string; role: string; url: string; licence: string; period: string; unit: string }

export interface Metadata {
  app: string;
  version: string;
  tagline: string;
  crops: Record<string, string>;
  cutoffs: string[];
  first_campaign: string;
  last_observed_campaign: string;
  current_campaign: string;
  weather_through: string;
  n_units: number;
  n_modeled_units: number;
  sources: Source[];
  data_status: "real";
  target_definition: string;
  hero_photo: { title: string; author: string; licence: string; source: string; date: string };
}

export interface Health {
  status: "ok" | "degraded";
  model_loaded: boolean;
  champion_model: string | null;
  challenger_model: string | null;
  registry_version: number | null;
  data_fingerprint: string | null;
  stats_through: string | null;
  weather_through: string | null;
  loaded_at: number;
  errors: string[];
}

export interface Province {
  unit_id: string;
  name: string;
  region: string;
  members: string[];
  modeled: boolean;
  exclusion_reason: string | null;
  median_area_ha: number;
  n_valid_campaigns: number;
  last_observed_qx_ha: number | null;
  last_observed_campaign: string | null;
  hist_mean_qx_ha: number | null;
}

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
  kind: string;
  note?: string;
}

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

export interface TrendPoint {
  campaign: number;
  label: string;
  observed_qx_ha: number | null;
  predicted_qx_ha: number | null;
  kind: "backtest" | "forecast";
  cutoff?: string;
}

export interface Insight { id: string; tone: "positive" | "negative" | "neutral"; text: string; link: string }

export interface Overview {
  campaign: { campaign: number; label: string; status: CampaignStatus };
  cutoff: string;
  cutoff_date: string | null;
  role: Role;
  mode: "observed" | "forecast";
  data_status: "real";
  kpis: {
    national_yield: {
      value_qx_ha: number | null;
      kind: "observed" | "forecast";
      previous_value_qx_ha: number | null;
      previous_label: string;
      delta_pct: number | null;
      method: string;
      series: { label: string; value_qx_ha: number }[];
    };
    top_unit: { unit_id: string; name: string; value_qx_ha: number } | null;
    rain_index: { ratio_pct: number | null; label: string; rain_cum_mm: number | null; clim_mm: number | null; through: string | null; method: string };
    production: { value_mt: number | null; kind: "observed" | "indicative"; method: string };
  };
  map: MapRow[];
  legend: { bins_qx_ha: number[]; colors: string[]; unit: string };
  trend: TrendPoint[];
  top5: { unit_id: string; name: string; value_qx_ha: number; hist_mean_qx_ha: number | null }[];
  weather: {
    rain_ratio_pct: number | null;
    label: string;
    monthly: { month: string; label: string; rain_mm: number; clim_mm: number; complete: boolean }[];
    through: string | null;
    heat_days_grain_filling: number | null;
    impact: { value_pct: number | null; challenger_qx_ha: number | null; reference_qx_ha: number | null; method: string; cutoff: string; challenger_backtest_mae_qx_ha: number | null; reference_backtest_mae_qx_ha: number | null; reliable: boolean } | null;
  };
  insights: Insight[];
  model: ModelInfo;
  champion_model: string;
  challenger_model: string | null;
  freshness: { stats_through: string; weather_through: string };
}

export interface Contribution {
  feature: string;
  label: string;
  family: string;
  value: number | null;
  reference: number;
  delta_qx_ha: number;
}

export interface ForecastResponse {
  unit_id: string;
  unit_name: string;
  campaign: number;
  campaign_label: string;
  campaign_status: string;
  crop: Crop;
  cutoff: string;
  cutoff_date: string | null;
  kind: string;
  prediction_qx_ha: number | null;
  interval: { lower_qx_ha: number; upper_qx_ha: number; level: number; empirical_coverage: number | null } | null;
  interval_note: string;
  observed_qx_ha: number | null;
  hist_mean_qx_ha: number | null;
  last_value_qx_ha: number | null;
  history_n: number;
  model: ModelInfo;
  explanation: { method: string; description: string; prediction_qx_ha?: number; contributions: Contribution[] } | null;
  weather_used_through: string | null;
}

export interface ProgressivePoint {
  cutoff: string;
  available: boolean;
  cutoff_date?: string;
  kind?: string;
  prediction_qx_ha: number | null;
  lower_qx_ha?: number | null;
  upper_qx_ha?: number | null;
  observed_qx_ha?: number | null;
  backtest_mae_qx_ha: number | null;
  baseline_mae_qx_ha: number | null;
}

export interface Progressive {
  unit_id: string;
  unit_name: string;
  campaign: number;
  label: string;
  crop: Crop;
  role: Role;
  model: string;
  points: ProgressivePoint[];
  note: string;
}

export interface Twin {
  campaign: number;
  label: string;
  distance: number;
  observed_qx_ha: number | null;
  variables?: { feature: string; target: number | null; twin: number | null; dz: number | null }[];
}

export interface Twins {
  unit_id?: string;
  campaign: number;
  label?: string;
  cutoff: string;
  method?: string;
  variables: string[];
  n_candidates?: number;
  twins: Twin[];
  twin_yield_mean_qx_ha?: number | null;
  limits?: string[];
  error?: string;
}

export interface ScenarioResult {
  unit_id: string;
  unit_name: string;
  campaign: number;
  label: string;
  cutoff: string;
  cutoff_date: string;
  crop: Crop;
  role: Role;
  model: string;
  scenario: { preset: string | null; label: string; rain_pct: number; temp_c: number };
  baseline_qx_ha: number;
  scenario_qx_ha: number;
  delta_qx_ha: number;
  delta_pct: number | null;
  changed_features: { feature: string; baseline: number; scenario: number }[];
  weather_sensitive: boolean;
  note: string | null;
  disclaimer: string;
}

export interface ClimateMonthly {
  month: string;
  label: string;
  complete: boolean;
  [k: string]: number | string | boolean | null;
}

export interface Climate {
  unit_id: string | null;
  scope: string;
  campaign: number;
  label: string;
  monthly: ClimateMonthly[];
  cumulative: { date: string; doy: number; cum_mm: number | null; clim_mean_mm: number; clim_p10_mm: number; clim_p90_mm: number }[];
  phases: { phase: string; label: string; start: string; end: string; months: number[] }[];
  indicators: Record<string, number | null>;
  indicators_cutoff: string | null;
  weather_through: string;
  thresholds: { heat_c: number; frost_c: number; dry_day_mm: number };
  climatology: string;
  source: string;
}
