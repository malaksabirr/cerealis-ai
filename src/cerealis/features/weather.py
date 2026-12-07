"""Indicateurs agro-climatiques par UPH, campagne et date de coupure.

Principe anti-fuite : pour une date de coupure c d'une campagne N, seules les
journées <= c sont utilisées ; une phase n'alimente une variable que si elle est
entièrement terminée à la date c. Si la météo n'est pas encore disponible à la
date c (au-delà du dernier jour complet NASA POWER), la ligne est marquée
indisponible au lieu d'être complétée.

Seuils (configurables, params.yaml) :
- jour sec : précipitations < 1 mm (seuil « wet day » des indices ETCCDI) ;
- jour de chaleur : Tmax > 30 °C pendant épiaison/remplissage (stress thermique
  du blé autour de l'anthèse, Porter & Gawith 1999, Eur. J. Agron. 10:23–36,
  qui situent la température maximale létale/critique à l'anthèse vers 31 °C) ;
- jour de gel : Tmin < 0 °C pendant montaison/épiaison.
"""

from __future__ import annotations

import calendar
import re
import unicodedata
from datetime import date

import numpy as np
import pandas as pd

from cerealis.config import load_params, load_units_config

PARAM_MAP = {
    "PRECTOTCORR": "rain", "T2M": "tmean", "T2M_MAX": "tmax", "T2M_MIN": "tmin",
    "ALLSKY_SFC_SW_DWN": "rad", "RH2M": "rh", "GWETROOT": "gwet",
}
SEASON_MONTHS = [9, 10, 11, 12, 1, 2, 3, 4, 5]


