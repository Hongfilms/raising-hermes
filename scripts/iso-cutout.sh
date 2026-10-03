#!/bin/zsh
# 아이소메트릭 그림 → 게임용 WebP (흰 배경 지우기 → 흰 테두리 걷어내기 → 여백 자르기)
# 사용법: scripts/iso-cutout.sh [이름 ...]   (없으면 art-src/iso/*.png 중 아직 안 만든 것 전부)
# 방(room-*)은 크게(1400px), 나머지는 512px. 결과는 app/src/assets/iso/<이름>.webp
# 테마 가구는 이름을 "<테마>/<가구>"로 준다 (예: demon/bed). 나무 가구(iso/<가구>.webp)와 등지는 벽이 반대로 그려졌으면 좌우를 뒤집어 맞춘다.
set -e
cd "$(dirname "$0")/.."
mkdir -p app/src/assets/iso
TMP=$(mktemp -d)
names=("$@")
if [[ ${#names} -eq 0 ]]; then
  for f in art-src/iso/*.png; do n=${f:t:r}; [[ -f app/src/assets/iso/$n.webp ]] || names+=($n); done
fi
for n in $names; do
  mkdir -p "$TMP/${n:h}" "app/src/assets/iso/${n:h}"
  cp "art-src/iso/$n.png" "$TMP/$n.png"
  swift scripts/cutout.swift "$TMP/$n.png" >/dev/null
  media/.venv/bin/python - "$TMP/$n.png" "app/src/assets/iso/$n.webp" "$n" "app/src/assets/iso/${n:t}.webp" <<'PY'
import sys
from PIL import Image, ImageFilter
src, out, name, base = sys.argv[1:5]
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

def front(img):
    """바닥에 닿는 앞 모서리가 그림 폭의 어디쯤인지 (0.5보다 작으면 왼쪽 벽을 등지는 그림)"""
    al = img.convert("RGBA").split()[3].point(lambda v: 255 if v > 60 else 0)
    box = al.getbbox(); px = al.load()
    xs = [x for y in range(box[3] - 4, box[3]) for x in range(img.width) if px[x, y]]
    return sum(xs) / len(xs) / img.width

# 테마 가구: 나무 가구와 같은 벽을 등지게 (배치 규칙이 그 방향에 맞춰져 있다)
import os
# (책상은 의자 다리가 가장 아래라 이 재기가 안 맞는다 — 눈으로 보고 정한다)
if "/" in name and os.path.exists(base) and not name.endswith("/desk"):
    a, b = front(im), front(Image.open(base))
    if abs(a - 0.5) > 0.06 and abs(b - 0.5) > 0.06 and (a < 0.5) != (b < 0.5):
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
        print("  좌우 뒤집음 (앞 모서리 %.2f → 나무 가구 %.2f 쪽으로)" % (a, b))
im.save(out, "WEBP", quality=90, method=6)
print(out, im.size)
PY
done
rm -rf "$TMP"
