"""Étape DVC 4 — entraînement, backtesting, sélection, registre MLflow.

Protocole (règle pré-enregistrée dans CADRAGE.md §4) :
- backtest en origine glissante sur 10 campagnes : les 5 dernières campagnes
  publiées constituent l'évaluation officielle (TEST) ; les 5 précédentes sont
  rapportées comme analyse de stabilité et n'interviennent pas dans la décision ;
- champion = modèle non-baseline tel que MAE_test ≤ 0,9 × meilleure baseline ET
  ≥ 3/5 campagnes gagnées (le plus simple à ±2 %) ; sinon la meilleure baseline ;
- challenger = meilleur modèle non retenu (MAE test), conservé et étiqueté ;
- chaque rôle est décliné par culture × date de coupure (prévision progressive),
  avec intervalles conformes calibrés en glissement.
"""

from __future__ import annotations

import hashlib
import json
import tempfile
import warnings
from datetime import UTC, datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from cerealis.config import PATHS, load_params
from cerealis.logging_utils import get_logger
from cerealis.mlops import registry
from cerealis.models.backtest import build_design, fit_final, rolling_backtest
from cerealis.models.bundle import RoleModels, ServingBundle, key
from cerealis.models.conformal import conformal_quantile, coverage_summary, rolling_intervals, scale_of
from cerealis.models.estimators import SPECS
from cerealis.models.metrics import metrics_table, regression_metrics
from cerealis.models.selection import select_champion

warnings.filterwarnings("ignore", category=UserWarning)
warnings.filterwarnings("ignore", category=FutureWarning)
log = get_logger("train")

BACKTEST_DIR = PATHS.models / "backtest"
CHAMPION_DIR = PATHS.models / "champion"


def fingerprint(*paths: Path) -> str:
    h = hashlib.md5()
    for p in paths:
        h.update(p.read_bytes())
    return h.hexdigest()[:12]


def _flat(d: dict, prefix: str = "") -> dict:
    out = {}
    for k, v in d.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(_flat(v, key + "."))
        else:
            out[key] = v if isinstance(v, int | float | str | bool) or v is None else json.dumps(v)
    return out


def _metric_dict(prefix: str, m: dict) -> dict:
    return {f"{prefix}{k}": float(v) for k, v in m.items() if isinstance(v, int | float) and v is not None}


def _log_artifact_json(mlflow, obj, name: str) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / name
        p.write_text(json.dumps(obj, indent=2, ensure_ascii=False, default=str))
        mlflow.log_artifact(str(p))


def frozen_from_flaml(fold_models: dict, spec: dict) -> dict:
    """Fige la meilleure configuration FLAML (dernier fold de validation) pour la
    réutiliser sur les autres cultures/coupures sans relancer la recherche."""
    last = fold_models[max(fold_models)]
    est = last.automl_.model.estimator
    cls = f"{type(est).__module__}.{type(est).__name__}"
    p = {k: v for k, v in est.get_params().items() if k not in ("n_jobs", "verbose", "verbosity")}
    return {**spec, "family": "frozen", "estimator_class": cls, "estimator_params": p,
            "frozen_from": "flaml_automl (dernier fold de validation)"}


