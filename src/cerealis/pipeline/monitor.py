"""Étape DVC 6 — monitoring des entrées (dérive PSI + qualité) pour les campagnes
sans vérité terrain publiée. La performance réelle n'est PAS surveillable tant que
la source ne publie pas les rendements de ces campagnes : le rapport le dit.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pandas as pd

from cerealis.config import PATHS, campaign_label, load_params
from cerealis.features.weather import feature_names_for_cutoff
from cerealis.logging_utils import get_logger
from cerealis.mlops.drift import window_drift

log = get_logger("monitor")

PROCEDURE = [
    "1. Alerte : ≥ N variables dont le PSI de la fenêtre de service dépasse leur seuil effectif "
    "(reports/drift.json, MLOps Center, notifications).",
    "2. Diagnostic : vérifier la qualité des entrées (manquants, valeurs hors plage), la fraîcheur et la source "
    "NASA POWER, et si l'écart reflète une anomalie climatique réelle (sécheresse) plutôt qu'un défaut de donnée.",
    "3. Réentraînement : dès qu'une nouvelle campagne est publiée par la source (HCP/FEWS NET), "
    "`make refresh-data && dvc repro` — le backtest est recalculé et la règle de décision ré-appliquée.",
    "4. Promotion : la nouvelle version est enregistrée dans MLflow ; l'alias `champion` suit la règle du CADRAGE.",
    "5. Rollback : `make rollback` remet l'alias `champion` sur la version précédente et ré-exporte le modèle "
    "servi ; l'API le recharge (POST /api/v1/admin/reload).",
]


def main() -> None:
    p = load_params()
    mon = p["monitoring"]
    feats = pd.read_parquet(PATHS.processed / "features.parquet")
    panel = pd.read_parquet(PATHS.processed / "panel.parquet")
    meta = json.loads((PATHS.processed / "dataset_meta.json").read_text())
    last_obs = meta["last_observed_campaign"]
    lo = p["calendar"]["climatology"][0]
    feats = feats[feats["unit_id"].isin(set(panel["unit_id"])) & feats["available"]]
    unlabeled = feats[feats["campaign"] > last_obs]

    windows = []
    cuts_needed = {p["calendar"]["cutoffs"][-1]}
    if len(unlabeled):
        cur = unlabeled["campaign"].max()
        cuts_needed.add(sorted(unlabeled.loc[unlabeled["campaign"] == cur, "cutoff"].unique(),
                               key=p["calendar"]["cutoffs"].index)[-1])
    for cut in sorted(cuts_needed, key=p["calendar"]["cutoffs"].index):
        win = unlabeled[unlabeled["cutoff"] == cut]
        if win.empty:
            continue
        ref = feats[(feats["cutoff"] == cut) & feats["campaign"].between(lo, last_obs)]
        rows = window_drift(ref, win, feature_names_for_cutoff(cut), mon["psi_bins"], mon["psi_warning"],
                            mon["psi_threshold"])
        n_alert = sum(r["status"] == "alerte" for r in rows)
        camps = sorted(int(c) for c in win["campaign"].unique())
        windows.append({
            "cutoff": cut, "campaigns": camps, "labels": [campaign_label(c) for c in camps], "n_rows": int(len(win)),
            "reference_campaigns": [campaign_label(lo), campaign_label(last_obs)], "n_reference_rows": int(len(ref)),
            "features": rows, "n_alert": n_alert, "n_watch": sum(r["status"] == "surveillance" for r in rows),
            "alert": n_alert >= mon["min_alert_features"],
            "top_drift": sorted([r for r in rows if r["psi"] is not None], key=lambda r: -r["psi"])[:6],
        })
    report = {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "method": ("PSI (5 quintiles de la référence, ε = 1e-4) entre la fenêtre de service — campagnes non publiées — "
                   "et la référence d'entraînement (campagnes publiées). Seuil effectif par variable = max(0,2 ; "
                   "p95 du PSI des fenêtres historiques glissantes de même longueur). Complément : anomalie "
                   "standardisée moyenne de chaque campagne et rang historique."),
        "thresholds": {"warning": mon["psi_warning"], "alert": mon["psi_threshold"],
                       "min_alert_features": mon["min_alert_features"], "bins": mon["psi_bins"],
                       "justification": "Seuils PSI usuels 0,1 / 0,2 (Siddiqi 2006). Une campagne isolée (≈ 33 UPH "
                                        "corrélées) fait saturer le PSI : on surveille une fenêtre de campagnes et on "
                                        "relève le seuil au niveau de la variabilité inter-annuelle historique "
                                        "(p95) quand elle dépasse 0,2. Alerte globale si ≥ 3 variables en alerte."},
        "performance_monitoring": (f"Vérité terrain publiée jusqu'à {campaign_label(last_obs)} : la performance réelle "
                                   "des campagnes suivantes ne peut pas être mesurée tant que la source ne publie pas "
                                   "leurs rendements."),
        "windows": windows, "procedure": PROCEDURE,
        "weather_last_complete_date": meta["weather_last_complete_date"],
    }
    (PATHS.reports / "drift.json").write_text(json.dumps(report, indent=1, ensure_ascii=False))
    for w in windows:
        log.info("window %s (%s): %d alerts, %d watch — global alert %s | top %s", w["labels"], w["cutoff"],
                 w["n_alert"], w["n_watch"], w["alert"],
                 [(t["feature"], round(t["psi"], 2), round(t["threshold_effective"], 2)) for t in w["top_drift"][:3]])


if __name__ == "__main__":
    main()
