# CEREALIS AI — Journal des expériences

Toutes les valeurs ci-dessous proviennent des fichiers produits par `dvc repro`
(`reports/train_summary.json`, `reports/evaluation.json`, `reports/metrics.json`,
`reports/drift.json`, `reports/latency_benchmark.json`) et des exécutions MLflow
(`mlflow.db`). Aucune valeur n'est saisie à la main.

## 1. Protocole

| Élément | Valeur |
|---|---|
| Cible | rendement céréales (blé tendre + blé dur + orge), Σ production / Σ superficie, t/ha (affiché qx/ha) |
| Unités | 33 unités provinciales harmonisées (UPH) modélisées sur 36 |
| Données d'entraînement | campagnes 1996-97 → 2022-23 (850 cibles céréales valides) |
| Backtest | origine glissante (expanding window) : chaque campagne test est prédite par un modèle entraîné **uniquement** sur les campagnes antérieures |
| Test officiel | 5 dernières campagnes publiées : 2018-19, 2019-20, 2020-21, 2021-22, 2022-23 (162 observations) |
| Stabilité (hors décision) | 2013-14 → 2017-18 |
| Observations évaluées | identiques pour tous les modèles : cible valide + historique provincial + météo disponible à la coupure |
| Coupure principale | 31 mai (saison complète) ; 6 coupures précoces pour la prévision progressive |
| Graine | 42 ; FLAML en nombre d'essais fixe (40) → reproductible |

## 2. Modèles comparés (11 configurations, MLflow `run_type=candidate`)

MAE/RMSE/biais en qx/ha, test = 5 dernières campagnes.

| Modèle | MAE test | RMSE | R² | Biais | WAPE | MAE stabilité | MAE 10 campagnes |
|---|---|---|---|---|---|---|---|
| Forêt contrainte (anomalie) — **challenger** | **5,68** | 6,94 | 0,50 | +1,12 | 40,5 % | 4,11 | **4,89** |
| ElasticNet (anomalie) | 5,86 | 7,31 | 0,44 | +1,01 | 41,7 % | 4,19 | 5,02 |
| FLAML AutoML (ratio) | 5,87 | 7,10 | 0,48 | +2,47 | 41,8 % | 4,18 | 5,02 |
| Baseline — moyenne historique — **champion** | 6,07 | 7,68 | 0,39 | −0,02 | 43,3 % | 6,51 | 6,29 |
| Ridge (anomalie) | 6,12 | 7,47 | 0,42 | +1,45 | 43,6 % | 4,22 | 5,16 |
| Forêt contrainte (ratio) | 6,16 | 7,44 | 0,42 | +1,29 | 43,9 % | 4,08 | 5,11 |
| Ridge (ratio) | 6,18 | 7,42 | 0,43 | +0,76 | 44,0 % | 4,04 | 5,10 |
| Ridge (niveau) | 6,24 | 7,67 | 0,39 | +0,97 | 44,5 % | 4,26 | 5,24 |
| Baseline — moyenne 3 campagnes | 6,47 | 8,24 | 0,30 | +1,75 | 46,1 % | 5,69 | 6,08 |
| Boosting contraint (ratio) | 6,67 | 8,16 | 0,31 | −0,40 | 47,6 % | 3,94 | 5,30 |
| Baseline — dernière valeur | 9,73 | 12,32 | −0,58 | +1,43 | 69,4 % | 7,46 | 8,59 |

MAE par campagne (qx/ha) :

| Campagne | 13-14 | 14-15 | 15-16 | 16-17 | 17-18 | **18-19** | **19-20** | **20-21** | **21-22** | **22-23** |
|---|---|---|---|---|---|---|---|---|---|---|
| Moyenne historique | 4,06 | 8,95 | 5,66 | 5,56 | 8,29 | 4,06 | 5,84 | 9,38 | 6,09 | 5,04 |
| Forêt contrainte (anomalie) | 3,13 | 4,70 | 5,08 | 2,69 | 4,92 | 5,78 | 6,86 | 5,57 | 5,60 | 4,58 |
| FLAML | 2,85 | 4,21 | 6,41 | 3,10 | 4,28 | 6,78 | 7,81 | 4,76 | 5,85 | 4,12 |
| ElasticNet | 3,40 | 4,50 | 5,46 | 3,37 | 4,18 | 4,60 | 8,37 | 5,80 | 6,08 | 4,41 |

## 3. Critère de succès (CADRAGE.md §4, règle pré-enregistrée)

