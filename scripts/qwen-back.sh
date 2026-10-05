#!/bin/zsh
# 🔄 가구의 뒷모습 — 같은 가구를 뒤에서 본 그림을 Qwen 그림 고치기로 그린다 (네 방향으로 돌려 놓기용).
# 글만으로 그리는 모델(Z-Image)은 "뒤에서 본 모습"을 그려 주지 않아서, 앞모습 그림을 보여 주고 돌려 그리게 한다.
# 한 장에 15~30분 (메모리 24GB 맥 기준). 이 맥의 다른 그림 생성과 같이 돌리지 않는다.
# 사용법: scripts/qwen-back.sh [가구 ...]        (없으면 앞뒤가 다른 가구 전부)
#         THEME=demon scripts/qwen-back.sh       (테마 가구의 뒷모습)
# 이미 있는 것은 건너뛴다 → 끊겨도(재부팅해도) 다시 실행하면 이어서 한다.
#   nohup caffeinate -i scripts/qwen-back.sh > art-src/qwen-back.log 2>&1 &
# 원본: art-src/iso/[테마/]<가구>-back.png → 게임용: app/src/assets/iso/[테마/]<가구>-back.webp
cd "$(dirname "$0")/.."
T="${THEME:+$THEME/}"
names=("$@")
# 앞뒤가 다른 가구만 (화분·스탠드·지구본처럼 어느 쪽에서 봐도 같은 것은 뒷모습이 필요 없다)
[[ ${#names} -eq 0 ]] && names=(armchair desk bed wardrobe shelf clock piano fireplace chalkboard easel corkboard toolrack calendar door mailbox job-coding job-reasoning job-trust job-writing job-art)
if [[ $(pgrep -f "mflux-generate" | wc -l) -gt 0 ]]; then echo "다른 그림 생성이 돌고 있어요 — 끝난 뒤에 실행해 주세요."; exit 0; fi
PROMPT="Rotate this object 180 degrees around its vertical axis and redraw the exact same object seen from behind: show its back side, with the front now facing away from the viewer. Keep the same isometric camera angle, same size, same materials, same colors and same art style. Single object only, plain pure white background."
TMP=$(mktemp -d)
for n in $names; do
  src="art-src/iso/$T$n.png"; out="art-src/iso/$T$n-back.png"
  [[ -f $src ]] || { echo "원본 없음 $T$n"; continue; }
  if [[ ! -f $out ]]; then
    media/.venv/bin/python -c "
from PIL import Image
im=Image.open('$src').convert('RGBA'); bg=Image.new('RGB',im.size,(255,255,255)); bg.paste(im,mask=im.split()[3]); bg.thumbnail((768,768)); bg.save('$TMP/src.png')"
    HF_HOME="$PWD/media/hf" media/.venv/bin/mflux-generate-qwen-edit --model mflux-community/qwen-image-edit-2511-mflux-q4 --base-model qwen-image-edit --low-ram \
      --image-paths "$TMP/src.png" --prompt "$PROMPT" --steps 8 --seed 7 --width 768 --height 768 --output "$out" >/dev/null 2>&1 && echo "그림 $T$n-back" || { echo "실패 $T$n-back"; continue; }
  fi
  [[ -f app/src/assets/iso/$T$n-back.webp ]] || scripts/iso-cutout.sh "$T$n-back"
done
rm -rf "$TMP"
echo "끝"
