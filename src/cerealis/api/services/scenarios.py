"""What-if climat : perturbation de la météo quotidienne RÉELLE de la campagne, puis
recalcul des indicateurs et nouvelle prévision avec le même modèle.

Analyse de sensibilité du modèle — ni prévision météorologique, ni preuve causale.
Les modèles à arbres ne peuvent pas extrapoler au-delà des valeurs vues à
l'entraînement : la réponse peut saturer pour des perturbations extrêmes.
"""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd

from cerealis.api.services.forecast import ForecastError, resolve
from cerealis.api.store import Store, nan_to_none
from cerealis.config import T_HA_TO_QX_HA, campaign_label
from cerealis.features.weather import compute_features
from cerealis.models.bundle import key

PRESETS = {
    "dry_winter": {"label": "Hiver sec", "rain_pct": {"12": -40, "1": -40, "2": -40}, "temp_c": 0.0},
    "dry_spring": {"label": "Printemps sec", "rain_pct": {"3": -50, "4": -50, "5": -50}, "temp_c": 0.0},
    "heat_wave": {"label": "Vague de chaleur printanière", "rain_pct": {}, "temp_c_months": {"4": 3.0, "5": 3.0}},
    "wet_season": {"label": "Campagne humide", "rain_pct": {m: 25 for m in ("10", "11", "12", "1", "2", "3")}},
    "warmer": {"label": "+1,5 °C sur la campagne", "rain_pct": {}, "temp_c": 1.5},
}
DISCLAIMER = ("Analyse de sensibilité : la météo réelle de la campagne est modifiée puis le modèle recalcule sa "
              "prévision. Ce n'est ni une prévision météorologique ni une preuve d'effet causal ; les modèles "
              "statistiques reflètent des associations historiques et peuvent saturer hors du domaine observé.")


def apply_perturbation(daily: pd.DataFrame, rain_pct: float, temp_c: float, rain_months: dict | None,
                       temp_months: dict | None) -> pd.DataFrame:
    d = daily.copy()
    m = d["date"].dt.month.astype(str)
    rain_factor = pd.Series(1 + rain_pct / 100.0, index=d.index)
    for mo, pct in (rain_months or {}).items():
        rain_factor[m == str(mo)] *= 1 + pct / 100.0
    d["rain"] = (d["rain"] * rain_factor).clip(lower=0)
    shift = pd.Series(float(temp_c), index=d.index)
    for mo, dt in (temp_months or {}).items():
        shift[m == str(mo)] += dt
    for c in ("tmean", "tmax", "tmin"):
        d[c] = d[c] + shift
    return d


def run(store: Store, unit_id: str, campaign: int | None, crop: str, cutoff: str | None, role: str,
        rain_pct: float, temp_c: float, preset: str | None) -> dict:
    r = resolve(store, campaign, cutoff)
    if not store.unit_exists(unit_id) or unit_id not in store.modeled_units():
        raise ForecastError(f"UPH {unit_id!r} inconnue ou non modélisée", 404)
    rm = store.bundle.role(role)
    est = rm.models.get(key(crop, r.cutoff))
    if est is None:
        raise ForecastError(f"culture {crop!r} non modélisée", 404)
    rain_months, temp_months, label = None, None, "Personnalisé"
    if preset:
        if preset not in PRESETS:
            raise ForecastError(f"preset inconnu {preset!r} ({sorted(PRESETS)})", 422)
        p = PRESETS[preset]
        rain_months, temp_months, label = p.get("rain_pct"), p.get("temp_c_months"), p["label"]
        temp_c = temp_c + p.get("temp_c", 0.0)

    base_row = store.rows(crop, r.cutoff, r.campaign, [unit_id])
    if base_row.empty or not bool(base_row["has_history"].iloc[0]):
        raise ForecastError("historique provincial insuffisant pour cette UPH", 409)
    start = pd.Timestamp(date(r.campaign - 1, 9, 1))
    end = pd.Timestamp(r.cutoff_date)
    dly = store.daily[(store.daily["unit_id"] == unit_id) & store.daily["date"].between(start, end)]
    pert = apply_perturbation(dly, rain_pct, temp_c, rain_months, temp_months)
    f = compute_features(pert, end.date(), cutoffs=[r.cutoff], campaigns=[r.campaign])
    clim = store.features.loc[(store.features["unit_id"] == unit_id) & (store.features["cutoff"] == r.cutoff)
                              & (store.features["campaign"] == r.campaign), "rain_cum_clim"]
    f["rain_cum_ratio"] = f["rain_cum"] / float(clim.iloc[0]) if len(clim) and clim.iloc[0] > 0 else np.nan
    scen_row = base_row.copy()
    for c in rm.weather_features[key(crop, r.cutoff)]:
        if c in f.columns:
            scen_row[c] = f[c].to_numpy()
    y0 = float(est.predict(base_row)[0])
    y1 = float(est.predict(scen_row)[0])
    changed = []
    for c in rm.weather_features[key(crop, r.cutoff)]:
        a, b = base_row[c].iloc[0], scen_row[c].iloc[0]
        if pd.notna(a) and pd.notna(b) and not np.isclose(float(a), float(b), rtol=1e-5, atol=1e-6):
            changed.append({"feature": c, "baseline": float(a), "scenario": float(b)})
    weather_sensitive = rm.spec.get("family") != "baseline"
    return {
        "unit_id": unit_id, "unit_name": store.unit_names()[unit_id], "campaign": r.campaign,
        "label": campaign_label(r.campaign), "cutoff": r.cutoff, "cutoff_date": r.cutoff_date, "crop": crop,
        "role": role, "model": rm.name, "scenario": {"preset": preset, "label": label, "rain_pct": rain_pct,
                                                     "temp_c": temp_c, "rain_months_pct": rain_months,
                                                     "temp_months_c": temp_months},
        "baseline_qx_ha": y0 * T_HA_TO_QX_HA, "scenario_qx_ha": y1 * T_HA_TO_QX_HA,
        "delta_qx_ha": (y1 - y0) * T_HA_TO_QX_HA, "delta_pct": nan_to_none((y1 / y0 - 1) * 100 if y0 > 0 else None),
        "changed_features": changed[:15], "weather_sensitive": weather_sensitive,
        "note": None if weather_sensitive else "Le modèle de ce rôle n'utilise pas la météo : réponse nulle par "
                                               "construction. Utiliser le rôle challenger pour la sensibilité.",
        "disclaimer": DISCLAIMER,
    }
