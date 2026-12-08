# CEREALIS AI — Architecture

## Vue d'ensemble

```
             ┌────────────── Sources ──────────────┐
             │ FEWS NET/HCP  FAOSTAT  NASA POWER  geoBoundaries │
             └──────────┬──────────────────────────┘
                        │ connecteurs (timeout, retry/backoff, cache disque, brut + sha256)
┌───────────────────────▼──────────────────── DVC (dvc.yaml) ───────────────────────────┐
│ ingest_agricultural_data → ingest_geo_boundaries → ingest_weather_data                 │
│        → build_agricultural_dataset (UPH, QC, features par coupure, historiques)       │
│        → train (backtest glissant, 11 candidats, règle CADRAGE, MLflow, registre)      │
│        → evaluate (rapports, équité, importance)   → monitor (PSI, procédure)          │
└──────┬───────────────────────────┬─────────────────────────────┬──────────────────────┘
       │ data/processed/*.parquet  │ MLflow SQLite + mlartifacts │ reports/*.json
       │                           │ alias « champion » ─export→ models/serving/
┌──────▼───────────────────────────▼─────────────────────────────▼──────────────────────┐
│ API FastAPI (src/cerealis/api) — X-API-Key, Pydantic, latence p50/p95, rechargement     │
└──────────────────────────────▲─────────────────────────────────────────────────────────┘
                               │ /api (proxy Vite en dev, nginx en Docker : ajoute la clé)
┌──────────────────────────────┴─────────────────────────────────────────────────────────┐
│ PWA React + TypeScript + Vite + Tailwind + Recharts + Leaflet (frontend/)               │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

## Choix et justification (MacBook Pro Intel, 16 Go, CPU)

| Besoin | Choix | Pourquoi / alternatives écartées |
|---|---|---|
| Stockage | Parquet + JSON | ~1 000 cibles, ~14 Mo de météo : pas besoin de PostgreSQL |
| Géométrie | Shapely + pyproj | union de 75 polygones et centroïdes : GeoPandas inutile |
| Orchestration | DVC (7 étapes, cache, `persist` pour la reprise) | Prefect/Airflow injustifiés |
| Suivi | MLflow, backend SQLite local | un seul fichier, registre et alias inclus |
| Modèles | scikit-learn, FLAML borné (+ LightGBM) | petit volume tabulaire ; pas de deep learning |
| Monitoring | rapport PSI JSON lu par l'API/UI | Prometheus/Grafana injustifiés |
| Service | FastAPI 1 worker, artefacts en mémoire (~40 Mo) | p95 < 310 ms sur les routes métier |
| Front | Vite + React, PWA Workbox | hors ligne natif, bundle découpé par page |
| Déploiement | Docker Compose : `api` + `web` (nginx) | 2 services : calcul Python / statique + proxy sécurisé |

## Arborescence

```
config/units.yaml            lignées des 36 UPH (membres FEWS, ADM2, preuves, ruptures)
params.yaml                  paramètres DVC (sources, QC, calendrier, coupures, modèles, monitoring)
src/cerealis/
  data/        http.py fews.py faostat.py geo.py nasa_power.py harmonize.py quality.py
  features/    weather.py (phases, coupures, climatologie)  lags.py (historiques)
  models/      estimators.py backtest.py conformal.py selection.py metrics.py bundle.py
  mlops/       registry.py (MLflow, alias, rollback, export) drift.py cli.py
  pipeline/    une entrée par étape DVC
  api/         main.py settings.py security.py latency.py store.py schemas.py routes/ services/
frontend/src/  api/ (client, hooks, types)  components/ (layout, ui, charts, map)  pages/  state/
tests/         données, ML/fuite temporelle, API         frontend/src/test, frontend/e2e
```

## Anti-fuite temporelle (où et comment)

1. Historiques de rendement : uniquement campagnes < N du même segment (`features/lags.py`).
2. Météo : uniquement jours ≤ coupure ; phase utilisée seulement si terminée ; `available=False`
   au-delà de la dernière date NASA POWER (`features/weather.py`).
3. Climatologie fixe 1981-82 → 2009-10, antérieure à toute campagne test.
4. Imputation/standardisation dans les pipelines scikit-learn → apprises par fold.
5. Hyperparamètres : validation interne chronologique (`CampaignExpandingSplit`) pour Ridge,
   ElasticNet et FLAML.
6. Poids spatiaux météo : superficies 2016–2018, antérieures aux 5 campagnes test (2018-19 →
   2022-23). Ils sont toutefois appliqués à toutes les campagnes, y compris celles de l'analyse de
   stabilité (2013-14 → 2017-18) et de l'entraînement : léger regard vers l'avenir pour ces
   campagnes (voir les exceptions ci-dessous).
7. Intervalles : calibrés sur des prédictions hors échantillon des campagnes précédentes.
8. Tests : perturbation des données futures sans effet sur les variables passées
   (`tests/test_ml.py`), entraînement strictement antérieur vérifié par un estimateur espion.

Exceptions et hypothèses déclarées (détail : `EXPERIMENTS.md` §6) :
- poids météo 2016–2018 appliqués à toutes les campagnes (point 6) ;
- contrôle des pics de superficie fondé sur la médiane de toutes les campagnes du segment
  (`src/cerealis/data/harmonize.py`) et unités harmonisées construites avec tout l'historique
  (`config/units.yaml`) ;
- le backtest suppose publié le rendement de la campagne précédente, alors que la source
  s'arrête à 2022-23 en décembre 2026 ;
- le quantile des intervalles déployés et la décision d'afficher un intervalle sont calculés sur
  les 5 campagnes test.

## Sécurité

- Clé d'API dans `.env` (non versionné), comparaison à temps constant ; aucune clé par défaut
  (503 si absente). Le navigateur ne voit jamais la clé : proxy Vite (dev) / nginx (prod).
- CORS restreint aux origines configurées ; méthodes GET/POST ; validation Pydantic (regex des
  identifiants, bornes des scénarios) ; erreurs normalisées sans trace interne.
- Conteneur API non-root, healthcheck ; aucune donnée personnelle dans les données métier.
  Les journaux d'accès d'uvicorn et de nginx enregistrent les adresses IP clientes (actifs par
  défaut, conservation non configurée) : voir `MODEL_CARD.md`, section loi 09-08.

## Flux de rollback

`make rollback` → `registry.rollback()` déplace l'alias `champion` vers la version précédente
(tag `previous_champion_version`) → `export_serving()` télécharge le bundle de cette version dans
`models/serving/` avec un instantané du registre → `POST /api/v1/admin/reload` recharge l'API à
chaud. Démontré dans `EXPERIMENTS.md` §13.

## Points d'accès principaux

`/api/v1/health` (public), `/metadata`, `/provinces`, `/provinces/{id}`, `/campaigns`,
`/geo/units`, `/geo/adm2`, `/overview`, `/forecast` (POST), `/forecast/map`,
`/forecast/progressive`, `/twins`, `/scenarios` (POST), `/scenarios/presets`, `/climate`,
`/metrics/backtest`, `/model`, `/data-quality`, `/data/explorer`, `/data/export.csv`,
`/pipeline`, `/registry`, `/drift`, `/latency`, `/admin/reload` (POST). Documentation interactive :
`http://127.0.0.1:8000/docs`.
