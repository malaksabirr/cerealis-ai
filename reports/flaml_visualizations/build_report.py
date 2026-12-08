"""Rapport de visualisation FLAML — CEREALIS AI.

Lecture seule des artefacts existants ; n'écrit que dans reports/flaml_visualizations/.
Ne relance AUCUN entraînement, ne modifie ni le pipeline, ni MLflow, ni les données.

Sources :
- MLflow (mlflow.db ouvert en lecture seule, mode=ro) : exécutions `flaml_automl_ratio`,
  paramètres, métriques par fold ;
- artefacts MLflow de ces exécutions : fold_log.json (configuration retenue, perte de
  validation interne, durée par fold) et predictions.csv (prédictions hors échantillon) ;
- models/backtest/candidates.parquet : prédictions du champion et du challenger ;
- reports/evaluation.json : rôles officiels (champion / challenger) ;
- src/cerealis/models/estimators.py (FlamlRegressor.search_space) et FLAML 2.8.0 :
  bornes de l'espace de recherche.

Usage (depuis la racine du dépôt) :
    .venv/bin/python -B reports/flaml_visualizations/build_report.py
    node reports/flaml_visualizations/export_png.mjs
"""

from __future__ import annotations

import html
import itertools
import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pandas as pd
import plotly
import plotly.graph_objects as go
from plotly.subplots import make_subplots

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
DATA = OUT / "data"
SPEC = "flaml_automl_ratio"

# Palette validée (scripts/validate_palette.js, mode clair, toutes paires) — couleur = entité.
C_FLAML, C_CHAMP, C_CHALL = "#257de0", "#f47230", "#00b894"
C_V1 = "#8a8a8a"  # FLAML v1 (budget temps) : neutre + pointillés (encodage secondaire)
EST_COL = {"lgbm": "#6a4ce2", "rf": "#008a17", "extra_tree": "#ee7fac"}
TXT, TXT2, GRID, BAND = "#191919", "#666666", "#e6e6e6", "#eef4fc"
FONT = "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"


def log_ticks(lo: float, hi: float) -> list[float]:
    """Graduations lisibles (1, 2, 5 × 10^k) entre les bornes, bornes incluses."""
    cands = sorted({m * 10.0 ** k for k in range(-4, 4) for m in (1, 2, 5)} | {lo, hi})
    return [v for v in cands if lo - 1e-12 <= v <= hi + 1e-12]


def fmt_tick(v: float) -> str:
    return f"{v:g}"


def label(c: int) -> str:
    return f"{c - 1}-{str(c)[-2:]}"


# --------------------------------------------------------------------------- données
def mlflow_runs() -> list[dict]:
    con = sqlite3.connect(f"file:{ROOT / 'mlflow.db'}?mode=ro", uri=True)
    cur = con.cursor()
    rows = cur.execute("select run_uuid, start_time, end_time, artifact_uri from runs where name=? "
                       "order by start_time", (SPEC,)).fetchall()
    runs = []
    for rid, st, et, uri in rows:
        params = dict(cur.execute("select key, value from params where run_uuid=?", (rid,)).fetchall())
        mets = dict(cur.execute("select key, value from latest_metrics where run_uuid=?", (rid,)).fetchall())
        art = Path(uri.replace("file://", ""))
        runs.append({"run_id": rid, "start": datetime.fromtimestamp(st / 1000, UTC).isoformat(timespec="seconds"),
                     "duration_s": (et - st) / 1000, "params": params, "metrics": mets,
                     "fold_log": json.loads((art / "fold_log.json").read_text()),
                     "predictions": pd.read_csv(art / "predictions.csv"), "artifact_dir": str(art.relative_to(ROOT))})
    con.close()
    return runs


def search_space() -> dict:
    """Bornes effectives : surcharges du projet + défaut FLAML non surchargé (max_features)."""
    import sys

    sys.path.insert(0, str(ROOT / "src"))
    from cerealis.models.estimators import FlamlRegressor

    sp = {}
    for est, hps in FlamlRegressor.search_space().items():
        for hp, d in hps.items():
            dom = d["domain"]
            sp[(est, hp)] = {"lower": dom.lower, "upper": dom.upper,
                             "log": "LogUniform" in type(dom.sampler).__name__, "source": "projet (custom_hp)"}
    for est in ("rf", "extra_tree"):
        sp[(est, "max_features")] = {"lower": 0.1, "upper": 1.0, "log": True, "source": "défaut FLAML 2.8.0"}
    return sp


