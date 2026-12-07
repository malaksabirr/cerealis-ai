"""Écran Overview : KPI, carte, tendance, Top 5, météo, faits saillants — tout calculé."""

from __future__ import annotations

import numpy as np
import pandas as pd

from cerealis.api.services.forecast import national, predict_units, role_info
from cerealis.api.services.twins import national_twins
from cerealis.api.store import Store, nan_to_none
from cerealis.config import T_HA_TO_QX_HA, campaign_label

QX = T_HA_TO_QX_HA
MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]


def fr_num(x: float | None, d: int = 1, signed: bool = False) -> str:
    if x is None:
        return "—"
    s = f"{x:+.{d}f}" if signed else f"{x:.{d}f}"
    return s.replace(".", ",").replace("-", "−")


def fr_date(iso: str | None) -> str:
    if not iso:
        return "—"
    y, m, d = (int(x) for x in iso[:10].split("-"))
    return f"{d} {MONTHS_FR[m - 1]} {y}"
LEGEND_BINS_QX = [5, 10, 15, 20, 25]  # classes de la carte (qx/ha), fixes pour comparer les campagnes
LEGEND_COLORS = ["#E2603B", "#E9A23B", "#E9D24D", "#B8EB62", "#4FD37A", "#14A86B"]


def rain_label(ratio: float | None) -> str:
    if ratio is None:
        return "indisponible"
    if ratio < 0.8:
        return "déficitaire"
    if ratio > 1.2:
        return "excédentaire"
    return "proche de la normale"


