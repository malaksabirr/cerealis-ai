"""Étape DVC 5 — évaluation : rapports de backtest, équité, explicabilité globale.

Sorties :
- reports/evaluation.json : comparaison des modèles (test, stabilité, 10 campagnes),
  erreurs par campagne / UPH, distributions, agrégat national, prévision
  progressive, cultures, intervalles, équité, importance des variables ;
- reports/metrics.json : métriques clés suivies par DVC (`dvc metrics show`).
"""

from __future__ import annotations

import json
import warnings

import joblib
import numpy as np
import pandas as pd

from cerealis.config import PATHS, T_HA_TO_QX_HA, campaign_label, load_params
from cerealis.logging_utils import get_logger
from cerealis.models.backtest import build_design
from cerealis.models.metrics import metrics_table, regression_metrics

warnings.filterwarnings("ignore")
log = get_logger("evaluate")

FAMILIES = [
    ("rain", "Pluie"), ("dry_days", "Jours secs"), ("gwet", "Humidité du sol"), ("heat_days", "Jours de chaleur"),
    ("frost_days", "Jours de gel"), ("tmax", "Température max."), ("tmean", "Température moyenne"),
    ("rad", "Rayonnement"), ("yield", "Historique de rendement"), ("campaign_index", "Tendance"),
]


def feature_family(name: str) -> str:
    for prefix, label in FAMILIES:
        if name.startswith(prefix):
            return label
    return "Autre"


def _records(df: pd.DataFrame) -> list[dict]:
    return json.loads(df.to_json(orient="records", double_precision=6))


def national(pred: pd.DataFrame) -> pd.DataFrame:
    """Agrégat national pondéré par la superficie publiée de la campagne (évaluation)."""
    g = pred.dropna(subset=["area_ha"]).groupby("fold")
    return pd.DataFrame({
        "observed_t_ha": g.apply(lambda x: np.average(x["y_true"], weights=x["area_ha"])),
        "predicted_t_ha": g.apply(lambda x: np.average(x["y_pred"], weights=x["area_ha"])),
        "n_units": g.size(),
    }).reset_index()


def permutation_importance(models: dict, design: pd.DataFrame, folds: list[int], seed: int, n_repeats: int = 10):
    rng = np.random.default_rng(seed)
    rows = []
    for t in folds:
        est = models.get(t)
        if est is None or not hasattr(est, "features"):
            continue
        te = design[(design["campaign"] == t) & design["eligible"]].reset_index(drop=True)
        base = np.mean(np.abs(est.predict(te) - te["yield_t_ha"]))
        for f in est.features:
            inc = []
            for _ in range(n_repeats):
                x = te.copy()
                x[f] = rng.permutation(x[f].to_numpy())
                inc.append(np.mean(np.abs(est.predict(x) - te["yield_t_ha"])) - base)
            rows.append({"fold": t, "feature": f, "mae_increase_t_ha": float(np.mean(inc))})
    if not rows:
        return []
    imp = (pd.DataFrame(rows).groupby("feature")["mae_increase_t_ha"].agg(["mean", "std"]).reset_index()
           .rename(columns={"mean": "mae_increase_t_ha", "std": "std_across_folds"}))
    imp["mae_increase_qx_ha"] = imp["mae_increase_t_ha"] * T_HA_TO_QX_HA
    imp["family"] = imp["feature"].map(feature_family)
    return imp.sort_values("mae_increase_qx_ha", ascending=False)


