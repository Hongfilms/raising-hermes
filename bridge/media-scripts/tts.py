# -*- coding: utf-8 -*-
"""브릿지가 부르는 목소리 만들기 — 표준입력으로 JSON을 받고 한 줄 JSON을 돌려준다."""
import json, sys, time
import numpy as np


def main():
    req = json.load(sys.stdin)
    t0 = time.time()
    from supertonic import TTS

    tts = TTS(model="supertonic-3", model_dir=req["model_dir"], auto_download=False)
    style = tts.get_voice_style(req.get("voice", "F1"))
    wav, dur = tts.synthesize(req["text"], style, speed=float(req.get("speed", 1.05)), lang=req.get("lang", "ko"))
    tts.save_audio(wav, req["out"])
    seconds = float(np.sum(np.asarray(dur))) if np.asarray(dur).size else 0.0
    print(json.dumps({"ok": True, "seconds": round(seconds, 2), "took": round(time.time() - t0, 2), "file": req["out"]}))


try:
    main()
except Exception as e:  # 실패해도 브릿지가 이유를 읽을 수 있게
    print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
    sys.exit(1)
