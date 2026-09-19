# -*- coding: utf-8 -*-
"""스토리보드 시트 — 컷 그림들을 번호·제목·설명과 함께 한 장으로 묶는다. 표준입력 JSON → 한 줄 JSON."""
import json, sys, time

FONT = "/System/Library/Fonts/AppleSDGothicNeo.ttc"


def wrap(draw, text, font, width, max_lines):
    lines, line = [], ""
    for ch in str(text):
        trial = line + ch
        if draw.textlength(trial, font=font) > width and line:
            lines.append(line)
            line = ch
        else:
            line = trial
    if line:
        lines.append(line)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = lines[-1][:-1] + "…"
    return lines


def main():
    req = json.load(sys.stdin)
    t0 = time.time()
    from PIL import Image, ImageDraw, ImageFont

    shots = req["shots"]
    cols = int(req.get("columns") or 3)
    rows = (len(shots) + cols - 1) // cols
    first = Image.open(shots[0]["image"])
    cell_w = 420
    img_h = round(cell_w * first.height / first.width)
    pad, gap = 36, 24
    label_f = ImageFont.truetype(FONT, 22)
    cap_f = ImageFont.truetype(FONT, 17)
    title_f = ImageFont.truetype(FONT, 34)
    text_h = 30 + 3 * 24 + 12
    title = str(req.get("title") or "")
    top = pad + (title_f.size + 28 if title else 0)
    W = pad * 2 + cols * cell_w + (cols - 1) * gap
    H = top + rows * (img_h + text_h) + (rows - 1) * gap + pad
    sheet = Image.new("RGB", (W, H), (246, 242, 234))
    d = ImageDraw.Draw(sheet)
    if title:
        d.text((pad, pad), title, font=title_f, fill=(40, 34, 30))
    for i, s in enumerate(shots):
        r, c = divmod(i, cols)
        x = pad + c * (cell_w + gap)
        y = top + r * (img_h + text_h + gap)
        im = Image.open(s["image"]).convert("RGB")
        # 비율이 다른 컷은 가운데를 잘라 칸에 맞춘다
        scale = max(cell_w / im.width, img_h / im.height)
        im = im.resize((round(im.width * scale), round(im.height * scale)))
        l, t = (im.width - cell_w) // 2, (im.height - img_h) // 2
        sheet.paste(im.crop((l, t, l + cell_w, t + img_h)), (x, y))
        d.rectangle([x, y, x + cell_w - 1, y + img_h - 1], outline=(60, 52, 46), width=2)
        label = f"{i + 1:02d}" + (f" · {s['label']}" if s.get("label") else "")
        d.text((x, y + img_h + 8), label, font=label_f, fill=(40, 34, 30))
        for j, line in enumerate(wrap(d, s.get("caption") or "", cap_f, cell_w, 3)):
            d.text((x, y + img_h + 38 + j * 24), line, font=cap_f, fill=(96, 88, 80))
    sheet.save(req["out"])
    print(json.dumps({"ok": True, "took": round(time.time() - t0, 2), "file": req["out"]}))


try:
    main()
except Exception as e:
    print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
    sys.exit(1)
