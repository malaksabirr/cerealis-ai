"""Harmonisation FEWS NET/HCP → unités provinciales harmonisées (UPH) + contrôle qualité.

Cible : rendement = production / superficie (t/ha), calculé après agrégation
somme(production) / somme(superficie). La source ne publie qu'UNE superficie par
culture (classée « Area Planted » par FEWS NET ; « Area Harvested » vaut 0 ou est
absente) et le rendement officiel publié est exactement production / cette
superficie : c'est cette définition officielle qui est retenue (voir CADRAGE.md).

Aucune cible n'est imputée : une valeur rejetée par le contrôle qualité devient
manquante (is_valid = False) et reste visible dans le rapport qualité.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from cerealis.config import campaign_label, load_params, load_units_config
from cerealis.logging_utils import get_logger

log = get_logger("harmonize")

AREA_IND = "Area Planted"
PROD_IND = "Quantity Produced"
# Drapeaux bloquants : la valeur n'est pas utilisée comme cible (jamais imputée).
BLOCKING = {"missing_area", "missing_production", "area_zero", "small_area", "area_spike",
            "yield_above_max", "zero_production", "corrupted_component", "missing_crop"}
# Drapeaux d'une culture qui invalident l'agrégat céréales (erreurs de saisie).
CORRUPTING = {"area_spike", "yield_above_max"}
# Drapeaux informatifs (phénomènes possiblement réels : sécheresses, abandon de semis).
INFORMATIVE = {"area_drop", "yield_extreme"}


class MappingError(ValueError):
    pass


def unit_lookup() -> tuple[dict[str, str], list[dict], list[dict], dict[str, dict]]:
    cfg = load_units_config()
    admin2 = {}
    admin1_rows = []
    for u in cfg["units"]:
        for name in u["fews_admin2"]:
            if name in admin2:
                raise MappingError(f"FEWS admin2 {name!r} mapped twice")
            admin2[name] = u["id"]
        for r in u.get("fews_admin1_rows", []):
            admin1_rows.append({**r, "unit_id": u["id"]})
    units = {u["id"]: u for u in cfg["units"]}
    return admin2, admin1_rows, cfg.get("excluded_rows", []), units


def series_segment(unit_id: str, campaign: int, units_cfg: dict[str, dict]) -> int:
    """Numéro de segment homogène : nombre de ruptures documentées ≤ campagne."""
    return sum(1 for b in units_cfg[unit_id].get("series_breaks", []) if campaign >= b)


def map_rows(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Attribue chaque ligne à une UPH. Retourne (lignes rattachées, lignes exclues).

    Toute ligne ni rattachée ni explicitement exclue lève MappingError : aucune
    donnée n'est perdue silencieusement.
    """
    admin2, admin1_rows, excluded, _ = unit_lookup()
    unit = pd.Series(pd.NA, index=df.index, dtype="object")
    reason = pd.Series(pd.NA, index=df.index, dtype="object")

    is2 = df["level"] == "admin2"
    unit[is2] = df.loc[is2, "admin_2"].map(admin2)
    unknown2 = is2 & unit.isna()
    if unknown2.any():
        raise MappingError(f"unmapped FEWS admin2 units: {sorted(df.loc[unknown2, 'admin_2'].unique())}")

    is1 = ~is2
    for r in admin1_rows:
        m = is1 & (df["admin_1"] == r["admin_1"]) & df["harvest_year"].between(r["from"], r["to"])
        unit[m] = r["unit_id"]
    for e in excluded:
        m = is1 & unit.isna() & (df["admin_1"] == e["admin_1"])
        if "years" in e:
            m &= df["harvest_year"].between(*e["years"])
        reason[m] = e["reason"]
    unknown1 = is1 & unit.isna() & reason.isna()
    if unknown1.any():
        bad = df.loc[unknown1, ["admin_1", "harvest_year"]].drop_duplicates().values.tolist()
        raise MappingError(f"unmapped FEWS admin1 rows: {bad}")

    out = df.assign(unit_id=unit)
    return out[unit.notna()].copy(), out[reason.notna()].assign(exclusion_reason=reason[reason.notna()])


def _robust_log_residual(frame: pd.DataFrame, value_col: str) -> pd.Series:
    """Résidu log(y) − effet unité − effet campagne (médianes), pour détecter les
    valeurs aberrantes isolées sans pénaliser les années de sécheresse nationales."""
    ly = np.log(frame[value_col].where(frame[value_col] > 0))
    a_u = ly.groupby([frame["unit_id"], frame["segment"]]).transform("median")
    b_t = (ly - a_u).groupby(frame["campaign"]).transform("median")
    return ly - a_u - b_t


