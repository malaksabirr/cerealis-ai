"""Benchmark de latence de l'API sur des requêtes définies (p50/p95/p99).

Usage :
  python scripts/benchmark_latency.py                      # API en cours d'exécution (CEREALIS_API_URL)
  python scripts/benchmark_latency.py --inprocess          # TestClient en mémoire (sans réseau)
Résultat : reports/latency_benchmark.json (affiché dans le MLOps Center).
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import statistics
import time
from datetime import UTC, datetime

import numpy as np

from cerealis.config import PATHS, load_params

REQUESTS = [
    ("health", "GET", "/api/v1/health", None, None),
    ("overview (campagne courante)", "GET", "/api/v1/overview", None, None),
    ("forecast UPH (challenger)", "POST", "/api/v1/forecast",
     {"unit_id": "settat_berrechid", "campaign": 2026, "role": "challenger"}, None),
    ("forecast/map", "GET", "/api/v1/forecast/map", None, {"campaign": 2026}),
    ("forecast/progressive", "GET", "/api/v1/forecast/progressive", None,
     {"unit_id": "settat_berrechid", "campaign": 2026}),
    ("scenarios (printemps sec)", "POST", "/api/v1/scenarios",
     {"unit_id": "settat_berrechid", "campaign": 2026, "preset": "dry_spring"}, None),
    ("twins", "GET", "/api/v1/twins", None, {"unit_id": "settat_berrechid", "campaign": 2026}),
]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--inprocess", action="store_true")
    ap.add_argument("-n", type=int, default=load_params()["api"]["latency_benchmark_requests"])
    ap.add_argument("--warmup", type=int, default=10)
    args = ap.parse_args()
    key = os.environ.get("CEREALIS_API_KEY", "")
    if args.inprocess:
        from fastapi.testclient import TestClient

        from cerealis.api.main import create_app

        client = TestClient(create_app())
        client.__enter__()
        env = "TestClient en mémoire (sans réseau)"
    else:
        import httpx

        base = os.environ.get("CEREALIS_API_URL", "http://127.0.0.1:8000")
        client = httpx.Client(base_url=base, timeout=30)
        env = f"HTTP {base} (uvicorn, 1 worker)"
    headers = {"X-API-Key": key}
    results = []
    for name, method, path, body, params in REQUESTS:
        times, errors = [], 0
        for i in range(args.warmup + args.n):
            t0 = time.perf_counter()
            r = client.request(method, path, json=body, params=params, headers=headers)
            dt = (time.perf_counter() - t0) * 1000
            if r.status_code >= 400:
                errors += 1
            if i >= args.warmup:
                times.append(dt)
        arr = np.array(times)
        results.append({"name": name, "method": method, "path": path, "n": len(times), "errors": errors,
                        "p50_ms": float(np.percentile(arr, 50)), "p95_ms": float(np.percentile(arr, 95)),
                        "p99_ms": float(np.percentile(arr, 99)), "mean_ms": float(statistics.fmean(times))})
        print(f"{name:32s} p50 {results[-1]['p50_ms']:7.1f} ms  p95 {results[-1]['p95_ms']:7.1f} ms  errors {errors}")
    out = {"measured_at": datetime.now(UTC).isoformat(timespec="seconds"), "environment": env,
           "machine": f"{platform.system()} {platform.machine()} — {platform.processor() or 'CPU'}",
           "n_per_request": args.n, "warmup": args.warmup, "requests": results}
    (PATHS.reports / "latency_benchmark.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    print("→ reports/latency_benchmark.json")


if __name__ == "__main__":
    main()
