"""Prévisions par UPH : rôle (champion/challenger), culture, campagne, coupure.

- Campagne publiée (≤ dernière campagne de la source) : on ne montre que des
  prédictions HORS ÉCHANTILLON issues du backtest (si la campagne y figure) ;
  jamais de prédiction in-sample présentée comme prévision.
- Campagne non publiée : modèle final (entraîné jusqu'à la dernière campagne
  publiée), météo disponible jusqu'à la coupure.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from cerealis.api.store import Store, nan_to_none
from cerealis.config import T_HA_TO_QX_HA, campaign_label
from cerealis.models.bundle import key
from cerealis.models.estimators import LagBaseline, PanelRegressor

FAMILY_LABELS = {
    "rain": "Pluie", "dry_days": "Jours secs", "gwet": "Humidité du sol", "heat_days": "Jours de chaleur",
    "frost_days": "Jours de gel", "tmax": "Température max.", "tmean": "Température moy.", "rad": "Rayonnement",
}
PHASE_LABELS = {
    "soil_prep": "préparation (sept.–oct.)", "sowing": "semis (nov.–déc.)", "tillering": "tallage (janv.–févr.)",
    "stem_elongation": "montaison (mars)", "heading": "épiaison (avr.)", "grain_filling": "remplissage (mai)",
    "cum": "depuis le 1er sept.", "cum_ratio": "cumul vs normale", "last30": "30 derniers jours",
}


class ForecastError(ValueError):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def feature_label(name: str) -> str:
    for fam, lab in sorted(FAMILY_LABELS.items(), key=lambda kv: -len(kv[0])):
        if name.startswith(fam + "_"):
            rest = name[len(fam) + 1:]
            return f"{lab} — {PHASE_LABELS.get(rest, rest)}"
    return {"campaign_index": "Tendance temporelle"}.get(name, name)


def feature_family(name: str) -> str:
    for fam, lab in sorted(FAMILY_LABELS.items(), key=lambda kv: -len(kv[0])):
        if name.startswith(fam + "_"):
            return lab
    return "Tendance" if name == "campaign_index" else "Autre"


@dataclass
class Resolved:
    campaign: int
    cutoff: str
    cutoff_date: str | None
    status: str


def resolve(store: Store, campaign: int | None, cutoff: str | None) -> Resolved:
    store.require()
    campaign = campaign or store.current_campaign
    if campaign < int(store.meta["first_campaign"]) or campaign > store.current_campaign:
        raise ForecastError(f"campagne {campaign} hors plage [{store.meta['first_campaign']}, "
                            f"{store.current_campaign}]", 404)
    cuts = store.available_cutoffs(campaign)
    if not cuts:
        raise ForecastError(f"aucune météo disponible pour {campaign_label(campaign)}", 409)
    if cutoff is None:
        cutoff = cuts[-1]
    if cutoff not in store.params["calendar"]["cutoffs"]:
        raise ForecastError(f"coupure inconnue {cutoff!r} (valeurs : {store.params['calendar']['cutoffs']})", 422)
    if cutoff not in cuts:
        raise ForecastError(f"météo non disponible au {cutoff} pour {campaign_label(campaign)} "
                            f"(dernière date complète : {store.weather_through})", 409)
    f = store.features
    cd = f.loc[(f["campaign"] == campaign) & (f["cutoff"] == cutoff), "cutoff_date"]
    return Resolved(campaign, cutoff, cd.iloc[0] if len(cd) else None, store.campaign_status(campaign))


def predict_units(store: Store, role: str, crop: str, campaign: int | None = None, cutoff: str | None = None,
                  unit_ids: list[str] | None = None) -> tuple[pd.DataFrame, Resolved]:
    r = resolve(store, campaign, cutoff)
    try:
        rm = store.bundle.role(role)
    except KeyError as exc:
        raise ForecastError(str(exc), 404) from exc
    k = key(crop, r.cutoff)
    if k not in rm.models:
        raise ForecastError(f"culture {crop!r} non modélisée", 404)
    units = unit_ids or store.modeled_units()
    rows = store.rows(crop, r.cutoff, r.campaign, units)
    names = store.unit_names()
    region = store.units.set_index("unit_id")["region"]
    out = rows[["unit_id", "campaign", "yield_t_ha", "is_valid", "yield_hist_mean", "yield_lag1", "yield_mean3",
                "yield_hist_n", "area_ha", "has_history", "available"]].copy()
    out["name"] = out["unit_id"].map(names)
    out["region"] = out["unit_id"].map(region)
    out["pred_t_ha"] = np.nan
    out["lower_t_ha"] = np.nan
    out["upper_t_ha"] = np.nan
    if r.campaign <= store.last_observed:
        g = store.role_grid
        bt = g[(g["role"] == role) & (g["crop"] == crop) & (g["cutoff"] == r.cutoff) & (g["fold"] == r.campaign)]
        out = out.merge(bt[["unit_id", "y_pred"]], on="unit_id", how="left")
        out["pred_t_ha"] = out["y_pred"]
        iv = store.intervals
        iv = iv[(iv["role"] == role) & (iv["crop"] == crop) & (iv["cutoff"] == r.cutoff) & (iv["fold"] == r.campaign)]
        if len(iv) and rm.conformal.get(k, {}).get("calibrated"):
            out = out.merge(iv[["unit_id", "lower", "upper"]], on="unit_id", how="left")
            out["lower_t_ha"], out["upper_t_ha"] = out["lower"], out["upper"]
        out["kind"] = np.where(out["pred_t_ha"].notna(), "backtest", "observed_only")
    else:
        ok = out["has_history"] & out["available"]
        if ok.any():
            X = rows[ok.to_numpy()]
            yhat = rm.predict(crop, r.cutoff, X)
            out.loc[ok, "pred_t_ha"] = yhat
            iv = rm.interval(crop, r.cutoff, X, yhat, store.bundle.min_scale)
            if iv is not None:
                out.loc[ok, "lower_t_ha"], out.loc[ok, "upper_t_ha"] = iv
        out["kind"] = np.where(ok, "forecast", "insufficient_history")
    out["observed_t_ha"] = out["yield_t_ha"].where(out["is_valid"] & (out["campaign"] <= store.last_observed))
    return out, r


def national(df: pd.DataFrame, value_col: str, weights: pd.Series) -> float | None:
    d = df.dropna(subset=[value_col])
    w = d["unit_id"].map(weights)
    ok = w.notna() & (w > 0)
    if not ok.any():
        return None
    return float(np.average(d.loc[ok, value_col], weights=w[ok]))


def role_info(store: Store, role: str, crop: str, cutoff: str) -> dict:
    rm = store.bundle.role(role)
    k = key(crop, cutoff)
    bt = rm.backtest.get(k, {})
    conf = rm.conformal.get(k, {})
    return {
        "role": role, "model": rm.name, "family": rm.spec.get("family"), "target_mode": rm.spec.get("target_mode"),
        "registry_version": store.registry.get("champion_version"),
        "trained_through": campaign_label(store.bundle.trained_through),
        "test_mae_qx_ha": nan_to_none(bt.get("test", {}).get("mae_qx_ha")),
        "baseline_test_mae_qx_ha": nan_to_none(bt.get("baseline_hist_mean_test", {}).get("mae_qx_ha")),
        "interval": {"level": conf.get("level"), "calibrated": bool(conf.get("calibrated")),
                     "empirical_coverage": nan_to_none(conf.get("empirical_coverage")),
                     "mean_width_qx_ha": nan_to_none(conf.get("mean_width_qx_ha"))},
    }


def explain(store: Store, role: str, crop: str, row: pd.DataFrame) -> dict:
    """Explication locale. Baseline : composition de la moyenne. Modèle : contribution
    par ablation — écart de prévision quand une variable est remplacée par sa médiane
    d'entraînement (valeur apprise par l'imputeur). Non additif, non causal."""
    rm = store.bundle.role(role)
    est = rm.models[key(crop, row["cutoff"].iloc[0])]
    if isinstance(est, LagBaseline):
        return {"method": "baseline", "description":
                f"Prévision = {est.column} : moyenne des rendements publiés des campagnes antérieures "
                f"(n = {int(row['yield_hist_n'].iloc[0])}), sans variable météo.", "contributions": []}
    if not isinstance(est, PanelRegressor):
        return {"method": "none", "description": "Explication indisponible pour ce type de modèle.", "contributions": []}
    imp = est.model_.named_steps["impute"]
    med = dict(zip(est.features, imp.statistics_, strict=True))
    feats = [f for f in est.features if not f.startswith("yield_")]
    # une seule prédiction groupée : ligne d'origine + une ligne ablatée par variable
    batch = pd.concat([row] * (len(feats) + 1), ignore_index=True)
    for i, f in enumerate(feats, start=1):
        batch.loc[i, f] = med[f]
    preds = est.predict(batch)
    base = float(preds[0])
    contribs = []
    for i, f in enumerate(feats, start=1):
        contribs.append({"feature": f, "label": feature_label(f), "family": feature_family(f),
                         "value": nan_to_none(float(row[f].iloc[0])) if f in row else None,
                         "reference": float(med[f]), "delta_qx_ha": (base - float(preds[i])) * T_HA_TO_QX_HA})
    contribs.sort(key=lambda c: -abs(c["delta_qx_ha"]))
    return {"method": "ablation_median", "description":
            "Contribution = prévision − prévision avec la variable remplacée par sa médiane d'entraînement. "
            "Mesure la sensibilité du modèle (association), pas une causalité ; contributions non additives.",
            "prediction_qx_ha": base * T_HA_TO_QX_HA, "contributions": contribs[:12]}