def _flag_records(t: pd.DataFrame, qc: dict, group_cols: list[str], spike_ratio: float) -> pd.DataFrame:
    """Ajoute qc_flags (set) et yield_raw_t_ha à un tableau (unit, campaign[, crop])."""
    t = t.copy()
    flags = [set() for _ in range(len(t))]
    t["yield_raw_t_ha"] = t["production_t"] / t["area_ha"].where(t["area_ha"] > 0)

    def add(mask, name):
        for i in np.flatnonzero(mask.to_numpy()):
            flags[i].add(name)

    add(t["area_ha"].isna(), "missing_area")
    add(t["production_t"].isna(), "missing_production")
    add(t["area_ha"].fillna(0) <= 0, "area_zero")
    add(t["area_ha"].between(0, qc["min_area_ha"], inclusive="neither"), "small_area")

    pos = t["area_ha"].where(t["area_ha"] > 0)
    med_other = pd.Series(np.nan, index=t.index)
    for _, g in t.groupby([*group_cols, "segment"]):
        vals = pos.loc[g.index]
        for idx in g.index:
            others = vals.drop(idx).dropna()
            if len(others) >= 3:
                med_other[idx] = others.median()
    t["area_ratio_to_median"] = pos / med_other
    add(t["area_ratio_to_median"] > spike_ratio, "area_spike")
    add(t["area_ratio_to_median"] < qc["area_drop_ratio"], "area_drop")

    y = t["yield_raw_t_ha"]
    add(y.notna() & (y > qc["yield_max_t_ha"]), "yield_above_max")
    add((t["area_ha"] >= qc["min_area_ha"]) & (t["production_t"] == 0), "zero_production")

    ok_for_resid = y.notna() & (t["area_ha"] >= qc["min_area_ha"])
    resid = pd.Series(np.nan, index=t.index)
    sub_cols = [c for c in group_cols if c != "unit_id"]
    if sub_cols:
        for _, g in t[ok_for_resid].groupby(sub_cols):
            resid.loc[g.index] = _robust_log_residual(g, "yield_raw_t_ha")
    else:
        resid.loc[ok_for_resid] = _robust_log_residual(t[ok_for_resid], "yield_raw_t_ha")
    t["yield_log_residual"] = resid
    add(resid.abs() > qc["yield_extreme_log"], "yield_extreme")
    t["qc_flags"] = flags
    return t


