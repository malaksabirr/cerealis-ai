"""CLI du registre : `python -m cerealis.mlops.cli {status,rollback,promote,export}`.

`make rollback` appelle `rollback` : l'alias `champion` revient à la version
précédente, le modèle servi est ré-exporté dans models/serving/ et l'API en cours
d'exécution est rechargée (si joignable).
"""

from __future__ import annotations

import argparse
import json
import os

from cerealis.mlops import registry


def _reload_api() -> str:
    try:
        import httpx

        url = os.environ.get("CEREALIS_API_URL", "http://127.0.0.1:8000") + "/api/v1/admin/reload"
        r = httpx.post(url, headers={"X-API-Key": os.environ.get("CEREALIS_API_KEY", "")}, timeout=30)
        return f"API rechargée ({r.status_code})"
    except Exception as exc:  # noqa: BLE001 — l'API peut ne pas tourner
        return f"API non rechargée ({exc.__class__.__name__}) — redémarrer ou POST /api/v1/admin/reload"


def main() -> None:
    ap = argparse.ArgumentParser(prog="cerealis-registry")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status")
    sub.add_parser("rollback")
    p = sub.add_parser("promote")
    p.add_argument("version", type=int)
    sub.add_parser("export")
    a = ap.parse_args()
    if a.cmd == "status":
        s = registry.registry_snapshot()
        print(json.dumps({"champion_version": s["champion_version"],
                          "versions": [v["version"] for v in s["versions"]]}, indent=2))
    elif a.cmd == "rollback":
        print(registry.rollback())
        print(_reload_api())
    elif a.cmd == "promote":
        print(registry.set_champion(a.version, "promotion manuelle (make promote)"))
        registry.export_serving(a.version)
        print(_reload_api())
    elif a.cmd == "export":
        print(registry.export_serving())
        print(_reload_api())


if __name__ == "__main__":
    main()
