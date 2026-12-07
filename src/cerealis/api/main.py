"""Application FastAPI CEREALIS AI.

Lancer : `uvicorn cerealis.api.main:app --port 8000` (clé : CEREALIS_API_KEY).
Documentation interactive : /docs (OpenAPI).
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from cerealis import __version__
from cerealis.api.latency import LatencyMiddleware
from cerealis.api.routes import core, forecasting, ops
from cerealis.api.services.forecast import ForecastError
from cerealis.api.settings import get_settings
from cerealis.api.store import NotReadyError, get_store

log = logging.getLogger("cerealis.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_store()  # chargement des artefacts au démarrage
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="CEREALIS AI API", version=__version__, lifespan=lifespan,
        description="Prévision du rendement céréalier par province au Maroc — Anticipate. Understand. Act.\n\n"
                    "Authentification : en-tête `X-API-Key` (sauf /api/v1/health). Toutes les valeurs proviennent "
                    "du pipeline DVC (sources HCP/FEWS NET, FAOSTAT, NASA POWER, geoBoundaries).",
    )
    app.add_middleware(LatencyMiddleware)
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_methods=["GET", "POST"],
                       allow_headers=["X-API-Key", "Content-Type"], max_age=600)

    @app.exception_handler(ForecastError)
    async def _forecast_error(_: Request, exc: ForecastError):
        return JSONResponse(status_code=exc.status, content={"detail": str(exc), "code": "forecast_error"})

    @app.exception_handler(NotReadyError)
    async def _not_ready(_: Request, exc: NotReadyError):
        return JSONResponse(status_code=503, content={"detail": f"Service non prêt : {exc}", "code": "not_ready"})

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        errs = [{"loc": list(e.get("loc", [])), "msg": e.get("msg")} for e in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": "Requête invalide", "code": "validation_error",
                                                      "errors": errs})

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception):
        log.exception("unhandled error: %s", exc)
        return JSONResponse(status_code=500, content={"detail": "Erreur interne", "code": "internal_error"})

    app.include_router(core.public)
    app.include_router(core.router)
    app.include_router(forecasting.router)
    app.include_router(ops.router)
    return app


app = create_app()