# --------------------------------------------------------------------------- figures
def base_layout(fig: go.Figure, title: str, height: int = 460) -> go.Figure:
    fig.update_layout(
        title={"text": title, "x": 0.01, "xanchor": "left", "font": {"size": 17, "color": TXT}},
        font={"family": FONT, "size": 12.5, "color": TXT}, paper_bgcolor="#ffffff", plot_bgcolor="#ffffff",
        height=height, margin={"l": 70, "r": 30, "t": 70, "b": 60},
        hoverlabel={"bgcolor": "#ffffff", "font": {"family": FONT, "color": TXT}},
        legend={"orientation": "h", "y": -0.18, "x": 0, "font": {"color": TXT}},
    )
    fig.update_xaxes(showgrid=False, linecolor="#bdbdbd", ticks="outside", tickcolor="#bdbdbd",
                     title_font={"color": TXT2}, tickfont={"color": TXT2})
    fig.update_yaxes(gridcolor=GRID, zeroline=False, linecolor="#bdbdbd",
                     title_font={"color": TXT2}, tickfont={"color": TXT2})
    return fig


def fig_configs_table(cfg: pd.DataFrame) -> go.Figure:
    def fmt(c):
        return ", ".join(f"{k}={v:.3g}" if isinstance(v, float) else f"{k}={v}" for k, v in c.items())

    fig = go.Figure(go.Table(
        columnwidth=[60, 60, 70, 60, 70, 360],
        header={"values": ["Campagne testée", "Période", "Estimateur retenu", "Lignes d'entraînement",
                           "Perte interne (ratio)", "Hyperparamètres retenus"],
                "fill_color": "#f3f5f7", "font": {"color": TXT, "size": 12}, "align": "left", "height": 30},
        cells={"values": [cfg["campaign_label"], cfg["period"], cfg["estimator"], cfg["n_train"],
                          cfg["inner_loss"].map(lambda v: f"{v:.4f}"), cfg["config"].map(fmt)],
               "fill_color": "#ffffff", "font": {"color": TXT, "size": 11.5}, "align": "left", "height": 26,
               "line_color": GRID}))
    return base_layout(fig, "Configuration retenue par FLAML, campagne par campagne (exécution officielle v2)", 520)


def fig_estimator_choice(v1: pd.DataFrame, v2: pd.DataFrame) -> go.Figure:
    fig = go.Figure()
    rows = {"v1 — budget 30 s / fold": v1, "v2 — 40 essais / fold (officiel)": v2}
    for est, col in EST_COL.items():
        xs, ys, txt = [], [], []
        for name, df in rows.items():
            sel = df[df["estimator"] == est]
            xs += sel["campaign_label"].tolist()
            ys += [name] * len(sel)
            txt += [est] * len(sel)
        fig.add_trace(go.Scatter(
            x=xs, y=ys, mode="markers+text", name=est, text=txt, textposition="middle center",
            textfont={"color": TXT if est == "extra_tree" else "#ffffff", "size": 10.5},
            marker={"symbol": "square", "size": 52, "color": col, "line": {"color": "#ffffff", "width": 2}},
            hovertemplate="%{y}<br>Campagne %{x}<br>Estimateur : %{text}<extra></extra>"))
    order = [label(c) for c in sorted(v2["campaign"])]
    fig.update_xaxes(categoryorder="array", categoryarray=order, title="Campagne testée (fold)")
    fig.update_yaxes(showgrid=False, title="")
    fig.add_vrect(x0=4.5, x1=9.5, fillcolor=BAND, line_width=0, layer="below")
    fig.add_annotation(x=7, y=1.6, text="période test officielle", showarrow=False, font={"color": TXT2})
    return base_layout(fig, "Estimateur sélectionné par FLAML pour chaque fold — v1 vs v2", 360)


