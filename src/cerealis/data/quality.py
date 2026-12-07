"""Rapport qualité des données (JSON) — manquants, doublons, unités, valeurs
impossibles, couverture campagnes/UPH, cohérence production-superficie-rendement,
continuité des lignées et cohérence nationale vs FAOSTAT."""

from __future__ import annotations

import json
from collections import Counter

import numpy as np
import pandas as pd

from cerealis.config import PATHS, load_params, load_units_config


def _meta(path) -> dict:
    p = path.with_name(path.name + ".meta.json")
    return json.loads(p.read_text()) if p.exists() else {}


def _clean(o):
    if isinstance(o, dict):
        return {str(k): _clean(v) for k, v in o.items()}
    if isinstance(o, list | tuple):
        return [_clean(v) for v in o]
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.floating):
        return None if np.isnan(o) else round(float(o), 6)
    if isinstance(o, float) and np.isnan(o):
        return None
    return o


def build_report(fews_long: pd.DataFrame, harm: dict, faostat: pd.DataFrame,
                 weather_points: pd.DataFrame, weather_meta: dict) -> dict:
    from cerealis.data import faostat as fao_mod
    from cerealis.data import fews as fews_mod
    from cerealis.data import geo as geo_mod

    params = load_params()
    yields, units = harm["yields"], harm["units"]
    first = params["data"]["first_campaign"]
    a2 = fews_long[(fews_long["level"] == "admin2") & (fews_long["harvest_year"] >= first)]

    # --- définition de la cible ----------------------------------------------------
    piv = a2.pivot_table(index=["fnid", "harvest_year", "crop"], columns="indicator", values="value", aggfunc="first")
    harvested = piv.get("Area Harvested", pd.Series(dtype=float)).dropna()
    both = piv.dropna(subset=["Yield", "Quantity Produced", "Area Planted"])
    both = both[(both["Area Planted"] > 0) & (both["Yield"] > 0)]
    match = np.isclose(both["Quantity Produced"] / both["Area Planted"], both["Yield"], rtol=0.02)
    definition = {
        "area_harvested_records": int(len(harvested)),
        "area_harvested_positive_share": float((harvested > 0).mean()) if len(harvested) else 0.0,
        "official_yield_records_checked": int(len(both)),
        "official_yield_equals_production_over_area_share": float(match.mean()) if len(both) else None,
        "conclusion": ("La source ne publie pas de superficie récoltée exploitable (valeurs nulles ou absentes). "
                       "Le rendement officiel publié est égal à production / superficie publiée ; cette définition "
                       "officielle est la cible (t/ha)."),
    }

    # --- unités, impossibles, doublons ---------------------------------------------
    units_check = a2.groupby("indicator")["unit"].unique().map(list).to_dict()
    impossible = {
        "negative_values": int((a2["value"] < 0).sum()),
        "yield_above_max": int(yields["qc_flags"].str.contains("yield_above_max").sum()),
    }
    excluded = harm["excluded_rows"]
    excl = (excluded.groupby(["admin_1", "exclusion_reason"]).agg(rows=("value", "size"),
                                                                   years=("campaign", lambda s: sorted(set(s))))
            .reset_index().to_dict("records")) if len(excluded) else []

    cer = yields[yields["crop"] == params["data"]["aggregate_crop"]]
    modeled = set(units.loc[units["modeled"], "unit_id"])
    cer_m = cer[cer["unit_id"].isin(modeled)]
    flags = Counter(f for s in yields["qc_flags"] for f in s.split("|") if f)
    flags_cer = Counter(f for s in cer["qc_flags"] for f in s.split("|") if f)
    flagged = cer[cer["qc_flags"].str.contains(
        "area_spike|yield_above_max|zero_production|corrupted_component|missing_crop|small_area|area_zero")]
    flagged_records = flagged[["unit_id", "campaign", "area_ha", "production_t", "yield_raw_t_ha",
                               "area_ratio_to_median", "qc_flags"]].to_dict("records")

    coverage_campaign = (cer_m.groupby("campaign")
                         .agg(valid_units=("is_valid", "sum"), records=("is_valid", "size"),
                              area_ha=("area_ha", "sum"), production_t=("production_t", "sum"))
                         .reset_index().to_dict("records"))
    all_campaigns = set(range(first, int(cer["campaign"].max()) + 1))
    missing_by_unit = {u: sorted(all_campaigns - set(g.loc[g["is_valid"], "campaign"]))
                       for u, g in cer_m.groupby("unit_id")}

    # --- continuité des lignées --------------------------------------------------------
    cfg = {u["id"]: u for u in load_units_config()["units"]}
    lineage = []
    a2_area = a2[a2["indicator"] == "Area Planted"]
    for uid, u in cfg.items():
        if len(u["fews_admin2"]) < 2:
            continue
        rows = a2_area[a2_area["admin_2"].isin(u["fews_admin2"])]
        first_seen = rows[rows["value"] > 0].groupby("admin_2")["harvest_year"].min()
        g = cer.set_index("campaign")["area_ha"][cer["unit_id"] == uid] if False else \
            cer[cer["unit_id"] == uid].set_index("campaign")["area_ha"]
        for member, y in first_seen.items():
            if y <= first:
                continue
            before = g.get(y - 1, np.nan)
            after = g.get(y, np.nan)
            lineage.append({"unit_id": uid, "member": member, "first_reported": int(y),
                            "group_area_before_ha": before, "group_area_at_split_ha": after,
                            "ratio": after / before if before and before > 0 else None})

    # --- cohérence nationale vs FAOSTAT ------------------------------------------------
    crops_y = yields[yields["crop"] != params["data"]["aggregate_crop"]].copy()
    crops_y["fao_crop"] = crops_y["crop"].map({"soft_wheat": "wheat", "durum_wheat": "wheat", "barley": "barley"})
    prov = crops_y.groupby(["fao_crop", "campaign"])[["production_t", "area_ha"]].sum()
    fao = faostat.pivot_table(index=["crop", "year"], columns="element", values="value", aggfunc="first")
    national = []
    for (c, y), r in prov.iterrows():
        if (c, y) not in fao.index:
            continue
        f = fao.loc[(c, y)]
        national.append({"crop": c, "campaign": int(y),
                         "provinces_production_t": r["production_t"], "faostat_production_t": f.get("Production"),
                         "production_ratio": r["production_t"] / f.get("Production") if f.get("Production") else None,
                         "provinces_area_ha": r["area_ha"], "faostat_area_harvested_ha": f.get("Area harvested"),
                         "area_ratio": r["area_ha"] / f.get("Area harvested") if f.get("Area harvested") else None})
    nat = pd.DataFrame(national)
    nat_summary = {}
    if len(nat):
        recent = nat[nat["campaign"] >= 2004]
        nat_summary = {"median_production_ratio_2004plus": float(recent["production_ratio"].median()),
                       "median_area_ratio_2004plus": float(recent["area_ratio"].median())}

    # --- météo ---------------------------------------------------------------------------
    wcols = [c for c in weather_points.columns if c not in ("date", "adm2_id")]
    w_missing = {c: float(weather_points[c].isna().mean()) for c in wcols}

    report = {
        "generated_for_campaigns": [first, int(cer["campaign"].max())],
        "sources": {
            "fews_net_hcp": {"organisation": "Haut Commissariat au Plan (via FEWS NET Data Warehouse)",
                             "document": "Official agricultural statistics, Morocco",
                             "usage_policy": sorted(a2["data_usage_policy"].dropna().unique().tolist()),
                             "publications": sorted(a2["publication_name"].dropna().unique().tolist()),
                             "raw": _meta(fews_mod.RAW_FILE)},
            "faostat": {"organisation": "FAO", "licence": "CC BY 4.0", "raw": _meta(fao_mod.RAW_FILE),
                        "years": [int(faostat["year"].min()), int(faostat["year"].max())]},
            "geoboundaries": {"raw": _meta(geo_mod.RAW_GEOJSON)},
            "nasa_power": weather_meta,
        },
        "target_definition": definition,
        "units_of_measure": {**units_check, "target": "t/ha (affichage qx/ha = ×10)"},
        "rows": {"fews_cereal_rows": int(len(fews_long)), "mapped": int(len(harm["mapped_rows"])),
                 "excluded": int(len(excluded)), "duplicates_dropped": int(harm["n_duplicates"])},
        "excluded_rows": excl,
        "impossible_values": impossible,
        "flag_counts_all_crops": dict(flags),
        "flag_counts_cereals": dict(flags_cer),
        "flagged_cereal_records": flagged_records,
        "valid_cereal_targets_modeled_units": int(cer_m["is_valid"].sum()),
        "coverage_by_campaign": coverage_campaign,
        "missing_campaigns_by_unit": missing_by_unit,
        "units": units.drop(columns=["fews_names"]).to_dict("records"),
        "lineage_continuity": lineage,
        "national_consistency": national,
        "national_consistency_summary": nat_summary,
        "weather_missing_share": w_missing,
    }
    return _clean(report)


def write_report(report: dict) -> None:
    out = PATHS.processed / "quality_report.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str))
