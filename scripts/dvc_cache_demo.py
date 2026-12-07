"""Démonstration du cache DVC : `dvc status` puis seconde exécution de `dvc repro`
sans changement — aucune étape ne doit être recalculée. Écrit
reports/pipeline_status.json (affiché dans le MLOps Center)."""

from __future__ import annotations

import json
import re
import subprocess
import time
from datetime import UTC, datetime

from cerealis.config import PATHS, ROOT


def run(cmd: list[str]) -> tuple[str, float]:
    t0 = time.perf_counter()
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, check=True)
    return p.stdout + p.stderr, time.perf_counter() - t0


def main() -> None:
    status, _ = run(["dvc", "status"])
    out, secs = run(["dvc", "repro"])
    skipped = len(re.findall(r"didn't change, skipping", out))
    ran = len(re.findall(r"Running stage", out))
    report = {
        "checked_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "dvc_status": status.strip().splitlines()[-1] if status.strip() else "",
        "second_run": {"skipped": skipped, "ran": ran, "total": skipped + ran, "seconds": round(secs, 2),
                       "output": out.strip().splitlines()[-12:]},
    }
    (PATHS.reports / "pipeline_status.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))
    print(json.dumps(report, indent=2, ensure_ascii=False))
    if ran:
        raise SystemExit(f"{ran} étape(s) recalculée(s) : le pipeline n'était pas à jour")


if __name__ == "__main__":
    main()