def fig_search_space(v1: pd.DataFrame, v2: pd.DataFrame, sp: dict) -> go.Figure:
    hps = [("rf · extra_tree", "n_estimators"), ("rf · extra_tree", "max_leaves"), ("rf · extra_tree", "max_features"),
           ("lgbm", "n_estimators"), ("lgbm", "num_leaves"), ("lgbm", "min_child_samples"),
           ("lgbm", "learning_rate"), ("lgbm", "colsample_bytree"), ("lgbm", "log_max_bin"),
           ("lgbm", "reg_alpha"), ("lgbm", "reg_lambda")]
    fig = make_subplots(rows=len(hps), cols=1, vertical_spacing=0.035,
                        subplot_titles=[f"{fam} — {hp}" for fam, hp in hps])
    shown = set()
    for i, (fam, hp) in enumerate(hps, start=1):
        key = ("rf", hp) if fam.startswith("rf") else ("lgbm", hp)
        b = sp[key]
        fig.add_shape(type="rect", x0=b["lower"], x1=b["upper"], y0=-0.5, y1=1.5, row=i, col=1,
                      fillcolor=BAND, line={"width": 0}, layer="below")
        for name, df, y, color, sym in (("v1 — budget 30 s", v1, 1, C_V1, "circle-open"),
                                        ("v2 — 40 essais (officiel)", v2, 0, C_FLAML, "circle")):
            ests = ("rf", "extra_tree") if fam.startswith("rf") else ("lgbm",)
            sel = df[df["estimator"].isin(ests)]
            vals = [(r.campaign_label, r.config.get(hp)) for r in sel.itertuples() if hp in r.config]
            if not vals:
                continue
            fig.add_trace(go.Scatter(
                x=[v for _, v in vals], y=[y] * len(vals), mode="markers", name=name, legendgroup=name,
                showlegend=name not in shown, customdata=[c for c, _ in vals],
                marker={"size": 11, "color": color, "symbol": sym, "line": {"width": 2, "color": color}},
                hovertemplate=f"{hp} = %{{x:.4g}}<br>campagne %{{customdata}}<extra>{name}</extra>"), row=i, col=1)
            shown.add(name)
            for c, v in vals:
                if v < b["lower"] or v > b["upper"]:
                    fig.add_annotation(x=np.log10(v) if b["log"] else v, y=y, row=i, col=1, ax=40, ay=-18,
                                       text=f"{v} (hors bornes, {c})", font={"color": TXT, "size": 11},
                                       arrowcolor=TXT2)
        if b["log"]:
            lo = min([b["lower"]] + [v for v in (r.config.get(hp) for r in pd.concat([v1, v2]).itertuples()) if v])
            tv = log_ticks(lo, b["upper"])
            fig.update_xaxes(type="log", tickvals=tv, ticktext=[fmt_tick(v) for v in tv], row=i, col=1)
        fig.update_yaxes(tickvals=[0, 1], ticktext=["v2", "v1"], range=[-0.6, 1.6], showgrid=False, row=i, col=1)
    fig = base_layout(fig, "Valeurs retenues dans l'espace de recherche configuré (bande = bornes)", 1500)
    fig.update_layout(legend={"y": 1.02, "yanchor": "bottom"}, margin={"t": 110})
    return fig


def fig_parcoords(v2: pd.DataFrame, family: tuple[str, ...], hps: list[str], sp: dict, title: str) -> go.Figure:
    sel = v2[v2["estimator"].isin(family)].sort_values("campaign")
    dims = [{"label": "Campagne", "values": sel["campaign"], "tickvals": sel["campaign"],
             "ticktext": sel["campaign_label"]}]
    for hp in hps:
        b = sp[(family[0], hp)]
        vals = sel["config"].map(lambda c, h=hp: c[h])
        if b["log"]:
            tv = log_ticks(b["lower"], b["upper"])
            dims.append({"label": hp + " (échelle log)", "values": np.log10(vals),
                         "range": [np.log10(b["lower"]), np.log10(b["upper"])],
                         "tickvals": np.log10(tv), "ticktext": [fmt_tick(v) for v in tv]})
        else:
            dims.append({"label": hp, "values": vals, "range": [b["lower"], b["upper"]]})
    dims.append({"label": "Perte interne (ratio)", "values": sel["inner_loss"]})
    fig = go.Figure(go.Parcoords(
        dimensions=dims, labelfont={"color": TXT, "size": 12}, tickfont={"color": TXT2, "size": 10},
        line={"color": sel["inner_loss"], "colorscale": [[0, "#cfe3fa"], [1, "#0b4a96"]], "showscale": True,
              "colorbar": {"title": {"text": "Perte interne<br>(ratio)"}, "thickness": 12}}))
    fig = base_layout(fig, title, 430)
    fig.update_layout(margin={"l": 70, "r": 90, "t": 90, "b": 40})
    return fig


