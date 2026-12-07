"""Connecteur NASA POWER — météo quotidienne par point (communauté AG).

Documentation : https://power.larc.nasa.gov/docs/services/api/temporal/daily/
Paramètres (unités renvoyées par l'API pour la communauté AG, vérifiées dans
l'en-tête de chaque réponse et enregistrées) :
  PRECTOTCORR        précipitations corrigées          mm/jour
  T2M, T2M_MAX, T2M_MIN  température à 2 m moy/max/min  °C
  ALLSKY_SFC_SW_DWN  rayonnement solaire incident       MJ/m²/jour
  RH2M               humidité relative à 2 m           %
  GWETROOT           humidité du sol zone racinaire     fraction 0–1
Valeur de remplissage -999 → manquant (NaN). Résolution native ~0,5° × 0,625°.
"""

from __future__ import annotations

import json
import time

import numpy as np
import pandas as pd

from cerealis.config import PATHS, load_params
from cerealis.data.http import fetch_to_file, read_bytes
from cerealis.logging_utils import get_logger

log = get_logger("nasa_power")

RAW_DIR = PATHS.raw / "nasa_power"
INTERIM_FILE = PATHS.interim / "weather_daily_points.parquet"
UNITS_FILE = PATHS.interim / "weather_units_meta.json"
FILL = -999.0


def _validator(parameters: list[str]):
    def _check(content: bytes) -> None:
        d = json.loads(content)
        got = d.get("properties", {}).get("parameter", {})
        missing = set(parameters) - set(got)
        if missing:
            raise ValueError(f"NASA POWER response missing parameters {missing}: {str(d)[:300]}")
    return _check


def download_point(adm2_id: str, lon: float, lat: float, force: bool = False):
    p = load_params()["sources"]["nasa_power"]
    params = {
        "parameters": ",".join(p["parameters"]),
        "community": p["community"],
        "longitude": lon,
        "latitude": lat,
        "start": p["start_date"].replace("-", ""),
        "end": p["end_date"].replace("-", ""),
        "format": "JSON",
        "time-standard": "LST",
    }
    dest = RAW_DIR / f"{adm2_id}_{params['start']}_{params['end']}.json.gz"
    return fetch_to_file(p["url"], dest, params=params, timeout_s=p["timeout_s"],
                         retries=p["retries"], backoff_s=4, force=force,
                         validate=_validator(p["parameters"]))


def parse_point(path) -> tuple[pd.DataFrame, dict]:
    d = json.loads(read_bytes(path))
    par = d["properties"]["parameter"]
    df = pd.DataFrame(par)
    df.index = pd.to_datetime(df.index, format="%Y%m%d")
    df = df.replace(FILL, np.nan).astype(float)
    units = {k: v.get("units") for k, v in d.get("parameters", {}).items()}
    header = d.get("header", {})
    return df, {"units": units, "api_version": header.get("api", {}).get("version"),
                "sources": header.get("sources"), "time_standard": header.get("time_standard")}


def run(force: bool = False) -> pd.DataFrame:
    p = load_params()["sources"]["nasa_power"]
    points = pd.read_parquet(PATHS.interim / "geo" / "points.parquet")
    frames, units_meta, failures = [], None, []
    for i, r in points.iterrows():
        try:
            res = download_point(r.adm2_id, r.lon, r.lat, force=force)
        except Exception as exc:  # reprise : on continue et on signale le point manquant
            log.error("point %s failed: %s", r.adm2_id, exc)
            failures.append(r.adm2_id)
            continue
        df, meta = parse_point(res.path)
        units_meta = units_meta or meta
        df["adm2_id"] = r.adm2_id
        frames.append(df.rename_axis("date").reset_index())
        if not res.from_cache:
            time.sleep(p["pause_s"])
        log.info("[%d/%d] %s ok (%d days)", i + 1, len(points), r.adm2_id, len(df))
    if failures:
        raise RuntimeError(f"NASA POWER failed for {len(failures)} points: {failures} — rerun to resume")
    out = pd.concat(frames, ignore_index=True)
    out.to_parquet(INTERIM_FILE, index=False)
    last_valid = out.dropna(subset=["PRECTOTCORR", "T2M_MAX"]).date.max()
    meta = {**(units_meta or {}), "start_date": p["start_date"], "end_date_requested": p["end_date"],
            "last_complete_date": str(last_valid.date()), "n_points": int(points.shape[0])}
    UNITS_FILE.write_text(json.dumps(meta, indent=2))
    log.info("weather: %d rows, last complete date %s", len(out), meta["last_complete_date"])
    return out
