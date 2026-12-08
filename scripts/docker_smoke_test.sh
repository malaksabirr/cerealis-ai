#!/usr/bin/env bash
# Vérifie les conteneurs démarrés : santé, authentification, overview via nginx.
set -euo pipefail
set -a; [ -f .env ] && . ./.env; set +a
fail() { echo "ÉCHEC: $*"; exit 1; }
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }
for i in $(seq 1 60); do [ "$(code http://127.0.0.1:8000/api/v1/health)" = 200 ] && break; sleep 2; done
[ "$(code http://127.0.0.1:8000/api/v1/health)" = 200 ] || fail "health API"
[ "$(code http://127.0.0.1:8000/api/v1/metadata)" = 401 ] || fail "API sans clé devrait répondre 401"
[ "$(code -H "X-API-Key: wrong" http://127.0.0.1:8000/api/v1/metadata)" = 403 ] || fail "mauvaise clé → 403"
[ "$(code -H "X-API-Key: ${CEREALIS_API_KEY}" http://127.0.0.1:8000/api/v1/overview)" = 200 ] || fail "overview avec clé"
[ "$(code http://127.0.0.1:8080/)" = 200 ] || fail "frontend nginx"
[ "$(code http://127.0.0.1:8080/api/v1/overview)" = 200 ] || fail "overview via proxy nginx (clé injectée)"
[ "$(code http://127.0.0.1:8080/forecast)" = 200 ] || fail "route SPA"
curl -s http://127.0.0.1:8080/ | grep -q "CEREALIS" || fail "contenu index.html"
echo "OK : API (health, 401, 403, 200) et web (SPA + proxy /api) fonctionnels"