def fig_inner_vs_external(v2: pd.DataFrame, ext: pd.DataFrame) -> go.Figure:
    fig = make_subplots(rows=1, cols=2, horizontal_spacing=0.1, subplot_titles=(
        "Validation interne FLAML — MAE sur la cible ratio (sans unité)",
        "Backtest externe — MAE en qx/ha sur la campagne testée"))
    x = v2.sort_values("campaign")
    fig.add_trace(go.Bar(x=x["campaign_label"], y=x["inner_loss"], marker={"color": C_FLAML, "cornerradius": 4},
                         name="validation interne", showlegend=False,
                         hovertemplate="Fold %{x}<br>perte interne %{y:.4f} (ratio, sans unité)<extra></extra>"),
                  row=1, col=1)
    e = ext[ext["model"] == SPEC].sort_values("campaign")
    fig.add_trace(go.Bar(x=e["campaign_label"], y=e["mae_qx_ha"], marker={"color": C_FLAML, "cornerradius": 4},
                         name="backtest externe", showlegend=False,
                         hovertemplate="Campagne %{x}<br>MAE %{y:.2f} qx/ha<extra></extra>"), row=1, col=2)
    fig.update_yaxes(title="MAE interne (ratio, sans unité)", row=1, col=1)
    fig.update_yaxes(title="MAE (qx/ha)", row=1, col=2)
    fig.update_xaxes(title="Campagne testée (fold)")
    fig = base_layout(fig, "Deux mesures différentes : validation interne FLAML vs backtest externe", 460)
    fig.update_layout(margin={"t": 100})
    return fig


def fig_external(ext: pd.DataFrame, roles: dict, test: list[int], stats: dict) -> go.Figure:
    fig = go.Figure()
    order = [(SPEC, "FLAML (ratio) — v2", C_FLAML, "solid"),
             (roles["champion"], "Moyenne historique — champion officiel", C_CHAMP, "solid"),
             (roles["challenger"], "Forêt contrainte — challenger", C_CHALL, "solid")]
    camps = sorted(ext["campaign"].unique())
    i0 = camps.index(test[0])
    fig.add_vrect(x0=i0 - 0.5, x1=i0 + len(test) - 0.5, fillcolor=BAND, line_width=0, layer="below")
    fig.add_annotation(x=label(test[2]), y=1.04, yref="paper", text="5 campagnes test (décision)",
                       showarrow=False, font={"color": TXT2})
    for model, name, col, dash in order:
        e = ext[ext["model"] == model].sort_values("campaign")
        fig.add_trace(go.Scatter(x=e["campaign_label"], y=e["mae_qx_ha"], name=name, mode="lines+markers",
                                 line={"color": col, "width": 2, "dash": dash},
                                 marker={"size": 8, "color": col, "line": {"color": "#ffffff", "width": 2}},
                                 hovertemplate=f"{name}<br>%{{x}} : MAE %{{y:.2f}} qx/ha<extra></extra>"))
        last = e.iloc[-1]
        fig.add_annotation(x=last["campaign_label"], y=last["mae_qx_ha"], xanchor="left", xshift=8, showarrow=False,
                           text=name.split(" — ")[0], font={"color": TXT, "size": 11})
    fig.update_xaxes(categoryorder="array", categoryarray=[label(c) for c in camps], title="Campagne testée")
    fig.update_yaxes(title="MAE (qx/ha)", rangemode="tozero")
    fig = base_layout(fig, "MAE du backtest externe par campagne : FLAML, champion et challenger", 470)
    fig.add_annotation(
        x=0, y=-0.24, xref="paper", yref="paper", xanchor="left", yanchor="top", showarrow=False, align="left",
        font={"color": TXT2, "size": 11.5},
        text=(f"Test : FLAML {stats['flaml_test']:.2f} vs champion {stats['champ_test']:.2f} qx/ha. "
              f"Écart FLAML − champion par campagne : {stats['diffs']}.<br>"
              f"Permutation des signes p = {stats['p']:.2f} (non significatif). "
              f"Le champion officiel reste la moyenne historique."))
    fig.update_layout(margin={"b": 120, "t": 110}, legend={"y": 1.1, "yanchor": "bottom"})
    return fig


