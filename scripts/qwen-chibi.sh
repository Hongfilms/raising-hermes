#!/bin/zsh
# 같은 얼굴 그대로 방 안의 작은 모습(2등신)으로 다시 그린다 — Qwen 그림 고치기, 한 장 약 15~30분 (메모리 24GB 맥 기준)
# 사용법: scripts/qwen-chibi.sh 원본이름 [...]   (art-src/char/<원본이름>.png → art-src/iso/char-<원본이름>.png → app/src/assets/iso/)
# 이미 있는 결과는 건너뛴다. 끝나면 scripts/iso-cutout.sh 로 게임용 그림을 만든다.
cd "$(dirname "$0")/.."
CHIBI="Redraw this exact same character as a cute chibi game sprite with a big head and small body, full body standing, seen from a slightly high isometric three-quarter angle, keep the same face, same hair, same outfit and accessories, plain pure white background"
for n in "$@"; do
  out="art-src/iso/char-$n.png"
  [[ -f $out ]] && { echo "있음 $n"; continue; }
  media/.venv/bin/python -c "
from PIL import Image
im=Image.open('art-src/char/$n.png').convert('RGBA'); bg=Image.new('RGB',im.size,(255,255,255)); bg.paste(im,mask=im.split()[3]); bg.thumbnail((768,768)); bg.save('/tmp/omh-qsrc.png')"
  HF_HOME="$PWD/media/hf" caffeinate -i media/.venv/bin/mflux-generate-qwen-edit --model mflux-community/qwen-image-edit-2511-mflux-q4 --base-model qwen-image-edit --low-ram \
    --image-paths /tmp/omh-qsrc.png --prompt "$CHIBI" --steps 8 --seed 7 --width 768 --height 768 --output "$out" >/dev/null 2>&1 && { echo "완료 $n"; scripts/iso-cutout.sh "char-$n"; } || echo "실패 $n"
done
