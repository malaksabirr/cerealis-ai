# syntax=docker/dockerfile:1
# Image de l'API CEREALIS AI (inférence) — optimisée pour le cache :
# 1) dépendances verrouillées, 2) code, 3) artefacts produits par `dvc repro`.
FROM python:3.12-slim AS api
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    CEREALIS_ROOT=/app
WORKDIR /app
RUN useradd --create-home --uid 10001 cerealis

# (1) dépendances : couche réutilisée tant que requirements/api.txt ne change pas
COPY requirements/api.txt requirements/api.txt
RUN pip install -r requirements/api.txt

# (2) code applicatif
COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-deps . && rm -rf build

# (3) configuration et artefacts versionnés par DVC (données traitées, modèle servi, rapports)
COPY params.yaml dvc.yaml dvc.lock ./
COPY config ./config
COPY data/processed ./data/processed
COPY data/interim/weather_units_meta.json ./data/interim/weather_units_meta.json
COPY models/serving ./models/serving
COPY models/backtest/role_grid.parquet models/backtest/intervals.parquet ./models/backtest/
COPY reports/*.json ./reports/

USER cerealis
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health').status==200 else 1)"
CMD ["uvicorn", "cerealis.api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
