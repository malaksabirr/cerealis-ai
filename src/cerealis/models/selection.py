"""Sélection du champion : robustesse + comparaison aux baselines (CADRAGE.md §4)."""

from __future__ import annotations

import pandas as pd

from cerealis.models.metrics import metrics_table


def select_champion(preds: pd.DataFrame, specs: list[dict], params: dict) -> dict:
    sel = params["model"]["selection"]
    spec_by = {s["name"]: s for s in specs}
    overall = metrics_table(preds, ["model"]).set_index("model")
    by_fold = metrics_table(preds, ["model", "fold"]).pivot(index="model", columns="fold", values="mae_qx_ha")

    baselines = [n for n in overall.index if spec_by[n]["family"] == "baseline"]
    best_base = overall.loc[baselines, "mae_qx_ha"].idxmin()
    mae_ref = float(overall.loc[best_base, "mae_qx_ha"])
    threshold = 0.9 * mae_ref

    table = []
    for name, row in overall.iterrows():
        wins = int((by_fold.loc[name] < by_fold.loc[best_base]).sum()) if name != best_base else 0
        passes = (row["mae_qx_ha"] <= threshold) and (wins >= sel["must_beat_baseline_folds"])
        table.append({"model": name, "family": spec_by[name]["family"], "complexity": spec_by[name]["complexity"],
                      "mae_qx_ha": float(row["mae_qx_ha"]), "rmse_qx_ha": float(row["rmse_qx_ha"]),
                      "r2": row["r2"], "folds_beating_best_baseline": wins,
                      "improvement_vs_best_baseline": 1 - row["mae_qx_ha"] / mae_ref,
                      "meets_success_criterion": bool(passes and spec_by[name]["family"] != "baseline")})
    t = pd.DataFrame(table).sort_values("mae_qx_ha")
    ok = t[t["meets_success_criterion"]]
    if ok.empty:
        champion = best_base
        reason = (f"aucun modèle n'atteint MAE ≤ {threshold:.2f} qx/ha avec ≥ {sel['must_beat_baseline_folds']} "
                  f"campagnes gagnées : la meilleure baseline ({best_base}) est retenue")
    else:
        best = ok["mae_qx_ha"].min()
        near = ok[ok["mae_qx_ha"] <= best * (1 + sel["tie_tolerance"])]
        champion = near.sort_values(["complexity", "mae_qx_ha"]).iloc[0]["model"]
        reason = (f"{champion} : MAE {float(t.set_index('model').loc[champion, 'mae_qx_ha']):.2f} qx/ha ≤ seuil "
                  f"{threshold:.2f} (0,9 × meilleure baseline {best_base} = {mae_ref:.2f}) et bat la baseline sur "
                  f"{int(t.set_index('model').loc[champion, 'folds_beating_best_baseline'])}/5 campagnes ; "
                  f"à ±{sel['tie_tolerance']:.0%} près, le modèle le plus simple est préféré")
    return {"champion": champion, "best_baseline": best_base, "mae_ref_qx_ha": mae_ref,
            "threshold_qx_ha": threshold, "reason": reason, "table": t.to_dict("records"),
            "mae_by_fold": by_fold.reset_index().to_dict("records")}
