"""Journalisation légère (stdout + fichier reports/logs/pipeline.log)."""

from __future__ import annotations

import logging
import sys

from cerealis.config import PATHS

_CONFIGURED = False


def get_logger(name: str) -> logging.Logger:
    global _CONFIGURED
    if not _CONFIGURED:
        fmt = logging.Formatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")
        root = logging.getLogger("cerealis")
        root.setLevel(logging.INFO)
        sh = logging.StreamHandler(sys.stdout)
        sh.setFormatter(fmt)
        root.addHandler(sh)
        try:
            log_dir = PATHS.reports / "logs"
            log_dir.mkdir(parents=True, exist_ok=True)
            fh = logging.FileHandler(log_dir / "pipeline.log", encoding="utf-8")
            fh.setFormatter(fmt)
            root.addHandler(fh)
        except OSError:  # système de fichiers en lecture seule (conteneur API)
            pass
        root.propagate = False
        _CONFIGURED = True
    return logging.getLogger(f"cerealis.{name}")
