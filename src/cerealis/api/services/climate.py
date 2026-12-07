"""Climate Intelligence : séries de campagne vs normale, cumul quotidien, phases."""

from __future__ import annotations

from datetime import date

import numpy as np
import pandas as pd

from cerealis.api.services.forecast import ForecastError
from cerealis.api.store import Store, nan_to_none
from cerealis.config import campaign_label
from cerealis.features.weather import season_days

PHASE_INFO = {
    "soil_prep": "Préparation du sol", "sowing": "Semis / levée", "tillering": "Tallage",
    "stem_elongation": "Montaison", "heading": "Épiaison / floraison", "grain_filling": "Remplissage du grain",
}


def phases(store: Store, campaign: int) -> list[dict]:
    out = []
    for p, months in store.params["calendar"]["phases"].items():
        y0 = campaign - 1 if months[0] >= 9 else campaign
        y1 = campaign - 1 if months[-1] >= 9 else campaign
        start = date(y0, months[0], 1)
        end = (pd.Timestamp(date(y1, months[-1], 1)) + pd.offsets.MonthEnd(0)).date()
        out.append({"phase": p, "label": PHASE_INFO[p], "start": start.isoformat(), "end": end.isoformat(),
                    "months": months})
    return out


def series(store: Store, unit_id: str | None, campaign: int) -> dict:
    store.require()
    units = [unit_id] if unit_id else store.modeled_units()
    if unit_id and not store.unit_exists(unit_id):
        raise ForecastError(f"UPH {unit_id!r} inconnue", 404)
    w = store.ref_area.reindex(units).fillna(0) if not unit_id else pd.Series({unit_id: 1.0})
    if w.sum() <= 0:
        w = pd.Series(1.0, index=units)
    m = store.monthly[store.monthly["unit_id"].isin(units)].copy()
    m["campaign"] = m["month"].dt.year + (m["month"].dt.month >= 9).astype(int)
    m = m[(m["campaign"] == campaign) & m["month"].dt.month.isin([9, 10, 11, 12, 1, 2, 3, 4, 5])]
    clim = store.climatology_monthly.reset_index()
    clim = clim[clim["unit_id"].isin(units)]
    cols = ["rain", "tmean", "tmax", "tmin", "gwet", "heat_days", "dry_days", "frost_days", "rad"]

    def wavg(df: pd.DataFrame, col: str) -> float | None:
        ww = df["unit_id"].map(w)
        ok = ww.notna() & df[col].notna() & (ww > 0)
        return float(np.average(df.loc[ok, col], weights=ww[ok])) if ok.any() else None

    monthly = []
    for month, g in m.groupby("month"):
        c = clim[clim["cal_month"] == month.month]
        row = {"month": month.strftime("%Y-%m"), "label": month.strftime("%b %Y"),
               "complete": bool(g["complete"].all())}
        for col in cols:
            row[col] = wavg(g, col)
            row[f"{col}_clim"] = wavg(c, col)
        monthly.append(row)

    # cumul quotidien de pluie vs climatologie (même jour de campagne)
    d = store.daily[store.daily["unit_id"].isin(units)]
    d = season_days(d[d["date"] >= pd.Timestamp(date(1981, 9, 1))])
    d["w"] = d["unit_id"].map(w)
    d["rw"] = d["rain"] * d["w"]
    daily = d.groupby(["campaign", "date"]).agg(rw=("rw", "sum"), w=("w", "sum")).reset_index()
    daily["rain"] = daily["rw"] / daily["w"]
    daily["doy"] = daily.groupby("campaign").cumcount()
    daily["cum"] = daily.groupby("campaign")["rain"].cumsum()
    lo, hi = store.params["calendar"]["climatology"]
    ref = daily[daily["campaign"].between(lo, hi)].groupby("doy")["cum"]
    env = pd.DataFrame({"clim_mean": ref.mean(), "clim_p10": ref.quantile(0.1), "clim_p90": ref.quantile(0.9)})
    cur = daily[daily["campaign"] == campaign].set_index("doy")
    cum = []
    for doy, e in env.iterrows():
        dt = date(campaign - 1, 9, 1) + pd.Timedelta(days=int(doy))
        if dt > date(campaign, 5, 31):
            break
        cum.append({"date": dt.isoformat(), "doy": int(doy),
                    "cum_mm": nan_to_none(float(cur["cum"].get(doy))) if doy in cur.index else None,
                    "clim_mean_mm": float(e["clim_mean"]), "clim_p10_mm": float(e["clim_p10"]),
                    "clim_p90_mm": float(e["clim_p90"])})

    f = store.features
    cuts = store.available_cutoffs(campaign)
    indicators = {}
    if cuts:
        fc = f[(f["campaign"] == campaign) & (f["cutoff"] == cuts[-1]) & f["unit_id"].isin(units)]
        for col in [c for c in fc.columns if c.startswith(("rain_", "dry_", "heat_", "frost_", "gwet_", "tmax_",
                                                            "tmean_", "rad_"))]:
            indicators[col] = wavg(fc, col) if fc[col].notna().any() else None
    return {"unit_id": unit_id, "scope": "uph" if unit_id else "national (pondéré superficie de référence)",
            "campaign": campaign, "label": campaign_label(campaign), "monthly": monthly, "cumulative": cum,
            "phases": phases(store, campaign), "indicators": indicators,
            "indicators_cutoff": cuts[-1] if cuts else None, "weather_through": str(store.weather_through),
            "thresholds": {"heat_c": store.params["calendar"]["heat_threshold_c"],
                           "frost_c": store.params["calendar"]["frost_threshold_c"],
                           "dry_day_mm": store.params["calendar"]["dry_day_mm"]},
            "climatology": f"campagnes {lo - 1}-{str(lo)[-2:]} → {hi - 1}-{str(hi)[-2:]}",
            "source": "NASA POWER (communauté AG), moyenne pondérée des points ADM2 de l'UPH"}
