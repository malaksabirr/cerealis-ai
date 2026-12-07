"""Estimateurs du panel : baselines, modèles linéaires/arbres contraints, FLAML borné.

Tous exposent fit(X: DataFrame, y) / predict(X: DataFrame) et sont sérialisables
(joblib/cloudpickle). L'imputation et la standardisation sont apprises dans
fit() — donc uniquement sur le jeu d'entraînement du fold.

Modes de cible :
- "level"   : on prédit directement le rendement (t/ha) ;
- "anomaly" : on prédit l'écart à la moyenne historique provinciale ANTÉRIEURE
  (yield_hist_mean, calculée sans la campagne prédite), puis on l'y rajoute ;
- "ratio"   : on prédit le rapport rendement / moyenne historique antérieure
  (effet multiplicatif d'une sécheresse), puis on le multiplie par cette moyenne.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin, clone
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import ElasticNetCV, RidgeCV
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

LAG_INPUTS = ["yield_lag1", "yield_mean3", "yield_hist_mean", "yield_hist_std"]
MIN_REF_T_HA = 0.2  # plancher de la moyenne historique pour le mode "ratio"


def _ref(X: pd.DataFrame) -> np.ndarray:
    return np.maximum(X["yield_hist_mean"].to_numpy(dtype=float), MIN_REF_T_HA)


def target_offset(X: pd.DataFrame, mode: str) -> np.ndarray:
    return X["yield_hist_mean"].to_numpy(dtype=float) if mode == "anomaly" else np.zeros(len(X))


def to_target(y: np.ndarray, X: pd.DataFrame, mode: str) -> np.ndarray:
    if mode == "anomaly":
        return y - X["yield_hist_mean"].to_numpy(dtype=float)
    if mode == "ratio":
        return y / _ref(X)
    return y


def from_target(z: np.ndarray, X: pd.DataFrame, mode: str) -> np.ndarray:
    if mode == "anomaly":
        return z + X["yield_hist_mean"].to_numpy(dtype=float)
    if mode == "ratio":
        return z * _ref(X)
    return z


class CampaignExpandingSplit:
    """Découpage interne chronologique : pour chacune des k dernières campagnes du
    jeu d'entraînement, validation = cette campagne, apprentissage = campagnes
    strictement antérieures. Jamais de validation sur le passé avec un modèle
    entraîné sur le futur."""

    shuffle = False

    def __init__(self, campaigns: np.ndarray, n_splits: int = 3):
        self.campaigns = np.asarray(campaigns)
        self.n_splits = n_splits

    def get_n_splits(self, *args, **kwargs) -> int:
        return min(self.n_splits, len(np.unique(self.campaigns)) - 1)

    def split(self, X=None, y=None, groups=None):
        uniq = np.sort(np.unique(self.campaigns))
        for c in uniq[-self.get_n_splits():]:
            tr = np.flatnonzero(self.campaigns < c)
            va = np.flatnonzero(self.campaigns == c)
            if len(tr) and len(va):
                yield tr, va


class LagBaseline(BaseEstimator, RegressorMixin):
    """Baseline naïve : prédit une colonne d'historique (repli sur la moyenne d'entraînement)."""

    def __init__(self, column: str = "yield_lag1"):
        self.column = column

    def fit(self, X: pd.DataFrame, y):
        self.fallback_ = float(np.nanmean(y))
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return X[self.column].fillna(self.fallback_).to_numpy(dtype=float)


class PanelRegressor(BaseEstimator, RegressorMixin):
    """Enveloppe : sélection des colonnes, mode de cible, estimateur scikit-learn."""

    def __init__(self, estimator=None, features: list[str] | None = None, target_mode: str = "anomaly",
                 inner_cv: bool = False, n_inner: int = 3):
        self.estimator = estimator
        self.features = features
        self.target_mode = target_mode
        self.inner_cv = inner_cv
        self.n_inner = n_inner

    def _offset(self, X: pd.DataFrame) -> np.ndarray:
        return target_offset(X, self.target_mode)

    def fit(self, X: pd.DataFrame, y):
        y = np.asarray(y, dtype=float)
        est = clone(self.estimator)
        if self.inner_cv:
            splitter = CampaignExpandingSplit(X["campaign"].to_numpy(), self.n_inner)
            last = est.steps[-1][1]
            last.set_params(cv=list(splitter.split()))
        est.fit(X[self.features], to_target(y, X, self.target_mode))
        self.model_ = est
        return self

    def predict_transformed(self, X: pd.DataFrame) -> np.ndarray:
        return self.model_.predict(X[self.features])

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return np.clip(from_target(self.predict_transformed(X), X, self.target_mode), 0.0, None)


class FlamlRegressor(BaseEstimator, RegressorMixin):
    """AutoML FLAML borné : estimateurs et hyperparamètres restreints, nombre
    d'essais fixe (reproductible), validation interne par campagnes chronologiques
    (pas de k-fold aléatoire), métrique MAE, graine fixée."""

    def __init__(self, features: list[str] | None = None, target_mode: str = "anomaly", max_iter: int = 40,
                 estimator_list: tuple[str, ...] = ("lgbm", "rf", "extra_tree"), n_inner: int = 3, seed: int = 42,
                 n_jobs: int = 4):
        self.features = features
        self.target_mode = target_mode
        self.max_iter = max_iter
        self.estimator_list = estimator_list
        self.n_inner = n_inner
        self.seed = seed
        self.n_jobs = n_jobs

    @staticmethod
    def search_space() -> dict:
        from flaml import tune

        trees = {
            "n_estimators": {"domain": tune.lograndint(lower=50, upper=400), "init_value": 100},
            "max_leaves": {"domain": tune.lograndint(lower=4, upper=32), "init_value": 8},
        }
        return {
            "lgbm": {
                "n_estimators": {"domain": tune.lograndint(lower=20, upper=400), "init_value": 50},
                "num_leaves": {"domain": tune.lograndint(lower=4, upper=16), "init_value": 6},
                "min_child_samples": {"domain": tune.lograndint(lower=10, upper=60), "init_value": 20},
                "learning_rate": {"domain": tune.loguniform(lower=0.01, upper=0.2), "init_value": 0.05},
                "log_max_bin": {"domain": tune.lograndint(lower=3, upper=8), "init_value": 6},
                "colsample_bytree": {"domain": tune.uniform(lower=0.5, upper=1.0), "init_value": 0.8},
                "reg_alpha": {"domain": tune.loguniform(lower=1e-3, upper=10), "init_value": 0.01},
                "reg_lambda": {"domain": tune.loguniform(lower=1e-2, upper=10), "init_value": 1.0},
            },
            "rf": trees,
            "extra_tree": trees,
        }

    def fit(self, X: pd.DataFrame, y):
        from flaml import AutoML

        X = X.reset_index(drop=True)
        y = to_target(np.asarray(y, dtype=float), X, self.target_mode)
        automl = AutoML(mlflow_logging=False)
        automl.fit(
            X_train=X[self.features], y_train=y, task="regression", metric="mae",
            time_budget=-1, max_iter=self.max_iter, estimator_list=list(self.estimator_list),
            eval_method="cv", split_type=CampaignExpandingSplit(X["campaign"].to_numpy(), self.n_inner),
            custom_hp=self.search_space(), seed=self.seed, n_jobs=self.n_jobs, verbose=0,
            retrain_full=True, log_file_name="", early_stop=True, mlflow_logging=False,
        )
        self.automl_ = automl
        self.best_estimator_ = automl.best_estimator
        self.best_config_ = automl.best_config
        self.best_loss_ = automl.best_loss
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        X = X.reset_index(drop=True)
        return np.clip(from_target(self.automl_.predict(X[self.features]), X, self.target_mode), 0.0, None)


def _imputed(estimator, scale: bool) -> Pipeline:
    steps = [("impute", SimpleImputer(strategy="median"))]
    if scale:
        steps.append(("scale", StandardScaler()))
    steps.append(("model", estimator))
    return Pipeline(steps)


def model_features(weather_features: list[str], spec: dict) -> list[str]:
    feats = list(weather_features) + LAG_INPUTS
    if spec.get("trend", True):
        feats.append("campaign_index")
    return feats


def build_estimator(spec: dict, weather_features: list[str], params: dict):
    """Fabrique un estimateur non entraîné à partir d'une spécification."""
    fam = spec["family"]
    m = params["model"]
    if fam == "baseline":
        return LagBaseline(column=spec["column"])
    feats = model_features(weather_features, spec)
    mode = spec.get("target_mode", "anomaly")
    if fam == "ridge":
        return PanelRegressor(_imputed(RidgeCV(alphas=m["ridge_alphas"]), True), feats, mode, inner_cv=True)
    if fam == "elasticnet":
        est = ElasticNetCV(alphas=m["enet_alphas"], l1_ratio=m["enet_l1_ratio"], max_iter=20000,
                           random_state=params["seed"])
        return PanelRegressor(_imputed(est, True), feats, mode, inner_cv=True)
    if fam == "rf":
        est = RandomForestRegressor(**m["rf"], random_state=params["seed"], n_jobs=4)
        return PanelRegressor(_imputed(est, False), feats, mode)
    if fam == "hgb":
        est = HistGradientBoostingRegressor(**m["hgb"], random_state=params["seed"])
        return PanelRegressor(_imputed(est, False), feats, mode)
    if fam == "frozen":
        import importlib

        mod, cls = spec["estimator_class"].rsplit(".", 1)
        est = getattr(importlib.import_module(mod), cls)(**spec["estimator_params"])
        return PanelRegressor(_imputed(est, False), feats, mode)
    if fam == "flaml":
        f = m["flaml"]
        return FlamlRegressor(feats, mode, f["max_iter"], tuple(f["estimator_list"]),
                              f["inner_val_campaigns"], params["seed"])
    raise ValueError(f"unknown model family {fam}")


