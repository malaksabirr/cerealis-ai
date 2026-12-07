"""Surveillance des distributions d'entrée (PSI) — méthode adaptée au faible volume.

PSI = Σ (p_cur − p_ref) · ln(p_cur / p_ref), classes = quintiles de la référence.
Seuil usuel : PSI > 0,2 = dérive significative (Siddiqi, *Credit Risk Scorecards*, 2006).

Pourquoi une FENÊTRE de campagnes : une campagne = ~33 UPH soumises à la même
année climatique ; ses valeurs se concentrent dans 1–2 classes et le PSI d'une
campagne isolée sature (≈ 7) même en année normale. On compare donc la fenêtre
de service (toutes les campagnes non encore publiées, ≥ 99 lignes) à la référence
d'entraînement (campagnes publiées).

Pourquoi un seuil effectif : même entre fenêtres historiques de même longueur, le
PSI dépasse souvent 0,2 (variabilité inter-annuelle). Seuil effectif par variable
= max(0,2 ; 95e percentile du PSI des fenêtres historiques glissantes de même
longueur comparées au reste) : on ne signale que ce qui sort de la variabilité
naturelle déjà vue à l'entraînement.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

EPS = 1e-4


def psi(reference: np.ndarray, current: np.ndarray, bins: int = 5) -> float | None:
    ref = np.asarray(reference, dtype=float)
    cur = np.asarray(current, dtype=float)
    ref, cur = ref[np.isfinite(ref)], cur[np.isfinite(cur)]
    if len(ref) < bins * 2 or len(cur) == 0:
        return None
    edges = np.unique(np.quantile(ref, np.linspace(0, 1, bins + 1)))
    if len(edges) < 3:
        return 0.0
    edges[0], edges[-1] = -np.inf, np.inf
    p_ref = np.histogram(ref, edges)[0] / len(ref)
    p_cur = np.histogram(cur, edges)[0] / len(cur)
    p_ref, p_cur = np.clip(p_ref, EPS, None), np.clip(p_cur, EPS, None)
    return float(np.sum((p_cur - p_ref) * np.log(p_cur / p_ref)))


def historical_window_psi(ref: pd.DataFrame, feature: str, width: int, bins: int) -> np.ndarray:
    """PSI de chaque fenêtre historique glissante de `width` campagnes vs le reste."""
    camps = sorted(ref["campaign"].unique())
    out = []
    for i in range(len(camps) - width + 1):
        win = camps[i:i + width]
        m = ref["campaign"].isin(win).to_numpy()
        v = psi(ref.loc[~m, feature].to_numpy(), ref.loc[m, feature].to_numpy(), bins)
        if v is not None:
            out.append(v)
    return np.array(out)


def campaign_anomaly(ref: pd.DataFrame, frame: pd.DataFrame, feature: str) -> float | None:
    """Anomalie moyenne (z-score par UPH, moyenné sur les UPH) d'une campagne."""
    stats = ref.groupby("unit_id")[feature].agg(["mean", "std"])
    z = (frame[feature] - frame["unit_id"].map(stats["mean"])) / frame["unit_id"].map(stats["std"]).replace(0, np.nan)
    z = z[np.isfinite(z)]
    return float(z.mean()) if len(z) else None


def status_of(value: float | None, warning: float, threshold: float) -> str:
    if value is None:
        return "indisponible"
    if value > threshold:
        return "alerte"
    if value > warning:
        return "surveillance"
    return "stable"


def window_drift(reference: pd.DataFrame, window: pd.DataFrame, features: list[str], bins: int, warning: float,
                 threshold: float) -> list[dict]:
    width = int(window["campaign"].nunique())
    hist_means = {}
    rows = []
    for f in features:
        v = psi(reference[f].to_numpy(dtype=float), window[f].to_numpy(dtype=float), bins)
        hist = historical_window_psi(reference, f, width, bins)
        p50 = float(np.quantile(hist, 0.5)) if len(hist) else None
        p95 = float(np.quantile(hist, 0.95)) if len(hist) else None
        eff = max(threshold, p95) if p95 is not None else threshold
        eff_warn = max(warning, p50) if p50 is not None else warning
        # anomalies par campagne + rang vs anomalies des campagnes historiques
        if f not in hist_means:
            hist_means[f] = np.array([campaign_anomaly(reference, g, f) for _, g in reference.groupby("campaign")],
                                     dtype=float)
        hm = hist_means[f][np.isfinite(hist_means[f])]
        anomalies = {}
        for c, g in window.groupby("campaign"):
            a = campaign_anomaly(reference, g, f)
            anomalies[int(c)] = {"z": a, "historical_rank_pct": float((hm < a).mean() * 100) if a is not None and len(hm)
                                 else None, "unprecedented": bool(a is not None and len(hm) and (a < hm.min() or a > hm.max()))}
        raw_r, raw_c = reference[f].to_numpy(dtype=float), window[f].to_numpy(dtype=float)
        rf, cf = raw_r[np.isfinite(raw_r)], raw_c[np.isfinite(raw_c)]
        rows.append({
            "feature": f, "psi": v, "status": status_of(v, eff_warn, eff), "threshold_effective": eff,
            "historical_window_psi_p50": p50, "historical_window_psi_p95": p95,
            "ref_mean": float(rf.mean()) if len(rf) else None, "window_mean": float(cf.mean()) if len(cf) else None,
            "missing_share": float(1 - len(cf) / len(raw_c)) if len(raw_c) else 1.0,
            "out_of_reference_range": int(((cf < rf.min()) | (cf > rf.max())).sum()) if len(rf) and len(cf) else 0,
            "campaign_anomalies": anomalies,
        })
    return rows
