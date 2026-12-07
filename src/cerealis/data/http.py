"""Client HTTP robuste pour les connecteurs de données.

- timeout explicite ;
- retry avec backoff exponentiel + gigue sur erreurs réseau, 429 et 5xx ;
- cache disque : une réponse déjà sauvegardée n'est pas retéléchargée (sauf force) ;
- sauvegarde de la réponse brute + métadonnées (URL, paramètres, statut, sha256,
  taille, horodatage) pour la traçabilité et la reprise sur erreur.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import random
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import requests

from cerealis.logging_utils import get_logger

log = get_logger("http")

USER_AGENT = "CerealisAI/1.0 (academic MLOps project; python-requests)"
RETRY_STATUS = {429, 500, 502, 503, 504}


class FetchError(RuntimeError):
    """Échec définitif après toutes les tentatives."""


@dataclass
class FetchResult:
    path: Path
    meta: dict[str, Any]
    from_cache: bool


def _meta_path(path: Path) -> Path:
    return path.with_name(path.name + ".meta.json")


def fetch_to_file(
    url: str,
    dest: Path,
    *,
    params: dict[str, Any] | None = None,
    timeout_s: float = 60,
    retries: int = 4,
    backoff_s: float = 2.0,
    force: bool = False,
    compress: bool = True,
    validate: Any = None,
    session: requests.Session | None = None,
) -> FetchResult:
    """Télécharge `url` vers `dest` (gzip si compress) avec retry/backoff et cache.

    `validate(content: bytes) -> None` peut lever ValueError pour rejeter une réponse
    (ex. JSON tronqué) : la tentative est alors rejouée.
    """
    dest.parent.mkdir(parents=True, exist_ok=True)
    meta_file = _meta_path(dest)
    if dest.exists() and meta_file.exists() and not force:
        log.info("cache hit: %s", dest.name)
        return FetchResult(dest, json.loads(meta_file.read_text()), True)

    sess = session or requests.Session()
    last_err: Exception | None = None
    for attempt in range(1, retries + 2):
        t0 = time.perf_counter()
        try:
            resp = sess.get(url, params=params, timeout=timeout_s, headers={"User-Agent": USER_AGENT})
            if resp.status_code in RETRY_STATUS:
                raise requests.HTTPError(f"HTTP {resp.status_code}", response=resp)
            resp.raise_for_status()
            content = resp.content
            if validate is not None:
                validate(content)
            tmp = dest.with_suffix(dest.suffix + ".part")
            if compress:
                with gzip.open(tmp, "wb") as fh:
                    fh.write(content)
            else:
                tmp.write_bytes(content)
            tmp.replace(dest)  # écriture atomique : pas de fichier partiel en cas d'arrêt
            meta = {
                "url": resp.url,
                "params": params or {},
                "status": resp.status_code,
                "bytes": len(content),
                "sha256": hashlib.sha256(content).hexdigest(),
                "fetched_at": datetime.now(UTC).isoformat(timespec="seconds"),
                "elapsed_s": round(time.perf_counter() - t0, 3),
                "attempts": attempt,
                "compressed": compress,
            }
            meta_file.write_text(json.dumps(meta, indent=2))
            log.info("fetched %s (%d B, %.1fs, attempt %d)", dest.name, len(content), meta["elapsed_s"], attempt)
            return FetchResult(dest, meta, False)
        except (requests.RequestException, ValueError) as exc:
            last_err = exc
            if attempt > retries:
                break
            wait = backoff_s * (2 ** (attempt - 1)) + random.uniform(0, 1)
            log.warning("attempt %d failed for %s: %s — retry in %.1fs", attempt, url, exc, wait)
            time.sleep(wait)
    raise FetchError(f"failed to fetch {url} after {retries + 1} attempts: {last_err}")


def read_bytes(path: Path) -> bytes:
    """Lit un fichier brut (gzip ou non)."""
    with open(path, "rb") as fh:
        head = fh.read(2)
    if head == b"\x1f\x8b":
        with gzip.open(path, "rb") as fh:
            return fh.read()
    return path.read_bytes()
