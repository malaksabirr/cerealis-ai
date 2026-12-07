"""Connecteur FAOSTAT (bulk QCL Afrique) — validation nationale uniquement.

Les chiffres nationaux FAOSTAT ne sont JAMAIS répartis entre provinces : ils
servent à contrôler la cohérence de la somme des provinces (rapport qualité) et
de contexte national.
Source : https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_Africa.zip
Licence : CC BY 4.0 (FAO).
"""

from __future__ import annotations

import io
import zipfile

import pandas as pd

from cerealis.config import PATHS, load_params
from cerealis.data.http import FetchResult, fetch_to_file, read_bytes
from cerealis.logging_utils import get_logger

log = get_logger("faostat")

RAW_FILE = PATHS.raw / "faostat" / "Production_Crops_Livestock_E_Africa.zip"
INTERIM_FILE = PATHS.interim / "faostat_morocco.parquet"
CSV_NAME = "Production_Crops_Livestock_E_Africa.csv"


def _validate_zip(content: bytes) -> None:
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        if CSV_NAME not in zf.namelist():
            raise ValueError("FAOSTAT archive does not contain the expected CSV")


def download(force: bool = False) -> FetchResult:
    p = load_params()["sources"]["faostat"]
    return fetch_to_file(p["url"], RAW_FILE, timeout_s=p["timeout_s"], retries=p["retries"],
                         force=force, compress=False, validate=_validate_zip)


def parse(raw_path=RAW_FILE) -> pd.DataFrame:
    p = load_params()["sources"]["faostat"]
    with zipfile.ZipFile(io.BytesIO(read_bytes(raw_path))) as zf, zf.open(CSV_NAME) as fh:
        df = pd.read_csv(fh, encoding="latin-1", dtype=str)
    df = df[(df["Area Code (M49)"] == p["area_code_m49"]) & (df["Item"].isin(p["items"]))]
    year_cols = [c for c in df.columns if c.startswith("Y") and c[1:].isdigit()]
    rows = []
    for _, r in df.iterrows():
        for yc in year_cols:
            v = r[yc]
            if v is None or (isinstance(v, float)) or str(v).strip() == "":
                continue
            rows.append({
                "crop": p["items"][r["Item"]],
                "item": r["Item"],
                "element": r["Element"],
                "unit": r["Unit"],
                "year": int(yc[1:]),
                "value": float(v),
                "flag": r.get(yc + "F"),
            })
    out = pd.DataFrame(rows)
    log.info("FAOSTAT Morocco: %d rows, years %s–%s", len(out), out.year.min(), out.year.max())
    return out


def run(force: bool = False) -> pd.DataFrame:
    download(force=force)
    df = parse()
    INTERIM_FILE.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(INTERIM_FILE, index=False)
    return df
