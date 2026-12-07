"""Configuration de l'API (variables d'environnement, jamais de secret en dur)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from cerealis.config import ROOT


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CEREALIS_", env_file=str(ROOT / ".env"), extra="ignore")

    api_key: str | None = Field(default=None, description="Clé attendue dans l'en-tête X-API-Key")
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:8080"
    root: Path = ROOT
    log_level: str = "info"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
