#!/bin/zsh
# 🧳 새 컴퓨터에서 오 나의 헤르메스를 준비한다 — 무엇이 있고 무엇이 없는지 살피고, 없는 것은 설치 방법을 알려 준다.
# 사용법: scripts/setup.sh
# 이 스크립트는 살펴보기만 한다 (아무것도 내려받거나 바꾸지 않는다). 설치는 안내된 명령을 직접 실행한다.
cd "$(dirname "$0")/.."
ok() { echo "  ✅ $1"; }
no() { echo "  ❌ $1"; echo "     → $2"; MISSING=$((MISSING + 1)); }
opt() { echo "  ➖ $1"; echo "     → $2"; }
MISSING=0

echo "① 꼭 있어야 하는 것"
if command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]; then ok "Node.js $(node --version)"; else no "Node.js 22 이상" "https://nodejs.org 에서 설치 (또는 brew install node)"; fi
if command -v hermes >/dev/null; then ok "Hermes Agent ($(hermes --version 2>/dev/null | head -1))"; else no "Hermes Agent" "curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash"; fi
if [ -d app/node_modules ]; then ok "화면 부품 (app/node_modules)"; else no "화면 부품" "npm --prefix app install   (./start.sh 가 처음 켤 때 알아서 하기도 해요)"; fi

echo "② 주민을 안전하게 일 시키려면"
if command -v docker >/dev/null; then
  if docker info >/dev/null 2>&1; then ok "Docker (켜져 있음)"; else no "Docker가 꺼져 있어요" "Docker Desktop을 켜 주세요"; fi
  if docker image inspect nikolaik/python-nodejs:python3.11-nodejs20 >/dev/null 2>&1; then ok "격리 방 이미지"; else opt "격리 방 이미지가 아직 없어요" "첫 수업 때 내려받아요 (docker pull nikolaik/python-nodejs:python3.11-nodejs20)"; fi
else
  no "Docker" "https://www.docker.com/products/docker-desktop 에서 설치 — 수업과 일을 격리된 방에서 돌려요"
fi

echo "③ 있으면 좋은 것 (없어도 켜져요)"
if command -v ollama >/dev/null; then ok "Ollama (가벼운 수다·마을 대화를 이 컴퓨터 두뇌로, 한도 0)"; else opt "Ollama 없음" "https://ollama.com — 없으면 모든 대화가 주민의 진짜 두뇌로 가요"; fi
if [ -x media/.venv/bin/mflux-generate-z-image-turbo ]; then ok "이 컴퓨터의 그림 도구 (Z-Image)"; else opt "이 컴퓨터의 그림 도구 없음" "그림은 ChatGPT 그림 도구(한도 사용)로만 그려요"; fi
if [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]; then ok "Chrome (완성본 PDF 만들기)"; else opt "Chrome 없음" "완성본이 HTML로만 나와요 (PDF 없음)"; fi

echo "④ 두뇌 (둘 중 하나)"
if [ -f "$HOME/.hermes/ohmyhermes-village/openrouter.key" ]; then ok "OpenRouter 열쇠 파일이 있어요"; else opt "OpenRouter 열쇠 없음" "쓰려면 열쇠를 ~/.hermes/ohmyhermes-village/openrouter.key 에 넣고 chmod 600"; fi
echo "  ℹ️  ChatGPT 로그인은 주민마다 따로예요: 주민을 만든 뒤  hermes -p <주민 프로필> model"

echo
if [ "$MISSING" -eq 0 ]; then
  echo "준비됐어요. 켜기:  ./start.sh"
  echo "다른 컴퓨터에서 키운 주민을 데려오려면: 옷장(설정) → 백업 → 📥 다른 컴퓨터의 꾸러미 넣기 → 되살리기"
else
  echo "아직 $MISSING가지가 없어요. 위의 → 안내대로 준비한 뒤 다시 실행해 주세요."
fi
