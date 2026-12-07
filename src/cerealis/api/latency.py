"""Mesure de latence côté serveur (fenêtre glissante par route) : p50/p95/p99."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

import numpy as np
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

WINDOW = 2000


class LatencyRecorder:
    def __init__(self) -> None:
        self._data: dict[str, deque] = defaultdict(lambda: deque(maxlen=WINDOW))
        self._errors: dict[str, int] = defaultdict(int)
        self._lock = threading.Lock()
        self.started = time.time()

    def record(self, route: str, ms: float, status: int) -> None:
        with self._lock:
            self._data[route].append(ms)
            if status >= 500:
                self._errors[route] += 1

    def summary(self) -> list[dict]:
        with self._lock:
            items = {k: np.array(v) for k, v in self._data.items()}
            errors = dict(self._errors)
        out = []
        for route, arr in sorted(items.items()):
            if not len(arr):
                continue
            out.append({"route": route, "count": int(len(arr)), "p50_ms": float(np.percentile(arr, 50)),
                        "p95_ms": float(np.percentile(arr, 95)), "p99_ms": float(np.percentile(arr, 99)),
                        "mean_ms": float(arr.mean()), "server_errors": errors.get(route, 0)})
        return out

    def reset(self) -> None:
        with self._lock:
            self._data.clear()
            self._errors.clear()


RECORDER = LatencyRecorder()


class LatencyMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        t0 = time.perf_counter()
        response = await call_next(request)
        ms = (time.perf_counter() - t0) * 1000
        route = request.scope.get("route")
        path = getattr(route, "path", None)
        if path and path.startswith("/api/"):
            RECORDER.record(f"{request.method} {path}", ms, response.status_code)
        response.headers["Server-Timing"] = f"app;dur={ms:.1f}"
        return response