def grouped_permutation_importance(models: dict, design: pd.DataFrame, folds: list[int], seed: int,
                                   n_repeats: int = 20) -> pd.DataFrame:
    """Permutation conjointe de toutes les variables d'une même famille (mêmes lignes
    permutées) : évite la dilution de l'importance entre variables corrélées."""
    rng = np.random.default_rng(seed)
    rows = []
    for t in folds:
        est = models.get(t)
        if est is None or not hasattr(est, "features"):
            continue
        te = design[(design["campaign"] == t) & design["eligible"]].reset_index(drop=True)
        base = np.mean(np.abs(est.predict(te) - te["yield_t_ha"]))
        fams: dict[str, list[str]] = {}
        for f in est.features:
            fams.setdefault(feature_family(f), []).append(f)
        for fam, cols in fams.items():
            inc = []
            for _ in range(n_repeats):
                x = te.copy()
                perm = rng.permutation(len(x))
                x[cols] = x[cols].to_numpy()[perm]
                inc.append(np.mean(np.abs(est.predict(x) - te["yield_t_ha"])) - base)
            rows.append({"fold": t, "family": fam, "n_features": len(cols), "mae_increase_t_ha": float(np.mean(inc))})
    g = pd.DataFrame(rows).groupby(["family", "n_features"])["mae_increase_t_ha"].agg(["mean", "std"]).reset_index()
    g["mae_increase_qx_ha"] = g["mean"] * T_HA_TO_QX_HA
    g["std_across_folds_qx_ha"] = g["std"] * T_HA_TO_QX_HA
    return g.drop(columns=["mean", "std"]).sort_values("mae_increase_qx_ha", ascending=False)


