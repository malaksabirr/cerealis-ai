# CEREALIS Mobile — Phase 1 : diagnostic et audit

*Audit réalisé le 8 décembre 2026 sur `main` @ `daf299f` (arbre de travail propre, à jour avec `origin/main`).*
*Aucun fichier du dépôt n'a été modifié. Ruff et pytest ont été exécutés sur une copie de `HEAD` (`git archive`) dans un
dossier temporaire hors dépôt, avec un environnement virtuel isolé : aucune installation globale, aucune écriture dans le
dépôt (le logger du projet écrit `reports/logs/pipeline.log`, d'où la copie). `.env` n'a pas été lu.*

> **Cahier des charges absent.** Le message de mission se termine par « Cahier des charges : » sans contenu. Les écrans
> mobiles (§5) et le découpage des phases 2 à 6 (§7) sont donc **proposés** à partir de l'application web existante et
> doivent être confrontés au cahier des charges réel avant la Phase 2.

---

## 0. Synthèse

| Sujet | Constat |
|---|---|
| Dépôt | Le dépôt git est `cerealis-ai/` (sous-dossier de `cerealise-ai/`). 158 fichiers suivis, 12 commits, remote GitHub `malaksabirr/cerealis-ai`. |
| Données et modèles | **Absents en local** : `data/`, `models/`, `mlruns/`, `mlartifacts/`, `mlflow.db` n'existent pas. Aucun parquet, geojson ou joblib n'est versionné dans git. **Pas de remote DVC** (`.dvc/config` ne contient que `autostage` et `analytics`). |
| Qualité | `ruff check src tests scripts` : **0 erreur**. `pytest` : **16 réussis, 15 ignorés** (31 tests, conforme au README). |
| API | **25 routes** confirmées par introspection OpenAPI (1 publique + 24 protégées par `X-API-Key`). Sans artefacts, l'API démarre mais reste en état `degraded` (503 sur les routes métier). |
| Sécurité mobile | Le proxy nginx garde la clé hors du client, mais il **transforme `/api/` en point d'accès sans authentification**, y compris `POST /admin/reload`. Utilisable pour du développement sur réseau local, **pas pour une exposition publique** sans durcissement (§3). |
| Environnement Windows | Node 24.11.0, npm 11.6.1, JDK Temurin 21.0.11, Docker 29.1.2 / Compose 2.40.3, SDK Android présent (adb 36.0.0, émulateur 36.2.12, AVD `Small_Phone`) mais **hors PATH** (`ANDROID_HOME` non défini). |
| Environnement WSL | Ubuntu 24.04.1, **pas de Node** (le `npm` trouvé est celui de Windows via l'interop), pas de Java, pas d'adb, pas de uv/pip/make/dvc. Python 3.12.3. Docker via Docker Desktop. Réseau WSL en mode **NAT** (172.24.31.117). |
| Expo | Recommandation : **Expo SDK 58** (React Native 0.88, publié le 15/10/2026), à défaut SDK 57 si Expo Go SDK 58 n'est pas disponible sur le téléphone (§6). |
| OneDrive | **Problématique** pour `node_modules`, Gradle, Metro et les artefacts (§6.5). Déplacer le projet hors de OneDrive est recommandé. |

---

## 1. Diagnostic du dépôt existant

### 1.1 Structure

```
cerealise-ai/                    ← dossier parent (pas un dépôt git)
└── cerealis-ai/                 ← dépôt git (main, origin = github.com/malaksabirr/cerealis-ai)
    ├── src/cerealis/
    │   ├── data/        connecteurs HCP/FEWS NET, FAOSTAT, NASA POWER, geoBoundaries, harmonisation, QC
    │   ├── features/    météo par coupure (weather.py), historiques (lags.py)
    │   ├── models/      baselines, estimateurs contraints, backtest, conformal, sélection, bundle
    │   ├── mlops/       registre MLflow (alias champion, rollback, export), dérive PSI, CLI
    │   ├── pipeline/    une entrée par étape DVC (7 étapes)
    │   └── api/         FastAPI : main, settings, security, latency, store, schemas, routes/, services/
    ├── frontend/        PWA React 19 + Vite 7 + Tailwind 4 + Recharts 3 + Leaflet 1.9 (react-leaflet 5)
    ├── config/units.yaml   36 unités provinciales harmonisées (UPH)
    ├── params.yaml, dvc.yaml, dvc.lock
    ├── reports/         JSON versionnés : metrics, evaluation, train_summary, drift, registry_history,
    │                    latency_benchmark, pipeline_status + rapport FLAML
    ├── docker/          nginx.conf.template, web.Dockerfile ; Dockerfile (API) ; docker-compose.yml
    ├── requirements/    api.in/.txt, pipeline.in/.txt (verrouillés avec uv pour Linux x86_64)
    ├── tests/           test_data.py, test_ml.py, test_api.py (+ conftest.py)
    ├── .github/workflows/ci.yml   ruff + pytest, typecheck/vitest/build front, build image web
    └── docs : README, CADRAGE, ARCHITECTURE, DATA_DICTIONARY, MODEL_CARD, EXPERIMENTS, PROJECT_PLAN
```

Il n'existait pas de dossier `docs/` avant cet audit. `.dockerignore` exclut `docs`, donc ce rapport n'entre dans aucune
image.

### 1.2 État de chaque composant

| Composant | État dans le code | État en local (ta machine) |
|---|---|---|
| Pipeline DVC (7 étapes) | Complet : `dvc.yaml` et `dvc.lock` cohérents, sorties `persist` pour la reprise | Non exécutable tel quel : DVC absent (Windows et WSL), aucune donnée brute ni cache, pas de remote |
| Modèles / MLflow | Registre SQLite + alias `champion`, export vers `models/serving/` à la fin de `train` | Absents (`mlflow.db`, `mlartifacts/`, `models/`) |
| Rapports | Versionnés dans git (`reports/*.json`) | **Présents** : ce sont les seules sorties du pipeline disponibles localement |
| API FastAPI | Complète, 25 routes, validation Pydantic, erreurs normalisées, latence mesurée | Démarre mais en `degraded` : `/health` répond 200 avec `errors: ["données manquantes…", "aucun modèle servi…"]`, les routes métier répondent **503** `not_ready` |
| Front React (PWA) | 9 pages + 404, hors ligne Workbox, tests Vitest (8) et Playwright (5) | `node_modules` absent, non testé ici (hors mission) |
| Docker | Images `api` (≈ 996 Mo) et `web` (≈ 78 Mo) vérifiées par la binôme le 08/12/2026 | Aucune image `cerealis-*` locale. **Le build de l'image API échouera** sans `data/processed`, `models/serving`, etc. (lignes `COPY` du `Dockerfile`) |
| CI | ruff, pytest (tests sur artefacts ignorés), tsc, vitest, build PWA, build image web | — |

### 1.3 Ce qui fonctionne et ce qui manque

**Fonctionne (vérifié ici)** : lint, 16 tests indépendants des données (dont les tests anti-fuite temporelle), démarrage de
l'API, authentification (sans clé → 401, mauvaise clé → 403), routes sans artefacts (`/scenarios/presets` et `/latency` → 200).

**Manque pour travailler** : les artefacts du pipeline (§1.5).

**Points relevés au passage** (aucun n'a été corrigé) :

1. **`requirements/api.txt` ne s'installe pas sous Windows natif** : il est compilé pour `x86_64-manylinux_2_28` et contient
   `uvloop`, qui ne supporte pas Windows. Pour les tests, j'ai exclu `uvloop` d'une copie temporaire. Conséquence :
   l'API se lance sous **WSL ou Docker**, pas sous Windows natif.
2. **Fins de ligne CRLF dans l'arbre de travail** : `core.autocrlf=true` côté Windows et aucun `.gitattributes`.
   `git ls-files --eol` donne `i/lf w/crlf` pour `scripts/docker_smoke_test.sh`, `Makefile` et `docker/nginx.conf.template`.
   Lancés depuis WSL sur ce checkout, `bash scripts/docker_smoke_test.sh` et `make` risquent d'échouer (`$'\r'`), et un git
   WSL sur le même dossier verra des fichiers modifiés. Correctif proposé, non appliqué : un `.gitattributes` avec
   `* text=auto eol=lf`.
3. Le Makefile et le README ne visent que macOS et Linux (`SHELL := /bin/bash`, `.venv/bin`).
4. Petit défaut de libellé dans `reports/train_summary.json` (`decision.robustness_10_campaigns.reason`) :
   « bat la baseline sur **7/5** campagnes » (analyse sur 10 campagnes). C'est un texte affiché par `/model`, pas une erreur
   de calcul constatée.
5. Avertissement de dépréciation à l'exécution des tests (`starlette.testclient` + `httpx`), sans effet aujourd'hui.

### 1.4 Ruff et pytest

```
ruff 0.17.6 — ruff check src tests scripts --no-cache   →  All checks passed!
pytest -p no:cacheprovider -rs                           →  16 passed, 15 skipped
```

Environnement de test : CPython 3.12.12 (géré par uv), dépendances de `requirements/api.txt` sans `uvloop`, plus les
paquets de la CI (`pytest httpx ruff pyyaml requests shapely pyproj`) ; `PYTHONPATH=src`, `CEREALIS_ROOT` pointant sur la copie.

| Fichier | Tests | Réussis | Ignorés | Tests ignorés |
|---|---|---|---|---|
| `tests/test_api.py` | 12 | 0 | 12 | tout le module (`pytestmark = requires_artifacts`) : health, auth, campagnes, overview, prévision, explication, progressive/jumelles, scénarios, explorateur/CSV, routes MLOps |
| `tests/test_data.py` | 9 | 7 | 2 | `test_processed_keys_unique_and_units_consistent`, `test_quality_report_target_definition_and_national_consistency` |
| `tests/test_ml.py` | 10 | 9 | 1 | `test_backtest_artifacts_have_no_temporal_leakage` |

**Pourquoi 15 tests sont ignorés.** `tests/conftest.py` définit
`ARTIFACTS_READY = data/processed/panel.parquet existe ET (models/serving/bundle.joblib OU models/champion/bundle.joblib existe)`.
Ces fichiers sont produits par `dvc repro`, exclus de git (`.gitignore` : `/data/processed/`, `/models/`, …), et **aucun remote
DVC n'est configuré** : il n'y a donc aucun moyen de les récupérer par `dvc pull`. C'est le comportement prévu (la CI fait la
même chose). Les 16 tests réussis n'utilisent que des données synthétiques construites dans les fixtures.

### 1.5 Faire tourner l'API localement

L'API a besoin exactement de ce que copie le `Dockerfile` :

| Chemin | Production | Taille (d'après `dvc.lock`) |
|---|---|---|
| `data/processed/` (7 parquet + `quality_report.json` + `dataset_meta.json` + `geo/units.geojson` + `geo/adm2.geojson`) | étapes `build_agricultural_dataset` et `ingest_geo_boundaries` | `geo/` = 634 243 o (2 fichiers) ; `yields.parquet` = 196 304 o ; autres : voir `dvc.lock` |
| `data/interim/weather_units_meta.json` | `ingest_weather_data` | petit |
| `models/serving/` (`bundle.joblib`, `registry.json`, `mlflow_runs.json`) | `train` → `registry.export_serving()` (**pas une sortie DVC déclarée**) | `models/champion` ≈ 20 Mo |
| `models/backtest/role_grid.parquet`, `intervals.parquet` | `train` | — |
| `reports/*.json` | déjà versionnés | présents |

**Options, de la plus simple à la plus lourde :**

1. **Recommandée : récupérer les images Docker de ta binôme.** Elle a construit les images le 08/12/2026. Sur son Mac :
   `docker save cerealis-ai-api:1.0.0 cerealis-ai-web:1.0.0 | gzip > cerealis-images.tar.gz`.
   Chez toi : `docker load -i cerealis-images.tar.gz`, puis un `.env` avec **ta propre clé** et `CEREALIS_API_PORT=8010`,
   `CEREALIS_WEB_PORT=8090`, puis `docker compose up -d --no-build`.
   - Son MacBook est un Intel (`PROJECT_PLAN.md`), donc les images sont `amd64`, compatibles avec ta machine.
     À vérifier par `docker image inspect --format '{{.Architecture}}'`.
   - Avantages : aucune installation Python, résultats **identiques** à ceux documentés. Contrôle : `data_fingerprint` de
     `/api/v1/health` = `data_fingerprint` de `reports/train_summary.json`.
   - La clé n'est pas dans les images : elle est injectée par `environment:` dans compose (nginx l'injecte via son template au
     démarrage).
2. **Récupérer les artefacts listés ci-dessus** (archive transmise hors OneDrive, ou remote DVC, voir l'option 3), puis
   `docker compose build && docker compose up -d` sous Windows. Docker Desktop suffit, pas besoin de Python local.
   Variante sans Docker : API dans WSL avec Python 3.12, ce qui demande d'installer `uv` ou `python3.12-venv` dans WSL
   (**accord requis**).
3. **Mettre en place un remote DVC** (dossier partagé, S3, Google Drive…) : solution durable pour le binôme. Elle demande
   d'installer DVC (**accord requis**), et `models/serving/` devra quand même être transmis à part, ou recréé par
   `make registry` / export depuis `mlflow.db` + `mlartifacts/`.
4. **Régénérer par `dvc repro`** (≈ 10 min, ≈ 95 Mo téléchargés) : **à éviter pour l'instant** (consigne). Les sources
   évoluent (FEWS NET peut publier de nouvelles données), le registre MLflow serait recréé avec d'autres versions, et les
   chiffres pourraient s'écarter de ceux de `CADRAGE.md` et `EXPERIMENTS.md`.

Pour la démo mobile, l'API et le web tournent en Docker sous Windows. Le port hôte 8080 est **déjà pris** par le conteneur
`spark-master-old` (vérifié), d'où 8090 pour le web ; le port 8000 est libre, mais 8010 convient. Je n'ai pas lu `.env`, donc
je n'ai pas vérifié que 8010 et 8090 y sont renseignés.

---

## 2. Inventaire des routes FastAPI

Source : `create_app().openapi()` (FastAPI 0.165.2), recoupé avec `src/cerealis/api/routes/*.py`. **Total : 25 routes**
(1 publique + 24 protégées), **conforme aux « 25 routes » annoncées**. Hors comptage, FastAPI expose aussi `/docs`, `/redoc`,
`/openapi.json` et `/docs/oauth2-redirect`, **sans clé**.

Clé : `X-API-Key` comparée en temps constant (`hmac.compare_digest`) ; clé absente côté serveur → 503, en-tête manquant → 401,
clé fausse → 403. Valeurs autorisées dans les paramètres :
`Crop = cereals | soft_wheat | durum_wheat | barley`, `Role = champion | challenger`,
`Cutoff = 11-30 | 12-31 | 01-31 | 02-28 | 03-31 | 04-30 | 05-31`, `campaign` = année de récolte entre 1997 et 2100,
`unit_id` respectant `^[a-z0-9_]+$`.

| # | Méthode | Chemin | Paramètres | Réponse (modèle) | Clé |
|---|---|---|---|---|---|
| 1 | GET | `/api/v1/health` | — | `Health` | **non** |
| 2 | POST | `/api/v1/admin/reload` | — | `dict` non typé `{reloaded, model_source, registry_version}` | oui |
| 3 | GET | `/api/v1/metadata` | — | `Metadata` | oui |
| 4 | GET | `/api/v1/geo/units` | — | GeoJSON FeatureCollection (non typé) | oui |
| 5 | GET | `/api/v1/geo/adm2` | — | GeoJSON FeatureCollection (non typé) | oui |
| 6 | GET | `/api/v1/provinces` | `q` (≤ 60 car., filtre texte) | `list[Province]` | oui |
| 7 | GET | `/api/v1/provinces/{unit_id}` | `unit_id` (chemin) | `dict` : membres, preuves, ruptures, `history[crop][]` | oui |
| 8 | GET | `/api/v1/campaigns` | — | `list[Campaign]` | oui |
| 9 | GET | `/api/v1/overview` | `campaign`, `role` (déf. champion), `cutoff` | `dict` : kpis, map, legend, trend, top5, weather, insights, model, freshness | oui |
| 10 | GET | `/api/v1/forecast/map` | `campaign`, `crop`, `role`, `cutoff` | `dict` : `rows[]` des UPH **modélisées** + `model` | oui |
| 11 | POST | `/api/v1/forecast` | corps `ForecastRequest` {unit_id, campaign?, crop, cutoff?, role (déf. champion), explain} | `ForecastResponse` | oui |
| 12 | GET | `/api/v1/forecast/progressive` | `unit_id` (requis), `campaign`, `crop`, `role` (**déf. challenger**) | `dict` : `points[]` par coupure | oui |
| 13 | GET | `/api/v1/twins` | `unit_id`, `campaign`, `cutoff`, `k` (1–10, déf. 5) | `dict` : jumelles nationales ou par UPH | oui |
| 14 | POST | `/api/v1/scenarios` | corps `ScenarioRequest` {unit_id, campaign?, crop, cutoff?, role (**déf. challenger**), rain_pct ∈ [−80, 80], temp_c ∈ [−3, 5], preset?} | `dict` | oui |
| 15 | GET | `/api/v1/scenarios/presets` | — | `dict` {presets, disclaimer} | oui |
| 16 | GET | `/api/v1/climate` | `unit_id`, `campaign` | `dict` : monthly, cumulative, phases, indicators | oui |
| 17 | GET | `/api/v1/metrics/backtest` | — | `dict` = `reports/evaluation.json` | oui |
| 18 | GET | `/api/v1/model` | — | `dict` : rôles, décision, registre, importance | oui |
| 19 | GET | `/api/v1/data-quality` | — | `dict` = `quality_report.json` | oui |
| 20 | GET | `/api/v1/data/explorer` | `unit_id`, `crop`, `campaign_from`, `campaign_to`, `only_valid`, `flag`, `offset`, `limit` (1–500) | `dict` paginé {total, offset, limit, rows} | oui |
| 21 | GET | `/api/v1/data/export.csv` | mêmes filtres sans `flag`, `offset`, `limit` | `text/csv` | oui |
| 22 | GET | `/api/v1/pipeline` | — | `dict` : étapes DVC, verrous, jeu de données | oui |
| 23 | GET | `/api/v1/registry` | — | `dict` : registre, bundle, exécutions MLflow | oui |
| 24 | GET | `/api/v1/drift` | — | `dict` = `reports/drift.json` | oui |
| 25 | GET | `/api/v1/latency` | — | `dict` : latence en direct + benchmark | oui |

Seules 6 routes ont un modèle de réponse Pydantic (`Health`, `Metadata`, `Province`, `Campaign`, `ForecastResponse`, plus
`ForecastRequest` et `ScenarioRequest` en entrée). Les 19 autres renvoient un `dict` : l'OpenAPI ne décrit pas leur forme. Les
types de référence sont ceux du front, dans `frontend/src/api/types.ts` (261 lignes).

Latences mesurées par la binôme (`reports/latency_benchmark.json`, Mac Intel, 1 worker) : `health` p50 1,5 ms ;
`overview` p50 208 ms, p95 254 ms.

---

## 3. Sécurité : le proxy nginx et l'application mobile

### 3.1 Fonctionnement actuel

`docker/nginx.conf.template` :

```nginx
location /api/ {
  proxy_pass http://${API_UPSTREAM};
  proxy_set_header X-API-Key "${CEREALIS_API_KEY}";
  ...
}
```

Tout ce qui arrive sur `http://<hôte>:8090/api/...` est relayé vers l'API **avec la clé ajoutée par nginx**. La clé n'est donc
ni dans le bundle web ni dans le navigateur. Ta binôme l'a vérifié : la clé n'apparaît dans aucun fichier servi.

### 3.2 Utilisable par une application mobile sans exposer la clé ?

**Oui, sur le plan de la clé** : l'application appelle `http://<hôte>:8090/api/v1/...` sans en-tête. La clé n'est ni dans le
code, ni dans le bundle, ni dans une variable `EXPO_PUBLIC_*`. Seule l'URL de base, qui n'est pas secrète, passe par
`EXPO_PUBLIC_API_BASE_URL`.

**Mais ce n'est pas une sécurité** : le proxy fait office de **porte d'entrée sans authentification**. Quiconque peut joindre
le port 8090 dispose des droits de la clé :

1. **`POST /api/v1/admin/reload`** est relayé avec la clé : n'importe qui peut recharger l'API à chaud (≈ 40 Mo d'artefacts
   rechargés à chaque appel), ce qui ouvre la voie au déni de service.
2. Aucune limitation de débit, de méthode ni de taille de corps ; `POST /scenarios` recalcule des variables météo à chaque appel.
3. Sur le réseau local, en développement, c'est acceptable. **Exposé sur Internet, cela revient à une API publique sans
   clé.**
4. CORS ne protège rien dans ce cas : une application native n'envoie pas d'en-tête `Origin` contrôlé par un navigateur.

**À ne jamais faire** : mettre la clé dans l'application, sous quelque forme que ce soit (`EXPO_PUBLIC_*`, `app.config`
`extra`, chaîne obfusquée). Toute valeur embarquée dans un APK ou un bundle Hermes peut être extraite.

### 3.3 Solution backend minimale proposée (NON appliquée)

Point de départ : les données servies sont publiques (HCP via FEWS NET, FAOSTAT, NASA POWER, geoBoundaries) et l'application
est en lecture seule. Une **API publique en lecture, bornée et limitée en débit** est donc cohérente ; la vraie protection à
apporter porte sur les **opérations d'administration** et les **abus**.

**(a) Durcir le proxy nginx** (≈ 15 lignes, aucune modification de l'API) : liste blanche des routes utiles au mobile,
administration bloquée, limitation de débit.

```nginx
# dans le contexte http (fichier conf.d séparé ou en tête du template)
limit_req_zone $binary_remote_addr zone=cerealis_api:10m rate=10r/s;

server {
  ...
  client_max_body_size 16k;

  location ^~ /api/v1/admin/ { return 403; }

  location ~ ^/api/v1/(health|metadata|campaigns|provinces(/[a-z0-9_]+)?|geo/(units|adm2)|overview|forecast(/map|/progressive)?|twins|scenarios(/presets)?|climate|metrics/backtest|model|data-quality|data/explorer|data/export\.csv)$ {
    limit_except GET POST { deny all; }
    limit_req zone=cerealis_api burst=20 nodelay;
    proxy_pass http://${API_UPSTREAM};
    proxy_set_header X-API-Key "${CEREALIS_API_KEY}";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 60s;
  }
  location /api/ { return 404; }
  ...
}
```

Le web existant continue de fonctionner (il n'utilise que ces routes, plus `/pipeline`, `/registry`, `/drift` et `/latency`
pour la page MLOps, à ajouter à la liste si la page MLOps doit rester accessible via le proxy).

**(b) Séparer la clé d'administration dans l'API** (≈ 10 lignes) : nouvelle variable `CEREALIS_ADMIN_KEY` et dépendance
`require_admin_key` sur `/admin/reload` uniquement. Il faut ensuite adapter `cerealis.mlops.cli` (rollback et promotion appellent
le rechargement) pour qu'il envoie cette clé. nginx ne la connaît pas, donc le rechargement n'est plus possible via le proxy.

**(c) Pour une exposition sur Internet** (au-delà du PFA) : HTTPS obligatoire (sinon Android bloque le trafic en clair des
builds de production), puis, si des fonctions personnelles apparaissent (favoris synchronisés, alertes), une vraie
authentification utilisateur (jetons courts émis après connexion). Une « clé mobile » statique ne résout rien : elle est
extractible.

**(d) Loi 09-08** : `MODEL_CARD.md` signale déjà que nginx et uvicorn journalisent les adresses IP. L'application mobile
ajoute des utilisateurs finaux, donc la question de la conservation des journaux devient plus concrète.

---

## 4. Design system du front React

Source : `frontend/src/index.css` (bloc `@theme` Tailwind 4), `components/charts/Charts.tsx`,
`components/map/ChoroplethMap.tsx`, `components/ui/Brand.tsx`, `services/overview.py` (légende). **Thème sombre uniquement**
(`color-scheme: dark`, `<html class="dark">`).

### 4.1 Couleurs exactes

| Rôle | Jeton | Valeur |
|---|---|---|
| Fond | `ink-950` | `#070C10` (aussi `theme_color` et `background_color` du manifeste) |
| Fond secondaire | `ink-900` | `#0B1218` |
| Fond forêt | `forest-950` | `#071D18` |
| Surfaces | `surface-1` / `-2` / `-3` / `-4` | `#101A20` / `#111E20` / `#14251F` / `#182C26` |
| Accent principal | `emerald-500` | `#00D68F` (focus, sélection, bouton primaire) |
| Accent vif | `emerald-400` | `#39E879` |
| Accent sombre | `emerald-700` | `#178B51` |
| Citron | `lime-300` | `#B8EB62` |
| Blé | `wheat-400` / `wheat-600` | `#E9BC4D` / `#B98A22` |
| Ciel | `sky-400` | `#48A6E8` |
| Alerte | `alert-400` | `#F15B5B` |
| Ambre | `amber-400` | `#F0A03C` |
| Texte | `fg` / `fg-muted` / `fg-subtle` | `#E8EFEA` / `#9DB0A6` / `#6C7F76` |
| Bordures | `line` / `line-strong` | `rgb(255 255 255 / 0.07)` / `rgb(255 255 255 / 0.12)` |
| Graphiques (`C`) | emerald, green, lime, wheat, sky, alert, muted, subtle, observed, grid | `#00D68F`, `#39E879`, `#B8EB62`, `#E9BC4D`, `#48A6E8`, `#F15B5B`, `#9DB0A6`, `#6C7F76`, `#8FA7B8`, `rgba(255,255,255,0.06)` |
| Carte : 6 classes (qx/ha : < 5, 5–10, 10–15, 15–20, 20–25, ≥ 25) | `LEGEND_COLORS` **servis par l'API** (`/overview` → `legend`) | `#E2603B`, `#E9A23B`, `#E9D24D`, `#B8EB62`, `#4FD37A`, `#14A86B` |
| Carte : sans valeur / non modélisée / ADM2 sans donnée | — | `#1C2A2C` / `#243033` (tirets 3-3) / `#151F22` |
| Logo : dégradés | — | feuilles `#178B51 → #39E879` ; épi `#B98A22 → #F3D27A` ; gerbe `#9C6F14 → #E9BC4D → #FBE3A0` |

Autres jetons : `--radius-card: 18px`, `--radius-control: 12px` ; `--shadow-card` (liseré interne et ombre portée) ;
`--shadow-glow` (halo émeraude). Animations `fade-up` (420 ms) et `shimmer` (1,6 s), désactivées avec `prefers-reduced-motion`.
Fond de page : deux `radial-gradient` (halo émeraude en haut à droite, forêt en bas à gauche).

### 4.2 Typographies

- **Manrope Variable** (`@fontsource-variable/manrope` 5.3.2) : titres `h1–h3`, `.font-display`, `letter-spacing: -0.01em`.
- **Inter Variable** (`@fontsource-variable/inter` 5.3.1) : texte courant, avec `font-feature-settings: "cv11", "ss01"`.
- Chiffres en `tabular-nums` (`.num`, `kpi-value`).
- Tailles repérées : titre de carte 15 px semibold, sous-titre 12,5 px, puce 11,5 px, légende 10,5–11,5 px.
- Les deux polices sont sous licence OFL. En React Native, utiliser **`@expo-google-fonts/inter`** et
  **`@expo-google-fonts/manrope`** en graisses statiques (400/500/600/700) : les polices variables sont mal prises en charge
  sous Android.

### 4.3 Composants

| Web | Réutilisable tel quel en RN ? |
|---|---|
| `ui/primitives.tsx` : `Card`, `CardHeader`, `Skeleton`, `ErrorState`, `EmptyState`, `Badge`, `Segmented`, `Select`, `Stat`, `PageHeader`, `SourceNote` | **Non** (DOM et classes Tailwind) : à réécrire avec les mêmes jetons. La logique (états d'erreur, tonalités des badges) se transpose. |
| `layout/` : `AppShell`, `OfflineBanner`, `Header`, `Sidebar` (`NAV`) | Non : la navigation mobile passe par onglets et piles (expo-router). Le bandeau hors ligne se réimplémente. |
| `charts/Charts.tsx` : `TrendChart`, `Sparkline`, `MonthlyRainChart`, `TooltipBox` | Non (Recharts = DOM/SVG web) : à porter sur `react-native-svg`. |
| `map/ChoroplethMap.tsx` : `colorFor()`, `MapLegend` | **`colorFor()` oui** (fonction pure). Carte Leaflet : non. |
| `lib/format.ts` : `fmt`, `fmtSigned`, `fmtPct`, `fmtInt`, `fmtDate`, `fmtDateTime`, `cutoffLabel`, `CROP_LABELS` | **Oui** (TypeScript pur, `Intl`, pris en charge par Hermes). |
| `api/types.ts` | **Oui**, à copier : c'est la seule description de la forme des 19 réponses non typées. |
| `api/hooks.ts` (TanStack Query v5) | **Oui en grande partie** : mêmes clés et mêmes `staleTime`, seul `apiGet` change (URL absolue au lieu de `window.location.origin`). |

Remarque : les libellés de navigation du web sont **en anglais** (« Overview », « Yield Forecast », « Agricultural Map »…)
alors que tout le contenu est en français. C'est une décision à prendre pour le mobile.

### 4.4 Logos et illustrations

| Élément | Fichier | Réutilisation mobile |
|---|---|---|
| `LogoMark` (épi et feuilles, viewBox 64) | `Brand.tsx`, aussi `public/favicon.svg` (sur fond `#0B1A16`, rx 16) | Portage direct vers `react-native-svg` (`Svg`, `Path`, `Ellipse`, `LinearGradient`). |
| `WheatSheaf` (gerbe dorée et halo) | `Brand.tsx` | Idem. |
| `WheatIllustration` (épis discrets) | `Brand.tsx` | Idem. |
| Icônes PWA | `public/icons/icon-192.png`, `icon-512.png` | **Insuffisantes** pour Expo (icône 1024×1024 et icône adaptative Android requises) : à régénérer à partir de `favicon.svg`. |
| Photo d'en-tête | `public/images/hero-wheat-mdakra.webp` (1920 px) et `-960.webp` | Réutilisable avec `expo-image`. **Licence CC BY-SA 4.0** (« Tchamp frumint Mdacra », Lucyin, Wikimedia Commons) : attribution obligatoire dans l'app (écran À propos ; `/metadata` → `hero_photo` fournit le texte). Ne pas modifier le fichier : un voile ou un dégradé en surimpression suffit, comme le fait le web en CSS. |
| Icônes d'interface | `lucide-react` 1.88.0 | Équivalent : `lucide-react-native` (mêmes noms d'icônes). |

### 4.5 Géométries des 36 unités territoriales

- **Définition** : `config/units.yaml` contient **36 UPH** (comptées). Chacune est l'union (*dissolve*) de polygones
  geoBoundaries gbOpen MAR ADM2 (découpage 2015, 75 unités), en WGS84.
- **Fichiers** : `data/processed/geo/units.geojson` et `adm2.geojson`, soit 634 243 octets pour les deux (`dvc.lock`).
  **Absents en local et non versionnés dans git.**
- **Accès** : `GET /api/v1/geo/units` et `GET /api/v1/geo/adm2` (renvoyés tels quels). Propriétés utilisées par le front :
  `unit_id` et `name` (unités), `has_data` (ADM2). Je n'ai pas pu vérifier les autres propriétés, faute de fichier.
- **Modélisées** : 33 UPH sur 36 (`EXPERIMENTS.md`, `DATA_DICTIONARY.md`). Les 3 autres renvoient `kind: "not_modeled"` et
  une `note` dans `/overview` ; elles **n'apparaissent pas** dans les `rows` de `/forecast/map`.
- **Fond de carte** : le web n'affiche **aucune tuile**, seulement les polygones GeoJSON sur fond transparent. La règle
  Workbox sur `basemaps.cartocdn.com` est un vestige.
- **Réutilisabilité en React Native : bonne.** Projection `d3-geo` (`geoMercator().fitSize(...)`, puis `geoPath()` pour
  produire les chaînes `d` d'un `<Path>`) et rendu avec `react-native-svg`. Avantages :
  - 36 chemins, plus 75 en option, se rendent sans problème ;
  - aucun SDK cartographique ni clé Google Maps ;
  - fonctionne hors ligne ;
  - fidèle au rendu web ;
  - compatible avec Expo Go.
  
  Le toucher remplace le survol (sélection et fiche en bas d'écran). Le zoom est facultatif (pincement avec
  `react-native-gesture-handler`).
- **Simplification** : 634 Ko restent acceptables via l'API avec un cache persistant. Embarquer une version simplifiée dans
  l'app (par exemple avec mapshaper) réduirait la taille et accélérerait le premier affichage, mais il faut alors obtenir le
  fichier et respecter l'**ODbL** (geoBoundaries / OSM) : attribution « © contributeurs OpenStreetMap », et une base dérivée
  diffusée doit rester sous ODbL. Le web affiche déjà cette attribution ; l'app doit la reprendre.

---

## 5. Matrice écran mobile → route → données disponibles

Rappels qui conditionnent tous les écrans (`CADRAGE.md` §5, `reports/metrics.json`) :

- **Champion = moyenne historique provinciale** (`baseline_hist_mean`, MAE test 6,07 qx/ha). C'est le modèle retenu par la
  règle pré-enregistrée. **Il n'utilise pas la météo** : sa prévision ne bouge ni avec la date de coupure ni avec un scénario.
- **Challenger = forêt aléatoire contrainte** (`rf_constrained_anomaly`, MAE 5,68 qx/ha, −6,5 %, critère −10 % non atteint,
  avantage **non significatif**, p = 0,81). Il doit être **étiqueté comme challenger** partout où il apparaît.
- **Vérité terrain jusqu'à 2022-23** : les campagnes 2023-24 et suivantes sont des prévisions sans valeur observée
  (`has_truth: false`).
- **Campagne en cours au 08/12/2026 (2026-27)** : la météo complète s'arrête au **2026-12-01**
  (`reports/drift.json → weather_last_complete_date`). Seule la coupure **11-30** devrait donc être disponible ; à confirmer
  par `/campaigns` une fois l'API alimentée.
- **Aucune donnée fictive** : chaque valeur affichée vient de l'API. En l'absence de valeur, l'app affiche « — » ou un état
  vide explicite, jamais de valeur inventée ni interpolée.

| Écran proposé | Route(s) | Données réellement disponibles | Limites et rôle |
|---|---|---|---|
| Démarrage / état du serveur | `GET /health`, `GET /metadata` | statut, modèles champion et challenger, version du registre, empreinte des données, `stats_through`, `weather_through`, sources, licences | `/health` est public ; `/metadata` passe par le proxy |
| **Accueil (synthèse)** | `GET /overview?campaign&role=champion&cutoff`, `GET /campaigns` | 4 KPI (rendement national et écart, meilleure UPH, indice pluviométrique, production indicative), tendance (backtest et prévisions), Top 5, pluie mensuelle vs normale, faits saillants calculés, fraîcheur | En mode prévision, la production est **indicative** (superficie de référence). Le bloc `weather.impact` compare challenger et champion, avec un drapeau `reliable` à afficher. |
| **Carte** | `GET /geo/units` (+ `/geo/adm2`), `GET /overview` (`map`, `legend`) ou `GET /forecast/map?crop` | valeur, prévision, observé, intervalle, moyenne historique et écart par UPH ; 6 classes de couleur | `/forecast/map` ne renvoie **ni légende ni UPH non modélisées** : reprendre la légende de `/overview` |
| **Liste des provinces + recherche** | `GET /provinces?q=` | nom, région, provinces membres, modélisée ou non (et raison), dernière valeur observée et sa campagne, moyenne historique | — |
| **Fiche province** | `GET /provinces/{unit_id}` | historique par culture (rendement, superficie, production, validité, drapeaux QC), membres, preuves d'harmonisation, ruptures de série | — |
| **Prévision d'une province** | `POST /forecast`, `GET /forecast/progressive`, `GET /twins?unit_id` | prévision, intervalle (si calibré) et sa note, observé, moyenne historique, dernière valeur, explication, campagnes jumelles | Champion : l'explication se limite à la composition de la moyenne. **`/forecast/progressive` utilise le challenger par défaut** : l'étiqueter. Intervalle absent si non calibré (`interval_note`). |
| **Climat** | `GET /climate?unit_id&campaign` | pluie, températures, humidité du sol, jours de chaleur, de gel et secs par mois vs normale 1981-2010 ; cumul quotidien et enveloppe p10–p90 ; phases ; seuils | National = moyenne pondérée par la superficie de référence |
| **Scénarios (what-if)** | `GET /scenarios/presets`, `POST /scenarios` | prévision de base vs scénario, écart, variables modifiées, avertissement | **Challenger obligatoire** : avec le champion, la réponse est nulle par construction (`weather_sensitive: false`). Analyse de sensibilité, pas une prévision. |
| **Fiabilité du modèle** | `GET /model`, `GET /metrics/backtest` | règle de décision, MAE par campagne et par coupure, couverture des intervalles, équité, importance des variables | `/metrics/backtest` est volumineux : prévoir un écran de synthèse |
| **Sources et méthode / À propos** | `GET /metadata`, `GET /data-quality` | sources, licences, périodes, définition de la cible, crédit photo | — |
| Données (facultatif) | `GET /data/explorer`, `GET /data/export.csv` | table paginée, export CSV | Export : `expo-file-system` + `expo-sharing` |
| MLOps (facultatif ou « avancé ») | `/pipeline`, `/registry`, `/drift`, `/latency` | état du pipeline, registre, dérive PSI, latence | Peu pertinent pour un utilisateur mobile |
| Paramètres | aucune route | campagne, culture, rôle affiché, URL du serveur (développement), cache | Préférences stockées localement |

**Manques : rien de ce qui suit n'existe dans le code.**

1. **Authentification utilisateur et comptes** : absents. Favoris et préférences restent locaux à l'appareil.
2. **Notifications et alertes** (sécheresse, nouvelle prévision) : aucune route d'abonnement ni de push, aucun planificateur
   côté serveur.
3. **Géolocalisation vers UPH** : pas de route, mais faisable **côté client** sans backend (`d3-geo` `geoContains` sur
   `/geo/units` + `expo-location`).
4. **Contrat d'API typé** : 19 routes sur 25 renvoient un `dict` sans schéma OpenAPI. Le client mobile dépend de
   `frontend/src/api/types.ts`.
5. **Cache HTTP** : ni `ETag` ni `Last-Modified`, pas de version des données dans les réponses (hors `/health` →
   `data_fingerprint`). Le cache hors ligne doit donc s'invalider sur l'empreinte lue dans `/health`.
6. **Internationalisation** : tous les textes métier (faits saillants, `method`, `note`, `disclaimer`, libellés) sont générés
   **en français côté serveur**. Une version arabe ou anglaise exigerait une modification du backend.
7. **Géométrie allégée pour le mobile** : non fournie (voir §4.5).
8. **Prévision météo** : hors périmètre du projet (`CADRAGE.md`). Les scénarios ne remplacent pas une prévision.
9. **3 UPH non modélisées** : aucune prévision possible, à afficher comme telles.
10. **Durcissement du proxy et clé d'administration distincte** : voir §3.3.

---

## 6. Environnement

### 6.1 Versions relevées le 08/12/2026

| Outil | Windows 11 (26300) | WSL2 Ubuntu 24.04.1 |
|---|---|---|
| Node | **v24.11.0** (`C:\Program Files\nodejs`) | **non trouvé** |
| npm | 11.6.1 | `npm` résout vers **`/mnt/c/Program Files/nodejs/npm`** (npm de Windows via l'interop : piège) |
| Java | **OpenJDK Temurin 21.0.11** (`JAVA_HOME` défini) | non trouvé |
| Android SDK | `%LOCALAPPDATA%\Android\Sdk` : platform `android-36` ; build-tools 35.0.0 et 36.1.0 ; images `android-36.1` google_apis_playstore x86_64 et `android-24` x86 ; **cmdline-tools absents** ; NDK absent | non trouvé |
| adb | **36.0.0** (platform-tools), **hors PATH** ; aucun appareil connecté au moment de l'audit | non trouvé |
| Émulateur | **36.2.12**, AVD : `Small_Phone` | — |
| `ANDROID_HOME` / `ANDROID_SDK_ROOT` | **non définis** | non définis |
| Android Studio | non trouvé dans `C:\Program Files\Android\Android Studio` | — |
| Docker | **29.1.2**, Compose v2.40.3-desktop.1 (Docker Desktop, moteur WSL2) | même moteur (`/usr/bin/docker`) |
| Python | 3.13.9 (système) ; 3.12.10 et 3.12.12 (uv) ; 3.14.0 (uv) | 3.12.3, **sans pip ni ensurepip** (`venv` présent mais inutilisable sans `python3.12-venv`) |
| uv | 0.11.17 | non trouvé |
| git | Git for Windows, `core.autocrlf=true` | 2.43.0 |
| make, dvc, watchman | — | non trouvés |
| WSL | WSL 2.6.1, noyau 6.6.87.2, systemd actif, `.wslconfig` sans `networkingMode` (donc **NAT**, IP 172.24.31.117), utilisateur `root` | — |
| Ports occupés | **8080** (`spark-master-old`), 4040, 7077 ; **8000, 8010, 8090, 8081 libres** | — |

Pendant l'audit, la lecture de la version d'adb a démarré le serveur adb ; je l'ai arrêté ensuite (`adb kill-server`).

### 6.2 Version d'Expo SDK

- **Expo SDK 58** : publié le 15/10/2026, React Native **0.88**, outillage Node **≥ 22.13** (ligne 22) ou **≥ 24.3** (ligne 24)
  ou ≥ 26, versions impaires non prises en charge. **Ton Node 24.11.0 Windows est compatible.**
- À la publication, la note officielle indiquait : « Expo Go for SDK 58 […] will be released within a few weeks », et
  `create-expo-app` créait encore des projets SDK 57. **Je n'ai pas vérifié** si Expo Go SDK 58 est désormais sur le Play Store.
- **SDK 57** (30/06/2026, RN 0.86, Node ≥ 22.13) est le repli si Expo Go SDK 58 n'est pas encore disponible pour ton téléphone.
- Recommandation : **SDK 58**. Les bibliothèques retenues (§7) sont toutes compatibles avec Expo Go : on reste en Expo Go tant
  que possible et on passe à un *development build* seulement si un module natif l'exige.
- JDK : JDK 21 ne sert que pour les builds Android **locaux** (`npx expo run:android`), pas pour Expo Go ni pour EAS Build.
  Je n'ai pas vérifié la version de JDK documentée pour RN 0.88 : à contrôler au premier build local.

### 6.3 Organisation recommandée pour toi (Windows + WSL2)

| Élément | Où | Pourquoi |
|---|---|---|
| **Expo / Metro (`mobile/`)** | **Windows natif** (PowerShell, Node 24.11) | Node, le SDK Android, adb et l'émulateur sont sous Windows. Metro sous WSL sur `/mnt/c` est lent (système de fichiers 9P), ne reçoit pas les événements inotify, et WSL en NAT n'est pas joignable par le téléphone sans redirection de ports. |
| **Émulateur Android** | Windows (`Small_Phone`, image android-36.1 x86_64) | Accélération matérielle native. |
| **API + web** | **Docker Desktop sous Windows** (`docker compose up`), ports hôtes **8010** (API) et **8090** (web et proxy) | Pas de Python à installer ; ports publiés directement sur l'hôte Windows (accessibles depuis l'émulateur et le LAN) ; `requirements/api.txt` ne s'installe pas sous Windows natif. |
| Back Python et tests | WSL (après accord pour installer uv) ou Docker | Fichiers de verrouillage prévus pour Linux. |

À ajouter de ton côté, **avec ton accord**, dans les variables utilisateur (pas d'installation) :
`ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk` et `%ANDROID_HOME%\platform-tools` dans le `PATH`.

**URL de l'API vue par l'application** (`EXPO_PUBLIC_API_BASE_URL`, non secrète, **sans clé**) :

| Cible | URL | Remarque |
|---|---|---|
| Émulateur Android | `http://10.0.2.2:8090` | `10.0.2.2` = localhost de l'hôte Windows |
| Téléphone en USB | `http://localhost:8090` après `adb reverse tcp:8090 tcp:8090` (et `tcp:8081` pour Metro) | **Recommandé** : ni pare-feu ni IP à gérer |
| Téléphone en Wi-Fi (Expo Go) | `http://<IP LAN Windows>:8090` | Règle entrante du pare-feu Windows sur 8090 et 8081 (réseau privé). L'IP WSL 172.24.x **n'est pas joignable** depuis le téléphone. |
| Si la Wi-Fi isole les clients | `npx expo start --tunnel` pour Metro | L'API reste à exposer séparément (préférer l'USB) |

- L'API directe (8010) n'est utile que pour `/docs` et le débogage : **l'application passe toujours par le proxy 8090**, sans
  clé.
- **HTTP en clair** : Expo Go et les builds de développement l'acceptent. Un APK de production en HTTP exigera
  `usesCleartextTraffic` (`expo-build-properties`), sinon HTTPS.

### 6.4 Variante Mac pour ta binôme

- Node 22.13+ ou 24.3+ (via `nvm` ou `fnm`). Elle n'utilise qu'un Node ≥ 20.19 pour le web : **vérifier sa version**.
  Watchman recommandé (`brew install watchman`).
- Docker Desktop (images déjà construites) : API sur `localhost:<CEREALIS_API_PORT>`, web sur `localhost:<CEREALIS_WEB_PORT>`.
  Garder les mêmes ports que toi (8010 et 8090) simplifie la configuration commune.
- Émulateur Android (Android Studio) : `http://10.0.2.2:8090`. Simulateur iOS : `http://localhost:8090`. iPhone physique avec
  Expo Go : `http://<IP du Mac>:8090`.
- **Risque iOS** : son MacBook est un **Intel**. SDK 58 cible iOS 27, et un simulateur ou un build iOS local exige un Xcode
  récent que les Mac Intel risquent de ne plus pouvoir faire tourner (non vérifié). **Expo Go sur iPhone et EAS Build
  (cloud) contournent ce problème.**

### 6.5 Le dossier OneDrive pose-t-il problème ? Oui.

Le dépôt est dans `C:\Users\nasri\OneDrive\Desktop\...`, synchronisé par OneDrive.

1. `mobile/node_modules` (des dizaines de milliers de fichiers), `android/` et `.gradle`, `.expo/`, ainsi que les artefacts
   (`data/`, `models/`, `mlruns/`) seraient **synchronisés** : charge CPU et disque, quota, conflits de verrous pendant les
   builds Gradle et Metro, fichiers « à la demande » non présents localement.
2. Le dépôt git lui-même est synchronisé (`.git/`) : risque de corruption si deux machines ou une restauration OneDrive
   interviennent.
3. Chemins longs (`OneDrive\Desktop\project_5\cerealise-ai\cerealis-ai\mobile\node_modules\...`) : la limite de 260
   caractères de Windows peut gêner certains outils natifs Android.
4. Accès depuis WSL via `/mnt/c/.../OneDrive/...` : lent et sans événements de fichiers.

**Recommandation** : cloner le dépôt dans un dossier **hors OneDrive**, par exemple `C:\dev\cerealis-ai` (côté Windows,
pour Expo). Sinon, exclure ce dossier de la synchronisation. Avant de déplacer quoi que ce soit, vérifie qu'aucun travail local
n'est en cours (l'arbre est propre aujourd'hui).

---

## 7. Plan technique des phases 2 à 6 (proposition)

> Découpage proposé en l'absence du cahier des charges : à réaligner sur ses phases réelles.

### 7.1 Choix des bibliothèques

| Besoin | Choix | Justification | Écarté |
|---|---|---|---|
| Socle | **Expo SDK 58**, TypeScript strict | version stable courante, Node 24 déjà installé, Expo Go et EAS | RN CLI nu (plus de configuration native) |
| Navigation | **expo-router** | routes par fichiers (équivalent de `routes.tsx`), liens profonds, onglets et piles | React Navigation configuré à la main |
| Données serveur | **@tanstack/react-query v5** + `@tanstack/query-async-storage-persister` + `@react-native-async-storage/async-storage` + `@react-native-community/netinfo` (`onlineManager`) | **même bibliothèque que le web** (hooks et clés réutilisés) ; cache hors ligne persistant, équivalent du `NetworkFirst` Workbox ; invalidation sur `data_fingerprint` | Redux/RTK Query (redondant) |
| Carte | **react-native-svg** + **d3-geo** | fidèle au web (sans tuiles), hors ligne, sans clé API, compatible Expo Go | `react-native-maps` (clé Google sous Android, tuiles inutiles), MapLibre (module natif, surdimensionné) |
| Graphiques | **react-native-gifted-charts** (sur `react-native-svg`) + SVG maison pour la sparkline et l'enveloppe climatique | une seule dépendance graphique de base (`react-native-svg`, déjà requise pour le logo et la carte) ; compatible Expo Go | Victory Native XL (Skia + Reanimated : plus lourd), WebView + Recharts |
| Style | `StyleSheet` + module `theme/tokens.ts` qui reprend les jetons de `index.css` | correspondance 1:1 avec le web, aucune dépendance supplémentaire | NativeWind (compatibilité avec Tailwind 4 non vérifiée) |
| Polices | `expo-font` + `@expo-google-fonts/inter`, `@expo-google-fonts/manrope` | mêmes polices que le web | polices variables |
| Icônes | `lucide-react-native` | mêmes icônes que le web | — |
| Visuels | `expo-image` (photo webp), `expo-linear-gradient` (cartes, halos), `expo-splash-screen`, `expo-system-ui` (fond sombre) | — | — |
| Export CSV | `expo-file-system` + `expo-sharing` | partage natif | — |
| Géolocalisation (si demandée) | `expo-location` + `d3-geo` `geoContains` | aucune route backend nécessaire | — |
| Tests | `jest-expo` + `@testing-library/react-native` ; e2e facultatif avec Maestro | standard Expo | Detox (lourd) |
| Qualité | `eslint-config-expo`, `tsc --noEmit`, job CI `mobile` | aligné sur la CI existante | — |
| Build | EAS Build (profil `preview` en APK) ; `npx expo run:android` en local si besoin | APK partageable pour la soutenance | — |

### 7.2 Arborescence de `mobile/`

```
mobile/
├── app.config.ts            nom, icônes, splash, scheme, EXPO_PUBLIC_API_BASE_URL, cleartext (dev)
├── package.json, tsconfig.json, eslint.config.js, jest.config.js, eas.json
├── .env.example             EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8090   (JAMAIS de clé)
├── app/                     expo-router
│   ├── _layout.tsx          polices, QueryClient persistant, thème, bandeau hors ligne
│   ├── (tabs)/_layout.tsx   onglets : Accueil · Carte · Provinces · Scénarios · Plus
│   ├── (tabs)/index.tsx     Accueil (/overview)
│   ├── (tabs)/carte.tsx     Carte (/geo/units + /overview.map | /forecast/map)
│   ├── (tabs)/provinces.tsx Liste et recherche (/provinces)
│   ├── (tabs)/scenarios.tsx What-if (challenger)
│   ├── (tabs)/plus.tsx      Climat, Fiabilité, Sources, Paramètres
│   ├── province/[unitId].tsx        fiche (/provinces/{id})
│   ├── prevision/[unitId].tsx       /forecast + /forecast/progressive + /twins
│   ├── climat.tsx · fiabilite.tsx · sources.tsx · parametres.tsx
│   └── +not-found.tsx
├── src/
│   ├── api/       client.ts (URL de base, ApiError), types.ts (copie de frontend/src/api/types.ts), hooks.ts
│   ├── theme/     tokens.ts (couleurs, rayons, ombres, typographie), fonts.ts
│   ├── components/
│   │   ├── ui/      Card, CardHeader, Badge, RoleBadge (champion/challenger), Segmented, Stat, Skeleton,
│   │   │            ErrorState, EmptyState, SourceNote, OfflineBanner, DataFreshness
│   │   ├── brand/   LogoMark, WheatSheaf, WheatIllustration (react-native-svg)
│   │   ├── charts/  TrendChart, Sparkline, MonthlyRainChart, ProgressiveChart, CumulativeRainChart
│   │   └── map/     ChoroplethSvg, MapLegend, UnitSheet ; colorFor (repris du web)
│   ├── lib/       format.ts (copie de frontend/src/lib/format.ts), geo.ts (projection, hit-test)
│   └── state/     AppState (campagne, culture, rôle, coupure), préférences persistées
├── assets/       icon.png (1024), adaptive-icon.png, splash.png (depuis favicon.svg), hero-wheat-mdakra-960.webp
└── __tests__/    format, colorFor, client (erreurs 401/403/503/409), écrans clés
```

`frontend/` n'est pas modifié. La duplication de `types.ts` et `format.ts` reste acceptable pour un PFA ; à défaut, un petit
dossier `shared/` pourrait les contenir (décision à prendre).

### 7.3 Phases

| Phase | Contenu | Critère de fin |
|---|---|---|
| **2 — Socle** | Projet hors OneDrive ; API et web via Docker (ports 8010 et 8090) ; si validé, durcissement nginx et clé d'administration (§3.3) ; `mobile/` initialisé (SDK 58, expo-router, TypeScript strict) ; jetons, polices, logo ; client API, React Query persistant, détection réseau ; écran d'état (`/health`) | Expo Go sur l'émulateur et sur le téléphone affiche `/health` et `/metadata` via le proxy 8090, **sans clé dans le bundle** (recherche de la clé dans `dist/` après `npx expo export`) |
| **3 — Consultation** | Accueil, Carte (SVG d3-geo), Provinces avec recherche, Fiche province ; badges champion et challenger ; états vide, erreur et chargement | Toutes les valeurs proviennent de l'API ; UPH non modélisées et campagnes sans vérité terrain clairement signalées |
| **4 — Analyse** | Prévision d'une province (avec explication), progressive, jumelles, Climat, Scénarios (challenger imposé, avertissement), Fiabilité (synthèse), Sources et crédits | Les écrans reproduisent les avertissements serveur (`interval_note`, `disclaimer`, `reliable`, `note`) |
| **5 — Robustesse** | Hors ligne (dernières réponses, bandeau, horodatage de synchronisation, invalidation par `data_fingerprint`) ; accessibilité (contrastes, tailles dynamiques, lecteur d'écran, `reduce motion`) ; performance (géométrie mise en cache, listes virtualisées) ; tests jest et e2e ; job CI | Tests verts, mode avion vérifié, VoiceOver et TalkBack sur les écrans principaux |
| **6 — Livraison** | Icônes et splash, build APK (EAS `preview`), documentation (README `mobile/`, réseau Windows et Mac), démo, mise à jour d'`ARCHITECTURE.md` et `MODEL_CARD.md` (utilisateurs mobiles, journaux IP) | APK installable ; procédure reproductible par ta binôme |

### 7.4 Risques

| Risque | Impact | Parade |
|---|---|---|
| Artefacts non récupérés (pas de remote DVC) | Bloquant : API en 503 | Option 1 du §1.5 (images Docker) dès maintenant |
| Proxy ouvert (`/admin/reload` accessible) | Abus, déni de service si exposé | §3.3 avant toute exposition hors LAN |
| Expo Go SDK 58 indisponible sur le téléphone | Impossible de lancer l'app | SDK 57, ou development build |
| OneDrive et chemins longs | Builds lents ou cassés, conflits | Dépôt hors OneDrive |
| CRLF et outils WSL | Scripts shell et `make` cassés sous WSL | `.gitattributes` (à valider) |
| Contrat d'API non typé (19 routes) | Régressions silencieuses côté mobile | Copie de `types.ts` et tests sur des réponses réelles enregistrées par l'API |
| Lecture trompeuse du challenger | Mauvaise interprétation métier | Badge « challenger, non retenu », MAE affichées, drapeau `reliable` |
| Campagne en cours avec une seule coupure | Écrans pauvres en décembre | États explicites (« météo disponible jusqu'au … ») ; campagnes publiées en démonstration |
| HTTP en clair en production | Requêtes bloquées sur Android | `usesCleartextTraffic` pour la démo, HTTPS si déploiement |
| Licences (CC BY-SA photo, ODbL géométries) | Non-conformité | Écran Crédits ; pas de modification de la photo |
| Mac Intel et iOS 27 | Pas de build iOS local pour ta binôme | Expo Go et EAS Build |
| Textes serveur uniquement en français | Pas d'i18n | Hors périmètre, sauf demande du cahier des charges |

---

## 8. Décisions attendues avant la Phase 2

1. **Cahier des charges** : le fournir, pour valider les écrans (§5) et le découpage des phases (§7.3).
2. **Artefacts** : demander à ta binôme les images Docker (`docker save`) ou les artefacts, ou mettre en place un remote DVC.
3. **Sécurité** : appliquer le durcissement nginx et la clé d'administration distincte du §3.3, oui ou non ? (Cela modifie
   `docker/nginx.conf.template` et `src/cerealis/api`.)
4. **Expo SDK** : 58 (recommandé) ou 57 ; Expo Go uniquement, ou development build.
5. **Emplacement** : déplacer ou cloner le dépôt hors OneDrive (par exemple `C:\dev\cerealis-ai`).
6. **Installations ou réglages à autoriser** : variables `ANDROID_HOME` et `PATH` (adb) ; éventuellement uv dans WSL ; DVC.
7. **Langue de l'interface mobile** : français partout, ou navigation en anglais comme le web.
8. **Portée** : inclure ou non les écrans Données et MLOps sur mobile ; géolocalisation ; notifications (aucun backend
   n'existe pour ces dernières).
9. **Fins de ligne** : ajouter un `.gitattributes`.

---

### Sources externes consultées (Expo)

- [Expo SDK 58 — changelog](https://expo.dev/changelog/sdk-58)
- [Expo SDK 57 — changelog](https://expo.dev/changelog/sdk-57)
- [Expo SDK 56 — changelog](https://expo.dev/changelog/sdk-56)
