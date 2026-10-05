#!/bin/zsh
# 🧳 새 맥에 오 나의 헤르메스를 한 번에 준비한다 — 없는 것만, 하나씩 물어보고 깐다.
#
# 사용법:  scripts/install.sh            (단계마다 "깔까요? [y/N]" 을 묻는다)
#          scripts/install.sh --dry-run  (무엇을 할지 보여 주기만 한다 — 아무것도 내려받지 않는다)
#          scripts/install.sh --yes      (묻지 않고 꼭 필요한 것을 모두 깐다. 큰 선택 항목은 그래도 묻는다)
#
# 까는 것:
#   꼭 필요   Homebrew · Node.js 22+ · Hermes Agent · 화면 부품(npm)
#   안전      Docker Desktop · 격리 방 이미지 (수업과 일을 격리된 방에서 돌린다)
#   선택      Ollama + 작은 두뇌 (가벼운 수다를 이 컴퓨터에서, 한도 0) · 이 컴퓨터의 그림 도구 (Z-Image, 약 6GB)
# 깔지 않는 것 (보호자가 직접): ChatGPT 로그인, OpenRouter 열쇠 — 끝에 방법을 알려 준다.
# 살펴보기만 하려면 scripts/setup.sh.
cd "$(dirname "$0")/.."
DRY=0; YES=0
for a in "$@"; do case $a in --dry-run) DRY=1 ;; --yes) YES=1 ;; esac; done

say() { echo "\n── $1"; }
have() { command -v "$1" >/dev/null 2>&1; }
# ask "질문" [big] → 0이면 진행. big 항목은 --yes 여도 묻는다
ask() {
  if [ $DRY -eq 1 ]; then echo "   (보여 주기만) $1"; return 1; fi
  if [ $YES -eq 1 ] && [ "$2" != "big" ]; then return 0; fi
  read -q "REPLY?   $1 [y/N] "; echo; [[ $REPLY == [yY] ]]
}
run() { echo "   $ $*"; [ $DRY -eq 1 ] && return 0; "$@"; }
DONE=(); SKIP=()

say "① Homebrew (다른 것들을 까는 도구)"
if have brew; then echo "   ✅ 있어요"; else
  echo "   없어요. 공식 설치 스크립트를 내려받아 실행해요 (관리자 암호를 물을 수 있어요)."
  if ask "Homebrew를 깔까요?"; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" && DONE+=(Homebrew)
    [ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"
  else SKIP+=(Homebrew); fi
fi

say "② Node.js 22 이상 (화면과 브릿지)"
if have node && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]; then echo "   ✅ $(node --version)"; else
  if have brew && ask "Node.js를 깔까요? (brew install node, 약 100MB)"; then run brew install node && DONE+=(Node.js); else SKIP+=(Node.js); fi
fi

say "③ Hermes Agent (주민의 몸)"
if have hermes; then echo "   ✅ $(hermes --version 2>/dev/null | head -1)"; else
  echo "   공식 설치 스크립트를 내려받아 실행해요: https://hermes-agent.nousresearch.com/install.sh"
  if ask "Hermes Agent를 깔까요?"; then
    curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash && DONE+=("Hermes Agent")
    export PATH="$HOME/.local/bin:$PATH"
  else SKIP+=("Hermes Agent"); fi
fi

say "④ 화면 부품 (npm)"
if [ -d app/node_modules ]; then echo "   ✅ 있어요"; else
  if have npm && ask "화면 부품을 받을까요? (npm install, 약 200MB)"; then run npm --prefix app install && DONE+=("화면 부품"); else SKIP+=("화면 부품"); fi
fi

say "⑤ Docker (수업과 일을 격리된 방에서)"
if have docker; then echo "   ✅ 있어요"; else
  if have brew && ask "Docker Desktop을 깔까요? (brew install --cask docker, 약 1.5GB)" big; then run brew install --cask docker && DONE+=(Docker) && echo "   → 응용 프로그램에서 Docker를 한 번 열어 켜 주세요."; else SKIP+=(Docker); fi
fi
if have docker && docker info >/dev/null 2>&1; then
  if docker image inspect nikolaik/python-nodejs:python3.11-nodejs20 >/dev/null 2>&1; then echo "   ✅ 격리 방 이미지 있어요"; else
    if ask "격리 방 이미지를 받을까요? (약 1GB)"; then run docker pull nikolaik/python-nodejs:python3.11-nodejs20 && DONE+=("격리 방 이미지"); else SKIP+=("격리 방 이미지"); fi
  fi
elif have docker; then echo "   ➖ Docker가 꺼져 있어요. 켠 뒤 다시 실행하면 격리 방 이미지를 받아요."; fi

say "⑥ (선택) 이 컴퓨터의 작은 두뇌 — 가벼운 수다와 마을 대화를 한도 없이"
LOCAL_MODEL="${OMH_LOCAL_MODEL:-qwen3.5:9b}"
if have ollama; then echo "   ✅ Ollama 있어요"; else
  if have brew && ask "Ollama를 깔까요? (brew install ollama)" big; then run brew install ollama && DONE+=(Ollama); else SKIP+=(Ollama); fi
fi
if have ollama; then
  if ollama list 2>/dev/null | grep -q "^${LOCAL_MODEL%%:*}"; then echo "   ✅ 작은 두뇌($LOCAL_MODEL) 있어요"; else
    if ask "작은 두뇌 $LOCAL_MODEL 를 받을까요? (약 6GB)" big; then run ollama pull "$LOCAL_MODEL" && DONE+=("작은 두뇌"); else SKIP+=("작은 두뇌"); fi
  fi
fi

say "⑦ (선택) 이 컴퓨터의 그림 도구 — Z-Image (애플 실리콘 맥, 메모리 24GB 이상 권장)"
if [ -x media/.venv/bin/mflux-generate-z-image-turbo ]; then echo "   ✅ 있어요"; else
  if have python3 && ask "그림 도구를 깔까요? (파이썬 꾸러미 약 1GB + 처음 그릴 때 모델 약 6GB)" big; then
    run python3 -m venv media/.venv && run media/.venv/bin/pip install --quiet mflux pillow && DONE+=("그림 도구")
  else SKIP+=("그림 도구"); fi
fi

echo "\n════════════════════════════════════"
[ ${#DONE} -gt 0 ] && echo "깐 것: ${(j:, :)DONE}"
[ ${#SKIP} -gt 0 ] && echo "건너뛴 것: ${(j:, :)SKIP}"
[ $DRY -eq 1 ] && echo "(보여 주기만 했어요 — 아무것도 바꾸지 않았어요)"
cat <<'NEXT'

이제 보호자가 직접 할 일
  1) 켜기:            ./start.sh
  2) 주민 만들기:     화면에서 "새로 키우기"  (또는 다른 컴퓨터의 주민: 옷장 → 백업 → 📥 다른 컴퓨터의 꾸러미 넣기)
  3) 두뇌 로그인:     hermes -p <주민 프로필> model      ← ChatGPT 로그인 (주민마다 따로)
     또는 OpenRouter: 열쇠 한 줄을 ~/.hermes/ohmyhermes-village/openrouter.key 에 넣고  chmod 600  그 파일
  4) 잘 됐는지 보기:  scripts/setup.sh
NEXT
