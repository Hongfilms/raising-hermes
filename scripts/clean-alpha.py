"""
캐릭터 스프라이트의 희미한 빛 번짐(halo)을 지운다.
생성 이미지는 윤곽 바깥에 알파값이 낮은 glow가 남아 어두운 방 테마에서 뿌옇게 보인다.

사용법: uv run --with pillow python scripts/clean-alpha.py [파일 ...]
인자가 없으면 app/src/assets/char/*.png 전체를 처리한다.
"""
import sys
from pathlib import Path

from PIL import Image

THRESHOLD = 64  # 이보다 투명한 픽셀은 완전히 투명하게

root = Path(__file__).resolve().parent.parent
files = [Path(f) for f in sys.argv[1:]] or sorted((root / "app/src/assets/char").glob("*.png"))

for path in files:
    im = Image.open(path).convert("RGBA")
    r, g, b, a = im.split()
    a = a.point(lambda v: 0 if v < THRESHOLD else (255 if v > 240 else v))
    Image.merge("RGBA", (r, g, b, a)).save(path, optimize=True)
    print(f"cleaned {path}")
