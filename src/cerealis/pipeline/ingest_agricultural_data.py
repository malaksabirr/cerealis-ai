"""Étape DVC 1 — ingestion des statistiques agricoles (FEWS NET/HCP + FAOSTAT)."""

from __future__ import annotations

import argparse

from cerealis.config import PATHS
from cerealis.data import faostat, fews


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="ignorer le cache disque et retélécharger")
    args = ap.parse_args()
    PATHS.ensure()
    fews.run(force=args.force)
    faostat.run(force=args.force)


if __name__ == "__main__":
    main()
