#!/usr/bin/env bash
# 🪽 책상 위의 주민 — 맥 화면 구석에 주민을 띄운다 (누르면 대화, 끌면 이동).
#   사용법: ./pet.sh            첫 주민
#           ./pet.sh 미르       이름이나 프로필(omh02)로
#           ./pet.sh --stop     모두 들여보내기
# 게임(./start.sh)이 켜져 있어야 한다.
set -e
cd "$(dirname "$0")"
BIN=.build/omh-pet

if [ "$1" = "--stop" ]; then
  pkill -f "$BIN" 2>/dev/null && echo "🪽 들여보냈어요" || echo "떠 있는 주민이 없어요"
  exit 0
fi

# 이름 → 프로필 (마을 명부에서 찾는다)
WHO="${1:-ohmyhermes}"
PROFILE=$(node -e '
  const fs = require("fs"), os = require("os"), path = require("path")
  const who = process.argv[1]
  let all = {}
  try { all = JSON.parse(fs.readFileSync(path.join(process.env.OMH_VILLAGE_DIR || path.join(os.homedir(), ".hermes", "ohmyhermes-village"), "residents.json"), "utf8")) } catch {}
  const hit = Object.entries(all).find(([p, m]) => p === who || (m && m.name === who))
  process.stdout.write(hit ? hit[0] : /^(ohmyhermes|omh\d{2,3})$/.test(who) ? who : "")
' "$WHO")
if [ -z "$PROFILE" ]; then
  echo "그런 이름의 주민이 없어요: $WHO"
  exit 1
fi

if [ ! -x "$BIN" ] || [ desktop/pet.swift -nt "$BIN" ]; then
  echo "🔨 처음이라 창을 만드는 중… (몇 초)"
  mkdir -p .build
  swiftc -O -o "$BIN" desktop/pet.swift
fi

if ! curl -s -o /dev/null --max-time 3 "http://localhost:${OMH_APP_PORT:-5173}/"; then
  echo "게임이 꺼져 있어요. 먼저 ./start.sh 를 켜 주세요."
  exit 1
fi

# 같은 주민이 이미 떠 있으면 다시 띄우지 않는다
if pgrep -f "$BIN $PROFILE\$" >/dev/null; then
  echo "🪽 이미 화면에 있어요"
  exit 0
fi
nohup "$BIN" "$PROFILE" >/dev/null 2>&1 &
echo "🪽 화면 오른쪽 아래에 나왔어요. 누르면 대화, 끌면 이동, 대화 창의 ✕로 들여보내요."
