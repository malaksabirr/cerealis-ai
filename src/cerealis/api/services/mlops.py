"""MLOps Center : pipeline DVC, versions, registre, exécutions, dérive, latence."""

from __future__ import annotations

import time

import yaml

from cerealis.api.latency import RECORDER
from cerealis.api.store import Store
from cerealis.config import ROOT, campaign_label


def pipeline(store: Store) -> dict:
    stages = []
    dvc_yaml = ROOT / "dvc.yaml"
    dvc_lock = ROOT / "dvc.lock"
    spec = yaml.safe_load(dvc_yaml.read_text()) if dvc_yaml.exists() else {"stages": {}}
    lock = yaml.safe_load(dvc_lock.read_text()) if dvc_lock.exists() else {"stages": {}}
    for name, st in spec.get("stages", {}).items():
        lk = lock.get("stages", {}).get(name, {})
        outs = []
        for o in lk.get("outs", []):
            outs.append({"path": o.get("path"), "md5": (o.get("md5") or "")[:12], "size": o.get("size"),
                         "nfiles": o.get("nfiles")})
        stages.append({"name": name, "cmd": st.get("cmd"), "deps": len(st.get("deps", [])),
                       "params": st.get("params", []), "locked": bool(lk), "outs": outs})
    return {"stages": stages, "status": store.pipeline_status,
            "dataset": {"fingerprint": store.bundle.data_fingerprint if store.bundle else None,
                        "first_campaign": campaign_label(int(store.meta["first_campaign"])),
                        "last_observed": campaign_label(store.last_observed),
                        "weather_through": str(store.weather_through),
                        "panel_rows": store.meta.get("panel_rows"), "valid_targets": store.meta.get("valid_targets")}}


def registry(store: Store) -> dict:
    b = store.bundle
    return {"registry": store.registry, "model_source": store.model_source,
            "bundle": {"created_at": b.created_at, "trained_through": campaign_label(b.trained_through),
                       "data_fingerprint": b.data_fingerprint,
                       "roles": {r: {"model": v.name, "family": v.spec.get("family"),
                                     "target_mode": v.spec.get("target_mode"), "n_models": len(v.models)}
                                 for r, v in b.roles.items()},
                       "decision": b.decision},
            "runs": store.mlflow_runs, "n_runs": len(store.mlflow_runs)}


def latency(store: Store) -> dict:
    return {"live": RECORDER.summary(), "uptime_s": time.time() - RECORDER.started,
            "benchmark": store.latency_benchmark}
