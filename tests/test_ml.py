"""Tests ML : split chronologique, absence de fuite, historiques retardés,
reproductibilité, conformal, règle de décision."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from cerealis.config import load_params
from cerealis.features.lags import lag_features
from cerealis.features.weather import compute_features, feature_names_for_cutoff
from cerealis.models.backtest import rolling_backtest
from cerealis.models.conformal import conformal_quantile, rolling_intervals
from cerealis.models.estimators import LagBaseline, build_estimator
from cerealis.models.selection import select_champion
from tests.conftest import requires_artifacts


def _synthetic_yields():
    rows = []
    for u in ("a", "b"):
        for c in range(2000, 2011):
            rows.append({"unit_id": u, "crop": "cereals", "campaign": c, "yield_t_ha": 1.0 + 0.1 * (c - 2000)})
    return pd.DataFrame(rows)


def test_lag_features_use_only_previous_campaigns():
    y = _synthetic_yields()
    lags = lag_features(y, list(range(2000, 2012)), lambda u, n: 0).set_index(["unit_id", "campaign"])
    assert np.isnan(lags.loc[("a", 2000), "yield_lag1"])  # aucun passé
    assert lags.loc[("a", 2005), "yield_lag1"] == pytest.approx(1.4)  # 2004
    assert lags.loc[("a", 2005), "yield_mean3"] == pytest.approx((1.2 + 1.3 + 1.4) / 3)
    assert lags.loc[("a", 2005), "yield_hist_mean"] == pytest.approx(np.mean([1.0, 1.1, 1.2, 1.3, 1.4]))
    # perturber le futur ne change pas les historiques du passé
    y2 = y.copy()
    y2.loc[y2["campaign"] >= 2005, "yield_t_ha"] = 99.0
    lags2 = lag_features(y2, list(range(2000, 2012)), lambda u, n: 0).set_index(["unit_id", "campaign"])
    pd.testing.assert_series_equal(lags.loc[(slice(None), slice(2000, 2005)), "yield_hist_mean"],
                                   lags2.loc[(slice(None), slice(2000, 2005)), "yield_hist_mean"])


def test_lag_features_respect_series_breaks():
    y = _synthetic_yields()
    lags = lag_features(y, [2006], lambda u, n: int(n >= 2005)).set_index(["unit_id", "campaign"])
    assert lags.loc[("a", 2006), "yield_hist_n"] == 1  # seul 2005 est dans le même segment


def test_weather_features_ignore_days_after_cutoff(synthetic_daily):
    last = date(2001, 6, 30)
    f1 = compute_features(synthetic_daily, last, cutoffs=["01-31"])
    d2 = synthetic_daily.copy()
    after = (d2["date"] > "1996-01-31") & (d2["date"] < "1996-09-01")
    d2.loc[after, ["rain", "tmax", "tmean", "gwet"]] = 999.0
    f2 = compute_features(d2, last, cutoffs=["01-31"])
    cols = feature_names_for_cutoff("01-31")
    a = f1[f1["campaign"] == 1996].set_index("unit_id")[cols]
    b = f2[f2["campaign"] == 1996].set_index("unit_id")[cols]
    pd.testing.assert_frame_equal(a, b)
    assert "rain_heading" not in cols and "rain_tillering" not in cols  # phases non terminées


def test_unavailable_weather_is_not_filled(synthetic_daily):
    f = compute_features(synthetic_daily, date(2000, 12, 15), cutoffs=["12-31"], campaigns=[2001])
    assert not f["available"].any()
    assert f["rain_cum"].isna().all()


class SpyEstimator(LagBaseline):
    seen: list = []

    def fit(self, X, y):
        SpyEstimator.seen.append(set(X["campaign"]))
        return super().fit(X, y)


def _design():
    rng = np.random.default_rng(1)
    rows = []
    for u in range(6):
        for c in range(1998, 2024):
            rows.append({"unit_id": f"u{u}", "unit_name": f"u{u}", "campaign": c, "crop": "cereals",
                         "yield_t_ha": 1 + rng.normal(0, 0.3), "area_ha": 1e4, "yield_hist_mean": 1.0,
                         "yield_lag1": 1.0, "eligible": c >= 1999, "rain_cum": rng.normal(300, 50),
                         "campaign_index": c - 2000, "yield_mean3": 1.0, "yield_hist_std": 0.2, "cutoff": "05-31"})
    return pd.DataFrame(rows)


def test_rolling_backtest_trains_strictly_on_past(monkeypatch):
    import cerealis.models.backtest as bt

    SpyEstimator.seen = []
    monkeypatch.setattr(bt, "build_estimator", lambda spec, wf, params: SpyEstimator("yield_hist_mean"))
    pred, log, _ = rolling_backtest(_design(), ["rain_cum"], {"name": "spy", "family": "baseline"},
                                    [2019, 2020, 2021, 2022, 2023], load_params())
    for fold_campaigns, test_c in zip(SpyEstimator.seen, [2019, 2020, 2021, 2022, 2023], strict=True):
        assert max(fold_campaigns) < test_c
    assert sorted(pred["fold"].unique()) == [2019, 2020, 2021, 2022, 2023]


def test_impossible_fold_is_reported_not_simulated():
    d = _design()
    pred, log, _ = rolling_backtest(d, ["rain_cum"], {"name": "b", "family": "baseline", "column": "yield_lag1"},
                                    [2001], load_params())
    assert pred.empty and log[0]["status"] == "skipped"


def test_models_are_reproducible():
    p = load_params()
    d = _design()
    spec = {"name": "rf", "family": "rf", "target_mode": "anomaly"}
    a = build_estimator(spec, ["rain_cum"], p).fit(d, d["yield_t_ha"]).predict(d)
    b = build_estimator(spec, ["rain_cum"], p).fit(d, d["yield_t_ha"]).predict(d)
    np.testing.assert_allclose(a, b)


def test_conformal_quantile_and_coverage():
    assert conformal_quantile(np.arange(1, 10), 0.8) == 8  # ceil(10*0.8)=8 → 8e valeur
    assert conformal_quantile(np.array([1.0, 2.0]), 0.8) == float("inf")  # trop peu de points
    rng = np.random.default_rng(0)
    rows = []
    for fold in range(2010, 2024):
        y = rng.normal(2, 0.5, 200)
        rows.append(pd.DataFrame({"fold": fold, "y_true": y, "y_pred": y + rng.normal(0, 0.3, 200),
                                  "yield_hist_mean": 2.0}))
    iv = rolling_intervals(pd.concat(rows), list(range(2019, 2024)), 5, 0.8, 0.2)
    assert abs(iv["covered"].mean() - 0.8) < 0.04


def test_baseline_wins_when_no_model_beats_threshold():
    rows = []
    for fold in range(2019, 2024):
        for m, err in (("baseline_hist_mean", 0.50), ("baseline_mean_3", 0.6), ("baseline_last_value", 0.9),
                       ("ridge_anomaly", 0.48)):
            rows.append(pd.DataFrame({"model": m, "fold": fold, "y_true": [1.0], "y_pred": [1.0 + err],
                                      "area_ha": [1.0]}))
    specs = [{"name": "baseline_hist_mean", "family": "baseline", "complexity": 0},
             {"name": "baseline_mean_3", "family": "baseline", "complexity": 0},
             {"name": "baseline_last_value", "family": "baseline", "complexity": 0},
             {"name": "ridge_anomaly", "family": "ridge", "complexity": 1}]
    res = select_champion(pd.concat(rows), specs, load_params())
    assert res["champion"] == "baseline_hist_mean"  # gain de 4 % < 10 % requis


@requires_artifacts
def test_backtest_artifacts_have_no_temporal_leakage():
    import json

    s = json.loads(Path("reports/train_summary.json").read_text())
    for name, folds in s["fold_logs"].items():
        for f in folds:
            if f["status"] == "ok":
                assert f["n_train_campaigns"] <= f["fold"] - 1997, name
    g = pd.read_parquet("models/backtest/candidates.parquet")
    assert g.groupby(["model", "fold"]).size().groupby("fold").nunique().eq(1).all()  # mêmes observations
