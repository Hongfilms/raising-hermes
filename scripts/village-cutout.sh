#!/bin/zsh
# 마을 그림 → 게임용 WebP (art-src/village → app/src/assets/village). 땅·방(ground, r-*)은 크게, 나머지는 512px
set -e
cd "$(dirname "$0")/.."
mkdir -p app/src/assets/village
TMP=$(mktemp -d)
names=("$@")
if [[ ${#names} -eq 0 ]]; then
  for f in art-src/village/*.png; do n=${f:t:r}; [[ -f app/src/assets/village/$n.webp ]] || names+=($n); done
fi
for n in $names; do
  cp "art-src/village/$n.png" "$TMP/$n.png"
  swift scripts/cutout.swift "$TMP/$n.png" >/dev/null
  media/.venv/bin/python - "$TMP/$n.png" "app/src/assets/village/$n.webp" "$n" <<'PY'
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
im.thumbnail((1600, 1600) if name == "ground" else (1400, 1400) if name.startswith("r-") else (512, 512))
im.save(out, "WEBP", quality=88, method=6)
print(out, im.size)
PY
done
rm -rf "$TMP"
