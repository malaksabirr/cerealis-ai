# CEREALIS AI — commandes usuelles (macOS/Linux). Variables d'environnement : .env
SHELL := /bin/bash
PY := .venv/bin/python
VENV_BIN := $(CURDIR)/.venv/bin
export PATH := $(VENV_BIN):$(PATH)
export MLFLOW_DISABLE_AGENT_HINT := 1
ENV := set -a; [ -f .env ] && . ./.env; set +a;

.PHONY: help setup repro status dvc-cache-demo train evaluate monitor test test-py test-web lint typecheck \
        api web build-web e2e benchmark rollback promote registry mlflow-ui refresh-weather refresh-data \
        docker-build docker-up docker-down docker-test clean-web

help: ## Liste des commandes
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[32m%-16s\033[0m %s\n", $$1, $$2}'

setup: ## Environnement Python 3.12 (uv) + dépendances verrouillées + frontend
	uv venv --python 3.12 .venv
	uv pip install --python $(PY) -r requirements/pipeline.txt
	uv pip install --python $(PY) -e . --no-deps
	cd frontend && npm ci

repro: ## Exécute le pipeline DVC complet (ingestion → features → train → evaluate → monitor)
	dvc repro

status: ## État du pipeline DVC et métriques
	dvc status && dvc metrics show

dvc-cache-demo: ## Démontre le cache : 2e exécution sans recalcul (reports/pipeline_status.json)
	$(PY) scripts/dvc_cache_demo.py

train evaluate monitor: ## Étapes individuelles
	dvc repro $@

test: test-py test-web ## Tous les tests

test-py: ## Tests Python (données, ML, API)
	$(ENV) $(PY) -m pytest -q

test-web: ## Tests frontend (Vitest)
	cd frontend && npm test

lint: ## Ruff
	$(PY) -m ruff check src tests scripts

typecheck: ## TypeScript strict
	cd frontend && npx tsc -b --noEmit

api: ## API FastAPI sur :8000 (clé : CEREALIS_API_KEY)
	$(ENV) $(VENV_BIN)/uvicorn cerealis.api.main:app --host 127.0.0.1 --port 8000

web: ## Frontend Vite sur :5173 (proxy /api → API, clé injectée côté serveur)
	cd frontend && npm run dev

build-web: ## Build de production du frontend (PWA)
	cd frontend && npm run build

e2e: ## Tests end-to-end Playwright (API + frontend démarrés)
	cd frontend && npm run e2e

benchmark: ## Latence p50/p95 sur l'API en cours d'exécution → reports/latency_benchmark.json
	$(ENV) $(PY) scripts/benchmark_latency.py

rollback: ## Remet l'alias MLflow « champion » sur la version précédente et recharge l'API
	$(ENV) $(PY) -m cerealis.mlops.cli rollback

promote: ## Promeut une version : make promote V=3
	$(ENV) $(PY) -m cerealis.mlops.cli promote $(V)

registry: ## État du registre MLflow
	$(PY) -m cerealis.mlops.cli status

mlflow-ui: ## Interface MLflow sur :5000
	mlflow ui --backend-store-uri sqlite:///mlflow.db --port 5000

refresh-weather: ## Avance la date de fin NASA POWER à J-2 puis relance le pipeline
	$(PY) -c "import datetime,re,pathlib;p=pathlib.Path('params.yaml');d=(datetime.date.today()-datetime.timedelta(days=2)).isoformat();p.write_text(re.sub(r'end_date: \"[0-9-]+\"',f'end_date: \"{d}\"',p.read_text()));print('end_date',d)"
	dvc repro

refresh-data: ## Retélécharge les statistiques agricoles (nouvelle campagne publiée ?) puis relance
	$(PY) -m cerealis.pipeline.ingest_agricultural_data --force
	dvc commit -f ingest_agricultural_data && dvc repro

docker-build: ## Construit les images (api + web)
	docker compose build

docker-up: ## Démarre api (:8000) + web (:8080)
	docker compose up -d && docker compose ps

docker-down: ## Arrête les conteneurs
	docker compose down

docker-test: ## Vérifie les conteneurs démarrés (health, auth, overview via nginx)
	bash scripts/docker_smoke_test.sh

clean-web: ## Supprime le build frontend
	rm -rf frontend/dist frontend/dev-dist