def fig_pred_obs(pred: pd.DataFrame, test: list[int]) -> go.Figure:
    fig = make_subplots(rows=1, cols=len(test), shared_yaxes=True, horizontal_spacing=0.025,
                        subplot_titles=[f"{label(c)} — MAE {np.mean(np.abs(pred[pred.fold == c].pred - pred[pred.fold == c].obs)):.2f}"
                                        for c in test])
    hi = float(np.ceil(max(pred.pred.max(), pred.obs.max()) / 5) * 5)
    for i, c in enumerate(test, start=1):
        p = pred[pred.fold == c]
        fig.add_trace(go.Scatter(x=[0, hi], y=[0, hi], mode="lines", line={"color": "#9e9e9e", "width": 1, "dash": "dot"},
                                 hoverinfo="skip", showlegend=False), row=1, col=i)
        fig.add_trace(go.Scatter(x=p.obs, y=p.pred, mode="markers", showlegend=False, customdata=p.unit_name,
                                 marker={"size": 8, "color": C_FLAML, "opacity": 0.85, "line": {"color": "#ffffff", "width": 1}},
                                 hovertemplate="%{customdata}<br>observé %{x:.1f} · prédit %{y:.1f} qx/ha<extra></extra>"),
                      row=1, col=i)
        fig.update_xaxes(range=[0, hi], title="observé (qx/ha)", row=1, col=i)
    fig.update_yaxes(range=[0, hi], title="prédit par FLAML (qx/ha)", row=1, col=1)
    fig = base_layout(fig, "FLAML : prédit vs observé sur les 5 campagnes test (une case par campagne)", 400)
    fig.update_annotations(font={"size": 11.5, "color": TXT})
    return fig


def fig_reproducibility(v1: pd.DataFrame, v2: pd.DataFrame, m1: dict, m2: dict) -> go.Figure:
    fig = make_subplots(rows=1, cols=2, horizontal_spacing=0.1, subplot_titles=(
        "MAE du backtest externe par campagne (qx/ha)", "Durée de la recherche AutoML par fold (s)"))
    for df, m, name, col, dash in ((v1, m1, "v1 — budget 30 s / fold", C_V1, "dash"),
                                   (v2, m2, "v2 — 40 essais / fold (officiel)", C_FLAML, "solid")):
        d = df.sort_values("campaign")
        fig.add_trace(go.Scatter(x=d["campaign_label"], y=[m[f"mae_qx_ha_fold_{c}"] for c in d["campaign"]],
                                 name=name, legendgroup=name, mode="lines+markers",
                                 line={"color": col, "width": 2, "dash": dash}, marker={"size": 8, "color": col},
                                 hovertemplate=f"{name}<br>%{{x}} : MAE %{{y:.2f}} qx/ha<extra></extra>"), row=1, col=1)
        fig.add_trace(go.Scatter(x=d["campaign_label"], y=d["fit_seconds"], name=name, legendgroup=name,
                                 showlegend=False, mode="lines+markers",
                                 line={"color": col, "width": 2, "dash": dash}, marker={"size": 8, "color": col},
                                 hovertemplate=f"{name}<br>%{{x}} : %{{y:.1f}} s<extra></extra>"), row=1, col=2)
    fig.update_yaxes(title="MAE (qx/ha)", rangemode="tozero", row=1, col=1)
    fig.update_yaxes(title="secondes", rangemode="tozero", row=1, col=2)
    fig.update_xaxes(title="Campagne testée (fold)")
    fig = base_layout(fig, "Reproductibilité : budget en secondes (v1) vs nombre d'essais fixe (v2)", 470)
    fig.update_layout(legend={"y": -0.32}, margin={"b": 110, "t": 100})
    return fig


