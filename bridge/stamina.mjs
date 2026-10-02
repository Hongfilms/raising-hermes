/**
 * ⚡ 체력 — 실제 사용 한도(ChatGPT 요금제의 5시간 창·주간 창)를 게임 체력으로 보여준다.
 * 주민들은 보호자의 ChatGPT 요금제를 함께 쓴다 → 주민의 체력은 곧 보호자가 ChatGPT·Codex에서 쓸 여유이기도 하다.
 * Hermes 자신의 사용량 조회(agent.account_usage)를 주민 프로필로 실행한다 — 토큰을 쓰지 않고, 로그인 정보는 Hermes 안에서만 쓰인다.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { profileDir } from './hermes.mjs'
import { residentInfo } from './village.mjs'
import { forgetWallet, wallet } from './openrouter.mjs'

const HERMES_AGENT_DIR = process.env.OMH_HERMES_AGENT_DIR ?? join(homedir(), '.hermes', 'hermes-agent')
const PYTHON = join(HERMES_AGENT_DIR, 'venv', 'bin', 'python')
const CACHE_MS = 60_000
const cache = new Map()

/** 체력이 이만큼 아래면 마을은 스스로 일하지 않는다 (보호자가 쓸 몫을 남긴다) */
export const VILLAGE_RESERVE = 15
/** 이만큼 아래면 주민이 지쳐 보이고, 큰 일을 시작하기 전에 한 번 더 묻는다 */
export const TIRED_AT = 15

const SCRIPT = `
import json
from agent.account_usage import fetch_account_usage
s = fetch_account_usage('openai-codex')
print(json.dumps(None if s is None else {
  'plan': s.plan,
  'unavailable': s.unavailable_reason,
  'windows': [{'label': w.label, 'used': w.used_percent, 'resetAt': w.reset_at.timestamp() if w.reset_at else None} for w in s.windows],
}))
`

const WINDOWS = {
  Session: { key: 'session', name: '지금 체력', hint: '5시간 단위로 회복' },
  Weekly: { key: 'weekly', name: '이번 주 체력', hint: '일주일 단위로 회복' },
}

function probe(profile) {
  return new Promise((done) => {
    if (!existsSync(PYTHON)) return done({ error: 'Hermes 설치 위치를 찾지 못했어요' })
    const env = { ...process.env, HERMES_HOME: profileDir(profile), NO_COLOR: '1' }
    delete env.PYTHONPATH
    delete env.PYTHONHOME
    const child = spawn(PYTHON, ['-c', SCRIPT], { cwd: HERMES_AGENT_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), 20_000)
    child.stdout.on('data', (d) => (out += d))
    child.on('error', (error) => {
      clearTimeout(timer)
      done({ error: String(error) })
    })
    child.on('close', () => {
      clearTimeout(timer)
      try {
        done(JSON.parse(out.trim().split('\n').pop()) ?? { error: '사용량 정보를 받지 못했어요' })
      } catch {
        done({ error: '사용량 정보를 읽지 못했어요' })
      }
    })
  })
}

/** 주민 한 명의 실제 체력 (1분 캐시, fresh면 새로 조회) */
export async function accountStamina(profile, { fresh = false } = {}) {
  const info = residentInfo(profile)
  if (info.provider === 'openrouter') return walletStamina(fresh)
  if (info.provider !== 'openai-codex') return { supported: false, reason: 'ChatGPT 로그인 두뇌에서만 실제 한도를 볼 수 있어요' }
  if (!info.loggedIn) return { supported: false, reason: '두뇌 로그인이 필요해요' }
  const hit = cache.get(profile)
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value
  const raw = await probe(profile)
  const value =
    raw.error || !Array.isArray(raw.windows)
      ? { supported: true, available: false, reason: raw.error ?? raw.unavailable ?? '사용량 정보를 받지 못했어요' }
      : {
          supported: true,
          available: true,
          plan: raw.plan ?? null,
          windows: raw.windows.map((w) => ({
            key: WINDOWS[w.label]?.key ?? String(w.label).toLowerCase(),
            name: WINDOWS[w.label]?.name ?? w.label,
            hint: WINDOWS[w.label]?.hint ?? '',
            usedPercent: w.used ?? null,
            remainingPercent: w.used == null ? null : Math.max(0, Math.round(100 - w.used)),
            resetAt: w.resetAt ? Math.round(w.resetAt * 1000) : null,
          })),
        }
  const remaining = (value.windows ?? []).map((w) => w.remainingPercent).filter((n) => n != null)
  value.stamina = remaining.length ? Math.min(...remaining) : null
  value.fetchedAt = Date.now()
  cache.set(profile, { at: Date.now(), value })
  return value
}

/**
 * 🌐 OpenRouter 두뇌의 체력 = 오늘 예산에서 남은 비율.
 * 기존 안전장치(확인된 체력이 40% 이상일 때만 자동 실행)가 그대로 돈에도 걸린다. 확인 못 하면 available:false → 자동 실행은 쉰다.
 */
async function walletStamina(fresh) {
  const w = await wallet({ fresh })
  if (!w.hasKey) return { supported: false, reason: 'OpenRouter 열쇠가 필요해요' }
  if (!w.known) return { supported: true, available: false, reason: w.error ?? '오늘 쓴 금액을 확인하지 못했어요', wallet: w }
  const tomorrow = new Date()
  tomorrow.setUTCHours(24, 0, 0, 0) // OpenRouter의 하루는 UTC 기준
  return {
    supported: true,
    available: true,
    plan: 'OpenRouter',
    windows: [{ key: 'daily', name: '오늘 예산', hint: `하루 $${w.dailyBudget} 안에서 써요`, usedPercent: 100 - w.remainingPercent, remainingPercent: w.remainingPercent, resetAt: tomorrow.getTime() }],
    stamina: w.remainingPercent,
    wallet: w,
    fetchedAt: Date.now(),
  }
}

export const forgetStamina = (profile) => (cache.delete(profile), forgetWallet())

/** 실행 전후 체력 차이 (창이 그사이 초기화됐으면 그 창은 뺀다) */
export function staminaDelta(before, after) {
  if (!before?.available || !after?.available) return null
  const out = {}
  for (const w of after.windows) {
    const b = before.windows.find((x) => x.key === w.key)
    if (!b || b.usedPercent == null || w.usedPercent == null || b.resetAt !== w.resetAt) continue
    const d = Math.round((w.usedPercent - b.usedPercent) * 10) / 10
    if (d >= 0) out[w.key] = d
  }
  return Object.keys(out).length ? out : null
}
