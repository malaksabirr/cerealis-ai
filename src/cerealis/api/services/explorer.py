"""Data Explorer : table filtrable des rendements harmonisés + export CSV."""

from __future__ import annotations

import io

import pandas as pd

from cerealis.api.store import Store, nan_to_none
from cerealis.config import T_HA_TO_QX_HA

COLUMNS = ["unit_id", "unit_name", "region", "campaign", "campaign_label", "crop", "area_ha", "production_t",
           "yield_t_ha", "yield_qx_ha", "yield_raw_t_ha", "is_valid", "qc_flags", "n_source_units", "source_units",
           "data_status", "source"]


def query(store: Store, unit_id: str | None, crop: str | None, campaign_from: int | None, campaign_to: int | None,
          only_valid: bool, flag: str | None) -> pd.DataFrame:
    store.require()
    y = store.yields.copy()
    y["yield_qx_ha"] = y["yield_t_ha"] * T_HA_TO_QX_HA
    if unit_id:
        y = y[y["unit_id"] == unit_id]
    if crop:
        y = y[y["crop"] == crop]
    if campaign_from:
        y = y[y["campaign"] >= campaign_from]
    if campaign_to:
        y = y[y["campaign"] <= campaign_to]
    if only_valid:
        y = y[y["is_valid"]]
    if flag:
        y = y[y["qc_flags"].str.contains(flag, regex=False)]
    return y[COLUMNS].sort_values(["campaign", "unit_id", "crop"], ascending=[False, True, True])


def page(df: pd.DataFrame, offset: int, limit: int) -> dict:
    rows = df.iloc[offset: offset + limit]
    return {"total": int(len(df)), "offset": offset, "limit": limit,
            "rows": [{k: nan_to_none(v) for k, v in r.items()} for r in rows.to_dict("records")]}


def to_csv(df: pd.DataFrame) -> str:
    buf = io.StringIO()
    buf.write("# CEREALIS AI — rendements harmonisés par UPH. Source : HCP, Official agricultural statistics, "
              "Morocco (via FEWS NET Data Warehouse). Rendement = production / superficie publiée (t/ha).\n")
    df.to_csv(buf, index=False)
    return buf.getvalue()