def harmonize(fews_long: pd.DataFrame) -> dict[str, pd.DataFrame]:
    params = load_params()
    qc = params["data"]["qc"]
    first = params["data"]["first_campaign"]
    _, _, _, units_cfg = unit_lookup()

    df = fews_long[(fews_long["harvest_year"] >= first) & fews_long["value"].notna()].copy()
    df = df.rename(columns={"harvest_year": "campaign"})
    df["harvest_year"] = df["campaign"]
    n_dup = int(df.duplicated(["fnid", "campaign", "crop", "indicator"]).sum())
    df = df.drop_duplicates(["fnid", "campaign", "crop", "indicator"])
    mapped, excluded = map_rows(df)

    core = mapped[mapped["indicator"].isin([AREA_IND, PROD_IND])]
    keys = ["unit_id", "campaign", "crop"]
    agg = (core.pivot_table(index=keys, columns="indicator", values="value", aggfunc="sum", min_count=1)
           .rename(columns={AREA_IND: "area_ha", PROD_IND: "production_t"}).reset_index())
    for col in ("area_ha", "production_t"):
        if col not in agg:
            agg[col] = np.nan
    src = (core.groupby(keys)
           .agg(n_source_units=("fnid", "nunique"),
                source_units=("admin_2", lambda s: " + ".join(sorted({x for x in s.dropna()})) or "région"),
                source_fnids=("fnid", lambda s: ",".join(sorted(set(s)))),
                publications=("publication_name", lambda s: " | ".join(sorted({x for x in s.dropna()}))))
           .reset_index())
    agg["segment"] = [series_segment(u, c, units_cfg) for u, c in zip(agg["unit_id"], agg["campaign"], strict=True)]
    crops = _flag_records(agg.merge(src, on=keys, how="left"), qc, ["unit_id", "crop"],
                          qc["crop_area_spike_ratio"])

    # --- agrégat céréales : somme(production) / somme(superficie) -----------------
    usual_share = (crops.assign(a=crops["area_ha"].clip(lower=0))
                   .groupby(["unit_id", "crop"]).a.median()
                   .groupby(level=0).transform(lambda s: s / s.sum() if s.sum() > 0 else s))
    rows = []
    for (u, c), g in crops.groupby(["unit_id", "campaign"]):
        present = g[g["area_ha"].notna() & g["production_t"].notna()]
        missing_crops = set(params["data"]["crops"]) - set(present["crop"])
        missing_share = sum(float(usual_share.get((u, mc), 0) or 0) for mc in missing_crops)
        corrupted = any(f & CORRUPTING for f in present["qc_flags"])
        rows.append({
            "unit_id": u, "campaign": c, "crop": params["data"]["aggregate_crop"],
            "segment": series_segment(u, c, units_cfg),
            "area_ha": present["area_ha"].sum(min_count=1),
            "production_t": present["production_t"].sum(min_count=1),
            "n_source_units": int(g["n_source_units"].max()),
            "source_units": g.loc[g["n_source_units"].idxmax(), "source_units"],
            "source_fnids": ",".join(sorted({x for s in g["source_fnids"] for x in s.split(",")})),
            "publications": " | ".join(sorted({p for s in g["publications"].dropna() for p in s.split(" | ") if p})),
            "_corrupted": corrupted, "_missing_share": missing_share,
        })
    cer = pd.DataFrame(rows)
    cer = _flag_records(cer.drop(columns=["_corrupted", "_missing_share"]), qc, ["unit_id"],
                        qc["area_spike_ratio"]).assign(
        _corrupted=cer["_corrupted"].values, _missing_share=cer["_missing_share"].values)
    for _, r in cer.iterrows():
        if r["_corrupted"]:
            r["qc_flags"].add("corrupted_component")
        if r["_missing_share"] > qc["missing_crop_share"]:
            r["qc_flags"].add("missing_crop")
    cer = cer.drop(columns=["_corrupted", "_missing_share"])

    yields = pd.concat([crops, cer], ignore_index=True)
    yields["is_valid"] = yields["qc_flags"].map(lambda f: not (f & BLOCKING))
    yields["yield_t_ha"] = yields["yield_raw_t_ha"].where(yields["is_valid"])
    yields["qc_flags"] = yields["qc_flags"].map(lambda f: "|".join(sorted(f)))
    yields["campaign_label"] = yields["campaign"].map(campaign_label)
    yields["unit_name"] = yields["unit_id"].map(lambda u: units_cfg[u]["name"])
    yields["region"] = yields["unit_id"].map(lambda u: units_cfg[u]["region"])
    yields["data_status"] = "real"
    yields["source"] = "FEWS NET Data Warehouse — HCP, Official agricultural statistics, Morocco"
    yields = yields.sort_values(["unit_id", "crop", "campaign"]).reset_index(drop=True)

    # --- unités modélisées ------------------------------------------------------------
    cer_valid = yields[(yields["crop"] == "cereals")]
    units_rows = []
    for uid, u in units_cfg.items():
        g = cer_valid[cer_valid["unit_id"] == uid]
        med = float(g.loc[g["area_ha"] > 0, "area_ha"].median()) if (g["area_ha"] > 0).any() else 0.0
        n_valid = int(g["is_valid"].sum())
        modeled = med >= params["data"]["min_median_area_ha"]
        units_rows.append({
            "unit_id": uid, "name": u["name"], "region": u["region"],
            "members": [a["name"] for a in u["adm2"]], "fews_names": u["fews_admin2"],
            "evidence": u["evidence"], "median_area_ha": med, "n_valid_campaigns": n_valid,
            "first_campaign": int(g["campaign"].min()) if len(g) else None,
            "last_campaign": int(g["campaign"].max()) if len(g) else None,
            "modeled": bool(modeled),
            "exclusion_reason": None if modeled else
            f"superficie céréalière médiane {med:,.0f} ha < seuil {params['data']['min_median_area_ha']:,} ha",
        })
    units = pd.DataFrame(units_rows)
    log.info("harmonized: %d yield records, %d valid cereal targets, %d/%d units modeled, %d duplicates dropped",
             len(yields), int(cer_valid["is_valid"].sum()), int(units["modeled"].sum()), len(units), n_dup)
    return {"yields": yields, "units": units, "excluded_rows": excluded, "mapped_rows": mapped,
            "n_duplicates": n_dup}
