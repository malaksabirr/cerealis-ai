"""Authentification par clé : en-tête X-API-Key comparé en temps constant à
CEREALIS_API_KEY. Sans clé configurée, les routes protégées répondent 503 (aucune
clé par défaut)."""

from __future__ import annotations

import hmac

from fastapi import HTTPException, Security, status
from fastapi.security import APIKeyHeader

from cerealis.api.settings import get_settings

api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False, description="Clé d'API (variable CEREALIS_API_KEY)")


def require_api_key(key: str | None = Security(api_key_header)) -> None:
    expected = get_settings().api_key
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Clé API non configurée côté serveur")
    if not key:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="En-tête X-API-Key manquant",
                            headers={"WWW-Authenticate": "APIKey"})
    if not hmac.compare_digest(key.encode(), expected.encode()):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Clé API invalide")
