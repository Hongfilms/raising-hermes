"""
생성된 PNG 원본을 art-src/ 로 옮기고, 게임에는 가벼운 WebP만 남긴다.

사용법: uv run --with pillow python scripts/optimize-assets.py
- app/src/assets/**/*.png → art-src/**/*.png (원본 보관, 게임 번들에 포함되지 않음)
- 같은 자리에 크기를 줄인 .webp 생성 (캐릭터 512×768, 배경 최대 1600px)
"""
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
assets = root / "app/src/assets"
originals = root / "art-src"
MAX_SIZE = {"char": (512, 768)}
DEFAULT_MAX = (1600, 1600)

total_before = total_after = 0
for png in sorted(assets.rglob("*.png")):
    rel = png.relative_to(assets)
    keep = originals / rel
    keep.parent.mkdir(parents=True, exist_ok=True)
    total_before += png.stat().st_size
    png.replace(keep)

    image = Image.open(keep)
    image.thumbnail(MAX_SIZE.get(rel.parts[0], DEFAULT_MAX), Image.LANCZOS)
    out = assets / rel.with_suffix(".webp")
    image.save(out, "WEBP", quality=86, method=6)
    total_after += out.stat().st_size
    print(f"{rel} -> {out.name} ({out.stat().st_size // 1024}KB)")

print(f"total {total_before // 1024 // 1024}MB -> {total_after // 1024}KB")
