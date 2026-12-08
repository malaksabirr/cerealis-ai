"""Magasin en mémoire : artefacts du pipeline + bundle servi, rechargeable à chaud.

Toutes les valeurs servies proviennent de ces fichiers (produits par `dvc repro`) ;
l'API ne fabrique aucune donnée.
"""

from __future__ import annotations

import json
import threading
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from cerealis.config import PATHS, campaign_label, load_params, load_units_config
from cerealis.logging_utils import get_logger
from cerealis.models.backtest import build_design

log = get_logger("api.store")


class NotReadyError(RuntimeError):
    pass


def _read_json(p: Path, default=None):
    return json.loads(p.read_text()) if p.exists() else default


@dataclass
class Store:
    loaded_at: float = 0.0
    params: dict = field(default_factory=dict)
    meta: dict = field(default_factory=dict)
    units: pd.DataFrame | None = None
    yields: pd.DataFrame | None = None
    panel: pd.DataFrame | None = None
    features: pd.DataFrame | None = None
    monthly: pd.DataFrame | None = None
    daily: pd.DataFrame | None = None
    designs: dict = field(default_factory=dict)
    bundle: object | None = None
    registry: dict = field(default_factory=dict)
    mlflow_runs: list = field(default_factory=list)
    evaluation: dict = field(default_factory=dict)
    train_summary: dict = field(default_factory=dict)
    drift: dict = field(default_factory=dict)
    quality: dict = field(default_factory=dict)
    geo_units: dict = field(default_factory=dict)
    geo_adm2: dict = field(default_factory=dict)
    weather_meta: dict = field(default_factory=dict)
    pipeline_status: dict = field(default_factory=dict)
    latency_benchmark: dict = field(default_factory=dict)
    role_grid: pd.DataFrame | None = None
    intervals: pd.DataFrame | None = None
    ref_area: pd.Series | None = None
    climatology_monthly: pd.DataFrame | None = None
    model_source: str = ""
    errors: list = field(default_factory=list)

    # ------------------------------------------------------------------ chargement
    def load(self) -> Store:
        t0 = time.perf_counter()
        self.errors = []
        self.params = load_params()
        proc = PATHS.processed
        try:
            self.meta = _read_json(proc / "dataset_meta.json", {})
            self.units = pd.read_parquet(proc / "units.parquet")
            self.yields = pd.read_parquet(proc / "yields.parquet")
            self.panel = pd.read_parquet(proc / "panel.parquet")
            self.features = pd.read_parquet(proc / "features.parquet")
            self.monthly = pd.read_parquet(proc / "weather_monthly.parquet")
            self.daily = pd.read_parquet(proc / "weather_daily_units.parquet")
            self.daily["date"] = pd.to_datetime(self.daily["date"])
            self.quality = _read_json(proc / "quality_report.json", {})
            self.geo_units = _read_json(proc / "geo" / "units.geojson", {})
            self.geo_adm2 = _read_json(proc / "geo" / "adm2.geojson", {})
            self.weather_meta = _read_json(PATHS.interim / "weather_units_meta.json", {}) or {}
        except FileNotFoundError as exc:
            self.errors.append(f"données manquantes : {exc}")
            log.error("data not ready: %s", exc)
        self.evaluation = _read_json(PATHS.reports / "evaluation.json", {})
        self.train_summary = _read_json(PATHS.reports / "train_summary.json", {})
        self.drift = _read_json(PATHS.reports / "drift.json", {})
        self.pipeline_status = _read_json(PATHS.reports / "pipeline_status.json", {})
        self.latency_benchmark = _read_json(PATHS.reports / "latency_benchmark.json", {})
        serving = PATHS.models / "serving" / "bundle.joblib"
        fallback = PATHS.models / "champion" / "bundle.joblib"
        path = serving if serving.exists() else fallback
        if path.exists():
            self.bundle = joblib.load(path)
            _single_thread(self.bundle)
            self.model_source = "models/serving (alias MLflow champion)" if path == serving else "models/champion"
        else:
            self.bundle = None
            self.errors.append("aucun modèle servi (exécuter dvc repro)")
        bt = PATHS.models / "backtest"
        self.role_grid = pd.read_parquet(bt / "role_grid.parquet") if (bt / "role_grid.parquet").exists() else None
        self.intervals = pd.read_parquet(bt / "intervals.parquet") if (bt / "intervals.parquet").exists() else None
        self.registry = _read_json(PATHS.models / "serving" / "registry.json", {})
        self.mlflow_runs = _read_json(PATHS.models / "serving" / "mlflow_runs.json", [])
        if self.panel is not None and self.features is not None:
            self._prepare()
        self.loaded_at = time.time()
        log.info("store loaded in %.2fs (%s)", time.perf_counter() - t0, self.model_source)
        return self

    def _prepare(self) -> None:
        p = self.params
        self.designs = {}
        for crop in p["model"]["crops"]:
            for cut in p["calendar"]["cutoffs"]:
                d, _ = build_design(self.panel, self.features, cut, crop)
                self.designs[(crop, cut)] = d.set_index(["unit_id", "campaign"], drop=False)
        # superficie de référence = moyenne des 3 dernières campagnes publiées valides (connue avant la campagne)
        y = self.yields
        last = self.meta["last_observed_campaign"]
        cer = y[(y["crop"] == "cereals") & y["is_valid"] & (y["campaign"] > last - 3)]
        self.ref_area = cer.groupby("unit_id")["area_ha"].mean()
        lo, hi = p["calendar"]["climatology"]
        m = self.monthly.copy()
        m["campaign"] = m["month"].dt.year + (m["month"].dt.month >= 9).astype(int)
        m["cal_month"] = m["month"].dt.month
        clim = m[m["campaign"].between(lo, hi)]
        self.climatology_monthly = clim.groupby(["unit_id", "cal_month"])[
            ["rain", "tmean", "tmax", "tmin", "gwet", "heat_days", "dry_days", "frost_days", "rad", "rh"]].mean()

    # ------------------------------------------------------------------ accès
    def ready(self) -> bool:
        return self.bundle is not None and self.panel is not None

    def require(self) -> None:
        if not self.ready():
            raise NotReadyError("; ".join(self.errors) or "store non chargé")

    @property
    def last_observed(self) -> int:
        return int(self.meta["last_observed_campaign"])

    @property
    def current_campaign(self) -> int:
        return int(self.meta["current_campaign"])

    @property
    def weather_through(self) -> date:
        return date.fromisoformat(self.meta["weather_last_complete_date"])

    def unit_names(self) -> dict[str, str]:
        return self.units.set_index("unit_id")["name"].to_dict()

    def modeled_units(self) -> list[str]:
        return self.units.loc[self.units["modeled"], "unit_id"].tolist()

    def unit_exists(self, unit_id: str) -> bool:
        return unit_id in set(self.units["unit_id"])

    def available_cutoffs(self, campaign: int) -> list[str]:
        f = self.features
        cuts = f.loc[(f["campaign"] == campaign) & f["available"], "cutoff"].unique().tolist()
        order = self.params["calendar"]["cutoffs"]
        return sorted(cuts, key=order.index)

    def campaign_status(self, campaign: int) -> str:
        if campaign <= self.last_observed:
            return "observed"
        if campaign == self.current_campaign:
            final = self.params["calendar"]["cutoffs"][-1]
            return "in_progress" if final not in self.available_cutoffs(campaign) else "forecast"
        return "forecast"

    def campaigns(self) -> list[dict]:
        test = set(self.train_summary.get("protocol", {}).get("test_campaigns", []))
        val = set(self.train_summary.get("protocol", {}).get("validation_campaigns", []))
        out = []
        first = int(self.meta["first_campaign"])
        for c in range(first, self.current_campaign + 1):
            cuts = self.available_cutoffs(c)
            out.append({"campaign": c, "label": campaign_label(c), "status": self.campaign_status(c),
                        "has_truth": c <= self.last_observed, "available_cutoffs": cuts,
                        "default_cutoff": cuts[-1] if cuts else None,
                        "backtest_period": "test" if c in test else "validation" if c in val else None})
        return out

    def config_units(self) -> dict:
        return {u["id"]: u for u in load_units_config()["units"]}

    def design(self, crop: str, cutoff: str) -> pd.DataFrame:
        return self.designs[(crop, cutoff)]

    def rows(self, crop: str, cutoff: str, campaign: int, unit_ids: list[str] | None = None) -> pd.DataFrame:
        d = self.design(crop, cutoff)
        x = d[d["campaign"] == campaign]
        if unit_ids is not None:
            x = x[x["unit_id"].isin(unit_ids)]
        return x.reset_index(drop=True)


def _single_thread(bundle) -> None:
    """Au service, les prédictions portent sur quelques lignes : le parallélisme
    joblib (n_jobs>1) coûte plus qu'il ne rapporte. On force n_jobs=1."""
    for role in getattr(bundle, "roles", {}).values():
        for est in role.models.values():
            model = getattr(est, "model_", None)
            for step in getattr(model, "steps", []):
                if hasattr(step[1], "n_jobs"):
                    step[1].n_jobs = 1


_STORE = Store()
_LOCK = threading.Lock()


def get_store() -> Store:
    if not _STORE.loaded_at:
        with _LOCK:
            if not _STORE.loaded_at:
                _STORE.load()
    return _STORE


def reload_store() -> Store:
    with _LOCK:
        _STORE.load()
    return _STORE


def nan_to_none(v):
    if v is None:
        return None
    if isinstance(v, float | np.floating) and not np.isfinite(v):
        return None
    if isinstance(v, np.floating):
        return float(v)
    if isinstance(v, np.integer):
        return int(v)
    return v
