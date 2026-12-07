"""Métriques de backtest (calculées en t/ha, rapportées en qx/ha)."""

from __future__ import annotations

import numpy as np
import pandas as pd

from cerealis.config import T_HA_TO_QX_HA


def regression_metrics(y_true, y_pred, weights=None, mape_floor_t_ha: float = 0.5) -> dict:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    e = y_pred - y_true
    n = len(y_true)
    if n == 0:
        return {"n": 0}
    ss_res = float(np.sum(e**2))
    ss_tot = float(np.sum((y_true - y_true.mean()) ** 2))
    mask = y_true >= mape_floor_t_ha
    out = {
        "n": int(n),
        "mae_qx_ha": float(np.mean(np.abs(e)) * T_HA_TO_QX_HA),
        "rmse_qx_ha": float(np.sqrt(np.mean(e**2)) * T_HA_TO_QX_HA),
        "bias_qx_ha": float(np.mean(e) * T_HA_TO_QX_HA),
        "r2": float(1 - ss_res / ss_tot) if ss_tot > 0 and n > 2 else None,
        "wape": float(np.sum(np.abs(e)) / np.sum(np.abs(y_true))) if np.sum(np.abs(y_true)) > 0 else None,
        "mape_ge_floor": float(np.mean(np.abs(e[mask]) / y_true[mask])) if mask.any() else None,
        "mape_n": int(mask.sum()),
        "medae_qx_ha": float(np.median(np.abs(e)) * T_HA_TO_QX_HA),
    }
    if weights is not None:
        w = np.asarray(weights, dtype=float)
        ok = np.isfinite(w) & (w > 0)
        if ok.any():
            out["mae_area_weighted_qx_ha"] = float(np.average(np.abs(e[ok]), weights=w[ok]) * T_HA_TO_QX_HA)
    return out


def metrics_table(pred: pd.DataFrame, by: list[str] | None = None) -> pd.DataFrame:
    """pred : colonnes y_true, y_pred, area_ha (+ colonnes de regroupement)."""
    if not by:
        return pd.DataFrame([regression_metrics(pred["y_true"], pred["y_pred"], pred.get("area_ha"))])
    rows = []
    for k, g in pred.groupby(by):
        k = k if isinstance(k, tuple) else (k,)
        rows.append({**dict(zip(by, k, strict=True)),
                     **regression_metrics(g["y_true"], g["y_pred"], g.get("area_ha"))})
    return pd.DataFrame(rows)
