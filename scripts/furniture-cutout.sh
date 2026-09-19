#!/bin/zsh
# 방 가구 일러스트 → 게임용 WebP (흰 배경 지우기 → 빛 번짐 정리 → 여백 자르기 → 512px)
# 사용법: scripts/furniture-cutout.sh [이름 ...]   (없으면 art-src/furniture/*.png 전부)
# 원본은 art-src/furniture/ 에 그대로 두고, 게임에는 app/src/assets/furniture/<이름>.webp 만 들어간다.
set -e
cd "$(dirname "$0")/.."
mkdir -p app/src/assets/furniture
TMP=$(mktemp -d)
names=("$@")
[[ ${#names} -eq 0 ]] && names=(${(f)"$(ls art-src/furniture/*.png | xargs -n1 basename | sed 's/\.png$//')"})
for n in $names; do
  cp "art-src/furniture/$n.png" "$TMP/$n.png"
  swift scripts/cutout.swift "$TMP/$n.png" >/dev/null
  media/.venv/bin/python - "$TMP/$n.png" "app/src/assets/furniture/$n.webp" <<'PY'
import sys
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA")
r, g, b, a = im.split()
a = a.point(lambda v: 0 if v < 64 else v)  # 희미한 번짐은 완전히 투명하게
im.putalpha(a)
box = a.getbbox()
if box:
    im = im.crop(box)
im.thumbnail((512, 512))
im.save(out, "WEBP", quality=88, method=6)
print(out, im.size)
PY
done
rm -rf "$TMP"
