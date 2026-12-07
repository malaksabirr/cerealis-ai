"""Historiques de rendement retardés — strictement antérieurs à la campagne.

Pour la campagne N d'une UPH (et d'un segment homogène, voir series_breaks),
seules les cibles VALIDES des campagnes < N du même segment sont utilisées.
Aucune valeur de la campagne N ni postérieure n'entre dans ces variables : la
propriété est vérifiée par tests/test_leakage.py.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

LAG_COLS = ["yield_lag1", "yield_lag1_age", "yield_mean3", "yield_hist_mean", "yield_hist_std", "yield_hist_n"]


def lag_features(yields: pd.DataFrame, campaigns: list[int], segment_fn) -> pd.DataFrame:
    """yields : colonnes unit_id, crop, campaign, yield_t_ha (NaN si non valide).

    Retourne une ligne par (unit_id, crop, campaign ∈ campaigns) avec les historiques.
    """
    valid = yields.dropna(subset=["yield_t_ha"])
    hist = {k: g.sort_values("campaign")[["campaign", "yield_t_ha"]].to_numpy()
            for k, g in valid.groupby(["unit_id", "crop"])}
    rows = []
    for unit_id, crop in yields[["unit_id", "crop"]].drop_duplicates().itertuples(index=False):
        h = hist.get((unit_id, crop), np.empty((0, 2)))
        for n in campaigns:
            seg = segment_fn(unit_id, n)
            past = h[(h[:, 0] < n)] if len(h) else h
            if len(past):
                past = past[[segment_fn(unit_id, int(c)) == seg for c in past[:, 0]]]
            vals = past[:, 1] if len(past) else np.array([])
            rows.append({
                "unit_id": unit_id, "crop": crop, "campaign": n,
                "yield_lag1": vals[-1] if len(vals) else np.nan,
                "yield_lag1_age": n - past[-1, 0] if len(vals) else np.nan,
                "yield_mean3": vals[-3:].mean() if len(vals) else np.nan,
                "yield_hist_mean": vals.mean() if len(vals) else np.nan,
                "yield_hist_std": vals.std(ddof=1) if len(vals) > 1 else np.nan,
                "yield_hist_n": float(len(vals)),
            })
    return pd.DataFrame(rows)
