"""Backtesting chronologique à origine glissante (expanding window).

Pour chaque campagne test T : apprentissage sur les campagnes < T uniquement ;
évaluation sur les observations éligibles de T, identiques pour tous les modèles :
cible valide + historique provincial disponible (dernière valeur et moyenne) +
météo disponible à la coupure. Un fold impossible est signalé, jamais simulé.
"""

from __future__ import annotations

import time

import numpy as np
import pandas as pd

from cerealis.features.lags import LAG_COLS
from cerealis.features.weather import feature_names_for_cutoff
from cerealis.models.estimators import build_estimator

BASE_COLS = ["unit_id", "unit_name", "campaign", "campaign_label", "crop", "yield_t_ha", "is_valid", "area_ha",
             "production_t", "target_status", "segment", "campaign_index", *LAG_COLS]


def build_design(panel: pd.DataFrame, features: pd.DataFrame, cutoff: str, crop: str) -> tuple[pd.DataFrame, list]:
    wf = feature_names_for_cutoff(cutoff)
    f = features.loc[features["cutoff"] == cutoff, ["unit_id", "campaign", "available", "cutoff_date", *wf]]
    p = panel.loc[panel["crop"] == crop, [c for c in BASE_COLS if c in panel.columns]]
    d = p.merge(f, on=["unit_id", "campaign"], how="left")
    d["available"] = d["available"].astype("boolean").fillna(False).astype(bool)
    d["has_history"] = d["yield_lag1"].notna() & d["yield_hist_mean"].notna()
    d["eligible"] = d["is_valid"] & d["has_history"] & d["available"]
    d["cutoff"] = cutoff
    return d.sort_values(["campaign", "unit_id"]).reset_index(drop=True), wf


def rolling_backtest(design: pd.DataFrame, wf: list[str], spec: dict, test_campaigns: list[int], params: dict,
                     keep_models: bool = False) -> tuple[pd.DataFrame, list[dict], dict]:
    """Retourne (prédictions, journal des folds, modèles par fold si keep_models)."""
    min_train = params["model"]["min_train_campaigns"]
    preds, log, models = [], [], {}
    for t in test_campaigns:
        tr = design[(design["campaign"] < t) & design["eligible"]]
        te = design[(design["campaign"] == t) & design["eligible"]]
        n_tr_camp = int(tr["campaign"].nunique())
        if n_tr_camp < min_train or te.empty:
            log.append({"fold": t, "status": "skipped",
                        "reason": f"{n_tr_camp} campagnes d'entraînement (< {min_train})" if n_tr_camp < min_train
                        else "aucune observation éligible"})
            continue
        est = build_estimator(spec, wf, params)
        t0 = time.perf_counter()
        est.fit(tr, tr["yield_t_ha"].to_numpy())
        fit_s = time.perf_counter() - t0
        yhat = est.predict(te)
        out = te[["unit_id", "unit_name", "campaign", "crop", "yield_t_ha", "area_ha", "yield_hist_mean",
                  "yield_lag1"]].rename(columns={"yield_t_ha": "y_true"}).copy()
        out["y_pred"] = yhat
        out["model"] = spec["name"]
        out["cutoff"] = design["cutoff"].iloc[0]
        out["fold"] = t
        preds.append(out)
        entry = {"fold": t, "status": "ok", "n_train": int(len(tr)), "n_train_campaigns": n_tr_camp,
                 "n_test": int(len(te)), "fit_seconds": round(fit_s, 3)}
        if hasattr(est, "best_estimator_"):
            entry["flaml_best_estimator"] = est.best_estimator_
            entry["flaml_best_config"] = {k: (float(v) if isinstance(v, float | np.floating) else v)
                                          for k, v in (est.best_config_ or {}).items()}
            entry["flaml_inner_cv_mae"] = float(est.best_loss_)
        if hasattr(est, "model_"):
            last = est.model_.steps[-1][1] if hasattr(est.model_, "steps") else est.model_
            if hasattr(last, "alpha_"):
                entry["selected_alpha"] = float(last.alpha_)
            if hasattr(last, "l1_ratio_"):
                entry["selected_l1_ratio"] = float(last.l1_ratio_)
        log.append(entry)
        if keep_models:
            models[t] = est
    pred = pd.concat(preds, ignore_index=True) if preds else pd.DataFrame()
    return pred, log, models


def fit_final(design: pd.DataFrame, wf: list[str], spec: dict, params: dict, last_campaign: int):
    tr = design[(design["campaign"] <= last_campaign) & design["eligible"]]
    est = build_estimator(spec, wf, params)
    est.fit(tr, tr["yield_t_ha"].to_numpy())
    return est, {"n_train": int(len(tr)), "train_campaigns": [int(tr["campaign"].min()), int(tr["campaign"].max())]}


def test_campaigns_for(design: pd.DataFrame, n: int) -> list[int]:
    observed = sorted(design.loc[design["is_valid"], "campaign"].unique())
    return [int(c) for c in observed[-n:]]


def as_float(x):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else float(x)