# --------------------------------------------------------------------------- rapport
def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    runs = mlflow_runs()
    ev = json.loads((ROOT / "reports" / "evaluation.json").read_text())
    roles = ev["roles"]
    test = ev["protocol"]["test_campaigns"]
    val = ev["protocol"]["validation_campaigns"]
    flaml_eval = next(c for c in ev["comparison"] if c["model"] == SPEC)["test"]["mae_qx_ha"]
    # l'exécution officielle est celle dont la MAE test correspond au rapport d'évaluation du pipeline
    official = [r for r in runs if abs(r["metrics"]["test_mae_qx_ha"] - flaml_eval) < 1e-9]
    assert len(official) == 1, "exécution FLAML officielle introuvable"
    v2run = official[0]
    v1run = next(r for r in runs if r is not v2run)

    def cfg_frame(run):
        rows = []
        for f in run["fold_log"]:
            rows.append({"campaign": f["fold"], "campaign_label": label(f["fold"]),
                         "period": "test" if f["fold"] in test else "stabilité" if f["fold"] in val else "",
                         "estimator": f["flaml_best_estimator"], "config": f["flaml_best_config"],
                         "inner_loss": f["flaml_inner_cv_mae"], "n_train": f["n_train"],
                         "n_train_campaigns": f["n_train_campaigns"], "fit_seconds": f["fit_seconds"]})
        return pd.DataFrame(rows)

    v1, v2 = cfg_frame(v1run), cfg_frame(v2run)

    # backtest externe : candidates.parquet (pipeline) ; contrôle de cohérence avec MLflow
    cand = pd.read_parquet(ROOT / "models" / "backtest" / "candidates.parquet")
    cand["ae"] = (cand.y_pred - cand.y_true).abs() * 10
    ext = (cand[cand.model.isin([SPEC, roles["champion"], roles["challenger"]])]
           .groupby(["model", "fold"]).ae.mean().reset_index().rename(columns={"fold": "campaign", "ae": "mae_qx_ha"}))
    ext["campaign_label"] = ext["campaign"].map(label)
    for c in v2["campaign"]:
        a = ext[(ext.model == SPEC) & (ext.campaign == c)].mae_qx_ha.iloc[0]
        b = v2run["metrics"][f"mae_qx_ha_fold_{c}"]
        assert abs(a - b) < 1e-6, f"incohérence MLflow / candidates.parquet au fold {c}"
    preds = v2run["predictions"]
    fl = cand[cand.model == SPEC].sort_values(["fold", "unit_id"]).reset_index(drop=True)
    pr = preds.sort_values(["fold", "unit_id"]).reset_index(drop=True)
    assert np.allclose(fl.y_pred.values, pr.y_pred.values), "predictions.csv ≠ candidates.parquet"
    pt = pr[pr.fold.isin(test)].assign(obs=lambda d: d.y_true * 10, pred=lambda d: d.y_pred * 10)

    # écart FLAML − champion par campagne test + permutation exacte des signes
    pf = ext.pivot(index="campaign", columns="model", values="mae_qx_ha")
    d = (pf[SPEC] - pf[roles["champion"]]).loc[test]
    flips = [np.mean(d.values * np.array(s)) for s in itertools.product([1, -1], repeat=len(test))]
    p = float(np.mean(np.abs(flips) >= abs(d.mean()) - 1e-12))
    cm = cand[cand.fold.isin(test)].groupby("model").ae.mean()
    stats = {"flaml_test": cm[SPEC], "champ_test": cm[roles["champion"]], "p": p,
             "diffs": " ; ".join(f"{label(c)} {v:+.2f}" for c, v in d.items())}

    sp = search_space()
    figs = [
        ("fig-01-configurations", fig_configs_table(v2),
         "Tableau des 10 configurations finales retenues par FLAML (une par fold) dans l'exécution officielle.",
         f"fold_log.json de l'exécution MLflow {v2run['run_id'][:8]}"),
        ("fig-02-estimateurs", fig_estimator_choice(v1, v2),
         "Famille de modèle choisie par FLAML pour chaque fold, dans les deux exécutions réelles.",
         f"fold_log.json des exécutions {v1run['run_id'][:8]} (v1) et {v2run['run_id'][:8]} (v2)"),
        ("fig-03-coordonnees-paralleles-arbres", fig_parcoords(
            v2, ("rf", "extra_tree"), ["n_estimators", "max_leaves", "max_features"], sp,
            "Coordonnées parallèles — configurations finales rf / extra_tree (v2, une ligne = un fold)"),
         "Coordonnées parallèles des configurations FINALES (une ligne par fold), pas des 40 essais.",
         f"fold_log.json {v2run['run_id'][:8]} ; axes bornés par l'espace de recherche"),
        ("fig-04-coordonnees-paralleles-lgbm", fig_parcoords(
            v2, ("lgbm",), ["n_estimators", "num_leaves", "min_child_samples", "learning_rate",
                            "colsample_bytree", "reg_alpha", "reg_lambda"], sp,
            "Coordonnées parallèles — configurations finales lgbm (v2, une ligne = un fold)"),
         "Idem pour les folds où lgbm a été retenu.", f"fold_log.json {v2run['run_id'][:8]}"),
        ("fig-05-espace-de-recherche", fig_search_space(v1, v2, sp),
         "Position des valeurs retenues à l'intérieur des bornes de l'espace de recherche.",
         "fold_log.json v1 et v2 ; bornes : estimators.py (custom_hp) et défaut FLAML 2.8.0 pour max_features"),
        ("fig-06-interne-vs-externe", fig_inner_vs_external(v2, ext),
         "Perte de validation interne de FLAML (espace ratio) et MAE externe (qx/ha) : deux graphiques séparés.",
         f"fold_log.json {v2run['run_id'][:8]} ; models/backtest/candidates.parquet"),
        ("fig-07-backtest-externe", fig_external(ext, roles, test, stats),
         "MAE du backtest externe par campagne pour FLAML, le champion officiel et le challenger.",
         "models/backtest/candidates.parquet ; rôles : reports/evaluation.json"),
        ("fig-08-predit-observe", fig_pred_obs(pt, test),
         "Prédictions hors échantillon de FLAML contre les rendements observés, campagne test par campagne.",
         f"predictions.csv de l'exécution {v2run['run_id'][:8]} (identique à candidates.parquet)"),
        ("fig-09-reproductibilite", fig_reproducibility(v1, v2, v1run["metrics"], v2run["metrics"]),
         "Comparaison des deux exécutions FLAML réelles : budget en secondes (v1) vs 40 essais (v2).",
         f"métriques MLflow mae_qx_ha_fold_* et fit_seconds des exécutions {v1run['run_id'][:8]} / {v2run['run_id'][:8]}"),
    ]

    # données sources exportées (vue tableau)
    for name, df in (("flaml_v2_configurations.csv", v2), ("flaml_v1_configurations.csv", v1)):
        out = df.copy()
        out["config"] = out["config"].map(json.dumps)
        out.to_csv(DATA / name, index=False)
    ext.to_csv(DATA / "backtest_mae_par_campagne.csv", index=False)
    pt[["fold", "unit_id", "unit_name", "obs", "pred"]].to_csv(DATA / "flaml_predictions_test_qx_ha.csv", index=False)
    provenance = {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "flaml_version": __import__("flaml").__version__, "plotly_version": plotly.__version__,
        "flaml_settings": {"max_iter": 40, "time_budget": -1, "estimator_list": ["lgbm", "rf", "extra_tree"],
                           "metric": "mae", "eval_method": "cv", "split": "CampaignExpandingSplit (3 dernières campagnes)",
                           "target_mode": v2run["params"].get("spec.target_mode"), "seed": v2run["params"].get("seed"),
                           "log_file_name": "\"\" (aucun journal d'essais)", "mlflow_logging": False},
        "runs": {"v2_official": {k: v2run[k] for k in ("run_id", "start", "duration_s", "artifact_dir")}
                 | {"test_mae_qx_ha": v2run["metrics"]["test_mae_qx_ha"]},
                 "v1_time_budget": {k: v1run[k] for k in ("run_id", "start", "duration_s", "artifact_dir")}
                 | {"test_mae_qx_ha": v1run["metrics"]["test_mae_qx_ha"]}},
        "official_roles": roles, "test_campaigns": test,
        "checks": ["MAE par fold MLflow == candidates.parquet (10 folds)", "predictions.csv == candidates.parquet"],
        "not_available": ["historique des 40 essais par fold (log_file_name vide, mlflow_logging=False)",
                          "objets AutoML / modèles par fold FLAML (non sauvegardés : role_fold_models.joblib ne "
                          "contient que le champion et le challenger)"],
    }
    (DATA / "provenance.json").write_text(json.dumps(provenance, indent=2, ensure_ascii=False))

    # page HTML autonome (plotly.js embarqué une seule fois : fonctionne hors ligne)
    cfg = {"displaylogo": False, "responsive": True,
           "toImageButtonOptions": {"format": "png", "scale": 2, "filename": "cerealis_flaml"}}
    blocks = []
    for i, (fid, fig, desc, src) in enumerate(figs, start=1):
        blocks.append(f"""
<section class="fig">
  <p class="num">Figure {i}</p>
  {fig.to_html(full_html=False, include_plotlyjs=False, div_id=fid, config=cfg)}
  <p class="desc">{html.escape(desc)}</p>
  <p class="src">Source : {html.escape(src)}</p>
</section>""")
    page = f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CEREALIS AI — Expérimentation FLAML</title>
