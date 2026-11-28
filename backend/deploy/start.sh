#!/bin/sh
# Hosted start (Render): verifier nodes in one process on :8100, then the API on $PORT.
set -e
mkdir -p "${DATA_DIR:-/app/data}"
uvicorn app.verifiers.hosted:app --host 127.0.0.1 --port 8100 --log-level warning &
python - <<'PY'
import time, urllib.request
for _ in range(60):
    try:
        urllib.request.urlopen("http://127.0.0.1:8100/health", timeout=2); break
    except Exception:
        time.sleep(1)
PY
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="*"
