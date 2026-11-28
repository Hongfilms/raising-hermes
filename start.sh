#!/usr/bin/env bash
# 오 나의 헤르메스 실행 — 브릿지(헤르메스 연결) + 게임 화면 + 브라우저를 한 번에 켠다.
#   사용법: 이 폴더에서  ./start.sh
#   다시 켜기: ./start.sh --restart   (이미 켜진 오마이헤르메스만 끄고 새로 켠다)
#   끄기:   이 터미널에서 Ctrl+C (브릿지도 함께 꺼짐 → 마을 시간도 멈춤)
#   포트:   OMH_BRIDGE_PORT(기본 8790) · OMH_APP_PORT(기본 5173) · OMH_REMOTE_PORT(폰, 기본 8788)
#           게임 화면 포트를 바꾸면 브라우저에 저장된 게임은 옛 주소에 남는다.
set -e
cd "$(dirname "$0")"

export OMH_BRIDGE_PORT="${OMH_BRIDGE_PORT:-8790}"
export OMH_APP_PORT="${OMH_APP_PORT:-5173}"
BRIDGE_PORT=$OMH_BRIDGE_PORT
APP_PORT=$OMH_APP_PORT
REMOTE_PORT="${OMH_REMOTE_PORT:-8788}"

listening() { lsof -tiTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -1; }
responds() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$1" 2>/dev/null; }

# 오마이헤르메스가 띄운 프로세스만 끈다 (같은 포트를 쓰는 다른 프로그램·다른 프로젝트의 화면은 건드리지 않는다)
HERE=$(pwd -P)
cwd_of() { lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1; }
stop_ours() {
  for port in "$BRIDGE_PORT" "$APP_PORT"; do
    pid=$(listening "$port")
    [ -z "$pid" ] && continue
    cmd=$(ps -o command= -p "$pid" 2>/dev/null || true)
    dir=$(cwd_of "$pid")
    # 이름만 보면 다른 프로젝트의 vite까지 끄게 된다 → 이 폴더에서 띄운 것인지도 본다
    case "$cmd" in *bridge/server.mjs*|*vite*) ours=1 ;; *) ours=0 ;; esac
    case "$dir" in "$HERE"|"$HERE"/*) ;; *) ours=0 ;; esac
    if [ "$ours" = 1 ]; then
      echo "⏹  포트 $port 끄는 중 ($cmd)"
      kill "$pid" 2>/dev/null || true
    else
      echo "⚠️  포트 $port 를 다른 프로그램이 쓰고 있어요: $cmd"
      echo "    (실행 위치: ${dir:-알 수 없음})"
      echo "    그 프로그램을 먼저 끈 뒤 다시 실행해 주세요. 오마이헤르메스는 그것을 끄지 않아요."
      exit 1
    fi
  done
  for _ in $(seq 1 20); do
    [ -z "$(listening "$BRIDGE_PORT")" ] && [ -z "$(listening "$APP_PORT")" ] && return
    sleep 0.5
  done
}

if ! docker info >/dev/null 2>&1; then
  echo "⚠️  Docker Desktop이 꺼져 있어요. 켜 두어야 수업이 격리된 방에서 실행돼요."
fi

if [ "$1" = "--restart" ]; then
  stop_ours
elif [ -n "$(listening "$BRIDGE_PORT")" ] || [ -n "$(listening "$APP_PORT")" ]; then
  bridge=$(responds "http://127.0.0.1:$BRIDGE_PORT/api/status")
  app=$(responds "http://localhost:$APP_PORT/")
  if [ "$bridge" = "200" ] && [ "$app" = "200" ]; then
    echo "✅ 이미 켜져 있고 잘 응답해요 (브릿지·게임 화면). 브라우저만 열게요."
    [ -n "$(listening "$REMOTE_PORT")" ] && echo "📱 폰 접속 창구도 열려 있어요 (포트 $REMOTE_PORT)."
    echo "   새로 켜고 싶으면:  ./start.sh --restart"
    open "http://localhost:$APP_PORT"
    exit 0
  fi
  echo "⚠️  켜져 있지만 응답이 없어요 (브릿지 ${bridge:-없음} · 게임 화면 ${app:-없음}). 새로 켤게요."
  stop_ours
fi

[ -d app/node_modules ] || npm --prefix app install

node bridge/server.mjs &
BRIDGE_PID=$!
trap 'kill $BRIDGE_PID 2>/dev/null' EXIT

(sleep 4 && open "http://localhost:$APP_PORT") &
npm --prefix app run dev -- --port "$APP_PORT" --strictPort
