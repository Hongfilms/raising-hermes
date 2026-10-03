#!/bin/zsh
# 🎞️ 움직임 그림 자르기 — 한 장에 네 칸(기본 · 깜빡임 · 날개 올림 · 날개 내림)으로 그린 그림을 프레임 넷으로 만든다.
# 사용법: scripts/sprite-split.sh [이름 ...]   (없으면 art-src/iso/anim/*.png 전부)
# 결과: app/src/assets/iso/anim/<이름>-0..3.webp (네 장이 같은 크기, 발끝과 몸 가운데가 같은 자리) + frames.json (방 안 크기 맞춤값)
set -e
cd "$(dirname "$0")/.."
mkdir -p app/src/assets/iso/anim
TMP=$(mktemp -d)
names=("$@")
if [[ ${#names} -eq 0 ]]; then for f in art-src/iso/anim/*.png; do names+=(${f:t:r}); done; fi
for n in $names; do
  # 1) 네 칸으로 자르고 2) 칸마다 배경을 지운다
  media/.venv/bin/python - "art-src/iso/anim/$n.png" "$TMP/$n" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size
for k, (cx, cy) in enumerate([(0, 0), (1, 0), (0, 1), (1, 1)]):
    im.crop((cx * w // 2, cy * h // 2, (cx + 1) * w // 2, (cy + 1) * h // 2)).save(f"{sys.argv[2]}-{k}.png")
PY
  for k in 0 1 2 3; do swift scripts/cutout.swift "$TMP/$n-$k.png" >/dev/null; done
  # 3) 흰 테두리를 걷어내고, 네 장을 발끝·다리 가운데 기준으로 겹쳐 같은 크기로 맞춘다
  media/.venv/bin/python - "$TMP/$n" "app/src/assets/iso/anim/$n" "app/src/assets/iso/$n.webp" "app/src/assets/iso/anim/frames.json" "$n" <<'PY'
import sys, json, os
from PIL import Image, ImageFilter
src, out, base, manifest, name = sys.argv[1:6]

def clean(im):
    a = im.split()[3]
    hard = a.point(lambda v: 255 if v > 200 else 0)
    core = hard.filter(ImageFilter.MinFilter(3))
    soft = core.filter(ImageFilter.GaussianBlur(0.8))
    inner = Image.new("RGBA", im.size, (0, 0, 0, 0)); inner.paste(im, mask=core)
    bleed = inner
    for _ in range(4):
        grown = bleed.filter(ImageFilter.MaxFilter(3)); grown.paste(bleed, mask=bleed.split()[3]); bleed = grown
    im = bleed.copy(); im.putalpha(soft)
    return im

frames, anchors = [], []
for k in range(4):
    im = clean(Image.open(f"{src}-{k}.png").convert("RGBA"))
    al = im.split()[3].point(lambda v: 255 if v > 60 else 0)
    x0, y0, x1, y1 = al.getbbox(); px = al.load()
    # 다리(아래 22%)의 가로 가운데와 발끝 — 날개가 움직여도 변하지 않는 기준
    legs = [x for y in range(int(y1 - (y1 - y0) * 0.22), y1) for x in range(x0, x1) if px[x, y]]
    frames.append(im); anchors.append((sum(legs) / len(legs), y1, (x0, y0, x1, y1)))
left = max(ax - b[0] for ax, ay, b in anchors); right = max(b[2] - ax for ax, ay, b in anchors); up = max(ay - b[1] for ax, ay, b in anchors)
W, H = int(left + right) + 2, int(up) + 2
outs = []
for im, (ax, ay, b) in zip(frames, anchors):
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    canvas.alpha_composite(im, (round(left - ax) + 1, round(H - 1 - ay)))
    outs.append(canvas)
k = min(1.0, 512 / max(W, H))
for i, c in enumerate(outs):
    c.resize((round(W * k), round(H * k)), Image.LANCZOS).save(f"{out}-{i}.webp", "WEBP", quality=90, method=6)
# 방 안에서 한 장짜리 그림과 같은 키로 보이게 하는 폭 배율
bw, bh = Image.open(base).size if os.path.exists(base) else (W, H)
data = json.load(open(manifest)) if os.path.exists(manifest) else {}
data[name] = {"frames": 4, "scale": round((bh / bw) * (W / H), 3)}
json.dump(data, open(manifest, "w"), indent=2, sort_keys=True); open(manifest, "a").write("\n")
print(name, (round(W * k), round(H * k)), data[name])
PY
done
rm -rf "$TMP"
