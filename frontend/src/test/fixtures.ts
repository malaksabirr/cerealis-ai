// Fixtures de TEST uniquement (jamais utilisées par l'application).
export const campaigns = [
  { campaign: 2023, label: "2022-23", status: "observed", has_truth: true, available_cutoffs: ["05-31"], default_cutoff: "05-31", backtest_period: "test" },
  { campaign: 2027, label: "2026-27", status: "in_progress", has_truth: false, available_cutoffs: ["11-30"], default_cutoff: "11-30", backtest_period: null },
];

export const metadata = {
  app: "CEREALIS AI", version: "test", tagline: "Anticipate. Understand. Act.", crops: { cereals: "Céréales" }, cutoffs: ["11-30", "05-31"],
  first_campaign: "1996-97", last_observed_campaign: "2022-23", current_campaign: "2026-27", weather_through: "2026-12-01",
  n_units: 2, n_modeled_units: 1, sources: [{ name: "Source test", role: "r", url: "https://example.org", licence: "l", period: "p", unit: "u" }],
  data_status: "real", target_definition: "t", hero_photo: { title: "t", author: "a", licence: "CC", source: "https://example.org", date: "2018" },
};

export const provinces = [
  { unit_id: "settat_berrechid", name: "Settat – Berrechid", region: "Casablanca-Settat", members: ["Settat", "Berrechid"], modeled: true, exclusion_reason: null, median_area_ha: 400000, n_valid_campaigns: 24, last_observed_qx_ha: 9.1, last_observed_campaign: "2022-23", hist_mean_qx_ha: 11.2 },
];

export const overview = {
  campaign: { campaign: 2027, label: "2026-27", status: "in_progress" }, cutoff: "11-30", cutoff_date: "2026-11-30", role: "champion", mode: "forecast", data_status: "real",
  kpis: {
    national_yield: { value_qx_ha: 13.1, kind: "forecast", previous_value_qx_ha: 12.5, previous_label: "moy. 5 camp.", delta_pct: 4.8, method: "m", series: [{ label: "2021-22", value_qx_ha: 9.5 }, { label: "2022-23", value_qx_ha: 15 }] },
    top_unit: { unit_id: "settat_berrechid", name: "Settat – Berrechid", value_qx_ha: 20.4 },
    rain_index: { ratio_pct: 92, label: "proche de la normale", rain_cum_mm: 80, clim_mm: 87, through: "2026-11-30", method: "m" },
    production: { value_mt: 5.1, kind: "indicative", method: "m" },
  },
  map: [{ unit_id: "settat_berrechid", name: "Settat – Berrechid", region: "Casablanca-Settat", value_qx_ha: 20.4, kind: "forecast" }],
  legend: { bins_qx_ha: [5, 10, 15, 20, 25], colors: ["#1", "#2", "#3", "#4", "#5", "#6"], unit: "qx/ha" },
  trend: [{ campaign: 2023, label: "2022-23", observed_qx_ha: 15, predicted_qx_ha: 14, kind: "backtest" }],
  top5: [{ unit_id: "settat_berrechid", name: "Settat – Berrechid", value_qx_ha: 20.4, hist_mean_qx_ha: 11.2 }],
  weather: { rain_ratio_pct: 92, label: "proche de la normale", monthly: [], through: "2026-11-30", heat_days_grain_filling: null, impact: null },
  insights: [{ id: "rain", tone: "positive", text: "Cumul de pluie test", link: "/climate" }],
  model: { role: "champion", model: "baseline_hist_mean", family: "baseline", target_mode: null, registry_version: 2, trained_through: "2022-23", test_mae_qx_ha: 6.07, baseline_test_mae_qx_ha: 6.07, interval: { level: 0.8, calibrated: true, empirical_coverage: 0.8, mean_width_qx_ha: 10 } },
  champion_model: "baseline_hist_mean", challenger_model: "rf_constrained_anomaly", freshness: { stats_through: "2022-23", weather_through: "2026-12-01" },
};

export const geo = { type: "FeatureCollection", features: [] };
