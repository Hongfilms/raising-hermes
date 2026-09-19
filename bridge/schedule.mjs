/**
 * 📅 일과표 — 한 주를 짜 두면 주민이 요일마다 알아서 지낸다 (프린세스 메이커의 핵심 고리).
 *
 * 요일마다 활동 하나: 📚 수업 · 🔁 스스로 연습 · 📊 실력 시험 · 📮 밀린 일 (← ChatGPT 한도를 쓴다)
 *                    🌱 취미 · 🏘️ 마을 산책 · 😴 쉬기 (← 이 컴퓨터만, 한도 0)
 * - 한도를 쓰는 활동은 승인 없이 도는 길이라, 체력을 "확인했고 넉넉할 때"만 한다 (모르면 쉰다).
 * - 수업·시험 결과는 지금처럼 보호자가 👍/👎로 확인해야 저장된다 (브릿지는 게임 기록에 "확인 기다림"만 남긴다).
 * - 😴 쉬는 날엔 전령 "알아서 하기"·정기 업무도 쉬어 간다 (한도를 아끼는 날).
 * - 기본은 꺼 둔다. 한 주 예상 사용량을 보고 보호자가 켠다.
 *
 * 저장: 주민 프로필 omh/schedule.json
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { profileDir } from './hermes.mjs'
import { LEARNING_ESTIMATE } from './learning.mjs'
import { readSave } from './saves.mjs'
import { ledgerStats } from './villageTime.mjs'

export const ACTIVITIES = {
  lesson: { label: '수업', icon: '📚', cloud: true },
  practice: { label: '스스로 연습', icon: '🔁', cloud: true },
  exam: { label: '실력 시험', icon: '📊', cloud: true },
  work: { label: '밀린 일', icon: '📮', cloud: true },
  hobby: { label: '취미', icon: '🌱', cloud: false },
  village: { label: '마을 산책', icon: '🏘️', cloud: false },
  rest: { label: '쉬기', icon: '😴', cloud: false },
}
export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
export const DAY_LABEL = { sun: '일', mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토' }
const DEFAULT_WEEK = { mon: 'lesson', tue: 'practice', wed: 'hobby', thu: 'lesson', fri: 'exam', sat: 'village', sun: 'rest' }
/** 해 볼 때까지 기다리는 마감 — 이 시각까지 못 하면 그날은 넘긴다 */
export const GIVE_UP_HOUR = 21

const fileOf = (profile) => join(profileDir(profile), 'omh', 'schedule.json')

export const dayKey = (at = Date.now()) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const todayDay = (at = Date.now()) => DAYS[new Date(at).getDay()]

export function readSchedule(profile) {
  let s = {}
  try {
    s = JSON.parse(readFileSync(fileOf(profile), 'utf8'))
  } catch {
    // 처음 — 기본 주간표 (꺼진 채로)
  }
  const week = { ...DEFAULT_WEEK }
  for (const d of DAYS) if (ACTIVITIES[s.week?.[d]]) week[d] = s.week[d]
  return {
    enabled: s.enabled === true,
    hour: Number.isInteger(s.hour) && s.hour >= 6 && s.hour <= 20 ? s.hour : 10,
    week,
    log: Array.isArray(s.log) ? s.log.slice(0, 60) : [],
  }
}

function writeSchedule(profile, state) {
  const file = fileOf(profile)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ ...state, log: state.log.slice(0, 60) }, null, 2))
  renameSync(tmp, file)
}

export function updateSchedule(profile, body) {
  const s = readSchedule(profile)
  if (typeof body.enabled === 'boolean') s.enabled = body.enabled
  if (Number.isInteger(body.hour) && body.hour >= 6 && body.hour <= 20) s.hour = body.hour
  if (body.week && typeof body.week === 'object') for (const d of DAYS) if (ACTIVITIES[body.week[d]]) s.week[d] = body.week[d]
  writeSchedule(profile, s)
  return scheduleInfo(profile)
}

/** 오늘 한 일을 남긴다 (같은 날은 한 번) */
export function logToday(profile, entry) {
  const s = readSchedule(profile)
  const date = dayKey()
  s.log = [{ date, day: todayDay(), at: Date.now(), ...entry }, ...s.log.filter((l) => l.date !== date)]
  writeSchedule(profile, s)
}

export const doneToday = (profile) => readSchedule(profile).log.some((l) => l.date === dayKey() && l.status !== 'waiting')

/** 오늘이 쉬는 날인지 — 쉬는 날엔 자동으로 한도를 쓰는 일도 쉰다 */
export function restingToday(profile) {
  const s = readSchedule(profile)
  return s.enabled && s.week[todayDay()] === 'rest'
}

// ── 한 주 예상 사용량 (진짜 기록의 평균으로) ──

export function estimate(week) {
  const st = ledgerStats(14)
  const avg = (k, fallback) => st.byKind[k]?.avg ?? fallback
  const grade = avg('grade', 11_000)
  const per = {
    lesson: avg('lesson', 138_000) + grade,
    practice: LEARNING_ESTIMATE,
    exam: avg('exam', 48_000) + grade,
    work: avg('work', 80_000),
  }
  let tokens = 0
  const counts = {}
  for (const d of DAYS) {
    const a = week[d]
    counts[a] = (counts[a] ?? 0) + 1
    tokens += per[a] ?? 0
  }
  // 평소 한 주에 쓰는 양 (지난 기록 평균) — 이번 주 계획이 평소의 몇 %인지
  const all = Object.values(st.byKind).reduce((sum, b) => sum + b.tokens, 0)
  const usualWeek = st.days ? Math.round((all / st.days) * 7) : null
  return { tokens, per, counts, usualWeek, share: usualWeek ? Math.round((tokens / usualWeek) * 100) : null, basedOnDays: st.days }
}

export function scheduleInfo(profile) {
  const s = readSchedule(profile)
  return {
    ...s,
    today: { day: todayDay(), date: dayKey(), activity: s.week[todayDay()], done: s.log.find((l) => l.date === dayKey()) ?? null },
    estimate: estimate(s.week),
    activities: ACTIVITIES,
    days: DAYS,
    dayLabel: DAY_LABEL,
  }
}

/** 📚 다음에 할 수업 — 커리큘럼 순서대로, 안 했거나 실패한 것부터 */
export function nextLesson(profile) {
  const game = readSave(profile).game
  const lessons = game?.curriculum?.lessons ?? []
  const next = lessons.find((l) => (l.status ?? 'todo') === 'failed') ?? lessons.find((l) => (l.status ?? 'todo') === 'todo')
  if (!next) return null
  const previous = lessons.filter((l) => l.id !== next.id && (l.attempts ?? 0) > 0).map((l) => ({ id: l.id, title: l.title }))
  return { lesson: next, goal: game?.curriculum?.goal ?? null, previous }
}
