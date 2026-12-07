"""Fixtures partagées. Les données synthétiques servent UNIQUEMENT aux tests."""

from __future__ import annotations

import os

import numpy as np
import pandas as pd
import pytest

from cerealis.config import PATHS

ARTIFACTS_READY = (PATHS.processed / "panel.parquet").exists() and (
    (PATHS.models / "serving" / "bundle.joblib").exists() or (PATHS.models / "champion" / "bundle.joblib").exists())

requires_artifacts = pytest.mark.skipif(not ARTIFACTS_READY, reason="artefacts du pipeline absents (dvc repro)")


def fews_rows(records: list[tuple]) -> pd.DataFrame:
    """Construit un extrait au format FEWS (long) : (admin_1, admin_2, year, crop, indicator, value)."""
    crops_fews = {"soft_wheat": "Wheat Grain", "durum_wheat": "Wheat (Durum)", "barley": "Barley (Unspecified)"}
    rows = []
    for i, (a1, a2, year, crop, ind, val) in enumerate(records):
        rows.append({"fnid": f"SYN{a1}{a2}", "admin_1": a1, "admin_2": a2, "level": "admin2" if a2 else "admin1",
                     "harvest_year": year, "crop": crop, "product": crops_fews[crop], "indicator": ind,
                     "value": val, "unit": "ha" if "Area" in ind else "t", "status": "Collected",
                     "publication_name": "synthetic-test", "fews_record_id": i})
    return pd.DataFrame(rows)


@pytest.fixture
def synthetic_daily() -> pd.DataFrame:
    """Météo quotidienne synthétique (tests uniquement) pour 2 UPH, 1981-09 → 2001-06."""
    rng = np.random.default_rng(0)
    dates = pd.date_range("1981-09-01", "2001-06-30", freq="D")
    frames = []
    for u in ("unit_a", "unit_b"):
        n = len(dates)
        frames.append(pd.DataFrame({
            "unit_id": u, "date": dates, "rain": rng.gamma(0.4, 4.0, n), "tmean": 15 + 8 * np.sin(np.arange(n) / 58),
            "tmax": 22 + 9 * np.sin(np.arange(n) / 58), "tmin": 8 + 6 * np.sin(np.arange(n) / 58),
            "rad": rng.uniform(8, 25, n), "rh": rng.uniform(40, 90, n), "gwet": rng.uniform(0.2, 0.8, n)}))
    return pd.concat(frames, ignore_index=True)


@pytest.fixture(scope="session")
def api_client():
    os.environ["CEREALIS_API_KEY"] = "test-key-123"
    from cerealis.api.settings import get_settings

    get_settings.cache_clear()
    from fastapi.testclient import TestClient

    from cerealis.api.main import create_app

    with TestClient(create_app()) as c:
        yield c
