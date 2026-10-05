/**
 * 🧭 Jev 길잡이 — OpenRouter의 결정 모델(TypeSafe Jev)에게 "어디로 보낼까 · 위험한가"를 묻는다.
 *
 * Jev는 글을 쓰지 않고 답만 고른다(예/아니오 · 여럿 중 하나 · 점수) — 빠르고 아주 싸다(입력 토큰만 계산, 결정 한 번에 $0.00002쯤).
 * 쓰는 곳:
 *   1) 대화 길잡이: 이 말이 가벼운 수다인가, 주민의 진짜 두뇌·도구가 필요한 일인가
 *   2) 전령: 받는곳에 들어온 일이 어느 분야인가, 그리고 조심해야 할 일인가(결제·삭제·보내기·로그인) → 조심할 일은 알아서 시작하지 않는다
 * Jev가 꺼져 있거나 답이 늦으면(3초) 원래의 규칙·이 컴퓨터 두뇌가 그대로 판단한다 — Jev 없이도 전부 동작한다.
 * 알아 둘 것: Jev에게 물으려면 그 말이 OpenRouter(TypeSafe)로 나간다. 그래서 켜고 끌 수 있다.
 * 요청 모양은 OpenRouter 문서(POST /api/alpha/decisions: model · state · questions{type, instructions, criteria})를 따른다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { hasKey, readKey } from './openrouter.mjs'

const DIR = process.env.OMH_VILLAGE_DIR ?? join(process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes'), 'ohmyhermes-village')
const FILE = join(DIR, 'jev.json')
const API = process.env.OMH_JEV_URL ?? 'https://openrouter.ai/api/alpha/decisions'
export const JEV_MODEL = 'typesafe/jev-1.13'

function read() {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    return {}
  }
}
function write(d) {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(FILE, JSON.stringify(d, null, 2))
}
const today = () => new Date().toLocaleDateString('sv-SE')

/** 켜짐 여부와 오늘 쓴 양 */
export function jevStatus() {
  const d = read()
  const day = d.day === today() ? d : { calls: 0, usd: 0, misses: 0 }
  return { enabled: d.enabled !== false, hasKey: hasKey(), ready: d.enabled !== false && hasKey(), calls: day.calls ?? 0, usd: Math.round((day.usd ?? 0) * 1e6) / 1e6, misses: day.misses ?? 0, lastError: d.lastError ?? null }
}
export function saveJev(body) {
  const d = read()
  if (typeof body?.enabled === 'boolean') d.enabled = body.enabled
  write(d)
  return jevStatus()
}
function count({ usd = 0, miss = false, error = null }) {
  const d = read()
  const fresh = d.day === today() ? d : { ...d, day: today(), calls: 0, usd: 0, misses: 0 }
  write({ ...fresh, calls: (fresh.calls ?? 0) + (miss ? 0 : 1), usd: (fresh.usd ?? 0) + usd, misses: (fresh.misses ?? 0) + (miss ? 1 : 0), lastError: error })
}

/**
 * Jev에게 묻는다. 답을 못 받으면 null (부르는 쪽이 원래 방법으로 판단한다).
 * @param {object|string} state 판단할 거리 (대화 한마디, 파일 이름과 내용…)
 * @param {object} questions { 이름: { type: 'noul'|'choice'|'score', instructions, criteria } }
 */
export async function decide(state, questions, { timeoutMs = 3000 } = {}) {
  if (!jevStatus().ready) return null
  const key = readKey()
  if (!key) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Oh My Hermes' },
      body: JSON.stringify({ model: JEV_MODEL, state, questions }),
      signal: ctrl.signal,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.answers) {
      count({ miss: true, error: String(data?.error?.message ?? data?.error ?? `HTTP ${res.status}`).slice(0, 160) })
      return null
    }
    count({ usd: Number(data.usage?.cost) || 0 })
    return { answers: data.answers, usage: data.usage ?? null }
  } catch (error) {
    count({ miss: true, error: error?.name === 'AbortError' ? '답이 늦어서 기다리지 않았어요' : String(error?.message ?? error).slice(0, 160) })
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** 💬 이 말은 주민의 진짜 두뇌·도구가 필요한가 (0~1, 못 물었으면 null) */
export async function needsRealBrain(message) {
  const out = await decide(
    { message: String(message).slice(0, 600) },
    {
      work: {
        type: 'noul',
        instructions: 'A guardian is talking to their AI agent. Does answering this message need real work — tools, files, web search, drawing an image, remembering facts about the guardian, or careful multi-step thinking — rather than a light friendly chat?',
        criteria: {
          true: 'The message asks to find, make, write, draw, check, calculate, plan, summarize, remember or do something, or needs facts the agent must look up.',
          false: 'A greeting, small talk, thanks, a feeling, or a short casual question that a friendly reply can answer without doing anything.',
        },
      },
    },
  )
  const p = out?.answers?.work?.noul
  return typeof p === 'number' ? p : null
}

/** 🕊️ 받는곳에 들어온 일: 어느 분야인가 + 조심해야 할 일인가. 못 물었으면 null */
export async function judgeRequest(name, body, domains) {
  const out = await decide(
    { file_name: String(name).slice(0, 120), content: String(body ?? '').slice(0, 1200) },
    {
      domain: { type: 'choice', instructions: 'Which kind of work is this request?', criteria: domains },
      risky: {
        type: 'noul',
        instructions: 'Would doing this request involve something that should never start without the guardian approving it first?',
        criteria: {
          true: 'It asks to pay or buy, send a message or email, post publicly, delete or overwrite files, log in or use passwords and keys, or change system settings.',
          false: 'It only asks to read, research, write, plan, draw, or code inside the work folder.',
        },
      },
    },
  )
  if (!out) return null
  const d = out.answers.domain
  return { domain: d?.choice ?? null, confidence: typeof d?.confidence === 'number' ? d.confidence : null, risk: typeof out.answers.risky?.noul === 'number' ? out.answers.risky.noul : null }
}
