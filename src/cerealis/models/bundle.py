"""Bundle servi par l'API (une version du registre MLflow = un bundle).

Deux rôles :
- `champion`   : modèle retenu par la règle de décision pré-enregistrée (CADRAGE.md) ;
  sert les prévisions officielles ;
- `challenger` : meilleur modèle météo non retenu (s'il existe) ; sert les analyses
  de sensibilité et la comparaison, toujours étiqueté comme tel.
Chaque rôle contient un modèle par (culture, date de coupure), ses variables, sa
calibration conforme et ses métriques de backtest.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from cerealis.models.conformal import scale_of


def key(crop: str, cutoff: str) -> str:
    return f"{crop}|{cutoff}"


@dataclass
class RoleModels:
    name: str
    spec: dict
    models: dict[str, Any]
    weather_features: dict[str, list[str]]
    conformal: dict[str, dict]
    backtest: dict[str, dict]

    def predict(self, crop: str, cutoff: str, X: pd.DataFrame) -> np.ndarray:
        return self.models[key(crop, cutoff)].predict(X)

    def interval(self, crop: str, cutoff: str, X: pd.DataFrame, yhat: np.ndarray, min_scale: float):
        """Intervalle conforme uniquement si la calibration empirique est validée."""
        c = self.conformal.get(key(crop, cutoff))
        if not c or not c.get("calibrated") or not np.isfinite(c.get("q", np.inf)):
            return None
        s = scale_of(X, min_scale)
        return np.clip(yhat - c["q"] * s, 0, None), yhat + c["q"] * s


@dataclass
class ServingBundle:
    roles: dict[str, RoleModels]
    default_crop: str
    default_cutoff: str
    trained_through: int
    min_scale: float
    created_at: str
    data_fingerprint: str
    decision: dict
    extra: dict = field(default_factory=dict)

    @property
    def champion(self) -> RoleModels:
        return self.roles["champion"]

    def role(self, name: str) -> RoleModels:
        if name not in self.roles:
            raise KeyError(f"rôle {name!r} indisponible ({sorted(self.roles)})")
        return self.roles[name]

    def predict(self, X: pd.DataFrame) -> np.ndarray:  # interface sklearn (registre MLflow)
        return self.champion.predict(self.default_crop, self.default_cutoff, X)
