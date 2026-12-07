"""Étape DVC 2 — ingestion météo quotidienne NASA POWER par point représentatif."""

from __future__ import annotations

import argparse

from cerealis.config import PATHS
from cerealis.data import nasa_power


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    PATHS.ensure()
    nasa_power.run(force=args.force)


if __name__ == "__main__":
    main()
