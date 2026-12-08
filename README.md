# CEREALIS AI — *Anticipate. Understand. Act.*

Plateforme MLOps de **prévision du rendement céréalier par province au Maroc** (sujet 11) :
données officielles réelles, pipeline reproductible DVC, backtesting chronologique, suivi MLflow
avec alias `champion` et rollback, API FastAPI sécurisée, PWA React premium (hors ligne).

## Ce qui est livré

| Brique | Contenu |
|---|---|
| Données | HCP (via FEWS NET) 1996-97 → 2022-23, 36 unités provinciales harmonisées, contrôle qualité, FAOSTAT en validation, NASA POWER quotidien 1981 → 2026, geoBoundaries |
| Pipeline | `dvc repro` : 7 étapes, cache démontré (2ᵉ exécution : 7/7 sautées en 1,3 s) |
| Modèles | 3 baselines, Ridge/ElasticNet, forêt et boosting contraints, FLAML borné ; backtest glissant sur 5 campagnes ; règle de décision pré-enregistrée |
| Résultat | champion = moyenne historique (MAE 6,07 qx/ha) ; challenger météo = forêt contrainte (5,68) — critère −10 % non atteint ; avantage du challenger non significatif et dépendant de la campagne 2020-21 (`EXPERIMENTS.md` §4) |
| MLOps | MLflow (136 exécutions), registre + alias `champion`, `make rollback` démontré, monitoring PSI avec seuil justifié, latence p50/p95 mesurée |
| API | FastAPI, `X-API-Key`, 25 routes typées, `/docs` |
| Frontend | Overview (KPI, carte choroplèthe, tendances) + 8 pages, PWA hors ligne, tests Vitest/Playwright |
| Docs | `CADRAGE.md`, `ARCHITECTURE.md`, `DATA_DICTIONARY.md`, `MODEL_CARD.md`, `EXPERIMENTS.md`, `PROJECT_PLAN.md` |

## Démarrage rapide (macOS / Linux)

Prérequis : Python 3.12 (via [uv](https://docs.astral.sh/uv/)), Node ≥ 20.19, Git ; Docker
facultatif.

```bash
make setup                    # .venv Python 3.12 + dépendances verrouillées + npm ci
cp .env.example .env          # puis définir CEREALIS_API_KEY (secret local, jamais commité)
make repro                    # télécharge les sources réelles et exécute tout le pipeline (~10 min)
make api                      # API sur http://127.0.0.1:8000  (docs : /docs)
make web                      # interface sur http://127.0.0.1:5173
```

Le premier `make repro` télécharge ~95 Mo (FEWS NET 55 Mo, NASA POWER 69 séries, FAOSTAT,
geoBoundaries). Les relances réutilisent les réponses brutes (`persist`) et le cache DVC.

## Commandes utiles

| Commande | Effet |
|---|---|
| `make status` | `dvc status` + `dvc metrics show` |
| `make dvc-cache-demo` | prouve qu'une 2ᵉ exécution ne recalcule rien (`reports/pipeline_status.json`) |
| `make test` | 31 tests Python (données, ML, fuite temporelle, API) + 8 tests Vitest |
| `make e2e` | 5 tests Playwright (Overview, navigation, prévision, mobile, hors ligne) — API démarrée |
| `make benchmark` | latence p50/p95 sur 7 requêtes définies (`reports/latency_benchmark.json`) |
| `make rollback` / `make promote V=2` | déplace l'alias MLflow `champion`, ré-exporte et recharge l'API |
| `make registry` / `make mlflow-ui` | état du registre / interface MLflow (:5000) |
| `make refresh-weather` / `make refresh-data` | nouvelle météo / nouvelle campagne publiée, puis `dvc repro` |
| `make docker-build && make docker-up && make docker-test` | images `api` + `web` (nginx :8080) et tests de fumée |

## Données et honnêteté

- Rendement = production / superficie publiée (définition officielle de la source : la superficie
  récoltée n'est pas publiée). Agrégats = Σ production / Σ superficie.
- Aucune donnée inventée, aucune répartition de données nationales entre provinces, aucune cible
  imputée. Les données synthétiques n'existent que dans les tests.
- La source publie jusqu'à 2022-23 : les campagnes suivantes sont des prévisions sans vérité
  terrain, signalées comme telles dans l'interface.
- Les résultats reposent sur 5 campagnes test : ils sont descriptifs. Incertitude, lecture des
  campagnes, limites méthodologiques (délai de publication, poids météo, calibration, sélection du
  challenger) et historique du protocole : `EXPERIMENTS.md` §4 à §7.
- Les journaux d'accès d'uvicorn et de nginx enregistrent les adresses IP clientes : voir
  `MODEL_CARD.md` (loi 09-08).
- Photo d'en-tête : « Tchamp frumint Mdacra » (Mdakra, Chaouïa), Lucyin, CC BY-SA 4.0, Wikimedia
  Commons ; étalonnage chaud en CSS, fichier non modifié.

## Déploiement

`docker-compose.yml` décrit 2 services : `api` (image Python slim, non-root, healthcheck, couches
dépendances → code → artefacts) et `web` (nginx : PWA + proxy `/api` qui ajoute `X-API-Key` côté
serveur). Ports hôtes configurables (`CEREALIS_API_PORT`, `CEREALIS_WEB_PORT`, défaut 8000/8080).

Vérifié le 8 décembre 2026 : `docker compose build` (API 996 Mo, web 78 Mo ; reconstruction
entièrement en cache), `docker compose up -d` (API `healthy`), `make docker-test` → health 200,
sans clé 401, mauvaise clé 403, overview 200, SPA + proxy nginx 200 ; la clé n'apparaît dans aucun
fichier du bundle servi. Le déploiement en ligne (Render/Fly.io) n'a **pas** été réalisé.

## Licences des données

HCP/FEWS NET (politique Public, attribution), FAOSTAT (CC BY 4.0), NASA POWER (données ouvertes
NASA), geoBoundaries (ODbL 1.0, © contributeurs OpenStreetMap).
