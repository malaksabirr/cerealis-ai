"""Connecteur FEWS NET Data Warehouse — statistiques agricoles officielles du Maroc.

Source : https://fdw.fews.net/api/cropproductionfacts/?country=MA
Organisation source : « Haut Commissariat au Plan, Morocco » ; document source
« Official agricultural statistics, Morocco » (Annuaire statistique du Maroc,
Statistiques de la production végétale). Politique d'usage : Public (attribution).
"""

from __future__ import annotations

import io

import pandas as pd

from cerealis.config import PATHS, load_params
from cerealis.data.http import FetchResult, fetch_to_file, read_bytes
from cerealis.logging_utils import get_logger

log = get_logger("fews")

RAW_FILE = PATHS.raw / "fews" / "ma_cropproductionfacts.csv.gz"
INTERIM_FILE = PATHS.interim / "fews_cereals_long.parquet"

KEEP_COLS = [
    "fnid", "admin_1", "admin_2", "period_date", "indicator", "value", "unit", "status",
    "product", "cpcv2", "source_organization", "source_document", "publication_name",
    "data_usage_policy", "document_type", "crop_production_system", "id",
]


def _validate_csv(content: bytes) -> None:
    head = content[:4000].decode("utf-8-sig", errors="replace")
    if not head.startswith("country,") or "indicator" not in head:
        raise ValueError("unexpected FEWS CSV header")
    if content.count(b"\n") < 1000:
        raise ValueError("FEWS CSV too short — truncated response?")


def download(force: bool = False) -> FetchResult:
    p = load_params()["sources"]["fews"]
    return fetch_to_file(
        p["url"],
        RAW_FILE,
        params={"country": p["country"], "format": "csv"},
        timeout_s=p["timeout_s"],
        retries=p["retries"],
        backoff_s=5,
        force=force,
        validate=_validate_csv,
    )


def parse(raw_path=RAW_FILE) -> pd.DataFrame:
    """Format long, filtré sur les céréales d'hiver suivies (blé tendre, blé dur, orge)."""
    params = load_params()
    crops = {v["fews"]: k for k, v in params["data"]["crops"].items()}
    df = pd.read_csv(io.BytesIO(read_bytes(raw_path)), encoding="utf-8-sig", low_memory=False)
    missing = set(KEEP_COLS) - set(df.columns)
    if missing:
        raise ValueError(f"FEWS schema changed, missing columns: {sorted(missing)}")
    df = df[KEEP_COLS]
    df = df[df["product"].isin(crops)].copy()
    df["crop"] = df["product"].map(crops)
    df["harvest_year"] = pd.to_datetime(df["period_date"]).dt.year.astype(int)
    df["level"] = df["admin_2"].notna().map({True: "admin2", False: "admin1"})
    df = df.rename(columns={"id": "fews_record_id"})
    log.info("FEWS parsed: %d rows (%s)", len(df), df["crop"].value_counts().to_dict())
    return df


def run(force: bool = False) -> pd.DataFrame:
    download(force=force)
    df = parse()
    INTERIM_FILE.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(INTERIM_FILE, index=False)
    return df
