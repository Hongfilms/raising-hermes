#!/bin/zsh
# 아이소메트릭 그림 → 게임용 WebP (흰 배경 지우기 → 흰 테두리 걷어내기 → 여백 자르기)
# 사용법: scripts/iso-cutout.sh [이름 ...]   (없으면 art-src/iso/*.png 중 아직 안 만든 것 전부)
# 방(room-*)은 크게(1400px), 나머지는 512px. 결과는 app/src/assets/iso/<이름>.webp
set -e
cd "$(dirname "$0")/.."
mkdir -p app/src/assets/iso
TMP=$(mktemp -d)
names=("$@")
if [[ ${#names} -eq 0 ]]; then
  for f in art-src/iso/*.png; do n=${f:t:r}; [[ -f app/src/assets/iso/$n.webp ]] || names+=($n); done
fi
for n in $names; do
  cp "art-src/iso/$n.png" "$TMP/$n.png"
  swift scripts/cutout.swift "$TMP/$n.png" >/dev/null
  media/.venv/bin/python - "$TMP/$n.png" "app/src/assets/iso/$n.webp" "$n" <<'PY'
import sys
from PIL import Image, ImageFilter
src, out, name = sys.argv[1:4]
im = Image.open(src).convert("RGBA")
a = im.split()[3]
hard = a.point(lambda v: 255 if v > 200 else 0)
core = hard.filter(ImageFilter.MinFilter(5))
soft = core.filter(ImageFilter.GaussianBlur(0.8))
inner = Image.new("RGBA", im.size, (0, 0, 0, 0))
inner.paste(im, mask=core)
bleed = inner
for _ in range(4):
    grown = bleed.filter(ImageFilter.MaxFilter(3))
    grown.paste(bleed, mask=bleed.split()[3])
    bleed = grown
im = bleed.copy()
im.putalpha(soft)
box = soft.getbbox()
if box:
    im = im.crop(box)
size = 1400 if name.startswith("room-") else 512
im.thumbnail((size, size))
im.save(out, "WEBP", quality=90, method=6)
print(out, im.size)
PY
done
rm -rf "$TMP"
