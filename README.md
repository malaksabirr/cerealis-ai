# CEREALIS AI — Anticipate. Understand. Act.

Ce guide permet de relancer tout le projet à la main, sans assistant de code.

**Sommaire** : [1. Présentation](#1-présentation) · [2. Prérequis](#2-prérequis) ·
[3. Installation](#3-installation-pas-à-pas) · [4. Mobile](#4-application-mobile) ·
[5. Dépannage](#5-dépannage) · [6. Sécurité](#6-sécurité) · [7. Résultats ML](#7-résultats-ml) ·
[8. Avancement](#8-état-davancement-tests-et-travail-à-deux)

---

## 1. Présentation

**CEREALIS AI** anticipe le rendement des céréales (blé tendre, blé dur, orge) au Maroc, par unité
territoriale, à plusieurs dates de coupure de la campagne (30 novembre → 31 mai).

L'unité de prévision est l'**unité provinciale harmonisée (UPH)** : des provinces regroupées pour garder des
séries comparables dans le temps. **36 UPH ≠ 36 provinces**, et le découpage ne correspond pas au découpage
administratif actuel.

**CEREALIS Mobile** (dossier `mobile/`) est un client Expo de la même API, testé sur iPhone avec Expo Go.

```
 Sources publiques (FEWS NET, NASA POWER, geoBoundaries, FAOSTAT)
        │
        ▼
 Pipeline DVC (7 étapes)
   ingest_agricultural_data ─┐
   ingest_geo_boundaries ────┼─► build_agricultural_dataset ─► train ─► evaluate ─► monitor
   ingest_weather_data ──────┘                                   │
        │                                                        ▼
        │                                  MLflow (alias « champion », promotion, rollback)
        ▼                                                        │
 data/processed, reports/  ──────────► API FastAPI (25 routes) ◄─┘ models/serving
                                        port 8010 · clé X-API-Key obligatoire (sauf /health)
                                             ▲
                                             │  réseau interne Docker
                                   nginx (conteneur « web », port 8090)
                                   ajoute X-API-Key côté serveur
                                       ▲                  ▲
                                       │                  │
                               Web React (navigateur)   Mobile Expo (iPhone)
```

Documents détaillés : [CADRAGE.md](CADRAGE.md), [ARCHITECTURE.md](ARCHITECTURE.md),
[DATA_DICTIONARY.md](DATA_DICTIONARY.md), [MODEL_CARD.md](MODEL_CARD.md), [EXPERIMENTS.md](EXPERIMENTS.md),
[PROJECT_PLAN.md](PROJECT_PLAN.md), [cahier des charges mobile](docs/cahier-des-charges-mobile.md),
[audit mobile](docs/audit-mobile.md).

## 2. Prérequis

### Windows

| Outil | Rôle |
|---|---|
| WSL2 avec Ubuntu | le `Makefile` utilise bash et `.venv/bin` : il ne fonctionne pas dans PowerShell |
| Docker Desktop, intégration WSL activée pour Ubuntu | conteneurs `api` et `web` (Settings → Resources → WSL integration) |
| `uv` (installé **dans** Ubuntu) | environnement Python 3.12 |
| Node ≥ 20.19 **dans Ubuntu** | frontend web (`make setup`, `make test`) |
| Node sous Windows | application mobile (version utilisée : 24.11) |
| Git, `make`, `curl` | |

Attention : si Node n'est pas installé dans Ubuntu, la commande `npm` y désigne le `npm` de Windows et
`make setup` échoue sur le frontend (voir [Dépannage](#5-dépannage)).

### macOS

Docker Desktop, `uv`, Node ≥ 20.19, Git et `make` (outils en ligne de commande Xcode). Les commandes `make`
s'exécutent directement dans le terminal. Ce guide n'a pas été rejoué sur Mac pour la version mobile.

### Pourquoi ne pas travailler dans OneDrive

La synchronisation parcourt `node_modules/`, `.venv/`, les artefacts et `.git/` (des dizaines de milliers de
fichiers) : fichiers verrouillés pendant les installations, conflits ou copies en double, chemins trop longs,
accès lent depuis WSL. Cloner dans un dossier local, par exemple `C:\dev\cerealis-ai` ou `~/cerealis-ai`.

## 3. Installation pas à pas

Sous Windows, deux emplacements sont possibles :

- **dossier de travail Python** dans Ubuntu (`~/cerealis-ai`) pour le pipeline ;
- **dossier Docker** sous Windows (`C:\dev\cerealis-ai`) depuis lequel on lance `docker compose`.

Avec un seul dossier pour les deux, sauter l'étape 5.

### Étape 1 — Cloner

```bash
git clone https://github.com/malaksabirr/cerealis-ai.git
cd cerealis-ai
```

### Étape 2 — Installer

```bash
make setup      # .venv Python 3.12, dépendances, puis npm ci du frontend
```

Pour n'installer que la partie Python :

```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements/pipeline.txt
uv pip install --python .venv/bin/python -e . --no-deps
```

### Étape 3 — Créer `.env`

```bash
cp .env.example .env
python3 -c "import secrets;print(secrets.token_urlsafe(32))"   # génère une clé
```

Dans `.env` :

- `CEREALIS_API_KEY` : coller la clé générée (obligatoire pour Docker) ;
- `CEREALIS_API_PORT=8010` ;
- `CEREALIS_WEB_PORT=8090`.

`.env` est ignoré par Git. Ne jamais le committer, l'envoyer par messagerie ni le copier dans `mobile/`.

### Étape 4 — Reproduire le pipeline

```bash
make repro      # = dvc repro ; environ 10 min, FLAML inclus ; accès Internet requis la première fois
```

Produit `data/` et `models/` (absents de Git ; aucun dépôt DVC distant n'est configuré) et met à jour les
rapports de `reports/`. Ces rapports sont suivis par Git : après une exécution, `git status` les montre
modifiés.

### Étape 5 — Copier les artefacts vers le dossier Docker (si différent)

Depuis Ubuntu, à la racine du dossier de travail, après `make repro` :

```bash
DEST=/mnt/c/dev/cerealis-ai
mkdir -p "$DEST/data/processed" "$DEST/data/interim" "$DEST/models/serving" "$DEST/models/backtest" "$DEST/reports"
cp -r data/processed/.  "$DEST/data/processed/"
cp data/interim/weather_units_meta.json "$DEST/data/interim/"
cp -r models/serving/.  "$DEST/models/serving/"
cp models/backtest/role_grid.parquet models/backtest/intervals.parquet "$DEST/models/backtest/"
cp reports/*.json       "$DEST/reports/"
```

Ce sont les fichiers que le [Dockerfile](Dockerfile) copie dans l'image de l'API.

### Étape 6 — Démarrer

Dans le dossier Docker (qui doit contenir son propre `.env`) :

```bash
docker compose up -d --build
docker compose ps                                  # api doit être « healthy »
curl http://localhost:8090/api/v1/health           # "status":"ok", "model_loaded":true
```

| Service | Adresse |
|---|---|
| Web + proxy | http://localhost:8090 |
| API directe (clé requise) | http://localhost:8010 |
| MLflow (`make mlflow-ui`, hors Docker) | http://localhost:5000 |

Les ports 8010 et 8090 viennent de `CEREALIS_API_PORT` et `CEREALIS_WEB_PORT` du `.env`. Sans ces variables,
Docker Compose utilise 8000 et 8080.

Arrêt : `docker compose down`. L'image contient les modèles et les données : après un nouveau `make repro`,
une promotion ou un rollback, recopier les artefacts (étape 5) puis relancer
`docker compose up -d --build`.

Vérification complète des conteneurs : `make docker-test`.

### Sans Docker

```bash
make api      # API sur http://127.0.0.1:8000
make web      # second terminal : web sur http://localhost:5173
```

### Autres commandes

| Commande | Effet |
|---|---|
| `make status` | état DVC |
| `make train` / `make evaluate` / `make monitor` | relance une étape et ses dépendances nécessaires |
| `make registry` | état du registre MLflow |
| `make rollback` / `make promote V=<version>` | change la version portant l'alias `champion` |
| `make mlflow-ui` | interface MLflow (utiliser `.venv` activé : `source .venv/bin/activate`) |
| `make refresh-weather` | avance la date de fin météo à J-2 puis relance le pipeline |
| `make refresh-data` | réinterroge les sources |
| `make benchmark` | latences, écrit `reports/latency_benchmark.json` |

`refresh-weather`, `refresh-data`, `train`, `promote` et `rollback` changent les résultats ou le registre : à
ne pas lancer juste avant une démonstration.

## 4. Application mobile

Guide complet : [mobile/README.md](mobile/README.md). En bref, avec les conteneurs démarrés :

1. `ipconfig` → relever l'adresse IPv4 de la carte réseau du PC.
2. Créer `mobile/.env` avec une seule ligne (jamais de clé) :
   ```
   EXPO_PUBLIC_API_BASE_URL=http://IP_DU_PC:8090
   ```
3. PowerShell **administrateur**, une fois :
   ```powershell
   New-NetFirewallRule -DisplayName "CEREALIS Mobile - proxy 8090" -Direction Inbound -Protocol TCP -LocalPort 8090 -Action Allow -Profile Private
   ```
4. Dans PowerShell : `cd mobile`, `npm install`, `npx expo start -c`.
5. Scanner le QR code avec l'iPhone (Expo Go installé, **même réseau** que le PC).

## 5. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Connexion refusée sur 8090 ou 8010 | conteneurs arrêtés | lancer Docker Desktop, `docker compose ps`, `docker compose up -d`, `docker compose logs api` |
| Mauvais port (rien sur 8090, service sur 8080/8000) | `.env` sans `CEREALIS_API_PORT` / `CEREALIS_WEB_PORT` | mettre 8010 et 8090 puis `docker compose up -d` |
| 503 « Service non prêt » | données ou modèle absents de l'image | lire `errors` dans `/api/v1/health` ; `make repro`, étape 5, `docker compose up -d --build` |
| 503 « Clé API non configurée côté serveur » | l'API tourne sans clé | renseigner `CEREALIS_API_KEY` dans `.env`, redémarrer |
| Compose : « définir CEREALIS_API_KEY dans .env » | variable ou fichier `.env` manquant dans le dossier Docker | refaire l'étape 3 dans ce dossier |
| Build Docker : `COPY data/processed` introuvable | pipeline pas exécuté, ou artefacts non copiés | `make repro` puis étape 5 |
| 401 ou 403 sur le port 8010 | normal sans clé ou avec une mauvaise clé | passer par le proxy 8090, ou envoyer l'en-tête `X-API-Key` |
| Échec d'installation de `uvloop` sous Windows | `requirements/api.txt` est compilé pour Linux ; `uvloop` n'existe pas sous Windows | installer et lancer dans WSL ou via Docker |
| Scripts : `bash\r: No such file` ou `set: pipefail: invalid option` | fins de ligne CRLF | `git config core.autocrlf false`, puis reconvertir le fichier : `sed -i 's/\r$//' chemin/du/fichier` ; `.gitattributes` impose LF aux nouvelles copies |
| `npm ci` échoue depuis WSL (chemins `\\wsl.localhost`, UNC) | `npm` de Windows utilisé faute de Node dans Ubuntu | vérifier `which npm` (ne doit pas commencer par `/mnt/c`) et installer Node dans Ubuntu |
| Application : « Serveur injoignable » | mauvaise IP, pare-feu, réseaux différents, conteneur arrêté | ouvrir `http://IP_DU_PC:8090/api/v1/health` dans Safari sur l'iPhone ; voir [mobile/README.md](mobile/README.md) |
| Expo Go : « délai dépassé » au chargement | l'iPhone ne joint pas Metro (port 8081) | même réseau, règle pare-feu 8081, ou `npx expo start --tunnel` |
| Carte web vide | contours ou valeurs non chargés | outils du navigateur (F12 → Réseau) : `/api/v1/geo/units` et `/api/v1/overview` doivent répondre 200 ; vérifier `data/processed/geo/` puis reconstruire l'image |

## 6. Sécurité

- **Aucune clé dans l'application mobile ni dans le web** : tout ce qui est livré à un téléphone ou à un
  navigateur peut être extrait. Les variables `EXPO_PUBLIC_*` sont incluses en clair dans le bundle.
- **Proxy nginx** ([docker/nginx.conf.template](docker/nginx.conf.template)) : il détient la clé et
  l'ajoute aux requêtes ; seules les routes listées sont relayées (GET et POST), avec limite de débit
  (10 requêtes/s, rafale 40) et corps limité à 16 ko.
- **`/api/v1/admin/*` bloqué** par le proxy (403) ; toute autre route `/api/` non listée répond 404.
- **Limite importante** : le proxy n'authentifie pas les utilisateurs. Toute machine qui joint le port 8090
  utilise l'API. Réseau privé uniquement ; pas d'exposition sur Internet en l'état.
- **Journaux** : les adresses IP sont des données personnelles (loi 09-08, voir [MODEL_CARD.md](MODEL_CARD.md)).
- **Dérive des données ≠ dégradation du modèle.** Le suivi PSI compare la distribution des variables
  d'entrée (seuil d'alerte 0,2, vigilance 0,1) : une alerte signale des conditions inhabituelles, pas une
  perte de précision. La précision ne se mesure qu'avec les rendements publiés, disponibles jusqu'à 2022-23.

## 7. Résultats ML

Test sur 5 campagnes (2018-19 → 2022-23), 162 couples UPH × campagne, MAE en quintaux par hectare.
Source : [EXPERIMENTS.md](EXPERIMENTS.md) et `reports/metrics.json`.

| Modèle | Rôle | MAE test | RMSE | R² |
|---|---|---|---|---|
| Moyenne historique provinciale | **champion (servi)** | **6,07** | 7,68 | 0,39 |
| Forêt aléatoire contrainte (anomalie) | challenger, non déployé | 5,68 | 6,94 | 0,50 |
| ElasticNet (anomalie) | comparaison | 5,86 | 7,31 | 0,44 |
| FLAML AutoML (ratio) | comparaison | 5,87 | 7,10 | 0,48 |
| Baseline moyenne 3 campagnes | référence | 6,47 | 8,24 | 0,30 |
| Baseline dernière valeur | référence | 9,73 | 12,32 | −0,58 |

**Pourquoi la forêt n'est pas déployée.** La règle fixée à l'avance demandait une MAE ≤ 0,9 × la meilleure
baseline (≤ 5,47) et au moins 3 campagnes gagnées sur 5. La forêt obtient 5,68 (−6,5 %) : critère non
atteint. L'écart n'est pas statistiquement établi et dépend fortement de la campagne 2020-21. Le champion
n'utilise pas la météo : la date de coupure ne change pas sa prévision.

**Limites scientifiques** (détail : [EXPERIMENTS.md §6](EXPERIMENTS.md)) :

- 5 campagnes de test seulement : résultats descriptifs ;
- rendements publiés jusqu'à 2022-23 ; le backtest suppose une information plus récente que celle réellement
  disponible au moment de prévoir ;
- poids météo calculés avec les superficies 2016-2018 ;
- calibration des intervalles et choix du challenger faits en lien avec ce même test ;
- la source ne publie qu'une superficie (pas de superficie récoltée) : rendement = production / superficie ;
- aucune donnée inventée : les valeurs rejetées par le contrôle qualité deviennent manquantes ;
- pas de prévision météo.

### Sources et licences des données

| Source | Usage | Licence / mention |
|---|---|---|
| HCP via FEWS NET Data Warehouse (fdw.fews.net) | production et superficie par province | données publiques, citation |
| NASA POWER | météo quotidienne depuis 1981 | accès ouvert |
| geoBoundaries | limites administratives | ODbL 1.0 |
| FAOSTAT | totaux nationaux de contrôle | CC BY 4.0 |

Photo de couverture du web : « Tchamp frumint Mdacra », Lucyin, CC BY-SA 4.0.

## 8. État d'avancement, tests et travail à deux

### Fait

- Pipeline DVC, suivi MLflow, API, web React, images Docker.
- Proxy nginx durci (liste blanche, `/admin` bloqué).
- Mobile lot 1 : socle, navigation, connexion à l'API via le proxy (vérifié sur iPhone).
- Mobile lot 2 : tableau de bord et alertes, carte et liste, détail d'unité (observé et prévu), prévision
  (codés et vérifiés contre l'API ; validation sur iPhone à faire).

### Reste à faire

- Mobile lot 3 : météo et explicabilité, monitoring PSI, méthodologie, hors ligne.
- Mobile lot 4 : tests, vérification finale sur iPhone, bilan.
- Pas de déploiement en ligne ni d'authentification des utilisateurs.

### Tests

```bash
make lint          # ruff check src tests scripts
make test-py       # pytest (artefacts de make repro nécessaires)
make test-web      # tests du frontend
make typecheck     # TypeScript du frontend
make e2e           # tests Playwright
```

Mobile (PowerShell) : `cd mobile` puis `npm run typecheck`. Pas encore de tests automatisés mobiles.

### Organisation du dépôt

| Chemin | Contenu |
|---|---|
| `src/cerealis/` | pipeline, modèles, MLOps, API |
| `frontend/` | web React |
| `mobile/` | application Expo |
| `config/`, `params.yaml`, `dvc.yaml`, `dvc.lock` | paramètres et pipeline |
| `requirements/` | dépendances verrouillées |
| `docker/`, `Dockerfile`, `docker-compose.yml` | images et proxy |
| `tests/`, `scripts/` | tests Python, benchmark, test Docker |
| `reports/` | rapports JSON suivis par Git |
| `data/`, `models/`, `mlflow.db` | générés, hors Git |
| `docs/` | cahier des charges et audit mobile |

### Git à deux

Une branche par personne et par tâche ; ne pas travailler à deux sur `main`.

```bash
git switch main
git pull                          # toujours avant de commencer
git switch -c mobile/ma-tache
# … travail, tests …
git status                        # vérifier qu'aucun .env ni artefact n'apparaît
git add <fichiers>
git commit -m "message clair"
git push -u origin mobile/ma-tache
```

Puis ouvrir une pull request. Pour reprendre `main` dans sa branche : `git pull origin main`. Convenir à
l'avance de qui relance le pipeline : `dvc.lock` et `reports/` produisent facilement des conflits.
#   c e r e a l i s - a i  
 