- Meilleure baseline sur le test : moyenne historique provinciale, MAE_ref = **6,07 qx/ha**.
- Seuil : 0,9 × 6,07 = **5,47 qx/ha** et ≥ 3/5 campagnes gagnées.
- Meilleur modèle : forêt contrainte, **5,68 qx/ha** (−6,5 %), 3/5 campagnes gagnées.
- **Critère non atteint** → champion = moyenne historique ; challenger = forêt contrainte.

Lecture : sur 2013-14→2017-18 les modèles météo réduisent l'erreur de 26–37 % ; sur 2018-19
→2022-23 le gain tombe à 6 %. Les campagnes test cumulent des sécheresses atypiques :
2019-20 (pluie nationale 88 % de la normale mais rendement 0,88 t/ha — sécheresse hivernale au
tallage puis pluies tardives) et 2022-23 (pluie 69 % de la normale mais rendement moyen). Les
modèles surestiment 2019-20 (biais +6 à +8 qx/ha) et sous-estiment 2020-21. Une baseline gagne :
c'est un résultat, pas un échec du pipeline.

### Transparence sur les itérations
1. Un premier backtest exploratoire a été lu sur la période test avant que le protocole ne soit
   figé ; les choix de conception suivants (cible relative `ratio`, grille alpha élargie) ont été
   faits **uniquement** sur la période 2013-14→2017-18. La règle de décision appliquée est celle du
   `CADRAGE.md` commité avant tout résultat.
2. FLAML avec un budget en secondes donnait 6,01 puis 6,45 qx/ha selon la charge CPU : remplacé par
   un nombre d'essais fixe (40) → 5,87 qx/ha, reproductible.
3. Le magasin MLflow de développement (protocole intermédiaire, objets devenus non chargeables) a
   été réinitialisé avant les exécutions officielles ; les 136 exécutions actuelles correspondent
   aux deux entraînements officiels (v1, v2).

## 4. AutoML FLAML vs baseline

- Espace borné : `lgbm` (20–400 arbres, 4–16 feuilles, ≥ 10 échantillons/feuille, régularisation),
  `rf`, `extra_tree` (50–400 arbres, 4–32 feuilles) ; validation interne **chronologique** (3
  dernières campagnes d'entraînement, `CampaignExpandingSplit`), métrique MAE, 40 essais.
- Configurations retenues par fold : `rf` (2019 : 120 arbres, 6 feuilles), puis `extra_tree`
  (109–119 arbres, 7–13 feuilles, max_features 0,53–0,73) — toujours des arbres peu profonds.
- Résultat : 5,87 qx/ha (−3,4 % vs baseline), mais biais +2,47 qx/ha et pire campagne 2019-20
  (7,81). FLAML ne fait pas mieux qu'une forêt contrainte réglée à la main ; il n'a pas
  « surappris » grâce à l'espace borné et aux folds temporels, mais le volume (≈ 650–780 lignes
  par fold, ~25 campagnes) limite ce qu'une recherche automatique peut apporter.

## 5. Prévision progressive (challenger, céréales, test)

| Coupure | 30 nov. | 31 déc. | 31 janv. | fin févr. | 31 mars | 30 avr. | 31 mai |
|---|---|---|---|---|---|---|---|
| MAE challenger | 8,49 | 7,10 | 6,46 | 5,64 | 5,76 | 5,67 | 5,68 |
| MAE moyenne historique | 6,07 | 6,07 | 6,07 | 6,07 | 6,07 | 6,07 | 6,07 |

Avant fin janvier, la météo d'automne dégrade la prévision : l'interface l'affiche (« signal peu
fiable à cette date ») au lieu de présenter l'écart comme un impact.

## 6. Cultures (coupure 31 mai, test)

| Culture | Champion | Challenger |
|---|---|---|
| Céréales | 6,07 | 5,68 |
| Blé tendre | 6,52 | 6,27 |
| Blé dur | 6,73 | 5,75 |
| Orge | 5,59 | 5,15 |

## 7. Intervalles conformes (80 %, test)

Couverture empirique à la coupure finale : champion 78–83 %, challenger 74–77 %. Tolérance
retenue ±2 écarts-types binomiaux (n = 162 → ±6,3 points). Les intervalles ne sont affichés que
pour les combinaisons validées ; la couverture par coupure est publiée dans Model Performance.

## 8. Équité (UPH plus / moins arrosées)

Groupes : pluie cumulée climatologique sept.–mai 1981-82→2009-10 (NASA POWER) ; seuil = médiane
des 33 UPH = **412 mm** (17 UPH plus arrosées, 16 moins arrosées).

| Modèle | MAE moins arrosées | MAE plus arrosées | WAPE moins / plus |
|---|---|---|---|
| Moyenne historique | 6,01 | 6,13 | 62,5 % / 34,0 % (ratio 1,84) |
| Forêt contrainte | 5,38 | 5,95 | 56,0 % / 33,0 % (ratio 1,70) |

