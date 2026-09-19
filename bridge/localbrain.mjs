/**
 * 🧠 로컬 학생 두뇌 — 이 컴퓨터의 Ollama 모델(기본 qwen3.5:9b)로 "도구가 필요 없는 일"을 한다:
 * 마을 대사, NPC 말, 짧은 요약. ChatGPT 한도를 쓰지 않는다.
 * - 모델이 없거나, 꺼져 있거나, 느리면 null을 돌려준다 → 부르는 쪽이 틀 문장으로 대신 (마을이 멈추지 않게)
 * - 한 번에 하나씩만 생성하고, 밀려 있으면 새 요청은 바로 포기한다
 * - 쓰고 나면 2분 뒤 메모리에서 내린다 (보호자의 다른 로컬 모델 작업과 겹치지 않게)
 * 실측(2026-09-17, M4 Pro 24GB · qwen3.5:9b): 구조화된 사실 354토큰 입력 → 대사 한 줄 약 8초(첫 로딩 포함), 초당 약 32토큰, 사실 밖 내용을 지어내지 않음.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { VILLAGE_DIR } from './village.mjs'

const OLLAMA = process.env.OMH_OLLAMA_URL ?? 'http://127.0.0.1:11434'
const FILE = join(VILLAGE_DIR, 'local-brain.json')
export const DEFAULT_LOCAL_MODEL = 'qwen3.5:9b'
const MAX_WAITING = 2
/** 한자(중국어) — 주민의 한국어 말에는 나오지 않아야 한다 */
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/

let tags = { at: 0, models: null }
let chain = Promise.resolve()
let waiting = 0
const stats = { calls: 0, ok: 0, fallback: 0, lastMs: null, lastError: null }

export function brainSettings() {
  let s = {}
  try {
    s = JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    // 처음
  }
  return { enabled: s.enabled !== false, model: typeof s.model === 'string' && s.model ? s.model : DEFAULT_LOCAL_MODEL }
}

export function saveBrainSettings(body) {
  const s = brainSettings()
  if (typeof body.enabled === 'boolean') s.enabled = body.enabled
  if (typeof body.model === 'string' && /^[\w.:/-]{1,80}$/.test(body.model)) s.model = body.model
  mkdirSync(VILLAGE_DIR, { recursive: true })
  writeFileSync(FILE, JSON.stringify(s, null, 2))
  tags.at = 0
  return s
}

async function installedModels() {
  if (Date.now() - tags.at < 30_000) return tags.models
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) })
    const j = await r.json()
    tags = { at: Date.now(), models: (j.models ?? []).map((m) => ({ name: m.name, size: m.size })) }
  } catch {
    tags = { at: Date.now(), models: null }
  }
  return tags.models
}

export async function brainStatus() {
  const s = brainSettings()
  const models = await installedModels()
  return { ...s, ollama: models !== null, installed: models ?? [], ready: s.enabled && !!models?.some((m) => m.name === s.model), stats: { ...stats } }
}

/** 구조화된 사실로 JSON 한 덩어리를 만든다. 못 만들면 null */
export async function thinkJson(prompt, { timeoutMs = 30_000, maxTokens = 220, temperature = 0.7 } = {}) {
  if (waiting >= MAX_WAITING) {
    stats.fallback++
    return null
  }
  waiting++
  const run = async () => {
    const status = await brainStatus()
    if (!status.ready) {
      stats.fallback++
      return null
    }
    const started = Date.now()
    stats.calls++
    const ask = async (text, temp) => {
      const r = await fetch(`${OLLAMA}/api/generate`, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: status.model,
          prompt: text,
          format: 'json',
          stream: false,
          think: false,
          keep_alive: '2m',
          options: { temperature: temp, num_ctx: 4096, num_predict: maxTokens },
        }),
      })
      return JSON.parse((await r.json()).response)
    }
    try {
      let parsed = await ask(prompt, temperature)
      // 작은 모델이 가끔 한국어 문장에 중국어를 섞는다 ("시험을没见过하므로") → 한 번 더, 그래도 섞이면 버린다
      if (HAN.test(JSON.stringify(parsed))) {
        stats.retried = (stats.retried ?? 0) + 1
        parsed = await ask(`${prompt}\n\n(중요: 모든 문장을 한국어로만 쓴다. 한자·중국어·일본어를 한 글자도 쓰지 않는다.)`, Math.max(0.3, temperature - 0.3))
        if (HAN.test(JSON.stringify(parsed))) throw new Error('한국어가 아닌 글자가 섞였어요')
      }
      stats.lastMs = Date.now() - started
      stats.ok++
      return parsed
    } catch (error) {
      stats.fallback++
      stats.lastError = String(error?.message ?? error).slice(0, 160)
      return null
    }
  }
  const next = chain.then(run, run)
  chain = next.catch(() => undefined)
  try {
    return await next
  } finally {
    waiting--
  }
}