def main() -> None:
    params = load_params()
    summary = json.loads((PATHS.reports / "train_summary.json").read_text())
    test = summary["protocol"]["test_campaigns"]
    val = summary["protocol"]["validation_campaigns"]
    roles = {r: v["model"] for r, v in summary["roles"].items()}
    P = pd.read_parquet(PATHS.models / "backtest" / "candidates.parquet")
    G = pd.read_parquet(PATHS.models / "backtest" / "role_grid.parquet")
    IV = pd.read_parquet(PATHS.models / "backtest" / "intervals.parquet")
    panel = pd.read_parquet(PATHS.processed / "panel.parquet")
    feats = pd.read_parquet(PATHS.processed / "features.parquet")
    units = pd.read_parquet(PATHS.processed / "units.parquet")
    final_cut = params["calendar"]["cutoffs"][-1]
    primary = params["model"]["primary_crop"]

    Pt = P[P["fold"].isin(test)]
    comp = []
    for name, g in P.groupby("model"):
        mt = regression_metrics(g.loc[g["fold"].isin(test), "y_true"], g.loc[g["fold"].isin(test), "y_pred"],
                                g.loc[g["fold"].isin(test), "area_ha"])
        mv = regression_metrics(g.loc[g["fold"].isin(val), "y_true"], g.loc[g["fold"].isin(val), "y_pred"])
        ma = regression_metrics(g["y_true"], g["y_pred"])
        comp.append({"model": name, "test": mt, "validation": mv, "all_10": ma,
                     "role": next((r for r, n in roles.items() if n == name), None)})
    comp.sort(key=lambda r: r["test"]["mae_qx_ha"])
    by_fold = metrics_table(P, ["model", "fold"])
    by_unit = metrics_table(Pt[Pt["model"].isin([*roles.values(), "baseline_hist_mean"])], ["model", "unit_id"])
    by_unit["unit_name"] = by_unit["unit_id"].map(units.set_index("unit_id")["name"])

    # distributions d'erreurs et nuage prédit/observé (test)
    dist, scatter = {}, []
    edges = np.arange(-30, 32, 2.0)
    for name in {*roles.values(), "baseline_hist_mean"}:
        e = (Pt.loc[Pt["model"] == name, "y_pred"] - Pt.loc[Pt["model"] == name, "y_true"]) * T_HA_TO_QX_HA
        h, _ = np.histogram(np.clip(e, edges[0], edges[-1] - 1e-9), bins=edges)
        dist[name] = {"bin_edges_qx_ha": edges.tolist(), "counts": h.tolist(),
                      "quantiles_qx_ha": {q: float(np.quantile(e, q / 100)) for q in (5, 25, 50, 75, 95)}}
    for name in roles.values():
        s = Pt[Pt["model"] == name][["unit_id", "unit_name", "fold", "y_true", "y_pred"]].copy()
        s["model"] = name
        scatter.append(s)
    scatter_df = pd.concat(scatter) if scatter else pd.DataFrame()
    for c in ("y_true", "y_pred"):
        scatter_df[c.replace("y_", "") + "_qx_ha"] = scatter_df[c] * T_HA_TO_QX_HA

    nat = {}
    for name in {*roles.values(), "baseline_hist_mean", "baseline_mean_3"}:
        n = national(P[P["model"] == name])
        n["campaign_label"] = n["fold"].map(campaign_label)
        nat[name] = _records(n)

    # prévision progressive et cultures (rôles)
    progressive, crops = [], []
    for role, name in roles.items():
        g = G[G["role"] == role]
        for (crop, cut), x in g.groupby(["crop", "cutoff"]):
            xt = x[x["fold"].isin(test)]
            row = {"role": role, "model": name, "crop": crop, "cutoff": cut,
                   **{k: v for k, v in regression_metrics(xt["y_true"], xt["y_pred"]).items()
                      if k in ("n", "mae_qx_ha", "rmse_qx_ha", "r2", "bias_qx_ha", "wape")}}
            if crop == primary:
                progressive.append(row)
            if cut == final_cut:
                crops.append(row)
    base_prog = []
    for cut in params["calendar"]["cutoffs"]:
        d, _ = build_design(panel, feats, cut, primary)
        te = d[d["campaign"].isin(test) & d["eligible"]]
        base_prog.append({"cutoff": cut, "n": int(len(te)),
                          "mae_qx_ha": float(np.mean(np.abs(te["yield_hist_mean"] - te["yield_t_ha"])) * 10)})

    # intervalles
    coverage = []
    for (role, crop, cut), x in IV.groupby(["role", "crop", "cutoff"]):
        coverage.append({"role": role, "crop": crop, "cutoff": cut, "empirical": float(x["covered"].mean()),
                         "nominal": params["model"]["interval_level"], "n": int(len(x)),
                         "mean_width_qx_ha": float((x["upper"] - x["lower"]).mean() * 10)})

    # équité : groupes de pluviométrie climatologique réellement calculée
    lo, hi = params["calendar"]["climatology"]
    clim = (feats[(feats["cutoff"] == final_cut) & feats["campaign"].between(lo, hi)]
            .groupby("unit_id")["rain_cum"].mean())
    modeled = units.loc[units["modeled"], "unit_id"]
    clim = clim[clim.index.isin(modeled)]
    thr = float(clim.median())
    group = (clim >= thr).map({True: "plus_arrosees", False: "moins_arrosees"})
    fair_rows = []
    for name in {*roles.values(), "baseline_hist_mean"}:
        x = Pt[Pt["model"] == name].assign(group=lambda d: d["unit_id"].map(group))
        for gname, gx in x.groupby("group"):
            mm = regression_metrics(gx["y_true"], gx["y_pred"])
            fair_rows.append({"model": name, "group": gname, "n": mm["n"], "n_units": int(gx["unit_id"].nunique()),
                              "mae_qx_ha": mm["mae_qx_ha"], "wape": mm["wape"], "bias_qx_ha": mm["bias_qx_ha"],
                              "mean_observed_qx_ha": float(gx["y_true"].mean() * 10)})
    fair = pd.DataFrame(fair_rows)
    gaps = {}
    for name, g in fair.groupby("model"):
        gg = g.set_index("group")
        gaps[name] = {"mae_ratio_dry_over_wet": float(gg.loc["moins_arrosees", "mae_qx_ha"] /
                                                      gg.loc["plus_arrosees", "mae_qx_ha"]),
                      "wape_ratio_dry_over_wet": float(gg.loc["moins_arrosees", "wape"] / gg.loc["plus_arrosees", "wape"])}
    fairness = {
        "method": (f"Groupes définis par la pluie cumulée climatologique de campagne (sept.–mai, NASA POWER, "
                   f"moyenne des campagnes {lo - 1}-{str(lo)[-2:]} à {hi - 1}-{str(hi)[-2:]}) ; seuil = médiane des "
                   f"UPH modélisées = {thr:.0f} mm."),
        "threshold_mm": thr,
        "groups": {u: {"group": group[u], "clim_rain_mm": float(clim[u])} for u in clim.index},
        "metrics": _records(fair), "gaps": gaps,
        "reading": "Le WAPE (erreur relative) compare des groupes aux niveaux de rendement différents ; "
                   "un ratio > 1 signifie une erreur plus forte dans les UPH moins arrosées.",
    }

    # importance (challenger, coupure finale, folds de test)
    importance = []
    fm_path = PATHS.models / "backtest" / "role_fold_models.joblib"
    if fm_path.exists():
        fm = joblib.load(fm_path)
        d, _ = build_design(panel, feats, final_cut, primary)
        for role, models in fm.items():
            imp = permutation_importance(models, d, test, params["seed"])
            if len(imp):
                fam = grouped_permutation_importance(models, d, test, params["seed"])
                importance.append({"role": role, "model": roles[role], "method":
                                   "Permutation sur les 5 campagnes test, modèle de chaque fold ; hausse de MAE en "
                                   "qx/ha. Familles : permutation conjointe des variables d'une famille (20 "
                                   "répétitions) ; variables : permutation individuelle (10 répétitions). Mesure une "
                                   "dépendance du modèle, pas une causalité.",
                                   "features": _records(imp.head(25)), "families": _records(fam)})

    evaluation = {
        "protocol": summary["protocol"], "decision": summary["decision"], "roles": roles,
        "comparison": comp, "mae_by_fold": _records(by_fold[["model", "fold", "mae_qx_ha", "rmse_qx_ha", "bias_qx_ha", "n"]]),
        "by_unit_test": _records(by_unit[["model", "unit_id", "unit_name", "n", "mae_qx_ha", "bias_qx_ha"]]),
        "error_distribution_test": dist, "scatter_test": _records(scatter_df[["model", "unit_id", "unit_name", "fold",
                                                                              "true_qx_ha", "pred_qx_ha"]]),
        "national": nat, "progressive": progressive, "progressive_baseline": base_prog, "crops": crops,
        "coverage": coverage, "fairness": fairness, "importance": importance,
        "fold_logs": summary["fold_logs"], "mlflow": summary["mlflow"],
    }
    (PATHS.reports / "evaluation.json").write_text(json.dumps(evaluation, ensure_ascii=False, indent=1, default=str))

    champ = next(c for c in comp if c["role"] == "champion")
    chall = next((c for c in comp if c["role"] == "challenger"), None)
    best_base = min((c for c in comp if c["model"].startswith("baseline")), key=lambda c: c["test"]["mae_qx_ha"])
    metrics = {
        "champion": {"model": champ["model"], "test_mae_qx_ha": champ["test"]["mae_qx_ha"],
                     "test_rmse_qx_ha": champ["test"]["rmse_qx_ha"], "test_r2": champ["test"]["r2"]},
        "challenger": None if chall is None else {"model": chall["model"], "test_mae_qx_ha": chall["test"]["mae_qx_ha"],
                                                  "test_rmse_qx_ha": chall["test"]["rmse_qx_ha"],
                                                  "test_r2": chall["test"]["r2"]},
        "best_baseline": {"model": best_base["model"], "test_mae_qx_ha": best_base["test"]["mae_qx_ha"]},
        "success_criterion_met": summary["decision"]["success_criterion_met"],
        "coverage_champion_final": next((c["empirical"] for c in coverage if c["role"] == "champion"
                                         and c["crop"] == primary and c["cutoff"] == final_cut), None),
    }
    (PATHS.reports / "metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False))
    log.info("evaluation written — champion %s test MAE %.2f, challenger %s", champ["model"],
             champ["test"]["mae_qx_ha"], chall["model"] if chall else None)


if __name__ == "__main__":
    main()
