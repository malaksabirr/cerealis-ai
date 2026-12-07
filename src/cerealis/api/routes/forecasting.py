"""Routes de prévision : overview, prévision UPH, progressive, jumelles, scénarios, climat."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from cerealis.api.schemas import Crop, Cutoff, ForecastRequest, ForecastResponse, Role, ScenarioRequest
from cerealis.api.security import require_api_key
from cerealis.api.services import climate as climate_svc
from cerealis.api.services import overview as overview_svc
from cerealis.api.services import scenarios as scenario_svc
from cerealis.api.services import twins as twins_svc
from cerealis.api.services.forecast import ForecastError, explain, predict_units, role_info
from cerealis.api.store import get_store, nan_to_none
from cerealis.config import T_HA_TO_QX_HA, campaign_label

router = APIRouter(prefix="/api/v1", dependencies=[Depends(require_api_key)], tags=["prévision"])
QX = T_HA_TO_QX_HA


@router.get("/overview", summary="Données de l'écran Overview (KPI, carte, tendance, Top 5, météo, faits)")
def overview(campaign: int | None = Query(None, ge=1997, le=2100), role: Role = "champion",
             cutoff: Cutoff | None = None) -> dict:
    return overview_svc.build(get_store(), campaign, role, cutoff)


@router.get("/forecast/map", summary="Prévisions de toutes les UPH pour une campagne")
def forecast_map(campaign: int | None = Query(None, ge=1997, le=2100), crop: Crop = "cereals", role: Role = "champion",
                 cutoff: Cutoff | None = None) -> dict:
    s = get_store()
    df, r = predict_units(s, role, crop, campaign, cutoff)
    rows = [{"unit_id": x.unit_id, "name": x.name, "region": x.region,
             "prediction_qx_ha": nan_to_none(x.pred_t_ha * QX), "lower_qx_ha": nan_to_none(x.lower_t_ha * QX),
             "upper_qx_ha": nan_to_none(x.upper_t_ha * QX), "observed_qx_ha": nan_to_none(x.observed_t_ha * QX),
             "hist_mean_qx_ha": nan_to_none(x.yield_hist_mean * QX), "kind": x.kind} for x in df.itertuples()]
    return {"campaign": r.campaign, "label": campaign_label(r.campaign), "cutoff": r.cutoff, "crop": crop,
            "role": role, "model": role_info(s, role, crop, r.cutoff), "rows": rows}


@router.post("/forecast", response_model=ForecastResponse, summary="Prévision pour une UPH")
def forecast(req: ForecastRequest) -> ForecastResponse:
    s = get_store()
    if not s.unit_exists(req.unit_id):
        raise ForecastError(f"UPH {req.unit_id!r} inconnue", 404)
    if req.unit_id not in s.modeled_units():
        raise ForecastError(f"UPH {req.unit_id!r} non modélisée (superficie céréalière insuffisante)", 422)
    df, r = predict_units(s, req.role, req.crop, req.campaign, req.cutoff, [req.unit_id])
    x = df.iloc[0]
    info = role_info(s, req.role, req.crop, r.cutoff)
    interval, note = None, ""
    if x["lower_t_ha"] == x["lower_t_ha"] and x["upper_t_ha"] == x["upper_t_ha"]:
        interval = {"lower_qx_ha": x["lower_t_ha"] * QX, "upper_qx_ha": x["upper_t_ha"] * QX,
                    "level": info["interval"]["level"], "empirical_coverage": info["interval"]["empirical_coverage"]}
        note = (f"Intervalle conforme {info['interval']['level']:.0%} calibré sur les 5 campagnes test "
                f"(couverture observée {info['interval']['empirical_coverage']:.0%}).")
    else:
        note = ("Intervalle non affiché : calibration non validée ou prédiction indisponible pour cette "
                "combinaison culture/coupure.")
    expl = None
    if req.explain and x["kind"] == "forecast":
        row = s.rows(req.crop, r.cutoff, r.campaign, [req.unit_id]).assign(cutoff=r.cutoff)
        expl = explain(s, req.role, req.crop, row)
    return ForecastResponse(
        unit_id=req.unit_id, unit_name=x["name"], campaign=r.campaign, campaign_label=campaign_label(r.campaign),
        campaign_status=r.status, crop=req.crop, cutoff=r.cutoff, cutoff_date=r.cutoff_date, kind=x["kind"],
        prediction_qx_ha=nan_to_none(x["pred_t_ha"] * QX), interval=interval, interval_note=note,
        observed_qx_ha=nan_to_none(x["observed_t_ha"] * QX), hist_mean_qx_ha=nan_to_none(x["yield_hist_mean"] * QX),
        last_value_qx_ha=nan_to_none(x["yield_lag1"] * QX), history_n=int(x["yield_hist_n"] or 0), model=info,
        explanation=expl, weather_used_through=r.cutoff_date)


@router.get("/forecast/progressive", summary="Prévision progressive : une prévision par date de coupure")
def progressive(unit_id: str = Query(..., pattern=r"^[a-z0-9_]+$"), campaign: int | None = Query(None, ge=1997, le=2100),
                crop: Crop = "cereals", role: Role = "challenger") -> dict:
    s = get_store()
    if not s.unit_exists(unit_id) or unit_id not in s.modeled_units():
        raise ForecastError(f"UPH {unit_id!r} inconnue ou non modélisée", 404)
    campaign = campaign or s.current_campaign
    points = []
    for cut in s.params["calendar"]["cutoffs"]:
        bt = s.bundle.role(role).backtest.get(f"{crop}|{cut}", {})
        base = {"cutoff": cut, "backtest_mae_qx_ha": nan_to_none(bt.get("test", {}).get("mae_qx_ha")),
                "baseline_mae_qx_ha": nan_to_none(bt.get("baseline_hist_mean_test", {}).get("mae_qx_ha"))}
        if cut not in s.available_cutoffs(campaign):
            points.append({**base, "available": False, "prediction_qx_ha": None})
            continue
        df, r = predict_units(s, role, crop, campaign, cut, [unit_id])
        x = df.iloc[0]
        points.append({**base, "available": True, "cutoff_date": r.cutoff_date, "kind": x["kind"],
                       "prediction_qx_ha": nan_to_none(x["pred_t_ha"] * QX),
                       "lower_qx_ha": nan_to_none(x["lower_t_ha"] * QX), "upper_qx_ha": nan_to_none(x["upper_t_ha"] * QX),
                       "observed_qx_ha": nan_to_none(x["observed_t_ha"] * QX)})
    obs = campaign <= s.last_observed
    return {"unit_id": unit_id, "unit_name": s.unit_names()[unit_id], "campaign": campaign,
            "label": campaign_label(campaign), "crop": crop, "role": role, "model": s.bundle.role(role).name,
            "points": points,
            "note": ("Campagne publiée : prédictions hors échantillon du backtest (simulation historique, chaque "
                     "coupure n'utilisant que la météo disponible à cette date)." if obs else
                     "Chaque prévision n'utilise que la météo réellement disponible à la date de coupure.")}


@router.get("/twins", summary="Campagnes jumelles (similarité climatique)")
def twins(unit_id: str | None = Query(None, pattern=r"^[a-z0-9_]+$"), campaign: int | None = Query(None, ge=1997, le=2100),
          cutoff: Cutoff | None = None, k: int = Query(5, ge=1, le=10)) -> dict:
    s = get_store()
    s.require()
    campaign = campaign or s.current_campaign
    cuts = s.available_cutoffs(campaign)
    if not cuts:
        raise ForecastError("aucune météo disponible pour cette campagne", 409)
    cutoff = cutoff or cuts[-1]
    if cutoff not in cuts:
        raise ForecastError(f"météo non disponible au {cutoff}", 409)
    if unit_id is None:
        return twins_svc.national_twins(s, campaign, cutoff, k)
    if not s.unit_exists(unit_id):
        raise ForecastError(f"UPH {unit_id!r} inconnue", 404)
    return twins_svc.unit_twins(s, unit_id, campaign, cutoff, k)


@router.post("/scenarios", summary="What-if climat (analyse de sensibilité)")
def scenarios(req: ScenarioRequest) -> dict:
    return scenario_svc.run(get_store(), req.unit_id, req.campaign, req.crop, req.cutoff, req.role, req.rain_pct,
                            req.temp_c, req.preset)


@router.get("/scenarios/presets", summary="Préréglages de scénarios")
def scenario_presets() -> dict:
    return {"presets": scenario_svc.PRESETS, "disclaimer": scenario_svc.DISCLAIMER}


@router.get("/climate", summary="Séries climatiques de campagne vs normale")
def climate(unit_id: str | None = Query(None, pattern=r"^[a-z0-9_]+$"),
            campaign: int | None = Query(None, ge=1997, le=2100)) -> dict:
    s = get_store()
    return climate_svc.series(s, unit_id, campaign or s.current_campaign)
