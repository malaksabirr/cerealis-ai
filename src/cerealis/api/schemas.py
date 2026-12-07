"""Schémas Pydantic des requêtes et réponses (documentés dans OpenAPI /docs)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Role = Literal["champion", "challenger"]
Crop = Literal["cereals", "soft_wheat", "durum_wheat", "barley"]
Cutoff = Literal["11-30", "12-31", "01-31", "02-28", "03-31", "04-30", "05-31"]


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    model_loaded: bool
    champion_model: str | None
    challenger_model: str | None
    registry_version: int | None
    data_fingerprint: str | None
    stats_through: str | None
    weather_through: str | None
    loaded_at: float
    errors: list[str]


class Source(BaseModel):
    name: str
    role: str
    url: str
    licence: str
    period: str
    unit: str


class Metadata(BaseModel):
    app: str
    version: str
    tagline: str
    crops: dict[str, str]
    cutoffs: list[str]
    first_campaign: str
    last_observed_campaign: str
    current_campaign: str
    weather_through: str
    n_units: int
    n_modeled_units: int
    sources: list[Source]
    data_status: Literal["real"]
    target_definition: str
    hero_photo: dict[str, str]


class Province(BaseModel):
    unit_id: str
    name: str
    region: str
    members: list[str]
    modeled: bool
    exclusion_reason: str | None
    median_area_ha: float
    n_valid_campaigns: int
    last_observed_qx_ha: float | None
    last_observed_campaign: str | None
    hist_mean_qx_ha: float | None


class Campaign(BaseModel):
    campaign: int
    label: str
    status: Literal["observed", "forecast", "in_progress"]
    has_truth: bool
    available_cutoffs: list[str]
    default_cutoff: str | None
    backtest_period: Literal["test", "validation"] | None


class ForecastRequest(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": {
        "unit_id": "settat_berrechid", "campaign": 2026, "crop": "cereals", "cutoff": "05-31", "role": "champion"}})
    unit_id: str = Field(..., min_length=2, max_length=64, pattern=r"^[a-z0-9_]+$")
    campaign: int | None = Field(None, ge=1997, le=2100, description="Année de récolte (2026 = campagne 2025-26)")
    crop: Crop = "cereals"
    cutoff: Cutoff | None = Field(None, description="Date de coupure MM-JJ ; défaut : dernière disponible")
    role: Role = "champion"
    explain: bool = True


class Interval(BaseModel):
    lower_qx_ha: float
    upper_qx_ha: float
    level: float
    empirical_coverage: float | None


class ForecastResponse(BaseModel):
    unit_id: str
    unit_name: str
    campaign: int
    campaign_label: str
    campaign_status: str
    crop: str
    cutoff: str
    cutoff_date: str | None
    kind: str
    prediction_qx_ha: float | None
    interval: Interval | None
    interval_note: str
    observed_qx_ha: float | None
    hist_mean_qx_ha: float | None
    last_value_qx_ha: float | None
    history_n: int
    model: dict[str, Any]
    explanation: dict[str, Any] | None
    weather_used_through: str | None


class ScenarioRequest(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": {
        "unit_id": "settat_berrechid", "campaign": 2026, "rain_pct": -20, "temp_c": 1.0, "role": "challenger"}})
    unit_id: str = Field(..., pattern=r"^[a-z0-9_]+$")
    campaign: int | None = Field(None, ge=1997, le=2100)
    crop: Crop = "cereals"
    cutoff: Cutoff | None = None
    role: Role = "challenger"
    rain_pct: float = Field(0.0, ge=-80, le=80, description="Variation de pluie appliquée à toute la campagne (%)")
    temp_c: float = Field(0.0, ge=-3, le=5, description="Décalage des températures (°C)")
    preset: Literal["dry_winter", "dry_spring", "heat_wave", "wet_season", "warmer"] | None = None


class ErrorBody(BaseModel):
    detail: str
    code: str | None = None
