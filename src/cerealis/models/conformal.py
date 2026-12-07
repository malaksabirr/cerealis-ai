"""Intervalles de prédiction conformes normalisés, calibrés en glissement temporel.

Score de non-conformité : s = |y − ŷ| / échelle, échelle = max(moyenne historique
provinciale antérieure, min_scale) — l'erreur est proportionnelle au niveau de
rendement de la province. Pour une campagne T, les scores proviennent
uniquement des prédictions HORS ÉCHANTILLON des n campagnes précédant T (chacune
prédite par un modèle entraîné sur son propre passé). Le quantile fini
⌈(n+1)(1−α)⌉/n garantit la couverture marginale sous échangeabilité, hypothèse
que l'on VÉRIFIE empiriquement sur les 5 campagnes test (couverture observée).
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd


def scale_of(frame: pd.DataFrame, min_scale: float) -> np.ndarray:
    return np.maximum(frame["yield_hist_mean"].to_numpy(dtype=float), min_scale)


def conformal_quantile(scores: np.ndarray, level: float) -> float:
    s = np.sort(np.asarray(scores, dtype=float))
    n = len(s)
    if n == 0:
        return float("inf")
    k = math.ceil((n + 1) * level)
    return float("inf") if k > n else float(s[k - 1])


def rolling_intervals(pred: pd.DataFrame, test_campaigns: list[int], n_cal: int, level: float,
                      min_scale: float) -> pd.DataFrame:
    """pred : prédictions OOS couvrant calibration + test (colonnes y_true, y_pred, fold)."""
    pred = pred.copy()
    pred["scale"] = scale_of(pred, min_scale)
    pred["score"] = (pred["y_true"] - pred["y_pred"]).abs() / pred["scale"]
    out = []
    for t in test_campaigns:
        cal = pred[(pred["fold"] < t) & (pred["fold"] >= t - n_cal)]
        q = conformal_quantile(cal["score"].to_numpy(), level)
        te = pred[pred["fold"] == t].copy()
        te["q"] = q
        te["n_calibration"] = len(cal)
        te["lower"] = np.clip(te["y_pred"] - q * te["scale"], 0, None)
        te["upper"] = te["y_pred"] + q * te["scale"]
        te["covered"] = (te["y_true"] >= te["lower"]) & (te["y_true"] <= te["upper"])
        out.append(te)
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame()


def coverage_summary(iv: pd.DataFrame, level: float) -> dict:
    if iv.empty:
        return {"status": "unavailable"}
    by = iv.groupby("fold").agg(coverage=("covered", "mean"), q=("q", "first"),
                                mean_width_t_ha=("upper", lambda s: float(np.mean(s - iv.loc[s.index, "lower"]))),
                                n=("covered", "size"))
    cov = float(iv["covered"].mean())
    # tolérance binomiale approx. (2 écarts-types) pour juger la calibration
    n = len(iv)
    tol = 2 * math.sqrt(level * (1 - level) / n)
    return {
        "nominal": level,
        "empirical": cov,
        "n": int(n),
        "tolerance_2sd": tol,
        "calibrated": bool(abs(cov - level) <= tol),
        "mean_width_qx_ha": float(np.mean(iv["upper"] - iv["lower"]) * 10),
        "by_campaign": by.reset_index().to_dict("records"),
    }
