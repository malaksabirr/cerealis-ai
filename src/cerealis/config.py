"""Chemins du projet et chargement des paramètres (params.yaml, config/units.yaml)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml


def _find_root() -> Path:
    env = os.environ.get("CEREALIS_ROOT")
    if env:
        return Path(env).resolve()
    here = Path(__file__).resolve()
    for parent in [here, *here.parents]:
        if (parent / "params.yaml").exists():
            return parent
    return Path.cwd()


ROOT = _find_root()


@dataclass(frozen=True)
class Paths:
    root: Path = ROOT

    @property
    def raw(self) -> Path:
        return self.root / "data" / "raw"

    @property
    def interim(self) -> Path:
        return self.root / "data" / "interim"

    @property
    def processed(self) -> Path:
        return self.root / "data" / "processed"

    @property
    def models(self) -> Path:
        return self.root / "models"

    @property
    def reports(self) -> Path:
        return self.root / "reports"

    @property
    def config(self) -> Path:
        return self.root / "config"

    def ensure(self) -> None:
        for p in (self.raw, self.interim, self.processed, self.models, self.reports):
            p.mkdir(parents=True, exist_ok=True)


PATHS = Paths()


@lru_cache(maxsize=1)
def load_params() -> dict[str, Any]:
    with open(ROOT / "params.yaml", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


@lru_cache(maxsize=1)
def load_units_config() -> dict[str, Any]:
    with open(ROOT / "config" / "units.yaml", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def campaign_label(harvest_year: int) -> str:
    """2023 -> '2022-23' (campagne semée à l'automne 2022, récoltée en 2023)."""
    return f"{harvest_year - 1}-{str(harvest_year)[-2:]}"


T_HA_TO_QX_HA = 10.0  # 1 t/ha = 10 quintaux/ha (1 quintal = 100 kg)
