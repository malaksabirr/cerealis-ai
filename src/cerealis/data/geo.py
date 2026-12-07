"""Limites administratives (geoBoundaries gbOpen MAR ADM2) et points météo.

Source : geoBoundaries (William & Mary geoLab), gbOpen MAR ADM2, découpage 2015
(75 provinces/préfectures), source amont OpenStreetMap/Wambacher, licence ODbL 1.0.
La géométrie simplifiée officielle de geoBoundaries est utilisée (affichage web et
points représentatifs) ; elle n'est pas une limite cadastrale opposable.

Sorties :
- data/processed/geo/adm2.geojson  : 75 unités ADM2 avec rattachement à une UPH ;
- data/processed/geo/units.geojson : UPH = union (dissolve) de leurs ADM2 ;
- data/interim/geo/points.parquet  : un point par ADM2 rattaché, centroïde calculé
  en projection équivalente (LAEA) ou, s'il tombe hors du polygone, point
  représentatif intérieur (méthode signalée).
"""

from __future__ import annotations

import json
import re
import unicodedata

import pandas as pd
import shapely
from pyproj import Transformer
from shapely.geometry import mapping, shape
from shapely.ops import transform, unary_union

from cerealis.config import PATHS, load_params, load_units_config
from cerealis.data.http import fetch_to_file, read_bytes
from cerealis.logging_utils import get_logger

log = get_logger("geo")

RAW_META = PATHS.raw / "geo" / "geoboundaries_mar_adm2_meta.json"
RAW_GEOJSON = PATHS.raw / "geo" / "geoboundaries_mar_adm2_simplified.geojson.gz"
OUT_DIR = PATHS.processed / "geo"
POINTS_FILE = PATHS.interim / "geo" / "points.parquet"

_LAEA = "+proj=laea +lat_0=30 +lon_0=-7 +datum=WGS84 +units=m"
_to_laea = Transformer.from_crs("EPSG:4326", _LAEA, always_xy=True).transform
_from_laea = Transformer.from_crs(_LAEA, "EPSG:4326", always_xy=True).transform


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def download(force: bool = False) -> dict:
    p = load_params()["sources"]["geoboundaries"]
    fetch_to_file(p["adm2_meta_url"], RAW_META, timeout_s=p["timeout_s"], retries=p["retries"],
                  force=force, compress=False, validate=lambda c: json.loads(c))
    meta = json.loads(RAW_META.read_text())

    def _check(content: bytes) -> None:
        gj = json.loads(content)
        if len(gj.get("features", [])) != int(meta["admUnitCount"]):
            raise ValueError("geoBoundaries feature count mismatch")

    fetch_to_file(meta["simplifiedGeometryGeoJSON"], RAW_GEOJSON, timeout_s=p["timeout_s"],
                  retries=p["retries"], force=force, validate=_check)
    return meta


def _round_coords(geom, ndigits: int = 4):
    return shapely.set_precision(geom, 10 ** -ndigits)


def build(meta: dict | None = None) -> dict:
    meta = meta or json.loads(RAW_META.read_text())
    gj = json.loads(read_bytes(RAW_GEOJSON))
    cfg = load_units_config()

    shape_to_unit: dict[str, tuple[str, str]] = {}
    for u in cfg["units"]:
        for a in u["adm2"]:
            shape_to_unit[a["shape"]] = (u["id"], a["name"])
    no_data = {a["shape"]: a for a in cfg["no_data_adm2"]}

    features, geoms_by_unit, points = [], {}, []
    seen = set()
    for f in gj["features"]:
        sname = f["properties"]["shapeName"]
        geom = shape(f["geometry"])
        if not geom.is_valid:
            geom = shapely.make_valid(geom)
        if sname in shape_to_unit:
            unit_id, name = shape_to_unit[sname]
            geoms_by_unit.setdefault(unit_id, []).append(geom)
            # centroïde en projection équivalente, retour en WGS84
            c = transform(_from_laea, transform(_to_laea, geom).centroid)
            method = "centroid_laea"
            if not geom.contains(c):
                c = geom.representative_point()
                method = "representative_point"
            points.append({"adm2_id": slugify(name), "adm2_name": name, "adm2_shape": sname,
                           "unit_id": unit_id, "lon": round(c.x, 4), "lat": round(c.y, 4),
                           "point_method": method})
        elif sname in no_data:
            unit_id, name = None, no_data[sname]["name"]
        else:
            raise ValueError(f"geoBoundaries unit not mapped in config/units.yaml: {sname!r}")
        seen.add(sname)
        features.append({
            "type": "Feature",
            "geometry": mapping(_round_coords(geom)),
            "properties": {"adm2_id": slugify(name), "name": name, "unit_id": unit_id,
                           "has_data": unit_id is not None, "shape_id": f["properties"]["shapeID"]},
        })
    expected = set(shape_to_unit) | set(no_data)
    if expected - seen:
        raise ValueError(f"configured shapes absent from geoBoundaries: {sorted(expected - seen)}")

    unit_features = []
    for u in cfg["units"]:
        merged = unary_union(geoms_by_unit[u["id"]])
        merged = _round_coords(merged.buffer(0))
        unit_features.append({
            "type": "Feature",
            "geometry": mapping(merged),
            "properties": {"unit_id": u["id"], "name": u["name"], "region": u["region"],
                           "members": [a["name"] for a in u["adm2"]]},
        })

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    provenance = {
        "source": "geoBoundaries gbOpen MAR ADM2",
        "boundary_year": meta.get("boundaryYearRepresented"),
        "upstream": meta.get("boundarySource"),
        "license": meta.get("boundaryLicense"),
        "license_url": meta.get("licenseSource"),
        "download_url": meta.get("simplifiedGeometryGeoJSON"),
        "build_date": meta.get("buildDate"),
    }
    for name, feats in (("adm2.geojson", features), ("units.geojson", unit_features)):
        (OUT_DIR / name).write_text(json.dumps(
            {"type": "FeatureCollection", "features": feats, "provenance": provenance},
            ensure_ascii=False, separators=(",", ":")))
    POINTS_FILE.parent.mkdir(parents=True, exist_ok=True)
    pts = pd.DataFrame(points).sort_values(["unit_id", "adm2_id"]).reset_index(drop=True)
    pts.to_parquet(POINTS_FILE, index=False)
    log.info("geo built: %d ADM2, %d units, %d weather points (%d representative_point)",
             len(features), len(unit_features), len(pts), (pts.point_method != "centroid_laea").sum())
    return provenance


def run(force: bool = False) -> dict:
    meta = download(force=force)
    return build(meta)
