/**
 * 🎨🔊 로컬 미디어 창구 — 이 컴퓨터에서 도는 그림·목소리 모델을 주민에게 빌려 준다 (ChatGPT 한도 0).
 *
 * - 그림: Z-Image-Turbo 4bit (mflux·MLX, 베이스 모델 Apache 2.0) — 9스텝, 768px 약 70초, 메모리 약 7.6GB. 최종 결과물에 더 좋은 그림이 필요하면
 *   주민이 Hermes의 image_gen(gpt-image-2)을 쓰면 된다. 무엇을 쓸지는 상황에 따라 주민이 고른다.
 * - 목소리: Supertonic 3 (ONNX, 한국어 포함 31개 언어) — CPU에서 실시간의 6배 속도.
 *
 * 주민은 격리된 컨테이너 안에 살아서 모델 파일에 직접 닿지 못한다. 그래서 브릿지가 창구가 되고,
 * 컨테이너에서는 **한 번 쓰는 열쇠(토큰)** 로 이 창구만 부를 수 있다 (열쇠는 그 작업 폴더에만 쓴다).
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = process.env.OMH_MEDIA_DIR ?? join(process.cwd(), 'media')
const PY = join(ROOT, '.venv', 'bin', 'python')
const TTS_MODEL = join(ROOT, 'models', 'supertonic-3')
/** mflux가 받아 둔 4bit 모델 (HF 캐시, Data02) */
const IMAGE_MODEL = join(ROOT, 'hf', 'hub', 'models--filipstrand--Z-Image-Turbo-mflux-4bit')
/** 파이썬 스크립트는 코드라서 git에 있는 bridge/media-scripts 에 둔다 (모델·가상환경만 media/) */
const SCRIPTS = fileURLToPath(new URL('./media-scripts/', import.meta.url))
export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5']
const MAX_TEXT = 2000
const MAX_PROMPT = 800

export function mediaStatus() {
  return {
    python: existsSync(PY),
    tts: { ready: existsSync(TTS_MODEL), model: 'supertonic-3', voices: VOICES },
    image: { ready: existsSync(IMAGE_MODEL), model: 'Z-Image-Turbo 4bit (mflux)' },
    dir: ROOT,
  }
}

/** 파이썬 한 번 돌리기 (오래 걸리는 그림도 있으니 넉넉히) */
function runPython(script, payload, { timeoutMs = 10 * 60_000 } = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(PY, [join(SCRIPTS, script)], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, HF_HOME: join(ROOT, 'hf'), PYTHONUNBUFFERED: '1' } })
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('close', (code) => {
      clearTimeout(timer)
      const line = out.split('\n').reverse().find((l) => l.trim().startsWith('{'))
      if (code === 0 && line) {
        try {
          return resolvePromise(JSON.parse(line))
        } catch {
          // 아래에서 실패로 처리
        }
      }
      resolvePromise({ ok: false, error: (err || out).trim().slice(-400) || `종료 코드 ${code}` })
    })
    child.stdin.end(JSON.stringify(payload))
  })
}

const clean = (text, max) => String(text ?? '').replace(/\u0000/g, '').trim().slice(0, max)

/** 결과 파일은 반드시 허락된 폴더 안에만 쓴다 */
function safeOut(dir, name) {
  const base = resolve(dir)
  const full = resolve(base, name)
  if (!full.startsWith(base + '/')) throw new Error('결과를 그 위치에 쓸 수 없어요')
  mkdirSync(dirname(full), { recursive: true })
  return full
}

export async function speak({ text, voice = 'F1', dir, name = 'voice.wav', speed = 1.05, lang = 'ko' }) {
  if (!existsSync(TTS_MODEL)) throw new Error('목소리 모델이 아직 없어요')
  const body = clean(text, MAX_TEXT)
  if (!body) throw new Error('읽을 글이 비어 있어요')
  const out = safeOut(dir, name)
  const r = await runPython('tts.py', {
    text: body,
    voice: VOICES.includes(voice) ? voice : 'F1',
    speed: Math.min(1.6, Math.max(0.7, Number(speed) || 1.05)),
    lang: /^[a-z]{2}$/.test(lang) ? lang : 'ko',
    model_dir: TTS_MODEL,
    out,
  }, { timeoutMs: 4 * 60_000 })
  if (!r.ok) throw new Error(`목소리를 만들지 못했어요: ${r.error}`)
  return { file: out, seconds: r.seconds, took: r.took, voice }
}

export async function draw({ prompt, dir, name = 'image.png', steps = 9, size = 1024, seed }) {
  if (!existsSync(IMAGE_MODEL)) throw new Error('그림 모델이 아직 없어요')
  const body = clean(prompt, MAX_PROMPT)
  if (!body) throw new Error('무엇을 그릴지 적어 주세요')
  const out = safeOut(dir, name)
  const r = await runPython('draw.py', {
    prompt: body,
    steps: Math.min(16, Math.max(4, Number(steps) || 9)),
    size: [768, 1024, 1280].includes(Number(size)) ? Number(size) : 1024,
    seed: Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31),
    model_dir: IMAGE_MODEL,
    out,
  })
  if (!r.ok) throw new Error(`그림을 그리지 못했어요: ${r.error}`)
  return { file: out, took: r.took, seed: r.seed }
}

