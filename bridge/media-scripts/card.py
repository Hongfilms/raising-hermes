# -*- coding: utf-8 -*-
"""시화 카드 — 그림 위에 제목과 시를 한글 글꼴로 얹는다. 표준입력 JSON → 한 줄 JSON."""
import json, os, sys, time

FONT = "/System/Library/Fonts/AppleSDGothicNeo.ttc"


def wrap(draw, text, font, width):
    lines = []
    for para in str(text).split("\n"):
        line = ""
        for ch in para:
            trial = line + ch
            if draw.textlength(trial, font=font) > width and line:
                lines.append(line)
                line = ch
            else:
                line = trial
        lines.append(line)
    return [l for l in lines][:12]


def main():
    req = json.load(sys.stdin)
    t0 = time.time()
    from PIL import Image, ImageDraw, ImageFont

    img = Image.open(req["image"]).convert("RGB")
    W, H = img.size
    draw = ImageDraw.Draw(img, "RGBA")
    title_font = ImageFont.truetype(FONT, max(28, W // 22))
    body_font = ImageFont.truetype(FONT, max(22, W // 30))
    pad = W // 14
    lines = wrap(draw, req.get("text", ""), body_font, W - pad * 2)
    line_h = int(body_font.size * 1.5)
    box_h = pad + title_font.size + 20 + line_h * len(lines) + pad // 2
    top = H - box_h
    draw.rectangle([0, top, W, H], fill=(20, 16, 30, 165))
    title = str(req.get("title", ""))[:40]
    draw.text((pad, top + pad // 2), title, font=title_font, fill=(255, 226, 150, 255))
    y = top + pad // 2 + title_font.size + 20
    for line in lines:
        draw.text((pad, y), line, font=body_font, fill=(255, 255, 255, 240))
        y += line_h
    sig = str(req.get("signature", ""))[:30]
    if sig:
        sw = draw.textlength(sig, font=body_font)
        draw.text((W - pad - sw, H - pad // 2 - body_font.size), sig, font=body_font, fill=(255, 226, 150, 200))
    img.save(req["out"])
    print(json.dumps({"ok": True, "file": req["out"], "took": round(time.time() - t0, 2)}))


try:
    main()
except Exception as e:
    print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
    sys.exit(1)
