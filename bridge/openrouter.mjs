/**
 * 🌐 OpenRouter — 주민 두뇌를 여러 회사 모델로 (쓴 만큼 크레딧이 나간다).
 * - 열쇠는 보호자가 직접 파일에 넣는다: <마을 폴더>/openrouter.key (저장소 밖, 화면·기록·응답에 절대 내보내지 않는다)
 * - 브릿지는 OpenRouter 두뇌를 쓰는 주민을 실행할 때만 환경변수로 넘긴다 (Docker 격리 안으로는 전달되지 않는다)
 * - 돈이 나가는 길이라 "하루 예산"을 두고, 남은 예산을 체력(%)으로 바꿔 기존 자동 실행 안전장치(40% 미만이면 쉼)를 그대로 쓴다
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ROOT = process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes')
const DIR = process.env.OMH_VILLAGE_DIR ?? join(ROOT, 'ohmyhermes-village')
export const KEY_FILE = join(DIR, 'openrouter.key')
const SETTINGS_FILE = join(DIR, 'openrouter.json')
const API = process.env.OMH_OPENROUTER_URL ?? 'https://openrouter.ai/api/v1'

/** GPT는 평소엔 ChatGPT 로그인(구독 한도)으로 쓴다. OpenRouter의 GPT는 그 한도가 바닥났을 때의 예비 (보호자 결정 2026-10-02) */
/** 화면에서 고를 수 있는 두뇌 — 모두 도구 호출이 되는 모델. 값은 100만 토큰당 달러(입력/출력), 2026-10 기준 */
export const OR_BRAINS = [
  { id: 'inception/mercury-2.5', label: 'Mercury 2.5', maker: 'Inception', in: 0.04, out: 0.15, note: '아주 싸고 빨라요' },
  { id: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', maker: 'DeepSeek', in: 0.15, out: 0.6, note: '싸고 무난해요' },
  { id: 'openai/gpt-5.6-luna', label: 'GPT-5.6 루나 (예비)', maker: 'OpenAI', in: 0.2, out: 1.2, note: 'ChatGPT 한도가 바닥났을 때 크레딧으로' },
  { id: 'z-ai/glm-5.3-flashx', label: 'GLM 5.3 FlashX', maker: 'Z.ai', in: 0.37, out: 1.25, note: '긴 글을 잘 읽어요' },
  { id: 'google/gemini-3.8-flash', label: 'Gemini 3.8 Flash', maker: 'Google', in: 0.75, out: 3.75, note: '구글의 빠른 두뇌' },
  { id: 'anthropic/claude-haiku-4.5', label: 'Claude Haiku 4.5', maker: 'Anthropic', in: 1, out: 5, note: '꼼꼼하고 글이 좋아요' },
  { id: 'qwen/qwen3.8-max-0902', label: 'Qwen 3.8 Max', maker: 'Alibaba', in: 2, out: 6, note: '가장 힘이 세지만 비싸요' },
  { id: 'nex-agi/nex-n2.5-pro:free', label: 'Nex N2.5 Pro (무료)', maker: 'Nex AGI', in: 0, out: 0, free: true, note: '무료 — 느리거나 막힐 수 있고, 내용이 학습에 쓰일 수 있어요' },
]
export const isOpenRouterBrain = (id) => OR_BRAINS.some((b) => b.id === id)

/** 열쇠 읽기 — 모양이 맞을 때만. 값은 이 모듈 밖으로 hermes 실행 환경변수로만 나간다 */
export function readKey() {
  try {
    const key = readFileSync(KEY_FILE, 'utf8').trim()
    return /^sk-or-[\w-]{20,}$/.test(key) ? key : null
  } catch {
    return null
  }
}
export const hasKey = () => !!readKey()

/** 열쇠 파일 상태 (값은 주지 않는다) */
export function keyStatus() {
  if (!existsSync(KEY_FILE)) return { file: KEY_FILE, state: 'missing' }
  if (!readKey()) return { file: KEY_FILE, state: 'invalid' }
  let loose = false
  try {
    loose = (statSync(KEY_FILE).mode & 0o077) !== 0
  } catch {}
  return { file: KEY_FILE, state: 'ready', loose }
}

const DEFAULTS = { dailyBudget: 1 }
export function settings() {
  try {
    const s = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'))
    return { dailyBudget: Math.min(50, Math.max(0.1, Number(s.dailyBudget) || DEFAULTS.dailyBudget)) }
  } catch {
    return { ...DEFAULTS }
  }
}
export function saveSettings(change) {
  const next = { dailyBudget: Math.min(50, Math.max(0.1, Number(change?.dailyBudget) || settings().dailyBudget)) }
  mkdirSync(DIR, { recursive: true })
  writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2))
  cache = null
  return next
}

let cache = null
/** 지갑 — 오늘 쓴 돈과 남은 예산. 확인하지 못하면 known:false (자동 실행은 쉰다) */
export async function wallet({ fresh = false } = {}) {
  const key = readKey()
  const { dailyBudget } = settings()
  if (!key) return { hasKey: false, known: false, dailyBudget, key: keyStatus() }
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.value
  let value
  try {
    const res = await fetch(`${API}/key`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(res.status === 401 ? '열쇠가 거절됐어요 (만료됐거나 잘못된 열쇠)' : `OpenRouter 응답 ${res.status}`)
    const d = (await res.json())?.data ?? {}
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const spentToday = num(d.usage_daily)
    const left = num(d.limit_remaining)
    const remaining = spentToday == null ? null : Math.max(0, dailyBudget - spentToday)
    value = {
      hasKey: true,
      known: spentToday != null,
      dailyBudget,
      spentToday,
      spentTotal: num(d.usage),
      creditLeft: left, // 열쇠에 한도를 걸어 둔 경우에만 온다
      freeTier: d.is_free_tier === true,
      remainingPercent: remaining == null ? null : Math.round((Math.min(remaining, left ?? Infinity) / dailyBudget) * 100),
      key: keyStatus(),
    }
  } catch (error) {
    value = { hasKey: true, known: false, dailyBudget, error: error?.message ?? String(error), key: keyStatus() }
  }
  cache = { at: Date.now(), value }
  return value
}
export const forgetWallet = () => (cache = null)
