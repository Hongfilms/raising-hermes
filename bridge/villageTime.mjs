/**
 * 마을 시간 — 주민들이 정해진 시각에 깨어나 게시판 의뢰를 처리하거나 마을 일기를 쓴다.
 * 스케줄러는 브릿지 프로세스 안에서 돈다 (Hermes cron은 게이트웨이를 쓰므로, 사용자의 다른 에이전트 시스템과 섞이지 않게 쓰지 않는다).
 * 브릿지가 꺼져 있으면 마을도 잠든다.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { oneshot } from './hermes.mjs'
import { snapshot } from './growth.mjs'
import { VILLAGE_DIR, QUEST_ROLES, addNews, news, residentInfo, residentName, residentProfiles } from './village.mjs'

const SCHEDULE_FILE = join(VILLAGE_DIR, 'schedule.json')
const BOARD_FILE = join(VILLAGE_DIR, 'board.json')
const LEDGER_FILE = join(VILLAGE_DIR, 'ledger.json')

const readJson = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}
const writeJson = (file, value) => {
  mkdirSync(VILLAGE_DIR, { recursive: true })
  writeFileSync(file, JSON.stringify(value, null, 2))
}

// ── 시간표 ──
export const DEFAULT_SCHEDULE = { enabled: false, wakeTimes: ['09:00', '13:00', '19:00'], dailyTokenBudget: 300_000, diary: true }

export function getSchedule() {
  const { lastFired: _l, ...saved } = readJson(SCHEDULE_FILE, {})
  return { ...DEFAULT_SCHEDULE, ...saved }
}

export const lastFired = () => readJson(SCHEDULE_FILE, {}).lastFired ?? {}

export function updateSchedule(patch) {
  const current = { ...DEFAULT_SCHEDULE, ...readJson(SCHEDULE_FILE, {}) }
  const next = { ...current }
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled
  if (typeof patch.diary === 'boolean') next.diary = patch.diary
  if (patch.dailyTokenBudget !== undefined) {
    const n = Number(patch.dailyTokenBudget)
    if (!Number.isFinite(n) || n < 50_000 || n > 2_000_000) throw new Error('하루 예산은 5만~200만 토큰 사이로 정해 주세요')
    next.dailyTokenBudget = Math.round(n)
  }
  if (patch.wakeTimes !== undefined) {
    const times = [...new Set((Array.isArray(patch.wakeTimes) ? patch.wakeTimes : []).map(String))]
    if (!times.length || times.length > 6 || !times.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) {
      throw new Error('깨어나는 시각은 HH:MM 형식으로 1~6개까지 정할 수 있어요')
    }
    next.wakeTimes = times.sort()
  }
  writeJson(SCHEDULE_FILE, next)
  return getSchedule()
}

export const markFired = (hm, day) => writeJson(SCHEDULE_FILE, { ...readJson(SCHEDULE_FILE, {}), lastFired: { ...lastFired(), [hm]: day } })

const pad = (n) => String(n).padStart(2, '0')
export const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const todayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function nextWake(schedule = getSchedule(), now = new Date()) {
  if (!schedule.enabled) return null
  const current = hhmm(now)
  const today = schedule.wakeTimes.find((t) => t > current)
  return today ? { day: 'today', time: today } : { day: 'tomorrow', time: schedule.wakeTimes[0] }
}

// ── 하루 체력 (토큰 사용 기록) ──
/**
 * 최근 며칠 동안 일의 종류별 평균 토큰, 그리고 토큰 100만 개당 실제 체력(사용 한도 %) 소모.
 * 체력 소모는 실행 전후 한도 차이로 잰 값이라 보호자가 같은 시간에 ChatGPT를 쓰면 섞인다 — 추정치.
 */
export function ledgerStats(days = 14) {
  const all = readJson(LEDGER_FILE, {})
  const keys = Object.keys(all).sort().slice(-days)
  const byKind = {}
  const quota = { session: 0, weekly: 0, tokens: 0, samples: 0 }
  for (const k of keys) {
    for (const r of all[k].runs ?? []) {
      const label = String(r.label ?? '')
      const kind = r.kind === 'lesson' ? (label.includes('📮') ? 'work' : label.includes('📊') ? 'exam' : 'lesson') : r.kind
      const b = (byKind[kind] ??= { runs: 0, tokens: 0 })
      b.runs += 1
      b.tokens += r.tokens
      if (r.quota && r.tokens >= 10_000) {
        quota.samples += 1
        quota.tokens += r.tokens
        quota.session += r.quota.session ?? 0
        quota.weekly += r.quota.weekly ?? 0
      }
    }
  }
  for (const b of Object.values(byKind)) b.avg = Math.round(b.tokens / b.runs)
  const perMillion = (v) => Math.round((v / quota.tokens) * 1e6 * 10) / 10
  return {
    days: keys.length,
    byKind,
    quotaPerMillion: quota.samples ? { session: perMillion(quota.session), weekly: perMillion(quota.weekly), samples: quota.samples } : null,
  }
}

