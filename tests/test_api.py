"""Tests API : authentification, validation, erreurs, endpoints (sur les artefacts réels)."""

from __future__ import annotations

import pytest

from tests.conftest import requires_artifacts

pytestmark = requires_artifacts
H = {"X-API-Key": "test-key-123"}


def test_health_is_public(api_client):
    r = api_client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["model_loaded"]


def test_auth_missing_and_wrong_key(api_client):
    assert api_client.get("/api/v1/metadata").status_code == 401
    assert api_client.get("/api/v1/metadata", headers={"X-API-Key": "nope"}).status_code == 403
    assert api_client.get("/api/v1/metadata", headers=H).status_code == 200


def test_auth_unconfigured_key_returns_503(api_client, monkeypatch):
    from cerealis.api import settings as st

    monkeypatch.setattr(st.get_settings(), "api_key", None)
    assert api_client.get("/api/v1/metadata", headers=H).status_code == 503


def test_campaigns_and_provinces(api_client):
    c = api_client.get("/api/v1/campaigns", headers=H).json()
    statuses = {x["status"] for x in c}
    assert "observed" in statuses and ({"forecast", "in_progress"} & statuses)
    p = api_client.get("/api/v1/provinces", params={"q": "settat"}, headers=H).json()
    assert any(x["unit_id"] == "settat_berrechid" for x in p)


def test_overview_payload(api_client):
    r = api_client.get("/api/v1/overview", headers=H)
    assert r.status_code == 200
    o = r.json()
    assert o["data_status"] == "real"
    assert set(o["kpis"]) == {"national_yield", "top_unit", "rain_index", "production"}
    assert len(o["top5"]) == 5 and len(o["map"]) >= 33
    assert any(t["kind"] == "backtest" for t in o["trend"])


def test_overview_observed_campaign(api_client):
    o = api_client.get("/api/v1/overview", params={"campaign": 2021}, headers=H).json()
    assert o["mode"] == "observed" and o["kpis"]["national_yield"]["kind"] == "observed"


def test_forecast_valid_and_errors(api_client):
    ok = api_client.post("/api/v1/forecast", json={"unit_id": "settat_berrechid", "campaign": 2026}, headers=H)
    assert ok.status_code == 200 and ok.json()["prediction_qx_ha"] > 0
    assert api_client.post("/api/v1/forecast", json={"unit_id": "atlantis", "campaign": 2026},
                           headers=H).status_code == 404
    assert api_client.post("/api/v1/forecast", json={"unit_id": "BAD ID!", "campaign": 2026},
                           headers=H).status_code == 422
    assert api_client.post("/api/v1/forecast", json={"unit_id": "settat_berrechid", "crop": "rice"},
                           headers=H).status_code == 422
    # campagne en cours : la météo de mai n'existe pas encore → 409, jamais de valeur inventée
    cur = max(x["campaign"] for x in api_client.get("/api/v1/campaigns", headers=H).json())
    r = api_client.post("/api/v1/forecast", json={"unit_id": "settat_berrechid", "campaign": cur, "cutoff": "05-31"},
                        headers=H)
    assert r.status_code == 409


def test_challenger_explanation(api_client):
    r = api_client.post("/api/v1/forecast", json={"unit_id": "settat_berrechid", "campaign": 2026,
                                                  "role": "challenger"}, headers=H).json()
    assert r["explanation"]["method"] in ("ablation_median", "baseline")


def test_progressive_and_twins(api_client):
    p = api_client.get("/api/v1/forecast/progressive", params={"unit_id": "settat_berrechid", "campaign": 2026},
                       headers=H).json()
    assert len(p["points"]) == 7 and all(x["available"] for x in p["points"])
    t = api_client.get("/api/v1/twins", params={"unit_id": "settat_berrechid", "campaign": 2026, "k": 3},
                       headers=H).json()
    assert len(t["twins"]) == 3 and all(tw["campaign"] < 2026 for tw in t["twins"])
    assert t["twins"][0]["distance"] <= t["twins"][-1]["distance"]


def test_scenario_zero_perturbation_is_neutral(api_client):
    r = api_client.post("/api/v1/scenarios", json={"unit_id": "settat_berrechid", "campaign": 2026,
                                                   "role": "challenger"}, headers=H).json()
    assert r["delta_qx_ha"] == pytest.approx(0.0, abs=1e-6)
    r2 = api_client.post("/api/v1/scenarios", json={"unit_id": "settat_berrechid", "campaign": 2026,
                                                    "role": "challenger", "preset": "dry_spring"}, headers=H)
    assert r2.status_code == 200 and "disclaimer" in r2.json()
    assert api_client.post("/api/v1/scenarios", json={"unit_id": "settat_berrechid", "rain_pct": 500},
                           headers=H).status_code == 422


def test_explorer_pagination_and_csv(api_client):
    r = api_client.get("/api/v1/data/explorer", params={"crop": "cereals", "limit": 10}, headers=H).json()
    assert r["total"] > 100 and len(r["rows"]) == 10
    csv = api_client.get("/api/v1/data/export.csv", params={"unit_id": "settat_berrechid"}, headers=H)
    assert csv.status_code == 200 and "Source : HCP" in csv.text


def test_mlops_endpoints(api_client):
    for path in ("/api/v1/pipeline", "/api/v1/registry", "/api/v1/drift", "/api/v1/metrics/backtest",
                 "/api/v1/model", "/api/v1/data-quality", "/api/v1/climate"):
        assert api_client.get(path, headers=H).status_code == 200, path
    lat = api_client.get("/api/v1/latency", headers=H).json()
    assert any(x["route"].startswith("GET /api/v1/") for x in lat["live"])