<style>
 body {{ margin:0; background:#f6f7f8; color:{TXT}; font-family:{FONT}; }}
 main {{ max-width:1200px; margin:0 auto; padding:32px 24px 64px; }}
 h1 {{ font-size:26px; margin:0 0 6px; }} h2 {{ font-size:18px; margin:28px 0 10px; }}
 .lead {{ color:{TXT2}; margin:0 0 20px; }}
 .box {{ background:#fff; border:1px solid #e3e6e8; border-radius:12px; padding:16px 20px; margin:14px 0; }}
 .warn {{ border-left:4px solid #f2a600; }} .ok {{ border-left:4px solid {C_FLAML}; }}
 .fig {{ background:#fff; border:1px solid #e3e6e8; border-radius:12px; padding:14px 16px 8px; margin:18px 0; }}
 .num {{ font-size:12px; font-weight:600; color:{TXT2}; margin:0 0 4px; text-transform:uppercase; letter-spacing:.04em; }}
 .desc {{ margin:6px 0 2px; }} .src {{ color:{TXT2}; font-size:12.5px; margin:0 0 6px; }}
 table {{ border-collapse:collapse; font-size:13.5px; }} td,th {{ padding:4px 10px; border-bottom:1px solid #eee; text-align:left; }}
 code {{ background:#f1f3f5; padding:1px 5px; border-radius:4px; }}
</style></head><body><main>
<h1>CEREALIS AI — Expérimentation AutoML avec FLAML</h1>
<p class="lead">Généré le {provenance['generated_at']} à partir des artefacts existants, sans relancer d'entraînement.
FLAML {provenance['flaml_version']} · Plotly {provenance['plotly_version']}.</p>
<div class="box ok"><b>Ce qui a été lancé.</b> Pour chaque campagne testée (10 folds : 5 de stabilité, 5 de test),
FLAML a cherché parmi <code>lgbm</code>, <code>rf</code> et <code>extra_tree</code>, avec <b>40 essais</b>, la métrique MAE,
une validation interne chronologique sur les 3 dernières campagnes d'entraînement et un espace de recherche borné.
La cible est le <b>ratio</b> rendement / moyenne historique provinciale : la perte interne de FLAML est donc une MAE
<b>sans unité</b> sur ce ratio, et non une MAE en qx/ha. Seul le backtest externe donne des qx/ha.</div>
<div class="box warn"><b>Ce qui n'a pas été conservé.</b> L'historique des 40 essais n'a pas été enregistré
(<code>log_file_name=""</code>, <code>mlflow_logging=False</code>) et les objets AutoML par fold n'ont pas été sauvegardés.
L'historique d'optimisation, les coordonnées parallèles des essais, l'importance des hyperparamètres, la chronologie des
essais et l'importance des variables du meilleur modèle FLAML <b>ne peuvent donc pas être tracés</b> sans relancer
FLAML. Les graphiques ci-dessous n'utilisent que ce qui a réellement été enregistré : la configuration finale de chaque
fold, sa perte interne, sa durée et ses prédictions.</div>
<div class="box"><b>Statut officiel.</b> FLAML est l'un des 11 candidats comparés. Sur les 5 campagnes test, sa MAE est de
{stats['flaml_test']:.2f} qx/ha contre {stats['champ_test']:.2f} pour la moyenne historique. L'écart n'est pas
statistiquement établi (p = {stats['p']:.2f}). Le <b>champion officiel reste la moyenne historique</b> et le challenger
est la forêt contrainte ; FLAML n'est ni l'un ni l'autre.</div>
<script type="text/javascript">{plotly.offline.get_plotlyjs()}</script>
{''.join(blocks)}
<h2>Données sources</h2>
<p>Fichiers CSV et provenance dans <code>data/</code> ; images PNG dans <code>png/</code> ; explications dans <code>README.md</code>.</p>
</main></body></html>"""
    (OUT / "index.html").write_text(page, encoding="utf-8")
    (OUT / "figures.json").write_text(json.dumps([f[0] for f in figs]))
    print(f"index.html écrit ({len(figs)} figures) — v2 {v2run['run_id'][:8]}, v1 {v1run['run_id'][:8]}, p = {p:.3f}")


if __name__ == "__main__":
    main()