export function ledgerToday() {
  return readJson(LEDGER_FILE, {})[todayKey()] ?? { tokens: 0, runs: [] }
}

export function spend(kind, tokens, label, extra = {}) {
  const n = Number(tokens)
  if (!Number.isFinite(n) || n <= 0) return
  const all = readJson(LEDGER_FILE, {})
  const key = todayKey()
  const day = all[key] ?? { tokens: 0, runs: [] }
  day.tokens += n
  day.runs = [...day.runs, { at: Date.now(), kind, tokens: n, label: String(label ?? '').slice(0, 80), ...extra }].slice(-200)
  all[key] = day
  // 최근 30일만 보관
  const keep = Object.keys(all).sort().slice(-30)
  writeJson(LEDGER_FILE, Object.fromEntries(keep.map((k) => [k, all[k]])))
}

/** 의뢰 예상 비용 (실측 기반 대략치: 빠른 조사 약 9만, 파일 기반 단계 약 7만) */
export const STEP_ESTIMATE = { research: { quick: 90_000, deep: 250_000 }, other: 70_000 }
export const estimateQuest = (quest) =>
  quest.steps.reduce((sum, s) => sum + (QUEST_ROLES[s.role]?.domain === 'research' ? STEP_ESTIMATE.research[quest.depth] ?? STEP_ESTIMATE.research.quick : STEP_ESTIMATE.other), 0)

// ── 게시판 (다음 마을 시간에 처리할 의뢰) ──
export const listBoard = () => readJson(BOARD_FILE, [])

export function postToBoard(quest) {
  const item = { ...quest, status: 'pending', postedAt: Date.now(), rewarded: false }
  writeJson(BOARD_FILE, [...listBoard(), item].slice(-50))
  return item
}

export function updateBoardItem(id, patch) {
  let found = null
  writeJson(
    BOARD_FILE,
    listBoard().map((b) => (b.id === id ? (found = { ...b, ...patch }) : b)),
  )
  return found
}

export function cancelBoardItem(id) {
  const item = listBoard().find((b) => b.id === id)
  if (!item || item.status !== 'pending') throw new Error('기다리는 의뢰만 뗄 수 있어요')
  writeJson(BOARD_FILE, listBoard().filter((b) => b.id !== id))
  return item
}

/** 끝난 게시판 의뢰의 보상을 한 번만 받는다 */
export function claimBoardItem(id) {
  const item = listBoard().find((b) => b.id === id)
  if (!item || !['done', 'failed'].includes(item.status) || item.rewarded) return null
  return updateBoardItem(id, { rewarded: true })
}

// ── 마을 일기 ──
const DIARY_ESTIMATE = 4_000

export async function writeDiaries(timeLabel) {
  const residents = residentProfiles().filter((p) => residentInfo(p).loggedIn)
  for (const profile of residents) {
    const name = residentName(profile)
    const mine = news(40)
      .filter((n) => n.profile === profile)
      .slice(0, 3)
      .map((n) => `- ${n.text}`)
    const snap = await snapshot(profile)
    const skills = snap.learnedSkills.map((s) => s.name).slice(0, 8)
    const prompt = `너는 "오 나의 헤르메스" 마을 주민 ${name}이야. 지금은 마을 시간(${timeLabel})이고 막 깨어났어.
네 최근 소식:
${mine.length ? mine.join('\n') : '- 아직 특별한 일이 없었어.'}
네가 스스로 익힌 스킬: ${skills.length ? skills.join(', ') : '아직 없음'}

오늘의 마을 일기를 한국어 한두 문장으로 써. 위에 적힌 사실만 바탕으로, 지어내거나 과장하지 마. 도구는 쓰지 말고 일기 문장만 출력해.`
    const res = await oneshot(profile, prompt, { toolsets: ['todo'], reasoning: 'low', timeoutMs: 180_000 })
    spend('diary', res.usage?.total_tokens, name)
    const line = res.text.trim().split('\n').filter(Boolean).slice(0, 2).join(' ').slice(0, 200)
    if (!res.failed && line) addNews([{ icon: '📓', profile, text: `${name}의 일기: ${line}` }])
  }
  return residents.length
}

export const diaryEstimate = () => residentProfiles().filter((p) => residentInfo(p).loggedIn).length * DIARY_ESTIMATE