En absolu les erreurs sont proches ; en relatif elles sont bien plus fortes dans les UPH sèches
(rendements bas et très variables). Le challenger réduit légèrement cet écart.

## 9. Explicabilité

Permutation par famille (challenger, folds test) : historique de rendement +2,89 qx/ha, humidité
du sol +0,13, pluie +0,07, températures +0,03 ; chaleur, gel, rayonnement ≈ 0. Le modèle s'appuie
d'abord sur le niveau provincial ; la météo apporte un ajustement modeste sur la période test.
Explication locale : contribution par ablation (variable → médiane d'entraînement), non additive,
non causale.

## 10. MLflow, registre, rollback

- 68 exécutions par entraînement : 11 candidats + 2 rôles × 4 cultures × 7 coupures + 1 final ;
  136 au total (2 entraînements officiels). Paramètres, métriques (test, stabilité, par fold,
  couverture), artefacts (prédictions, journal des folds) consignés.
- Registre `cerealis-yield-cereals` : v1 (7 déc. 18:43) puis v2 (7 déc. 19:06, FLAML déterministe).
- Démonstration réelle (8 déc.) sur l'API en cours d'exécution :

```text
AVANT    registry_version 2
make rollback → rollback: champion v2 -> v1 ; exported v1 to models/serving ; API rechargée (200)
APRÈS    registry_version 1
make promote V=2 → {'previous': 1, 'current': 2} ; API rechargée (200)
```
Historique (`reports/registry_history.json`) : promote ∅→1, promote 1→2, rollback 2→1, promote 1→2.

## 11. DVC et cache

`dvc repro` exécute 7 étapes (ingestion agricole, limites, météo, construction du jeu, train,
evaluate, monitor). Seconde exécution sans changement (`scripts/dvc_cache_demo.py`, 8 déc.) :
**7/7 étapes sautées en 1,26 s**, `dvc status` = « Data and pipelines are up to date ».

## 12. Monitoring (dérive des entrées)

| Fenêtre | Coupure | Alertes | Principales variables (PSI / seuil effectif) |
|---|---|---|---|
| 2023-24 → 2025-26 | 31 mai | 8 → alerte globale | pluie de mai 3,55 / 0,93 ; rayonnement de mai 2,12 / 1,61 ; pluie d'avril 1,96 / 1,72 ; pluie de semis 1,29 / 0,88 |
| 2023-24 → 2026-27 | 30 nov. | 3 → alerte globale | cumul de pluie 0,92 / 0,78 ; température 30 derniers jours 0,90 / 0,20 ; humidité du sol 0,24 / 0,20 |

Diagnostic : mai 2024, 2025 et 2026 ont reçu 0,14–0,23 mm/j contre 0,81 en moyenne 1983–2023
(source MERRA-2/SYN1deg vérifiée : pas un changement de source). Procédure : réentraîner dès la
publication d'une nouvelle campagne par la source ; la performance réelle de ces campagnes n'est
pas mesurable tant que la vérité terrain n'est pas publiée.

## 13. Latence de l'API (benchmark défini, 200 requêtes, uvicorn 1 worker, MacBook Intel)

| Requête | p50 | p95 |
|---|---|---|
| health | 1,5 ms | 1,8 ms |
| overview | 208 ms | 254 ms |
| forecast UPH (challenger + explication) | 81 ms | 90 ms |
| forecast/map | 15 ms | 17 ms |
| forecast/progressive | 259 ms | 305 ms |
| scenarios | 148 ms | 166 ms |
| twins | 27 ms | 29 ms |

Optimisation mesurée : l'explication par ablation passait par 45 prédictions séparées d'une forêt
en `n_jobs=4` (p50 1 920 ms) ; prédiction groupée + `n_jobs=1` au service → 81 ms.

## 14. Docker (8 décembre 2026)

- `docker compose build` : `cerealis-ai-api:1.0.0` (996 Mo) et `cerealis-ai-web:1.0.0` (78 Mo) ;
  seconde construction : toutes les couches `CACHED` (dépendances copiées avant le code).
- `docker compose up -d` (ports hôtes 8010/8090, 8000/8080 étant occupés par un autre projet
  local) : API `healthy` (healthcheck interne), store chargé en 9 s.
- `scripts/docker_smoke_test.sh` : « OK : API (health, 401, 403, 200) et web (SPA + proxy /api)
  fonctionnels ». Clé d'API absente des fichiers servis (0 occurrence). Overview rendu sans erreur
  console via nginx.
