# -*- coding: utf-8 -*-
"""브릿지가 부르는 영상 만들기 — 장면(그림 + 목소리 + 자막)을 이어 붙여 mp4 한 편.

이 맥의 ffmpeg에는 자막 필터가 없어서, 자막은 Pillow로 그림 위에 한글 글꼴로 직접 그려 넣는다.
장면마다 천천히 다가가는 움직임(zoompan)을 주고, 목소리 길이만큼 보여 준다.
표준입력 JSON → 한 줄 JSON.
"""
import json, os, subprocess, sys, tempfile, time

FONT = "/System/Library/Fonts/AppleSDGothicNeo.ttc"
W, H, FPS = 1280, 720, 30


def probe_seconds(path):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path], capture_output=True, text=True)
    try:
        return float(p.stdout.strip())
    except ValueError:
        return 0.0


def wrap(draw, text, font, width):
    """한국어는 띄어쓰기가 적어서 글자 단위로 줄을 나눈다."""
    lines, line = [], ""
    for ch in text:
        trial = line + ch
        if draw.textlength(trial, font=font) > width and line:
            lines.append(line)
            line = ch
        else:
            line = trial
    if line:
        lines.append(line)
    return lines[:3]


def make_frame(src, caption, out):
    from PIL import Image, ImageDraw, ImageFont

    img = Image.open(src).convert("RGB")
    # 화면(16:9)을 꽉 채우도록 잘라 맞춘다
    scale = max(W / img.width, H / img.height)
    img = img.resize((int(img.width * scale) + 1, int(img.height * scale) + 1))
    left, top = (img.width - W) // 2, (img.height - H) // 2
    img = img.crop((left, top, left + W, top + H))
    if caption:
        draw = ImageDraw.Draw(img, "RGBA")
        font = ImageFont.truetype(FONT, 40)
        lines = wrap(draw, caption.strip(), font, W - 160)
        box_h = 30 + len(lines) * 54
        draw.rectangle([0, H - box_h - 30, W, H], fill=(0, 0, 0, 150))
        for i, line in enumerate(lines):
            tw = draw.textlength(line, font=font)
            draw.text(((W - tw) / 2, H - box_h - 10 + i * 54), line, font=font, fill=(255, 255, 255, 255))
    img.save(out)


def main():
    req = json.load(sys.stdin)
    t0 = time.time()
    base = os.path.realpath(req["dir"])

    def inside(name):
        full = os.path.realpath(os.path.join(base, os.path.basename(str(name))))
        if not full.startswith(base + os.sep) or not os.path.exists(full):
            raise FileNotFoundError(f"파일이 없어요: {name}")
        return full

    scenes = req["scenes"][:20]
    if not scenes:
        raise ValueError("장면이 없어요")
    out = os.path.join(base, os.path.basename(req.get("name") or "video.mp4"))
    total = 0.0
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for i, s in enumerate(scenes):
            frame = os.path.join(tmp, f"f{i}.png")
            make_frame(inside(s["image"]), str(s.get("caption") or "")[:120], frame)
            audio = inside(s["audio"]) if s.get("audio") else None
            dur = (probe_seconds(audio) + 0.5) if audio else float(s.get("seconds") or 4)
            dur = max(1.5, min(dur, 60))
            total += dur
            frames = int(dur * FPS)
            part = os.path.join(tmp, f"p{i}.mp4")
            # 천천히 다가가기 (Ken Burns)
            vf = f"scale={W*2}:{H*2},zoompan=z='min(zoom+0.0008,1.12)':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={W}x{H}:fps={FPS}"
            cmd = ["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-t", f"{dur:.2f}", "-i", frame]
            cmd += ["-i", audio] if audio else ["-f", "lavfi", "-t", f"{dur:.2f}", "-i", "anullsrc=r=44100:cl=stereo"]
            cmd += ["-vf", vf, "-t", f"{dur:.2f}", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", str(FPS),
                    "-c:a", "aac", "-ar", "44100", "-ac", "2", "-shortest", part]
            p = subprocess.run(cmd, capture_output=True, text=True)
            if p.returncode != 0:
                raise RuntimeError(p.stderr.strip()[-300:])
            parts.append(part)
        listing = os.path.join(tmp, "list.txt")
        with open(listing, "w") as f:
            f.writelines(f"file '{p}'\n" for p in parts)
        p = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listing, "-c", "copy", out], capture_output=True, text=True)
        if p.returncode != 0:
            raise RuntimeError(p.stderr.strip()[-300:])
    print(json.dumps({"ok": True, "file": out, "seconds": round(total, 1), "scenes": len(scenes), "took": round(time.time() - t0, 2)}))


try:
    main()
except Exception as e:
    print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
    sys.exit(1)
