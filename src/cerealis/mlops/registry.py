"""MLflow : suivi des expériences, registre de modèles, alias `champion`, rollback.

Backend local : SQLite (mlflow.db) + artefacts dans mlartifacts/ — aucun service
supplémentaire. L'API ne dépend pas de MLflow : la version pointée par l'alias
`champion` est exportée dans models/serving/ (bundle + instantané du registre).
"""

from __future__ import annotations

import json
import os
import shutil
from datetime import UTC, datetime
from pathlib import Path

import joblib

from cerealis.config import PATHS, ROOT, load_params
from cerealis.logging_utils import get_logger

log = get_logger("registry")

TRACKING_URI = os.environ.get("MLFLOW_TRACKING_URI", f"sqlite:///{ROOT / 'mlflow.db'}")
ARTIFACT_ROOT = (ROOT / "mlartifacts").as_uri()
EXPERIMENT = "cerealis-yield-backtest"
ALIAS = "champion"
SERVING_DIR = PATHS.models / "serving"


def setup():
    os.environ.setdefault("MLFLOW_DISABLE_AGENT_HINT", "1")
    import mlflow

    mlflow.set_tracking_uri(TRACKING_URI)
    if mlflow.get_experiment_by_name(EXPERIMENT) is None:
        mlflow.create_experiment(EXPERIMENT, artifact_location=ARTIFACT_ROOT)
    mlflow.set_experiment(EXPERIMENT)
    return mlflow


def model_name() -> str:
    return load_params()["model"]["registry_name"]


def client():
    mlflow = setup()
    return mlflow.MlflowClient()


def current_champion_version() -> int | None:
    c = client()
    try:
        return int(c.get_model_version_by_alias(model_name(), ALIAS).version)
    except Exception:
        return None


def set_champion(version: int, reason: str) -> dict:
    c = client()
    name = model_name()
    previous = current_champion_version()
    c.set_registered_model_alias(name, ALIAS, str(version))
    c.set_model_version_tag(name, str(version), "promoted_at", datetime.now(UTC).isoformat(timespec="seconds"))
    c.set_model_version_tag(name, str(version), "promotion_reason", reason)
    if previous is not None and previous != version:
        c.set_model_version_tag(name, str(version), "previous_champion_version", str(previous))
    log.info("alias %s: v%s -> v%s (%s)", ALIAS, previous, version, reason)
    _append_history({"action": "promote", "from_version": previous, "to_version": version, "reason": reason})
    return {"previous": previous, "current": version}


def rollback() -> dict:
    """Remet l'alias champion sur la version précédente (tag previous_champion_version,
    à défaut la plus grande version inférieure) et ré-exporte le modèle servi."""
    c = client()
    name = model_name()
    cur = current_champion_version()
    if cur is None:
        raise RuntimeError("aucun champion enregistré")
    mv = c.get_model_version(name, str(cur))
    target = mv.tags.get("previous_champion_version")
    if target is None:
        lower = [int(v.version) for v in c.search_model_versions(f"name='{name}'") if int(v.version) < cur]
        if not lower:
            raise RuntimeError(f"pas de version antérieure à v{cur} : rollback impossible")
        target = max(lower)
    target = int(target)
    c.set_registered_model_alias(name, ALIAS, str(target))
    c.set_model_version_tag(name, str(target), "rolled_back_from", str(cur))
    _append_history({"action": "rollback", "from_version": cur, "to_version": target,
                     "reason": "make rollback"})
    export_serving(target)
    log.info("rollback: champion v%s -> v%s", cur, target)
    return {"from": cur, "to": target}


def export_serving(version: int | None = None) -> Path:
    """Télécharge la version (par défaut celle de l'alias) dans models/serving/."""
    mlflow = setup()
    name = model_name()
    version = version or current_champion_version()
    model = mlflow.sklearn.load_model(f"models:/{name}/{version}")
    SERVING_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SERVING_DIR / "bundle.joblib.tmp"
    joblib.dump(model, tmp)
    tmp.replace(SERVING_DIR / "bundle.joblib")
    snapshot = registry_snapshot()
    (SERVING_DIR / "registry.json").write_text(json.dumps(snapshot, indent=2, ensure_ascii=False))
    (SERVING_DIR / "mlflow_runs.json").write_text(json.dumps(runs_summary(), indent=1, ensure_ascii=False))
    log.info("exported %s v%s to %s", name, version, SERVING_DIR)
    return SERVING_DIR


def runs_summary() -> list[dict]:
    """Résumé des exécutions MLflow (lu par le MLOps Center, sans dépendance MLflow côté API)."""
    mlflow = setup()
    exp = mlflow.get_experiment_by_name(EXPERIMENT)
    df = mlflow.search_runs([exp.experiment_id], order_by=["attributes.start_time ASC"])
    keep_m = ["test_mae_qx_ha", "test_rmse_qx_ha", "test_r2", "val_mae_qx_ha", "coverage_empirical", "conformal_q"]
    out = []
    for _, r in df.iterrows():
        out.append({
            "run_id": r["run_id"], "run_name": r.get("tags.mlflow.runName"), "status": r["status"],
            "run_type": r.get("tags.run_type"), "start_time": str(r["start_time"]),
            "duration_s": (r["end_time"] - r["start_time"]).total_seconds() if r["end_time"] is not None else None,
            "data_fingerprint": r.get("tags.data_fingerprint"),
            "params": {k: r.get(f"params.{k}") for k in ("crop", "cutoff", "role", "model", "champion", "spec.family",
                                                         "spec.target_mode") if r.get(f"params.{k}") is not None},
            "metrics": {k: (None if r.get(f"metrics.{k}") != r.get(f"metrics.{k}") else r.get(f"metrics.{k}"))
                        for k in keep_m if f"metrics.{k}" in df.columns},
        })
    return out


def registry_snapshot() -> dict:
    c = client()
    name = model_name()
    versions = []
    for v in sorted(c.search_model_versions(f"name='{name}'"), key=lambda v: int(v.version)):
        versions.append({"version": int(v.version), "run_id": v.run_id, "status": v.status,
                         "created_at": datetime.fromtimestamp(v.creation_timestamp / 1000, UTC).isoformat(),
                         "tags": dict(v.tags)})
    return {"model_name": name, "alias": ALIAS, "champion_version": current_champion_version(),
            "tracking_uri": TRACKING_URI.replace(str(ROOT), "."), "versions": versions,
            "history": _read_history(), "exported_at": datetime.now(UTC).isoformat(timespec="seconds")}


def _history_file() -> Path:
    return PATHS.reports / "registry_history.json"


def _read_history() -> list:
    f = _history_file()
    return json.loads(f.read_text()) if f.exists() else []


def _append_history(entry: dict) -> None:
    hist = _read_history()
    hist.append({**entry, "at": datetime.now(UTC).isoformat(timespec="seconds")})
    _history_file().parent.mkdir(parents=True, exist_ok=True)
    _history_file().write_text(json.dumps(hist, indent=2, ensure_ascii=False))


def copy_pipeline_champion_to_serving() -> None:
    """Repli hors MLflow (ex. CI) : sert le champion produit par le pipeline."""
    SERVING_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(PATHS.models / "champion" / "bundle.joblib", SERVING_DIR / "bundle.joblib")
