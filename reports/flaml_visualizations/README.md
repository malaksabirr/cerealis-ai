# Visualisations de l'expérimentation FLAML — CEREALIS AI

Rapport interactif : `index.html` (autonome, fonctionne hors ligne). Images : `png/` (2×).
Données sources : `data/` (CSV + `provenance.json`).

Régénérer (lecture seule des artefacts, aucun entraînement relancé) :

```bash
.venv/bin/python -B reports/flaml_visualizations/build_report.py
node reports/flaml_visualizations/export_png.mjs
```

## Ce qu'il faut dire d'emblée

- **FLAML 2.8.0**, 40 essais par fold, estimateurs `lgbm`, `rf`, `extra_tree`, métrique MAE,
  validation interne chronologique (3 dernières campagnes d'entraînement), espace de recherche borné,
  graine 42.
- **Deux métriques différentes** :
  - la *perte interne* de FLAML est une MAE calculée sur la cible **ratio** (rendement / moyenne
    historique provinciale) : elle est **sans unité** ;
  - la *MAE du backtest externe* est en **qx/ha**, sur la campagne testée.
  On ne peut pas les comparer directement.
- **Statut** : FLAML est l'un des 11 candidats. Il n'est ni champion (moyenne historique, 6,07 qx/ha)
  ni challenger (forêt contrainte, 5,68 qx/ha). Sur le test : 5,87 qx/ha, écart non significatif.

## Ce qui n'a PAS pu être tracé, et pourquoi

| Graphique demandé | Statut | Raison |
|---|---|---|
| Historique d'optimisation | impossible | les 40 essais n'ont pas été journalisés (`log_file_name=""`, `mlflow_logging=False` dans `src/cerealis/models/estimators.py`) |
| Coordonnées parallèles des essais | partiel | seules les **configurations finales** (1 par fold) existent ; figures 3 et 4 |
| Importance des hyperparamètres | impossible | nécessite l'historique des essais |
| Chronologie des essais | partiel | seule la **durée totale par fold** est enregistrée ; figure 9 |
| Importance des variables du meilleur modèle FLAML | impossible | les objets AutoML par fold n'ont pas été sauvegardés (`models/backtest/role_fold_models.joblib` ne contient que le champion et le challenger) ; aucune valeur n'est fabriquée |
| `flaml.visualization` | indisponible | module absent de FLAML 2.8.0 ; graphiques construits avec Plotly 7.2.0 |

Obtenir ces graphiques exigerait de relancer FLAML avec un journal d'essais. Ce n'est pas fait ici :
cela demande votre accord.

## Les figures, et comment les présenter

**Figure 1 — Configuration retenue par fold (tableau).** Pour chacune des 10 campagnes testées :
l'estimateur choisi, ses hyperparamètres, la perte interne et le nombre de lignes d'entraînement.
*À l'oral* : « FLAML a refait une recherche complète à chaque campagne, sur les seules campagnes
antérieures. »

**Figure 2 — Estimateur sélectionné, v1 vs v2.** `lgbm` domine sur 2013-18, les arbres
(`rf`, `extra_tree`) sur 2018-23. Entre les deux exécutions, le choix change en 2015-16 et 2020-21.
*À l'oral* : « Avec si peu de données, le choix du modèle est instable : il ne faut pas
sur-interpréter le "gagnant" d'un fold. »

**Figures 3 et 4 — Coordonnées parallèles des configurations finales.** Une ligne = un fold (pas un
essai). Les axes sont bornés par l'espace de recherche ; la couleur indique la perte interne.
*À l'oral* : « FLAML retient des modèles peu complexes : environ 100 arbres de moins de 15 feuilles,
ou des lgbm de 5 à 7 feuilles. »

**Figure 5 — Valeurs retenues dans l'espace de recherche.** Les bandes bleues sont les bornes
configurées (projet, ou défaut FLAML pour `max_features`). Point notable : en v1, un `extra_tree` à
**7 arbres** en 2019-20, sous la borne de 50. Explication la plus probable, cohérente avec le code
FLAML (`LGBMEstimator.fit`, dont héritent rf et extra_tree) : avec un budget en secondes, FLAML tronque
le nombre d'arbres pour respecter le temps restant. En v2 (sans budget temps), toutes les valeurs
retenues sont dans les bornes.

**Figure 6 — Validation interne vs backtest externe.** Deux graphiques séparés, deux unités. La perte
interne monte nettement à partir de 2020-21 ; la MAE externe ne suit pas le même profil.
*À l'oral* : « La validation interne sert à choisir les hyperparamètres ; seule la MAE externe
mesure la qualité de la prévision. »

**Figure 7 — MAE du backtest externe par campagne : FLAML, champion, challenger.** Les écarts
FLAML − champion sur le test vont de −4,61 (2020-21) à +2,73 (2018-19) qx/ha ; permutation des
signes p = 0,88. *À l'oral* : « FLAML n'est pas plus fiable que la moyenne historique de façon
démontrable ; c'est pourquoi il n'a pas été retenu. »

**Figure 8 — Prédit vs observé, une case par campagne test.** Les points au-dessus de la diagonale
sont des surestimations : nettes en 2018-19 et 2019-20, années où tous les modèles météo font moins
bien que la baseline.

**Figure 9 — Reproductibilité : budget de 30 s (v1) vs 40 essais (v2).** Même graine, mêmes
données : la v1 dépend de la charge machine (MAE test 6,46 qx/ha) ; la v2 est reproductible
(5,87 qx/ha) et plus rapide (8 à 17 s par fold). *À l'oral* : « J'ai remplacé le budget en secondes
par un nombre d'essais fixe pour rendre l'expérience reproductible. »

## Sources exactes

| Élément | Fichier |
|---|---|
| Exécution officielle (v2) | MLflow `22e4dc97…`, `mlartifacts/22e4dc97ec5f4432bb60538bd16e8c7a/artifacts/{fold_log.json,predictions.csv}` |
| Exécution v1 (budget 30 s) | MLflow `007ccc6f…`, `mlartifacts/007ccc6f10e2420cb0f514c7d530f327/artifacts/fold_log.json` |
| Métriques par fold | `mlflow.db` (ouvert en lecture seule), métriques `mae_qx_ha_fold_*` |
| Champion, challenger | `models/backtest/candidates.parquet`, `reports/evaluation.json` |
| Bornes de l'espace | `src/cerealis/models/estimators.py` (`FlamlRegressor.search_space`) ; FLAML 2.8.0 pour `max_features` |

Contrôles automatiques dans `build_report.py` : MAE par fold MLflow = `candidates.parquet` (10 folds),
`predictions.csv` = `candidates.parquet`.

## Limites

- 10 folds, dont 5 de test ; une configuration par fold ; aucun essai individuel disponible.
- La perte interne est calculée sur 3 campagnes de validation par fold : elle est elle-même très bruitée.
- Les écarts de MAE entre modèles ne sont pas statistiquement établis (voir `EXPERIMENTS.md` §4).
- Plotly 7.2.0 a été ajouté au `.venv` pour ce rapport ; il n'est pas dans `requirements/pipeline.txt`.
