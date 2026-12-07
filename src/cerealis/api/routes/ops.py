"""Routes performance modèle, qualité des données, explorateur, MLOps."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse

from cerealis.api.schemas import Crop
from cerealis.api.security import require_api_key
from cerealis.api.services import explorer as explorer_svc
from cerealis.api.services import mlops as mlops_svc
from cerealis.api.store import get_store

router = APIRouter(prefix="/api/v1", dependencies=[Depends(require_api_key)])


@router.get("/metrics/backtest", tags=["modèle"], summary="Backtesting : comparaison, folds, erreurs, équité")
def backtest() -> dict:
    s = get_store()
    s.require()
    return s.evaluation


@router.get("/model", tags=["modèle"], summary="Modèle servi : rôles, spécifications, calibration, décision")
def model_info() -> dict:
    s = get_store()
    s.require()
    b = s.bundle
    roles = {}
    for r, v in b.roles.items():
        roles[r] = {"model": v.name, "spec": {k: x for k, x in v.spec.items() if k != "estimator_params"},
                    "keys": sorted(v.models), "weather_features": v.weather_features,
                    "conformal": v.conformal, "backtest": v.backtest}
    return {"roles": roles, "decision": b.decision, "trained_through": b.trained_through,
            "created_at": b.created_at, "data_fingerprint": b.data_fingerprint, "registry": s.registry,
            "importance": s.evaluation.get("importance", [])}


@router.get("/data-quality", tags=["données"], summary="Rapport qualité des données")
def data_quality() -> dict:
    s = get_store()
    s.require()
    return s.quality


@router.get("/data/explorer", tags=["données"], summary="Rendements harmonisés filtrables (paginés)")
def data_explorer(unit_id: str | None = Query(None, pattern=r"^[a-z0-9_]+$"), crop: Crop | None = None,
                  campaign_from: int | None = Query(None, ge=1997, le=2100),
                  campaign_to: int | None = Query(None, ge=1997, le=2100), only_valid: bool = False,
                  flag: str | None = Query(None, max_length=40), offset: int = Query(0, ge=0),
                  limit: int = Query(50, ge=1, le=500)) -> dict:
    df = explorer_svc.query(get_store(), unit_id, crop, campaign_from, campaign_to, only_valid, flag)
    return explorer_svc.page(df, offset, limit)


@router.get("/data/export.csv", tags=["données"], response_class=PlainTextResponse,
            summary="Export CSV des rendements filtrés")
def data_export(unit_id: str | None = Query(None, pattern=r"^[a-z0-9_]+$"), crop: Crop | None = None,
                campaign_from: int | None = Query(None, ge=1997, le=2100),
                campaign_to: int | None = Query(None, ge=1997, le=2100), only_valid: bool = False) -> PlainTextResponse:
    df = explorer_svc.query(get_store(), unit_id, crop, campaign_from, campaign_to, only_valid, None)
    return PlainTextResponse(explorer_svc.to_csv(df), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=cerealis_rendements.csv"})


@router.get("/pipeline", tags=["mlops"], summary="Pipeline DVC : étapes, verrous, cache, jeu de données")
def pipeline() -> dict:
    s = get_store()
    s.require()
    return mlops_svc.pipeline(s)


@router.get("/registry", tags=["mlops"], summary="Registre MLflow : versions, alias champion, exécutions")
def registry() -> dict:
    s = get_store()
    s.require()
    return mlops_svc.registry(s)


@router.get("/drift", tags=["mlops"], summary="Dérive des entrées (PSI) et procédure")
def drift() -> dict:
    s = get_store()
    s.require()
    return s.drift


@router.get("/latency", tags=["mlops"], summary="Latence p50/p95 (en direct + benchmark)")
def latency() -> dict:
    return mlops_svc.latency(get_store())
