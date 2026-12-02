#!/bin/sh
# npm run dev:api — Vite in front (HTTPS, HMR, LAN), /api proxied to a
# functions-only `vercel dev` on localhost. Ctrl+C stops both.
# vercel.dev.json turns off vercel dev's own framework dev server (no second Vite).
cd "$(dirname "$0")/.."
# Repo-style Vercel link: vercel dev does not read .env.local on its own.
if [ -f .env.local ]; then set -a; . ./.env.local; set +a; fi
FT_API_PORT="${FT_API_PORT:-3001}"
export FT_API_PORT

vercel dev -A vercel.dev.json --listen "127.0.0.1:$FT_API_PORT" --yes &
VERCEL_PID=$!
npx vite "$@" &
VITE_PID=$!

stop() { pkill -INT -P "$VERCEL_PID" 2>/dev/null; kill -INT "$VERCEL_PID" "$VITE_PID" 2>/dev/null; wait 2>/dev/null; exit 0; }
trap stop INT TERM
# Either one exiting (crash, port taken) stops the other.
while kill -0 "$VERCEL_PID" 2>/dev/null && kill -0 "$VITE_PID" 2>/dev/null; do sleep 1; done
stop
