"""테마 가구가 나무 가구와 같은 벽을 등지는지 살핀다 — 앞 모서리(바닥에 닿는 가장 아래 점)가 그림 폭의 어디쯤인지 비교.
사용법: media/.venv/bin/python scripts/iso-facing.py demon [cyber ...]"""
import sys, os
from PIL import Image
A = os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'assets', 'iso')
def front(path):
    al = Image.open(path).convert('RGBA').split()[3].point(lambda v: 255 if v > 60 else 0)
    box = al.getbbox(); px = al.load()
    xs = [x for y in range(box[3] - 4, box[3]) for x in range(al.width) if px[x, y]]
    return sum(xs) / len(xs) / al.width, al.width / al.height
for t in sys.argv[1:]:
    print(f'[{t}]  가구        나무(앞,가로/세로)   테마(앞,가로/세로)')
    for f in sorted(os.listdir(os.path.join(A, t))):
        n = f[:-5]; a, ar = front(os.path.join(A, n + '.webp')); b, br = front(os.path.join(A, t, f))
        warn = '  ← 방향 다름?' if (a < 0.5) != (b < 0.5) and abs(b - 0.5) > 0.06 else ''
        print(f'  {n:11s} {a:.2f} {ar:.2f}        {b:.2f} {br:.2f}{warn}')
