"""Campagnes jumelles : similarité climatique mesurée et traçable.

Méthode : pour une UPH (ou le niveau national pondéré) et une date de coupure, on
compare la campagne cible aux campagnes ANTÉRIEURES disposant de la météo à la même
coupure, sur les variables climatiques disponibles à cette date. Chaque variable
est standardisée (z-score) sur l'ensemble des campagnes candidates ; distance =
racine de la moyenne des écarts au carré (RMS des z). Aucune donnée n'est
complétée : une variable manquante pour la cible est exclue du calcul.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from cerealis.api.store import Store, nan_to_none
from cerealis.config import T_HA_TO_QX_HA, campaign_label
from cerealis.features.weather import feature_names_for_cutoff

LIMITS = [
    "Similarité calculée sur des agrégats météo NASA POWER (≈ 0,5°), pas sur l'état réel des cultures.",
    "Peu de campagnes candidates (≈ 25–45) : la « plus proche » peut rester éloignée (voir la distance).",
    "Deux campagnes climatiquement proches peuvent avoir des rendements différents (variétés, superficies, "
    "irrigation, ravageurs, prix) : les jumelles éclairent, elles ne prédisent pas.",
]


def _vars(cutoff: str) -> list[str]:
    return [v for v in feature_names_for_cutoff(cutoff) if v != "rain_cum_ratio"]


def _rank(target: pd.Series, cands: pd.DataFrame, variables: list[str], k: int) -> tuple[pd.DataFrame, list[str]]:
    used = [v for v in variables if pd.notna(target.get(v)) and cands[v].notna().sum() >= 5]
    c = cands[used].astype(float)
    t = target[used].astype(float)
    mu, sd = c.mean(), c.std(ddof=0).replace(0, np.nan)
    z_c = (c - mu) / sd
    z_t = (t - mu) / sd
    diff = z_c - z_t
    dist = np.sqrt((diff**2).mean(axis=1, skipna=True))
    out = cands.assign(distance=dist).dropna(subset=["distance"]).sort_values("distance").head(k)
    out = out.join(diff.add_prefix("dz_"))
    return out, used


def unit_twins(store: Store, unit_id: str, campaign: int, cutoff: str, k: int = 5) -> dict:
    f = store.features
    uf = f[(f["unit_id"] == unit_id) & (f["cutoff"] == cutoff) & f["available"]].set_index("campaign")
    if campaign not in uf.index:
        return {"twins": [], "error": "météo indisponible à cette coupure"}
    variables = _vars(cutoff)
    target = uf.loc[campaign]
    cands = uf[uf.index < campaign]
    if len(cands) < 5:
        return {"twins": [], "error": "moins de 5 campagnes antérieures disponibles"}
    ranked, used = _rank(target, cands, variables, k)
    y = store.yields[(store.yields["unit_id"] == unit_id) & (store.yields["crop"] == "cereals")].set_index("campaign")
    twins = []
    for c, row in ranked.iterrows():
        obs = y["yield_t_ha"].get(c) if c in y.index else None
        twins.append({"campaign": int(c), "label": campaign_label(int(c)), "distance": float(row["distance"]),
                      "observed_qx_ha": nan_to_none(obs * T_HA_TO_QX_HA if obs is not None and pd.notna(obs) else None),
                      "variables": [{"feature": v, "target": nan_to_none(float(target[v])),
                                     "twin": nan_to_none(float(row[v])), "dz": nan_to_none(float(row[f"dz_{v}"]))}
                                    for v in used]})
    yields_known = [t["observed_qx_ha"] for t in twins if t["observed_qx_ha"] is not None]
    return {"unit_id": unit_id, "campaign": campaign, "label": campaign_label(campaign), "cutoff": cutoff,
            "method": "z-scores sur les campagnes antérieures candidates ; distance RMS ; k plus proches",
            "variables": used, "n_candidates": int(len(cands)), "twins": twins,
            "twin_yield_mean_qx_ha": float(np.mean(yields_known)) if yields_known else None,
            "limits": LIMITS}


def national_twins(store: Store, campaign: int, cutoff: str, k: int = 3) -> dict:
    """Niveau national : variables moyennées par campagne, pondérées par la superficie de référence."""
    f = store.features
    f = f[(f["cutoff"] == cutoff) & f["available"] & f["unit_id"].isin(store.modeled_units())]
    w = f["unit_id"].map(store.ref_area).fillna(0)
    variables = _vars(cutoff)
    agg = (f[variables].mul(w, axis=0).groupby(f["campaign"]).sum()
           .div(w.groupby(f["campaign"]).sum(), axis=0))
    if campaign not in agg.index:
        return {"twins": []}
    cands = agg[agg.index < campaign]
    if len(cands) < 5:
        return {"twins": []}
    ranked, used = _rank(agg.loc[campaign], cands, variables, k)
    y = store.yields[(store.yields["crop"] == "cereals") & store.yields["is_valid"]
                     & store.yields["unit_id"].isin(store.modeled_units())]
    nat = y.groupby("campaign").apply(lambda g: g["production_t"].sum() / g["area_ha"].sum())
    return {"campaign": campaign, "cutoff": cutoff, "variables": used,
            "twins": [{"campaign": int(c), "label": campaign_label(int(c)), "distance": float(r["distance"]),
                       "observed_qx_ha": nan_to_none(float(nat[c] * T_HA_TO_QX_HA)) if c in nat.index else None}
                      for c, r in ranked.iterrows()], "limits": LIMITS}
