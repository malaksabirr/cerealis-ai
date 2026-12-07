"""Routes système, métadonnées, géographie, provinces, campagnes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from cerealis import __version__
from cerealis.api.schemas import Campaign, Health, Metadata, Province
from cerealis.api.security import require_api_key
from cerealis.api.store import get_store, nan_to_none, reload_store
from cerealis.config import T_HA_TO_QX_HA, campaign_label, load_params

public = APIRouter(prefix="/api/v1", tags=["système"])
router = APIRouter(prefix="/api/v1", dependencies=[Depends(require_api_key)])

HERO = {
    "title": "Champ de blé à Mdakra (province de Berrechid, Chaouïa)",
    "author": "Lucyin",
    "licence": "CC BY-SA 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Tchamp_frumint_Mdacra.jpg",
    "date": "2018-04-22",
}


@public.get("/health", response_model=Health, summary="État du service (sans authentification)")
def health() -> Health:
    s = get_store()
    b = s.bundle
    return Health(
        status="ok" if s.ready() else "degraded", model_loaded=b is not None,
        champion_model=b.champion.name if b else None,
        challenger_model=b.roles["challenger"].name if b and "challenger" in b.roles else None,
        registry_version=s.registry.get("champion_version"), data_fingerprint=b.data_fingerprint if b else None,
        stats_through=campaign_label(s.last_observed) if s.meta else None,
        weather_through=str(s.weather_through) if s.meta else None, loaded_at=s.loaded_at, errors=s.errors,
    )


@router.post("/admin/reload", tags=["système"], summary="Recharger données et modèle servi (après rollback)")
def reload() -> dict:
    s = reload_store()
    return {"reloaded": True, "model_source": s.model_source, "registry_version": s.registry.get("champion_version")}


@router.get("/metadata", response_model=Metadata, tags=["système"], summary="Métadonnées, sources et unités")
def metadata() -> Metadata:
    s = get_store()
    s.require()
    p = load_params()
    q = s.quality.get("sources", {})
    return Metadata(
        app="CEREALIS AI", version=__version__, tagline="Anticipate. Understand. Act.",
        crops={k: v["label"] for k, v in p["data"]["crops"].items()} | {"cereals": "Céréales (blé tendre + blé dur + orge)"},
        cutoffs=p["calendar"]["cutoffs"], first_campaign=campaign_label(int(s.meta["first_campaign"])),
        last_observed_campaign=campaign_label(s.last_observed), current_campaign=campaign_label(s.current_campaign),
        weather_through=str(s.weather_through), n_units=len(s.units), n_modeled_units=len(s.modeled_units()),
        sources=[
            {"name": "HCP — Official agricultural statistics, Morocco (via FEWS NET Data Warehouse)",
             "role": "Production (t) et superficie (ha) par province, blé tendre/blé dur/orge",
             "url": "https://fdw.fews.net/api/cropproductionfacts/?country=MA", "licence": "Public (FEWS NET, attribution)",
             "period": f"{campaign_label(int(s.meta['first_campaign']))} → {campaign_label(s.last_observed)}",
             "unit": "t, ha → t/ha (affichage qx/ha)"},
            {"name": "FAOSTAT QCL (bulk Afrique)", "role": "Validation nationale uniquement",
             "url": "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_Africa.zip",
             "licence": "CC BY 4.0", "period": "1961 → 2024", "unit": "t, ha, kg/ha"},
            {"name": "NASA POWER Daily (communauté AG)", "role": "Météo quotidienne par point représentatif",
             "url": "https://power.larc.nasa.gov/", "licence": "Données NASA ouvertes",
             "period": f"1981-01-01 → {s.weather_through}", "unit": "mm/j, °C, MJ/m²/j, %, fraction"},
            {"name": "geoBoundaries gbOpen MAR ADM2", "role": "Limites provinciales (découpage 2015)",
             "url": "https://www.geoboundaries.org/", "licence": "ODbL 1.0 (OSM/Wambacher)", "period": "2017",
             "unit": "WGS84"},
        ],
        data_status="real",
        target_definition=(q and s.quality.get("target_definition", {}).get("conclusion")) or "",
        hero_photo=HERO,
    )


@router.get("/geo/units", tags=["géographie"], summary="GeoJSON des UPH (union des ADM2 geoBoundaries)")
def geo_units() -> dict:
    s = get_store()
    s.require()
    return s.geo_units


@router.get("/geo/adm2", tags=["géographie"], summary="GeoJSON des 75 provinces/préfectures (geoBoundaries)")
def geo_adm2() -> dict:
    s = get_store()
    s.require()
    return s.geo_adm2


@router.get("/provinces", response_model=list[Province], tags=["provinces"], summary="UPH et statistiques clés")
def provinces(q: str | None = Query(None, max_length=60, description="Filtre texte (autocomplete)")) -> list[Province]:
    s = get_store()
    s.require()
    y = s.yields[(s.yields["crop"] == "cereals") & s.yields["is_valid"]]
    last = y.sort_values("campaign").groupby("unit_id").tail(1).set_index("unit_id")
    hist = y.groupby("unit_id")["yield_t_ha"].mean()
    out = []
    for _, u in s.units.iterrows():
        text = f"{u['name']} {' '.join(u['members'])} {u['region']}".lower()
        if q and q.lower() not in text:
            continue
        lv = last["yield_t_ha"].get(u["unit_id"])
        out.append(Province(
            unit_id=u["unit_id"], name=u["name"], region=u["region"], members=list(u["members"]),
            modeled=bool(u["modeled"]), exclusion_reason=nan_to_none(u["exclusion_reason"]),
            median_area_ha=float(u["median_area_ha"]),
            n_valid_campaigns=int(u["n_valid_campaigns"]),
            last_observed_qx_ha=nan_to_none(lv * T_HA_TO_QX_HA if lv is not None else None),
            last_observed_campaign=campaign_label(int(last["campaign"][u["unit_id"]])) if u["unit_id"] in last.index else None,
            hist_mean_qx_ha=nan_to_none(hist.get(u["unit_id"], float("nan")) * T_HA_TO_QX_HA)))
    return out


@router.get("/provinces/{unit_id}", tags=["provinces"], summary="Détail d'une UPH : historique, membres, qualité")
def province_detail(unit_id: str) -> dict:
    s = get_store()
    s.require()
    if not s.unit_exists(unit_id):
        raise HTTPException(404, detail=f"UPH {unit_id!r} inconnue")
    u = s.units.set_index("unit_id").loc[unit_id]
    y = s.yields[s.yields["unit_id"] == unit_id].sort_values("campaign")
    hist = {}
    for crop, g in y.groupby("crop"):
        hist[crop] = [{"campaign": int(r.campaign), "label": r.campaign_label,
                       "yield_qx_ha": nan_to_none(r.yield_t_ha * T_HA_TO_QX_HA if r.yield_t_ha == r.yield_t_ha else None),
                       "area_ha": nan_to_none(r.area_ha), "production_t": nan_to_none(r.production_t),
                       "is_valid": bool(r.is_valid), "qc_flags": r.qc_flags} for r in g.itertuples()]
    cfg = s.config_units()[unit_id]
    return {"unit_id": unit_id, "name": u["name"], "region": u["region"], "members": list(u["members"]),
            "fews_names": list(cfg["fews_admin2"]), "evidence": cfg["evidence"],
            "series_breaks": cfg.get("series_breaks", []), "modeled": bool(u["modeled"]),
            "exclusion_reason": nan_to_none(u["exclusion_reason"]), "median_area_ha": float(u["median_area_ha"]),
            "history": hist, "data_status": "real"}


@router.get("/campaigns", response_model=list[Campaign], tags=["campagnes"], summary="Campagnes et statut")
def campaigns() -> list[Campaign]:
    s = get_store()
    s.require()
    return [Campaign(**c) for c in s.campaigns()]
