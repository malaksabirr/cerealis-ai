"""Étape DVC — limites administratives geoBoundaries et points météo représentatifs."""

from __future__ import annotations

import argparse

from cerealis.config import PATHS
from cerealis.data import geo


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    PATHS.ensure()
    geo.run(force=args.force)


if __name__ == "__main__":
    main()