def squash(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", text)


# ---------------------------------------------------------------------------
# Pondération spatiale des points météo
# ---------------------------------------------------------------------------
def member_weights(fews_long: pd.DataFrame, points: pd.DataFrame) -> pd.DataFrame:
    """Poids de chaque point (ADM2) dans son UPH = superficie céréalière moyenne
    (valeurs > 0) publiée pour cette province sur `weight_campaigns` (antérieures
    au backtest). Repli documenté : médiane des poids des autres membres."""
    p = load_params()
    lo, hi = p["data"]["weight_campaigns"]
    f = fews_long[(fews_long["indicator"] == "Area Planted") & (fews_long["level"] == "admin2")
                  & fews_long["harvest_year"].between(lo, hi) & (fews_long["value"] > 0)]
    by_prov = f.groupby(["admin_2", "harvest_year"]).value.sum().groupby(level=0).mean()
    area = {squash(k): v for k, v in by_prov.items()}
    pts = points.copy()
    pts["weight_area_ha"] = pts["adm2_name"].map(lambda n: area.get(squash(n), np.nan))
    pts["weight_source"] = np.where(pts["weight_area_ha"].notna(), f"area_mean_{lo}_{hi}", "fallback_median")
    for uid, g in pts.groupby("unit_id"):
        known = g["weight_area_ha"].dropna()
        fill = known.median() if len(known) else 1.0
        pts.loc[g.index, "weight_area_ha"] = g["weight_area_ha"].fillna(fill)
    pts["weight"] = pts["weight_area_ha"] / pts.groupby("unit_id")["weight_area_ha"].transform("sum")
    return pts


def unit_daily(points_daily: pd.DataFrame, weights: pd.DataFrame) -> pd.DataFrame:
    """Météo quotidienne par UPH = moyenne pondérée (poids renormalisés si NaN)."""
    d = points_daily.rename(columns=PARAM_MAP).merge(weights[["adm2_id", "unit_id", "weight"]], on="adm2_id")
    cols = list(PARAM_MAP.values())
    out = []
    for c in cols:
        w = d["weight"].where(d[c].notna())
        tmp = pd.DataFrame({"unit_id": d["unit_id"], "date": d["date"], "wx": d[c] * w, "w": w})
        g = tmp.groupby(["unit_id", "date"]).sum(min_count=1)
        out.append((g["wx"] / g["w"]).rename(c))
    res = pd.concat(out, axis=1).reset_index()
    res[cols] = res[cols].astype("float32")
    return res


# ---------------------------------------------------------------------------
# Campagnes, phases et coupures
# ---------------------------------------------------------------------------
def campaign_of(dates: pd.Series) -> pd.Series:
    """Campagne (année de récolte) d'une date : septembre–décembre → année + 1."""
    return dates.dt.year + (dates.dt.month >= 9).astype(int)


def cutoff_date(campaign: int, cutoff: str) -> date:
    """Date réelle d'une coupure « MM-DD » ; « 02-28 » = dernier jour de février (bissextile incluse)."""
    m, d = (int(x) for x in cutoff.split("-"))
    y = campaign - 1 if m >= 9 else campaign
    if m == 2:
        d = calendar.monthrange(y, 2)[1]
    return date(y, m, d)


def phase_end(campaign: int, months: list[int]) -> date:
    m = months[-1]
    y = campaign - 1 if m >= 9 else campaign
    return date(y, m, calendar.monthrange(y, m)[1])


def season_days(daily: pd.DataFrame) -> pd.DataFrame:
    d = daily.copy()
    d["date"] = pd.to_datetime(d["date"])
    d = d[d["date"].dt.month.isin(SEASON_MONTHS)]
    d["campaign"] = campaign_of(d["date"])
    phases = load_params()["calendar"]["phases"]
    month_to_phase = {m: p for p, ms in phases.items() for m in ms}
    d["phase"] = d["date"].dt.month.map(month_to_phase)
    return d


def feature_names_for_cutoff(cutoff: str) -> list[str]:
    """Liste ordonnée des variables disponibles à une date de coupure."""
    cal = load_params()["calendar"]
    ref = 2001  # année quelconque non bissextile pour comparer des dates intra-campagne
    c_date = cutoff_date(ref, cutoff)
    names = ["rain_cum", "rain_cum_ratio", "dry_days_cum", "gwet_last30", "tmean_last30"]
    for p, months in cal["phases"].items():
        if phase_end(ref, months) <= c_date:
            names += [f"rain_{p}", f"tmean_{p}", f"gwet_{p}"]
            if p in ("heading", "grain_filling"):
                names += [f"heat_days_{p}", f"tmax_{p}", f"rad_{p}"]
            if p in ("stem_elongation", "heading"):
                names += [f"frost_days_{p}"]
            if p in ("sowing", "tillering"):
                names += [f"dry_days_{p}"]
    return names


def compute_features(daily: pd.DataFrame, last_complete: date, cutoffs: list[str] | None = None,
                     campaigns: list[int] | None = None) -> pd.DataFrame:
    """Table (unit_id, campaign, cutoff) → variables météo disponibles à la coupure."""
    cal = load_params()["calendar"]
    cutoffs = cutoffs or cal["cutoffs"]
    d = season_days(daily)
    if campaigns is not None:
        d = d[d["campaign"].isin(campaigns)]
    d["dry"] = (d["rain"] < cal["dry_day_mm"]).astype(float)
    d["heat"] = (d["tmax"] > cal["heat_threshold_c"]).astype(float)
    d["frost"] = (d["tmin"] < cal["frost_threshold_c"]).astype(float)
    frames = []
    for c in cutoffs:
        cd = pd.to_datetime(d["campaign"].map(lambda h, c=c: cutoff_date(int(h), c)))
        sub = d[d["date"] <= cd].assign(_cut=cd[d["date"] <= cd])
        g = sub.groupby(["unit_id", "campaign"])
        base = g.agg(rain_cum=("rain", "sum"), dry_days_cum=("dry", "sum"), n_days=("rain", "size"),
                     last_day=("date", "max"), cut=("_cut", "first"))
        recent = sub[sub["date"] > sub["_cut"] - pd.Timedelta(days=30)].groupby(["unit_id", "campaign"])
        base["gwet_last30"] = recent["gwet"].mean()
        base["tmean_last30"] = recent["tmean"].mean()
        # phases terminées à la date de coupure
        for p, months in cal["phases"].items():
            ends = sub["campaign"].map(lambda h, m=months: phase_end(int(h), m))
            done = sub[(sub["phase"] == p) & (pd.to_datetime(ends) <= sub["_cut"])]
            if done.empty:
                continue
            gp = done.groupby(["unit_id", "campaign"])
            base[f"rain_{p}"] = gp["rain"].sum()
            base[f"tmean_{p}"] = gp["tmean"].mean()
            base[f"gwet_{p}"] = gp["gwet"].mean()
            if p in ("heading", "grain_filling"):
                base[f"heat_days_{p}"] = gp["heat"].sum()
                base[f"tmax_{p}"] = gp["tmax"].mean()
                base[f"rad_{p}"] = gp["rad"].mean()
            if p in ("stem_elongation", "heading"):
                base[f"frost_days_{p}"] = gp["frost"].sum()
            if p in ("sowing", "tillering"):
                base[f"dry_days_{p}"] = gp["dry"].sum()
        base = base.reset_index()
        base["cutoff"] = c
        base["cutoff_date"] = base["campaign"].map(lambda h, c=c: cutoff_date(int(h), c).isoformat())
        base["available"] = pd.to_datetime(base["cutoff_date"]).dt.date <= last_complete
        frames.append(base)
    feats = pd.concat(frames, ignore_index=True)

    # anomalie de cumul vs climatologie de référence (campagnes fixes, antérieures au backtest)
    lo, hi = cal["climatology"]
    clim = (feats[feats["campaign"].between(lo, hi) & feats["available"]]
            .groupby(["unit_id", "cutoff"])["rain_cum"].mean().rename("rain_cum_clim"))
    feats = feats.merge(clim, on=["unit_id", "cutoff"], how="left")
    feats["rain_cum_ratio"] = feats["rain_cum"] / feats["rain_cum_clim"].where(feats["rain_cum_clim"] > 0)

    value_cols = [c for c in feats.columns if c not in
                  ("unit_id", "campaign", "cutoff", "cutoff_date", "available", "last_day", "cut", "n_days")]
    feats.loc[~feats["available"], value_cols] = np.nan
    return feats.drop(columns=["cut"]).sort_values(["unit_id", "campaign", "cutoff"]).reset_index(drop=True)


def monthly(daily: pd.DataFrame) -> pd.DataFrame:
    """Agrégats mensuels par UPH (pages Climate Intelligence / Data Explorer)."""
    cal = load_params()["calendar"]
    d = daily.copy()
    d["date"] = pd.to_datetime(d["date"])
    d["month"] = d["date"].dt.to_period("M").dt.to_timestamp()
    d["dry"] = (d["rain"] < cal["dry_day_mm"]).astype(float)
    d["heat"] = (d["tmax"] > cal["heat_threshold_c"]).astype(float)
    d["frost"] = (d["tmin"] < cal["frost_threshold_c"]).astype(float)
    g = d.groupby(["unit_id", "month"])
    m = g.agg(rain=("rain", "sum"), tmean=("tmean", "mean"), tmax=("tmax", "mean"), tmin=("tmin", "mean"),
              rad=("rad", "mean"), rh=("rh", "mean"), gwet=("gwet", "mean"), dry_days=("dry", "sum"),
              heat_days=("heat", "sum"), frost_days=("frost", "sum"), n_days=("rain", "count")).reset_index()
    days_in_month = m["month"].dt.days_in_month
    m["complete"] = m["n_days"] >= days_in_month
    return m


def units_config_ids() -> list[str]:
    return [u["id"] for u in load_units_config()["units"]]
