/**
 * 📜 주간 결산 — 한 주 동안 실제로 한 일을 기록에서 모은다 (월요일 시작).
 * 수업·일·시험의 끝난 시각과 채점, 쓴 토큰, 기록에 남은 골드만 쓴다. 지어낸 숫자는 없다.
 */
import type { GameState, Lesson, SkillStat } from './types'
import { SKILL_STATS } from './types'
import { DOMAIN_STAT } from './growth'

const DAY = 86_400_000

/** 그 시각이 속한 주의 월요일 0시 */
export function weekStart(at: number) {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

export interface RecapItem {
  at: number
  kind: 'lesson' | 'work' | 'exam'
  title: string
  stat: SkillStat
  success: boolean
  score: number | null
  tokens: number
}

export interface WeekRecap {
  start: number
  end: number
  days: RecapItem[][]
  items: RecapItem[]
  passed: number
  failed: number
  avg: number | null
  best: RecapItem | null
  tokens: number
  goldIn: number
  goldOut: number
  /** 그 주에 가장 많이 한 분야 */
  focus: SkillStat | null
  /** 주가 시작할 때 재 둔 능력과의 차이 (재 둔 적이 있을 때만) */
  gains: { key: SkillStat; from: number; to: number }[] | null
  empty: boolean
}

const itemsOf = (list: Lesson[] | undefined, kind: RecapItem['kind']): RecapItem[] =>
  (list ?? [])
    .filter((l) => l.result?.finishedAt)
    .map((l) => ({
      at: l.result!.finishedAt!,
      kind,
      title: l.title,
      stat: DOMAIN_STAT[l.domain],
      success: kind === 'work' ? l.result?.guardian?.verdict !== 'bad' && l.status === 'done' : !!l.result?.success,
      score: l.result?.grade?.score ?? null,
      tokens: (l.result?.usage?.totalTokens ?? 0) + (l.result?.grade?.tokens ?? 0),
    }))

export function allItems(game: GameState) {
  return [...itemsOf(game.curriculum?.lessons, 'lesson'), ...itemsOf(game.works, 'work'), ...itemsOf(game.exams, 'exam')].sort((a, b) => a.at - b.at)
}

export function recapFor(game: GameState, start: number): WeekRecap {
  const end = start + 7 * DAY
  const items = allItems(game).filter((i) => i.at >= start && i.at < end)
  const days: RecapItem[][] = Array.from({ length: 7 }, () => [])
  for (const i of items) days[Math.min(6, Math.floor((i.at - start) / DAY))].push(i)
  const scored = items.filter((i) => i.score != null)
  let goldIn = 0
  let goldOut = 0
  for (const l of game.log) {
    if (l.at < start || l.at >= end) continue
    for (const m of l.text.matchAll(/([+-])(\d+)C\b/g)) {
      if (m[1] === '+') goldIn += Number(m[2])
      else goldOut += Number(m[2])
    }
  }
  const count = new Map<SkillStat, number>()
  for (const i of items) count.set(i.stat, (count.get(i.stat) ?? 0) + 1)
  const base = game.weekBases?.[String(start)]
  const next = game.weekBases?.[String(end)]
  return {
    start,
    end,
    days,
    items,
    passed: items.filter((i) => i.success).length,
    failed: items.filter((i) => !i.success).length,
    avg: scored.length ? Math.round(scored.reduce((s, i) => s + i.score!, 0) / scored.length) : null,
    best: scored.length ? scored.reduce((a, b) => (b.score! > a.score! ? b : a)) : null,
    tokens: items.reduce((s, i) => s + i.tokens, 0),
    goldIn,
    goldOut,
    focus: count.size ? [...count.entries()].sort((a, b) => b[1] - a[1])[0][0] : null,
    gains:
      base && next
        ? SKILL_STATS.map((key) => ({ key, from: base.stats[key] ?? 0, to: next.stats[key] ?? 0 })).filter((g) => Math.round(g.to) !== Math.round(g.from))
        : null,
    empty: !items.length && !goldIn && !goldOut,
  }
}

/** 기록이 있는 주들 (오래된 것부터) */
export function activeWeeks(game: GameState) {
  const set = new Set(allItems(game).map((i) => weekStart(i.at)))
  return [...set].sort((a, b) => a - b)
}