/** 시화 카드 — 그림 위에 제목과 시(글)를 얹는다 */
export async function card({ image, title, text, signature, dir, name = 'card.png' }) {
  const out = safeOut(dir, name)
  const src = safeOut(dir, image)
  if (!existsSync(src)) throw new Error('카드에 쓸 그림이 없어요')
  const r = await runPython('card.py', { image: src, title: clean(title, 40), text: clean(text, 600), signature: clean(signature, 30), out }, { timeoutMs: 60_000 })
  if (!r.ok) throw new Error(`카드를 만들지 못했어요: ${r.error}`)
  return { file: out }
}

/** 장면(그림 + 목소리 + 자막)을 이어 붙여 mp4 한 편 — 이 맥의 ffmpeg로 (컨테이너에는 ffmpeg가 없다) */
export async function render({ scenes, dir, name = 'video.mp4' }) {
  const list = (Array.isArray(scenes) ? scenes : []).slice(0, 20).map((s) => ({
    image: String(s?.image ?? ''),
    audio: s?.audio ? String(s.audio) : null,
    caption: clean(s?.caption, 120),
    seconds: Number(s?.seconds) || null,
  }))
  if (!list.length || list.some((s) => !s.image)) throw new Error('장면마다 그림 파일이 있어야 해요')
  safeOut(dir, name)
  const r = await runPython('render.py', { dir: resolve(dir), scenes: list, name: String(name).replace(/[^\w.-]/g, '_') }, { timeoutMs: 8 * 60_000 })
  if (!r.ok) throw new Error(`영상을 만들지 못했어요: ${r.error}`)
  return { file: r.file, seconds: r.seconds, scenes: r.scenes, took: r.took }
}

// ── 컨테이너에서 쓰는 한 번짜리 열쇠 ──

const keys = new Map()

/** 이 작업(폴더) 동안만 쓸 수 있는 열쇠 — 결과는 그 폴더에만 쓰인다 */
export function grantKey(dir, { ttlMs = 30 * 60_000, uses = 20 } = {}) {
  const token = randomUUID().replace(/-/g, '')
  keys.set(token, { dir: resolve(dir), until: Date.now() + ttlMs, left: uses })
  for (const [k, v] of keys) if (v.until < Date.now()) keys.delete(k)
  return token
}

export function useKey(token) {
  const k = keys.get(String(token ?? ''))
  if (!k) throw new Error('열쇠가 올바르지 않아요')
  if (k.until < Date.now()) {
    keys.delete(token)
    throw new Error('열쇠가 만료됐어요')
  }
  if (k.left <= 0) throw new Error('이 작업에서 쓸 수 있는 횟수를 다 썼어요')
  k.left -= 1
  return k
}

export const revokeKey = (token) => keys.delete(String(token ?? ''))

/** 주민에게 주는 안내문 (수업·의뢰 프롬프트에 붙인다) */
export function mediaGuide(token, containerDir) {
  const status = mediaStatus()
  if (!token || (!status.tts.ready && !status.image.ready)) return ''
  const url = `http://host.docker.internal:${process.env.OMH_BRIDGE_PORT ?? 8787}/api/media`
  return `
[이 컴퓨터의 무료 도구 — 사용 한도를 쓰지 않는다]
그림은 이 순서로 고른다 (위 그림 안내보다 이 규칙이 먼저다):
  1) 시안·연습·장면 여러 장·영상용 그림 → 무조건 아래 무료 그림 도구
  2) 무료 그림으로 요구(정확한 글자, 아주 복잡한 구성, 최종 표지 한 장)를 못 맞출 때만 image_gen(유료)을 한 장 쓴다
  3) 어떤 도구를 왜 골랐는지 결과 메모에 한 줄 적는다
${status.image.ready ? `- 그림(로컬, 몇십 초): curl -s -X POST ${url}/draw -H 'content-type: application/json' -d '{"key":"${token}","prompt":"영어로 쓴 그림 설명","name":"scene1.png"}'
  · 연습·여러 장·시안은 이걸 쓴다. 최종 한 장을 더 좋게 뽑아야 할 때만 image_gen(유료)을 쓴다.` : ''}
${status.tts.ready ? `- 목소리(로컬, 빠름): curl -s -X POST ${url}/speak -H 'content-type: application/json' -d '{"key":"${token}","text":"읽을 한국어 문장","voice":"F1","name":"narration.wav"}'
  · 목소리는 F1~F5(여성) M1~M5(남성) 중에 고른다.` : ''}
- 영상(로컬, 몇 초): curl -s -X POST ${url}/video -H 'content-type: application/json' -d '{"key":"${token}","name":"video.mp4","scenes":[{"image":"scene1.png","audio":"scene1.wav","caption":"자막 한 줄"}]}'
  · 장면마다 그림 파일(필수)·목소리 파일(있으면 그 길이만큼 보여 줌, 없으면 "seconds")·자막을 준다. 파일은 모두 작업 폴더 안의 이름만 쓴다.
- 만들어진 파일은 지금 작업 폴더(${containerDir})에 저장된다. 응답의 "file"이 파일 이름이다.
- 이 열쇠는 이 작업에서만, 횟수 제한 안에서만 쓸 수 있다.
`
}