def main() -> None:
    params = load_params()
    np.random.seed(params["seed"])
    m = params["model"]
    cutoffs = params["calendar"]["cutoffs"]
    final_cut, primary = cutoffs[-1], m["primary_crop"]
    panel = pd.read_parquet(PATHS.processed / "panel.parquet")
    feats = pd.read_parquet(PATHS.processed / "features.parquet")
    fp = fingerprint(PATHS.processed / "panel.parquet", PATHS.processed / "features.parquet")
    BACKTEST_DIR.mkdir(parents=True, exist_ok=True)
    CHAMPION_DIR.mkdir(parents=True, exist_ok=True)

    design, wf = build_design(panel, feats, final_cut, primary)
    observed = sorted(design.loc[design["is_valid"], "campaign"].unique())
    n_t, n_v = m["n_test_campaigns"], m["n_validation_campaigns"]
    test = [int(c) for c in observed[-n_t:]]
    val = [int(c) for c in observed[-(n_t + n_v):-n_t]]
    folds = val + test
    last_obs = int(observed[-1])
    log.info("validation %s | test %s | data %s", val, test, fp)

    mlflow = registry.setup()
    all_preds, fold_logs, run_ids, fold_models = [], {}, {}, {}
    for spec in SPECS:
        with mlflow.start_run(run_name=spec["name"]) as run:
            pred, flog, models = rolling_backtest(design, wf, spec, folds, params, keep_models=True)
            fold_models[spec["name"]] = models
            mv = regression_metrics(*pred.loc[pred["fold"].isin(val), ["y_true", "y_pred"]].T.values)
            mt = regression_metrics(pred.loc[pred["fold"].isin(test), "y_true"],
                                    pred.loc[pred["fold"].isin(test), "y_pred"],
                                    pred.loc[pred["fold"].isin(test), "area_ha"])
            per_fold = metrics_table(pred, ["fold"]).set_index("fold")["mae_qx_ha"]
            mlflow.log_params(_flat({k: v for k, v in spec.items() if k != "name"}, "spec."))
            mlflow.log_params({"crop": primary, "cutoff": final_cut, "n_weather_features": len(wf),
                               "validation_campaigns": json.dumps(val), "test_campaigns": json.dumps(test),
                               "protocol": "expanding-window rolling origin", "seed": params["seed"]})
            mlflow.log_metrics({**_metric_dict("val_", mv), **_metric_dict("test_", mt),
                                **{f"mae_qx_ha_fold_{int(k)}": float(v) for k, v in per_fold.items()}})
            mlflow.set_tags({"run_type": "candidate", "data_fingerprint": fp, "model_family": spec["family"]})
            _log_artifact_json(mlflow, flog, "fold_log.json")
            with tempfile.TemporaryDirectory() as tmp:
                pth = Path(tmp) / "predictions.csv"
                pred.to_csv(pth, index=False)
                mlflow.log_artifact(str(pth))
            run_ids[spec["name"]] = run.info.run_id
        fold_logs[spec["name"]] = flog
        all_preds.append(pred)
        log.info("%-26s val MAE %.2f | test MAE %.2f qx/ha", spec["name"], mv["mae_qx_ha"], mt["mae_qx_ha"])
    P = pd.concat(all_preds, ignore_index=True)
    P.to_parquet(BACKTEST_DIR / "candidates.parquet", index=False)

    # --- décision (règle pré-enregistrée, TEST) + analyse de stabilité ---------------
    tst = select_champion(P[P["fold"].isin(test)], SPECS, params)
    stab = select_champion(P[P["fold"].isin(val)], SPECS, params)
    full = select_champion(P, SPECS, params)  # 10 campagnes : robustesse (informatif)
    spec_by = {s["name"]: s for s in SPECS}
    champion = tst["champion"]
    non_base = [r for r in tst["table"] if r["family"] != "baseline" and r["model"] != champion]
    challenger = min(non_base, key=lambda r: r["mae_qx_ha"])["model"] if non_base else None
    crit = next(r for r in tst["table"] if r["model"] == (challenger if spec_by[champion]["family"] == "baseline"
                                                            else champion))
    decision = {
        "rule": "CADRAGE.md §4 — MAE_test ≤ 0,9 × meilleure baseline et ≥ 3/5 campagnes gagnées",
        "champion": champion, "challenger": challenger, "reason": tst["reason"],
        "best_baseline_test": tst["best_baseline"], "mae_ref_test_qx_ha": tst["mae_ref_qx_ha"],
        "threshold_qx_ha": tst["threshold_qx_ha"],
        "best_model_test": {"model": crit["model"], "mae_qx_ha": crit["mae_qx_ha"],
                            "improvement": crit["improvement_vs_best_baseline"],
                            "folds_beating_best_baseline": crit["folds_beating_best_baseline"],
                            "meets_success_criterion": crit["meets_success_criterion"]},
        "success_criterion_met": bool(spec_by[champion]["family"] != "baseline"),
        "stability_validation_2014_2018": {"best_model": stab["champion"], "reason": stab["reason"]},
        "robustness_10_campaigns": {"best_model": full["champion"], "reason": full["reason"]},
    }
    log.info("champion: %s | challenger: %s", champion, challenger)

    # --- déclinaison rôle × culture × coupure, conformal, ajustement final ------------
    level, n_cal, min_scale = m["interval_level"], m["n_calibration_campaigns"], m["min_scale_t_ha"]
    base_spec = spec_by["baseline_hist_mean"]
    designs = {(crop, cut): build_design(panel, feats, cut, crop) for crop in m["crops"] for cut in cutoffs}
    base_test = {}
    for (crop, cut), (d_c, wf_c) in designs.items():
        b, _, _ = rolling_backtest(d_c, wf_c, base_spec, test, params)
        base_test[key(crop, cut)] = regression_metrics(b["y_true"], b["y_pred"], b["area_ha"]) if len(b) else {}
    roles, grid_frames, iv_frames = {}, [], []
    for role, name in (("champion", champion), ("challenger", challenger)):
        if name is None:
            continue
        rspec = spec_by[name]
        if rspec["family"] == "flaml":
            rspec = frozen_from_flaml(fold_models[name], rspec)
        models, wfs, conformal, bt = {}, {}, {}, {}
        for (crop, cut), (d_c, wf_c) in designs.items():
            k = key(crop, cut)
            if crop == primary and cut == final_cut and rspec["family"] != "frozen":
                pred_c = P[P["model"] == name].copy()
            else:
                pred_c, _, _ = rolling_backtest(d_c, wf_c, rspec, folds, params)
            pred_c = pred_c.assign(crop=crop, cutoff=cut, role=role, model=name)
            grid_frames.append(pred_c)
            iv = rolling_intervals(pred_c, test, n_cal, level, min_scale)
            cov = coverage_summary(iv, level)
            iv_frames.append(iv.assign(crop=crop, cutoff=cut, role=role))
            te = pred_c[pred_c["fold"].isin(test)]
            scores = (te["y_true"] - te["y_pred"]).abs() / scale_of(te, min_scale)
            q_deploy = conformal_quantile(scores.to_numpy(), level)
            conformal[k] = {"q": q_deploy, "level": level, "calibrated": cov.get("calibrated", False),
                            "empirical_coverage": cov.get("empirical"), "tolerance": cov.get("tolerance_2sd"),
                            "mean_width_qx_ha": cov.get("mean_width_qx_ha"),
                            "n_calibration": int(len(scores)), "calibration_campaigns": test}
            mt = regression_metrics(te["y_true"], te["y_pred"], te["area_ha"])
            mv = regression_metrics(*pred_c.loc[pred_c["fold"].isin(val), ["y_true", "y_pred"]].T.values)
            bt[k] = {"test": mt, "validation": mv, "baseline_hist_mean_test": base_test[k], "coverage": cov,
                     "mae_by_fold": metrics_table(pred_c, ["fold"]).set_index("fold")["mae_qx_ha"].to_dict()}
            est, info = fit_final(d_c, wf_c, rspec, params, last_obs)
            models[k], wfs[k] = est, wf_c
            with mlflow.start_run(run_name=f"{role}_{name}_{crop}_{cut}"):
                mlflow.log_params({"role": role, "model": name, "crop": crop, "cutoff": cut,
                                   "n_weather_features": len(wf_c), "test_campaigns": json.dumps(test),
                                   "n_train_final": info["n_train"]})
                mlflow.log_metrics({**_metric_dict("test_", mt), **_metric_dict("val_", mv),
                                    "conformal_q": float(min(q_deploy, 1e6)),
                                    "coverage_empirical": float(cov.get("empirical") or 0),
                                    **_metric_dict("baseline_test_", base_test[k])})
                mlflow.set_tags({"run_type": f"{role}_grid", "data_fingerprint": fp})
            log.info("%-10s %-12s %s test MAE %.2f (baseline %.2f) coverage %.2f", role, crop, cut,
                     mt["mae_qx_ha"], base_test[k].get("mae_qx_ha", float("nan")), cov.get("empirical") or float("nan"))
        roles[role] = RoleModels(name=name, spec=rspec, models=models, weather_features=wfs,
                                 conformal=conformal, backtest=bt)
    G = pd.concat(grid_frames, ignore_index=True)
    G.to_parquet(BACKTEST_DIR / "role_grid.parquet", index=False)
    IV = pd.concat(iv_frames, ignore_index=True)
    IV.to_parquet(BACKTEST_DIR / "intervals.parquet", index=False)
    joblib.dump({r: fold_models[roles[r].name] for r in roles if roles[r].spec["family"] not in ("frozen",)},
                BACKTEST_DIR / "role_fold_models.joblib")

    bundle = ServingBundle(
        roles=roles, default_crop=primary, default_cutoff=final_cut, trained_through=last_obs,
        min_scale=min_scale, created_at=datetime.now(UTC).isoformat(timespec="seconds"), data_fingerprint=fp,
        decision=decision, extra={"validation_campaigns": val, "test_campaigns": test},
    )
    joblib.dump(bundle, CHAMPION_DIR / "bundle.joblib")

    # --- registre MLflow : nouvelle version + alias champion ---------------------------
    import mlflow.sklearn

    with mlflow.start_run(run_name=f"final_{champion}") as run:
        mt = roles["champion"].backtest[key(primary, final_cut)]["test"]
        mlflow.log_params({"champion": champion, "challenger": challenger, "trained_through": last_obs,
                           "data_fingerprint": fp,
                           **_flat({k: v for k, v in roles["champion"].spec.items() if k != "name"}, "spec.")})
        mlflow.log_metrics(_metric_dict("test_", mt))
        mlflow.set_tags({"run_type": "final", "data_fingerprint": fp})
        info = mlflow.sklearn.log_model(sk_model=bundle, name="model",
                                        registered_model_name=m["registry_name"],
                                        serialization_format="cloudpickle")
        final_run = run.info.run_id
    version = int(info.registered_model_version)
    registry.set_champion(version, f"pipeline train {datetime.now(UTC).date()} — champion {champion}, "
                                   f"challenger {challenger}")
    registry.export_serving(version)

    summary = {
        "protocol": {"validation_campaigns": val, "test_campaigns": test, "crop": primary, "cutoff": final_cut,
                     "eligible_rule": "cible valide + historique provincial + météo disponible à la coupure"},
        "decision": decision, "evaluation_test": tst, "stability_validation": stab, "robustness_10_campaigns": full,
        "roles": {r: {"model": v.name, "spec": {k: x for k, x in v.spec.items() if k != "estimator_params"}}
                  for r, v in roles.items()},
        "fold_logs": fold_logs, "mlflow": {"candidate_runs": run_ids, "final_run": final_run,
                                           "registered_version": version, "model_name": m["registry_name"]},
        "grid": {r: {k: {"test_mae_qx_ha": b["test"]["mae_qx_ha"], "validation_mae_qx_ha": b["validation"]["mae_qx_ha"],
                         "baseline_mae_qx_ha": b["baseline_hist_mean_test"].get("mae_qx_ha"),
                         "coverage": b["coverage"].get("empirical"), "calibrated": b["coverage"].get("calibrated")}
                     for k, b in v.backtest.items()} for r, v in roles.items()},
        "data_fingerprint": fp,
    }
    (PATHS.reports / "train_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False, default=str))
    log.info("registered %s v%d (alias champion = %s)", m["registry_name"], version, champion)


if __name__ == "__main__":
    main()
