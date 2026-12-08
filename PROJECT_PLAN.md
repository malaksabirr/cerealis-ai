# CEREALIS AI — Plan de projet

Sujet 11 : **prévision du rendement céréalier par province au Maroc**, avant récolte,
à partir des conditions météo de la campagne.

## 1. Audit initial (7 décembre 2026)

| Élément | Constat | Décision |
|---|---|---|
| Repository | vide (README vide, cahier des charges, capture de référence) | création complète ; cahier des charges et capture utilisés pour le cadrage et le design, puis retirés du dépôt |
| Machine | MacBook Pro Intel i7-9750H (6 cœurs/12 threads), 16 Go RAM, CPU seul, 48 Go libres | stack légère : pandas/scikit-learn/LightGBM, pas de deep learning, pas de Spark/Kubernetes |
| Python | 3.14 système, **3.12.13 via uv** | Python 3.12 (`.venv` créé par `uv`) |
| Node | 20.20.2 / npm 10.8 | Vite + React + TypeScript |
| Docker | 28.5.1, Docker Desktop **en pause** au moment de l'audit | réactivé pour la phase Docker |
| DVC / MLflow | absents | installés dans `.venv` (DVC 3.67, MLflow 3.18) |
| libomp | présent (Homebrew) | LightGBM / FLAML utilisables |
| Réseau | NASA POWER, geoBoundaries, FAOSTAT bulk, FEWS NET : accessibles ; API FAOSTAT : 401 (jeton requis) | FAOSTAT via fichier bulk public |

## 2. Données — constats décisifs

1. **Statistiques provinciales réelles** : le FEWS NET Data Warehouse redistribue en accès
   public les *Official agricultural statistics, Morocco* (organisation source : **Haut
   Commissariat au Plan**, publications « Annuaire statistique du Maroc »,
   « Statistiques de la production végétale »). 1997–2023, niveau province (Admin 2),
   blé tendre / blé dur / orge, production (t) et superficie (ha).
2. **Superficie** : la source ne publie qu'une superficie par culture (« Area Planted » chez
   FEWS NET) ; « Area Harvested » vaut 0 dans 100 % des enregistrements. Le rendement
   officiel publié est égal à production / superficie publiée dans 100 % des 3 488 cas
   vérifiés → cible retenue = définition officielle (voir `CADRAGE.md`).
3. **Découpage variable** : 6 jeux d'unités (1997, 1998, 2002, 2004, 2009, 2016) ; des
   provinces nouvelles sont d'abord incluses dans leur province d'origine. → **33 unités
   provinciales harmonisées (UPH)** modélisées (36 au total), construites par lignée et
   vérifiées par continuité de superficie (`config/units.yaml`).
4. **Contrôle** : la somme des UPH reproduit FAOSTAT (ratio médian 1,000 en production et
   superficie depuis 2004) — FAOSTAT sert uniquement de validation, jamais de répartition.
5. **Géométries** : FEWS NET ne publie pas de polygones pour le Maroc → geoBoundaries gbOpen
   MAR ADM2 (OSM/Wambacher, ODbL, 75 unités, découpage 2015), dissoutes par UPH.
6. **Météo** : NASA POWER quotidien 1981-01-01 → 2026-12-01 (dernier jour complet), 69 points
   (centroïdes en projection équivalente, tous intérieurs aux polygones).
7. **Limite** : la source s'arrête à la campagne **2022-23**. Les campagnes 2023-24, 2024-25,
   2025-26 sont prévues sans vérité terrain publiée dans la source ; 2026-27 est en cours
   (coupure du 30 novembre seulement).

## 3. Architecture retenue (justifiée par le volume : ~1 000 lignes cibles, ~35 Mo de météo)

- Données : Python, pandas, NumPy, Requests, Shapely/pyproj (GeoPandas inutile) ; Parquet/JSON.
- ML : scikit-learn (baselines, Ridge, ElasticNet, forêts/boosting contraints), FLAML (AutoML
  borné), LightGBM via FLAML.
- Reproductibilité : Git + DVC (6 étapes). Suivi : MLflow (SQLite local), registre avec alias
  `champion`, `make rollback`.
- API : FastAPI + Pydantic, clé `X-API-Key` (variable d'environnement), mesure p50/p95.
- Frontend : React + TypeScript + Vite + Tailwind + Recharts + Leaflet + Lucide, PWA.
- Déploiement local : Docker Compose (API + web nginx qui injecte la clé côté serveur).
- CI : GitHub Actions. **Exclus** (non justifiés) : Prefect, PostgreSQL, Prometheus, Grafana,
  Spark, Kubernetes, deep learning.

## 4. Phases et état

| Phase | Contenu | État |
|---|---|---|
| A | Audit, plan, cadrage | ✅ |
| B | Sources, audit données, connecteurs | ✅ |
| C | Ingestion + DVC + cache | ✅ (`dvc repro` : 2ᵉ exécution sans recalcul) |
| D | Features agro-climatiques par phase et coupure, historiques retardés | ✅ |
| E | Baselines, Ridge/ElasticNet, arbres contraints, FLAML, backtest 5 campagnes, équité | ✅ baseline champion (critère non atteint), challenger forêt — `EXPERIMENTS.md` |
| F | MLflow ≥ 15 runs, registre, alias champion, rollback | ✅ 136 runs, v1/v2, rollback v2→v1→v2 démontré |
| G | API sécurisée + latence | ✅ 25 routes, X-API-Key, p50/p95 mesurés |
| H | Frontend premium (Overview d'abord) | ✅ Overview + 8 pages, vérifiés par captures Playwright |
| I | Campagnes jumelles, prévision progressive, explicabilité, scénarios | ✅ |
| J | Monitoring PSI, PWA hors ligne, Docker, CI | ✅ PSI fenêtre, PWA testée hors ligne, CI GitHub Actions, images Docker construites, conteneurs démarrés et testés (8 déc.) |
| K | Tests bout en bout, documentation, démonstration | ✅ 31 tests Python, 8 Vitest, 5 Playwright |

Le détail des résultats réels de chaque phase est consigné dans `EXPERIMENTS.md` et
l'historique Git (un commit atomique par phase).