# Spécifications comparées (même protocole, mêmes observations d'évaluation).
# Les modes de cible et familles ont été choisis sur la période de VALIDATION
# (2014–2018) uniquement — voir EXPERIMENTS.md.
SPECS: list[dict] = [
    {"name": "baseline_last_value", "family": "baseline", "column": "yield_lag1", "complexity": 0},
    {"name": "baseline_mean_3", "family": "baseline", "column": "yield_mean3", "complexity": 0},
    {"name": "baseline_hist_mean", "family": "baseline", "column": "yield_hist_mean", "complexity": 0},
    {"name": "ridge_level", "family": "ridge", "target_mode": "level", "complexity": 1},
    {"name": "ridge_anomaly", "family": "ridge", "target_mode": "anomaly", "complexity": 1},
    {"name": "ridge_ratio", "family": "ridge", "target_mode": "ratio", "complexity": 1},
    {"name": "elasticnet_anomaly", "family": "elasticnet", "target_mode": "anomaly", "complexity": 2},
    {"name": "rf_constrained_anomaly", "family": "rf", "target_mode": "anomaly", "complexity": 3},
    {"name": "rf_constrained_ratio", "family": "rf", "target_mode": "ratio", "complexity": 3},
    {"name": "hgb_constrained_ratio", "family": "hgb", "target_mode": "ratio", "complexity": 3},
    {"name": "flaml_automl_ratio", "family": "flaml", "target_mode": "ratio", "complexity": 4},
]