def build(store: Store, campaign: int | None, role: str, cutoff: str | None) -> dict:
    crop = store.params["model"]["primary_crop"]
    df, r = predict_units(store, role, crop, campaign, cutoff)
    observed_mode = r.campaign <= store.last_observed
    w = store.ref_area
    df["value_t_ha"] = df["observed_t_ha"] if observed_mode else df["pred_t_ha"]
    names = store.unit_names()

    # --- KPI 1 : rendement national ----------------------------------------------------
    if observed_mode:
        obs = store.yields[(store.yields["crop"] == crop) & store.yields["unit_id"].isin(store.modeled_units())
                           & store.yields["is_valid"]]
        cur = obs[obs["campaign"] == r.campaign]
        nat_value = float(cur["production_t"].sum() / cur["area_ha"].sum()) if len(cur) else None
        prev = obs[obs["campaign"] == r.campaign - 1]
        nat_prev = float(prev["production_t"].sum() / prev["area_ha"].sum()) if len(prev) else None
        method = "Observé : Σ production / Σ superficie des UPH modélisées (source HCP via FEWS NET)."
    else:
        nat_value = national(df, "pred_t_ha", w)
        nat_prev = None
        method = ("Prévision : moyenne des rendements prévus pondérée par la superficie de référence "
                  f"(moyenne des 3 dernières campagnes publiées, jusqu'à {campaign_label(store.last_observed)}).")
    hist_obs = store.yields[(store.yields["crop"] == crop) & store.yields["is_valid"]
                            & store.yields["unit_id"].isin(store.modeled_units())]
    nat_series = (hist_obs.groupby("campaign").apply(lambda g: g["production_t"].sum() / g["area_ha"].sum())
                  .rename("v").reset_index())
    last5 = nat_series[nat_series["campaign"] <= min(r.campaign - 1, store.last_observed)].tail(5)
    ref5 = float(last5["v"].mean()) if len(last5) else None
    prev_val, prev_label = (nat_prev, campaign_label(r.campaign - 1)) if nat_prev is not None else (ref5, "moy. 5 camp.")
    delta = (nat_value / prev_val - 1) * 100 if nat_value and prev_val else None

    # --- KPI 2 : meilleure UPH ------------------------------------------------------------
    valid = df.dropna(subset=["value_t_ha"]).sort_values("value_t_ha", ascending=False)
    top = valid.head(5)
    best = top.iloc[0] if len(top) else None

    # --- KPI 3 : indice pluviométrique (cumul vs normale, pondéré superficie) ---------------
    f = store.features
    fc = f[(f["campaign"] == r.campaign) & (f["cutoff"] == r.cutoff) & f["unit_id"].isin(store.modeled_units())]
    ww = fc["unit_id"].map(w)
    okw = ww.notna() & fc["rain_cum_ratio"].notna()
    rain_ratio = float(np.average(fc.loc[okw, "rain_cum_ratio"], weights=ww[okw])) if okw.any() else None
    rain_mm = float(np.average(fc.loc[okw, "rain_cum"], weights=ww[okw])) if okw.any() else None
    clim_mm = float(np.average(fc.loc[okw, "rain_cum_clim"], weights=ww[okw])) if okw.any() else None

    # --- KPI 4 : production indicative ------------------------------------------------------
    if observed_mode:
        prod = float(cur["production_t"].sum()) if len(cur) else None
        prod_method = "Production publiée (Σ des UPH modélisées)."
        prod_kind = "observed"
    else:
        d2 = df.dropna(subset=["pred_t_ha"])
        prod = float((d2["pred_t_ha"] * d2["unit_id"].map(w)).sum())
        prod_method = ("Ordre de grandeur : Σ rendement prévu × superficie de référence (moyenne des 3 dernières "
                       "campagnes publiées). La superficie réelle de la campagne n'est pas connue à l'avance.")
        prod_kind = "indicative"

    # --- carte -----------------------------------------------------------------------------------
    map_rows = []
    for _, x in df.iterrows():
        hm = x["yield_hist_mean"]
        v = x["value_t_ha"]
        map_rows.append({
            "unit_id": x["unit_id"], "name": x["name"], "region": x["region"],
            "value_qx_ha": nan_to_none(v * QX if pd.notna(v) else None),
            "predicted_qx_ha": nan_to_none(x["pred_t_ha"] * QX if pd.notna(x["pred_t_ha"]) else None),
            "observed_qx_ha": nan_to_none(x["observed_t_ha"] * QX if pd.notna(x["observed_t_ha"]) else None),
            "lower_qx_ha": nan_to_none(x["lower_t_ha"] * QX if pd.notna(x["lower_t_ha"]) else None),
            "upper_qx_ha": nan_to_none(x["upper_t_ha"] * QX if pd.notna(x["upper_t_ha"]) else None),
            "hist_mean_qx_ha": nan_to_none(hm * QX if pd.notna(hm) else None),
            "delta_vs_hist_pct": nan_to_none((v / hm - 1) * 100 if pd.notna(v) and pd.notna(hm) and hm > 0 else None),
            "kind": x["kind"] if not observed_mode else ("observed" if pd.notna(v) else "missing"),
        })
    for _, u in store.units[~store.units["modeled"]].iterrows():
        map_rows.append({"unit_id": u["unit_id"], "name": u["name"], "region": u["region"], "value_qx_ha": None,
                         "kind": "not_modeled", "note": nan_to_none(u["exclusion_reason"])})

    # --- tendance : observé vs prédit (backtest OOS) + prévisions ------------------------------
    ev = store.evaluation.get("national", {})
    champ, chall = store.bundle.champion.name, store.bundle.roles.get("challenger")
    model_name = store.bundle.role(role).name
    test = store.train_summary["protocol"]["test_campaigns"]
    trend = []
    for rec in ev.get(model_name, []):
        if rec["fold"] in test:
            trend.append({"campaign": rec["fold"], "label": campaign_label(rec["fold"]),
                          "observed_qx_ha": rec["observed_t_ha"] * QX, "predicted_qx_ha": rec["predicted_t_ha"] * QX,
                          "kind": "backtest"})
    for c in range(store.last_observed + 1, store.current_campaign + 1):
        try:
            dfc, rc = predict_units(store, role, crop, c, None)
        except Exception:  # noqa: BLE001 — campagne sans météo : point omis
            continue
        v = national(dfc, "pred_t_ha", w)
        trend.append({"campaign": c, "label": campaign_label(c), "observed_qx_ha": None,
                      "predicted_qx_ha": nan_to_none(v * QX if v else None), "kind": "forecast", "cutoff": rc.cutoff})

    # --- impact météo : mensuel campagne vs normale --------------------------------------------
    m = store.monthly
    mm = m[m["unit_id"].isin(store.modeled_units())].copy()
    mm["campaign"] = mm["month"].dt.year + (mm["month"].dt.month >= 9).astype(int)
    mm = mm[(mm["campaign"] == r.campaign) & (mm["month"].dt.month.isin([9, 10, 11, 12, 1, 2, 3, 4, 5]))
            & (mm["month"] <= pd.Timestamp(r.cutoff_date))]
    clim = store.climatology_monthly.reset_index()
    monthly = []
    for month, g in mm.groupby("month"):
        wg = g["unit_id"].map(w)
        c = clim[clim["cal_month"] == month.month].set_index("unit_id")["rain"]
        cw = g["unit_id"].map(c)
        ok = wg.notna() & cw.notna()
        monthly.append({"month": month.strftime("%Y-%m"), "label": month.strftime("%b").capitalize(),
                        "rain_mm": float(np.average(g.loc[ok, "rain"], weights=wg[ok])),
                        "clim_mm": float(np.average(cw[ok], weights=wg[ok])), "complete": bool(g["complete"].all())})
    heat = fc.get("heat_days_grain_filling")
    impact = None
    if chall is not None and not observed_mode:
        try:
            dch, _ = predict_units(store, "challenger", crop, r.campaign, r.cutoff)
            dcm, _ = predict_units(store, "champion", crop, r.campaign, r.cutoff)
            a, b = national(dch, "pred_t_ha", w), national(dcm, "pred_t_ha", w)
            k = f"{crop}|{r.cutoff}"
            ch_mae = store.bundle.roles["challenger"].backtest.get(k, {}).get("test", {}).get("mae_qx_ha")
            ref_mae = store.bundle.roles["challenger"].backtest.get(k, {}).get("baseline_hist_mean_test", {}).get("mae_qx_ha")
            impact = {"value_pct": (a / b - 1) * 100 if a and b else None, "challenger_qx_ha": a * QX if a else None,
                      "reference_qx_ha": b * QX if b else None, "cutoff": r.cutoff,
                      "challenger_backtest_mae_qx_ha": ch_mae, "reference_backtest_mae_qx_ha": ref_mae,
                      "reliable": bool(ch_mae is not None and ref_mae is not None and ch_mae < ref_mae),
                      "method": "Écart entre la prévision du modèle météo (challenger) et la référence historique "
                                "(champion), au niveau national. Association statistique, pas un effet causal. "
                                "Fiable seulement si, à cette date de coupure, le challenger bat la référence au backtest."}
        except Exception:  # noqa: BLE001
            impact = None

    # --- faits saillants (calculés) -----------------------------------------------------------
    insights = []
    if rain_ratio is not None:
        insights.append({"id": "rain", "tone": "positive" if rain_ratio >= 1 else "negative",
                         "text": f"Cumul de pluie au {fr_date(r.cutoff_date)} : {fr_num(rain_ratio * 100, 0)} % de la normale "
                                 f"1981-2010 ({rain_label(rain_ratio)}), pondéré par la superficie.",
                         "link": "/climate"})
    # « au-dessus de la moyenne » n'a de sens que pour des valeurs observées ou un modèle météo
    base_like = store.bundle.role(role).spec.get("column") == "yield_hist_mean"
    src_df, src_lab = (valid, "observées") if observed_mode else (None, None)
    if not observed_mode and not base_like:
        src_df, src_lab = valid, f"prévues ({role})"
    elif not observed_mode and chall is not None:
        try:
            dch2, _ = predict_units(store, "challenger", crop, r.campaign, r.cutoff)
            src_df = dch2.dropna(subset=["pred_t_ha"]).assign(value_t_ha=lambda d: d["pred_t_ha"])
            src_lab = "selon le challenger météo"
        except Exception:  # noqa: BLE001
            src_df = None
    if src_df is not None and len(src_df):
        above = src_df[src_df["yield_hist_mean"].notna() & (src_df["value_t_ha"] > src_df["yield_hist_mean"])]
        insights.append({"id": "above_hist", "tone": "positive" if len(above) >= len(src_df) / 2 else "negative",
                         "text": f"{len(above)} UPH sur {len(src_df)} au-dessus de leur moyenne historique ({src_lab}).",
                         "link": "/map"})
    if delta is not None:
        insights.append({"id": "national", "tone": "positive" if delta >= 0 else "negative",
                         "text": f"Rendement national {'observé' if observed_mode else 'prévu'} : "
                                 f"{fr_num(nat_value * QX)} qx/ha ({fr_num(delta, 1, True)} % vs {prev_label}).",
                         "link": "/forecast"})
    tw = national_twins(store, r.campaign, r.cutoff, k=1)
    if tw.get("twins"):
        t = tw["twins"][0]
        yv = f"{fr_num(t['observed_qx_ha'])} qx/ha observés" if t.get("observed_qx_ha") else "rendement non publié"
        insights.append({"id": "twin", "tone": "neutral",
                         "text": f"Campagne climatiquement la plus proche (national, au {fr_date(r.cutoff_date)}) : "
                                 f"{t['label']} — {yv}.", "link": "/climate"})
    mi = role_info(store, role, crop, r.cutoff)
    if mi["test_mae_qx_ha"] is not None:
        insights.append({"id": "model", "tone": "neutral",
                         "text": f"Fiabilité ({role}) : MAE backtest 2018-19→2022-23 = {fr_num(mi['test_mae_qx_ha'])} "
                                 f"qx/ha (référence moyenne historique {fr_num(mi['baseline_test_mae_qx_ha'])}).",
                         "link": "/performance"})

    return {
        "campaign": {"campaign": r.campaign, "label": campaign_label(r.campaign), "status": r.status},
        "cutoff": r.cutoff, "cutoff_date": r.cutoff_date, "role": role, "mode": "observed" if observed_mode else "forecast",
        "data_status": "real",
        "kpis": {
            "national_yield": {"value_qx_ha": nan_to_none(nat_value * QX if nat_value else None),
                               "kind": "observed" if observed_mode else "forecast",
                               "previous_value_qx_ha": nan_to_none(prev_val * QX if prev_val else None),
                               "previous_label": prev_label, "delta_pct": nan_to_none(delta), "method": method,
                               "series": [{"label": campaign_label(int(c)), "value_qx_ha": float(v * QX)}
                                          for c, v in nat_series.tail(8).itertuples(index=False)]},
            "top_unit": None if best is None else {"unit_id": best["unit_id"], "name": names[best["unit_id"]],
                                                   "value_qx_ha": float(best["value_t_ha"] * QX)},
            "rain_index": {"ratio_pct": nan_to_none(rain_ratio * 100 if rain_ratio else None),
                           "label": rain_label(rain_ratio), "rain_cum_mm": nan_to_none(rain_mm),
                           "clim_mm": nan_to_none(clim_mm), "through": r.cutoff_date,
                           "method": "Cumul de pluie NASA POWER du 1er sept. à la coupure / moyenne 1981-82→2009-10 "
                                     "du même cumul ; moyenne pondérée par la superficie de référence. Classes : "
                                     "< 80 % déficitaire, > 120 % excédentaire."},
            "production": {"value_mt": nan_to_none(prod / 1e6 if prod else None), "kind": prod_kind,
                           "method": prod_method},
        },
        "map": map_rows,
        "legend": {"bins_qx_ha": LEGEND_BINS_QX, "colors": LEGEND_COLORS, "unit": "qx/ha"},
        "trend": trend,
        "top5": [{"unit_id": x["unit_id"], "name": names[x["unit_id"]], "value_qx_ha": float(x["value_t_ha"] * QX),
                  "hist_mean_qx_ha": nan_to_none(x["yield_hist_mean"] * QX)} for _, x in top.iterrows()],
        "weather": {"rain_ratio_pct": nan_to_none(rain_ratio * 100 if rain_ratio else None),
                    "label": rain_label(rain_ratio), "monthly": monthly, "through": r.cutoff_date,
                    "heat_days_grain_filling": nan_to_none(float(np.average(heat[okw], weights=ww[okw])))
                    if heat is not None and heat.notna().any() and okw.any() else None,
                    "impact": impact},
        "insights": insights,
        "model": mi,
        "champion_model": champ,
        "challenger_model": chall.name if chall is not None else None,
        "freshness": {"stats_through": campaign_label(store.last_observed),
                      "weather_through": str(store.weather_through)},
    }
