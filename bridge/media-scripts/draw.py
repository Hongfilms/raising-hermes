# -*- coding: utf-8 -*-
"""브릿지가 부르는 그림 그리기 — Z-Image-Turbo 4bit (mflux, 애플 실리콘 MLX). 표준입력 JSON → 한 줄 JSON."""
import json, os, subprocess, sys, time

MODEL = "filipstrand/Z-Image-Turbo-mflux-4bit"


def main():
    req = json.load(sys.stdin)
    t0 = time.time()
    exe = os.path.join(os.path.dirname(sys.executable), "mflux-generate-z-image-turbo")
    width = int(req.get("width") or req.get("size", 1024))
    height = int(req.get("height") or req.get("size", 1024))
    seed = int(req.get("seed", 0))
    cmd = [exe, "--model", MODEL, "--prompt", req["prompt"], "--width", str(width), "--height", str(height),
           "--steps", str(int(req.get("steps", 9))), "--seed", str(seed), "--output", req["out"]]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if p.returncode != 0 or not os.path.exists(req["out"]):
        raise RuntimeError((p.stderr or p.stdout).strip()[-300:] or f"exit {p.returncode}")
    print(json.dumps({"ok": True, "took": round(time.time() - t0, 2), "seed": seed, "file": req["out"]}))


try:
    main()
except Exception as e:
    print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
    sys.exit(1)
