"""Étape DVC 3 — jointure explicite UPH × campagne × culture et feature engineering.

Sorties (data/processed/) :
- yields.parquet               cibles harmonisées + drapeaux qualité (toutes UPH, toutes cultures)
- units.parquet                UPH, membres, superficie médiane, statut modélisé
- weather_daily_units.parquet  météo quotidienne pondérée par UPH
- weather_monthly.parquet      agrégats mensuels par UPH
- features.parquet             indicateurs météo par (UPH, campagne, coupure)
- panel.parquet                table de modélisation (UPH modélisées × campagne × culture)
- weather_points.parquet       points météo et poids spatiaux
- quality_report.json          rapport qualité
- dataset_meta.json            métadonnées (campagnes, dernière date météo, variables)
"""

from __future__ import annotations

import json
from datetime import date

import pandas as pd

from cerealis.config import PATHS, campaign_label, load_params
from cerealis.data import quality
from cerealis.data.harmonize import harmonize, series_segment, unit_lookup
from cerealis.features import weather as wx
from cerealis.features.lags import LAG_COLS, lag_features
from cerealis.logging_utils import get_logger

log = get_logger("build")


def main() -> None:
    params = load_params()
    out = PATHS.processed
    out.mkdir(parents=True, exist_ok=True)

    fews_long = pd.read_parquet(PATHS.interim / "fews_cereals_long.parquet")
    faostat = pd.read_parquet(PATHS.interim / "faostat_morocco.parquet")
    points = pd.read_parquet(PATHS.interim / "geo" / "points.parquet")
    wpoints = pd.read_parquet(PATHS.interim / "weather_daily_points.parquet")
    wmeta = json.loads((PATHS.interim / "weather_units_meta.json").read_text())
    last_complete = date.fromisoformat(wmeta["last_complete_date"])

    # 1. cibles harmonisées ---------------------------------------------------------
    harm = harmonize(fews_long)
    yields, units = harm["yields"], harm["units"]
    yields.to_parquet(out / "yields.parquet", index=False)
    units.to_parquet(out / "units.parquet", index=False)

    # 2. météo par UPH ------------------------------------------------------------------
    weights = wx.member_weights(fews_long, points)
    weights.to_parquet(out / "weather_points.parquet", index=False)
    daily = wx.unit_daily(wpoints, weights)
    daily.to_parquet(out / "weather_daily_units.parquet", index=False)
    wx.monthly(daily).to_parquet(out / "weather_monthly.parquet", index=False)

    # 3. indicateurs par coupure ---------------------------------------------------------
    current_campaign = int(last_complete.year + (1 if last_complete.month >= 9 else 0))
    feats = wx.compute_features(daily, last_complete)
    feats = feats[feats["campaign"] <= current_campaign]
    feats.to_parquet(out / "features.parquet", index=False)

    # 4. panel de modélisation -----------------------------------------------------------
    _, _, _, units_cfg = unit_lookup()
    seg = lambda u, n: series_segment(u, n, units_cfg)  # noqa: E731
    first = params["data"]["first_campaign"]
    campaigns = list(range(first, current_campaign + 1))
    modeled = units.loc[units["modeled"], "unit_id"].tolist()
    ym = yields[yields["unit_id"].isin(modeled)]
    lags = lag_features(ym[["unit_id", "crop", "campaign", "yield_t_ha"]], campaigns, seg)

    grid = pd.MultiIndex.from_product([modeled, campaigns, params["model"]["crops"]],
                                      names=["unit_id", "campaign", "crop"]).to_frame(index=False)
    keep = ["unit_id", "campaign", "crop", "yield_t_ha", "yield_raw_t_ha", "is_valid", "area_ha",
            "production_t", "qc_flags", "segment"]
    panel = grid.merge(ym[keep], on=["unit_id", "campaign", "crop"], how="left")
    panel = panel.merge(lags, on=["unit_id", "crop", "campaign"], how="left")
    final_cut = params["calendar"]["cutoffs"][-1]
    final = feats[feats["cutoff"] == final_cut].drop(columns=["cutoff", "cutoff_date", "last_day", "n_days"])
    panel = panel.merge(final.rename(columns={"available": "weather_final_available"}),
                        on=["unit_id", "campaign"], how="left")
    last_source = int(yields["campaign"].max())
    panel["is_valid"] = panel["is_valid"].astype("boolean").fillna(False).astype(bool)
    panel["target_status"] = "observed"
    panel.loc[~panel["is_valid"], "target_status"] = "invalid_or_missing"
    panel.loc[panel["campaign"] > last_source, "target_status"] = "not_yet_published"
    panel["segment"] = [seg(u, n) for u, n in zip(panel["unit_id"], panel["campaign"], strict=True)]
    panel["campaign_label"] = panel["campaign"].map(campaign_label)
    panel["campaign_index"] = panel["campaign"] - 2000
    unit_names = units.set_index("unit_id")["name"]
    panel["unit_name"] = panel["unit_id"].map(unit_names)
    panel.to_parquet(out / "panel.parquet", index=False)

    # 5. qualité + métadonnées -----------------------------------------------------------
    report = quality.build_report(fews_long, harm, faostat, wpoints, wmeta)
    quality.write_report(report)
    meta = {
        "first_campaign": first,
        "last_observed_campaign": last_source,
        "current_campaign": current_campaign,
        "weather_last_complete_date": last_complete.isoformat(),
        "cutoffs": params["calendar"]["cutoffs"],
        "features_by_cutoff": {c: wx.feature_names_for_cutoff(c) for c in params["calendar"]["cutoffs"]},
        "lag_features": LAG_COLS,
        "n_modeled_units": len(modeled),
        "n_units": int(len(units)),
        "panel_rows": int(len(panel)),
        "valid_targets": {c: int(panel[(panel["crop"] == c) & panel["is_valid"]].shape[0])
                          for c in params["model"]["crops"]},
    }
    (out / "dataset_meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))
    log.info("panel: %d rows, valid cereal targets %d, current campaign %s (weather to %s)",
             len(panel), meta["valid_targets"]["cereals"], campaign_label(current_campaign), last_complete)


if __name__ == "__main__":
    main()
