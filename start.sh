#!/usr/bin/env bash
# 오 나의 헤르메스 실행 — 브릿지(헤르메스 연결) + 게임 화면 + 브라우저를 한 번에 켠다.
#   사용법: 터미널에서  /Volumes/Data02/OhMyHermes/start.sh
#   끄기:   이 터미널에서 Ctrl+C (브릿지도 함께 꺼짐 → 마을 시간도 멈춤)
set -e
cd "$(dirname "$0")"

if ! docker info >/dev/null 2>&1; then
  echo "⚠️  Docker Desktop이 꺼져 있어요. 켜 두어야 수업이 격리된 방에서 실행돼요."
fi

if lsof -iTCP:8787 -sTCP:LISTEN >/dev/null 2>&1 || lsof -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "ℹ️  이미 켜져 있어요. 브라우저만 열게요."
  open http://localhost:5173
  exit 0
fi

[ -d app/node_modules ] || npm --prefix app install

node bridge/server.mjs &
BRIDGE_PID=$!
trap 'kill $BRIDGE_PID 2>/dev/null' EXIT

(sleep 4 && open http://localhost:5173) &
npm --prefix app run dev -- --port 5173 --strictPort
