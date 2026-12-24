#!/usr/bin/env bash
set -euo pipefail

mkdir -p public/pose
curl -fsSL --retry 3 https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task -o public/pose/lite-v1.task
npm run build
npm test
npm audit --audit-level=high
npm run build:release -- --offline-preview

export CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome || command -v chromium || true)}"
test -n "$CHROME_BIN"
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort >"${RUNNER_TEMP:-/tmp}/motionleague-vite.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for attempt in {1..60}; do
  if ! kill -0 "$server" 2>/dev/null; then
    cat "${RUNNER_TEMP:-/tmp}/motionleague-vite.log" >&2
    exit 1
  fi
  if curl -fs http://127.0.0.1:5173/ -o /dev/null; then break; fi
  if [[ $attempt == 60 ]]; then
    cat "${RUNNER_TEMP:-/tmp}/motionleague-vite.log" >&2
    exit 1
  fi
  sleep .25
done
MOTIONLEAGUE_URL=http://127.0.0.1:5173 MOTIONLEAGUE_FOUR_ACTIVITIES=1 MOTIONLEAGUE_ARCADE_FIXTURE=obstacle MOTIONLEAGUE_ALL_AUTO_ENTRY=1 node scripts/squat-browser-smoke.mjs
# CI machines have no graphics card, so Chrome needs its software renderer and a small window.
export MOTIONLEAGUE_CHROME_ARGS="--use-angle=swiftshader --enable-unsafe-swiftshader" MOTIONLEAGUE_VIEWPORT=800x600 MOTIONLEAGUE_STAGE_DETAIL=lite
for scenario in routes keyboard camera loss tutorial rounds music; do
  MOTIONLEAGUE_URL=http://127.0.0.1:5173 node scripts/beat-strike-smoke.mjs "$scenario"
done
for scenario in keyboard touch camera failures leave; do
  MOTIONLEAGUE_URL=http://127.0.0.1:5173 node scripts/phystris-smoke.mjs "$scenario"
done
for scenario in squats jacks pushups practice failures leave; do
  MOTIONLEAGUE_URL=http://127.0.0.1:5173 node scripts/fitness-smoke.mjs "$scenario"
done
