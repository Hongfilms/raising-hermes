/**
 * 🧠 두뇌 맞춰 보기 — 어떤 두뇌가 이 주민에게 잘 맞는지, 같은 시험 문제를 푼 기록으로 견준다.
 *
 * 보호자의 바람: "성장하면서 잘 맞는 AI를 집사가 추천해 주면 좋겠다."
 * 추천은 느낌이 아니라 기록에서 나온다 — 실력 시험은 두뇌마다 같은 문제·같은 채점 기준이라 견줄 수 있다.
 * (칠판 → 실력 시험 → "두뇌 비교"로 다른 두뇌에게 같은 문제를 풀게 하면 기록이 쌓인다)
 * 견줄 기록이 모자라면 추천하지 않고, 무엇을 더 보면 되는지 알려 준다.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BRAIN_INFO } from './exams.mjs'
import { OR_BRAINS } from './openrouter.mjs'

const JOBS_DIR = join(process.env.OMH_VILLAGE_DIR ?? join(process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes'), 'ohmyhermes-village'), 'jobs')
const CLOSE = 3 // 이 점수 차 안이면 "비슷하다"고 보고 싼 쪽을 고른다

const labelOf = (model) => BRAIN_INFO[model]?.label ?? OR_BRAINS.find((b) => b.id === model)?.label ?? model
/** 견주기 위한 값싼 정도: ChatGPT는 한도 배수, OpenRouter는 시험 한 번에 실제로 든 돈 */
const kindOf = (model) => (BRAIN_INFO[model] ? 'chatgpt' : 'openrouter')

export function brainFit(profile, current) {
  const byModel = new Map()
  if (existsSync(JOBS_DIR)) {
    for (const name of readdirSync(JOBS_DIR)) {
      if (!name.endsWith('.json')) continue
      try {
        const j = JSON.parse(readFileSync(join(JOBS_DIR, name), 'utf8'))
        const l = j.lesson ?? {}
        const score = j.result?.grade?.score
        const model = j.result?.usage?.model ?? l.model
        if (j.profile !== profile || l.source !== 'exam' || score == null || !model) continue
        const row = byModel.get(model) ?? { model, scores: {}, tokens: [], usd: [] }
        // 같은 분야를 여러 번 봤으면 가장 최근 점수
        const at = j.finishedAt ?? 0
        if (!row.scores[l.domain] || at > row.scores[l.domain].at) row.scores[l.domain] = { score, at }
        if (j.result?.usage?.totalTokens) row.tokens.push(j.result.usage.totalTokens)
        if (j.result?.usage?.estimatedCostUsd) row.usd.push(j.result.usage.estimatedCostUsd)
        byModel.set(model, row)
      } catch {
        // 읽지 못하는 기록은 건너뛴다
      }
    }
  }
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
  const rows = [...byModel.values()].map((r) => ({
    model: r.model,
    label: labelOf(r.model),
    kind: kindOf(r.model),
    current: r.model === current,
    domains: Object.fromEntries(Object.entries(r.scores).map(([d, v]) => [d, v.score])),
    exams: Object.keys(r.scores).length,
    tokens: avg(r.tokens) == null ? null : Math.round(avg(r.tokens)),
    usd: avg(r.usd),
    quotaX: BRAIN_INFO[r.model]?.cost ?? null,
  }))
  // 두 두뇌 이상이 함께 본 분야에서만 견준다
  const all = [...new Set(rows.flatMap((r) => Object.keys(r.domains)))]
  const shared = all.filter((d) => rows.filter((r) => r.domains[d] != null).length >= 2)
  let pick = null
  if (shared.length) {
    const ranked = rows
      .filter((r) => shared.some((d) => r.domains[d] != null))
      .map((r) => {
        const s = shared.filter((d) => r.domains[d] != null).map((d) => r.domains[d])
        return { ...r, mean: s.reduce((x, y) => x + y, 0) / s.length, seen: s.length }
      })
      .sort((a, b) => b.mean - a.mean)
    const top = ranked[0]
    // 점수가 비슷하면(3점 안) 같은 종류 안에서 더 싼 두뇌를 고른다
    const near = ranked.filter((r) => top.mean - r.mean <= CLOSE && r.kind === top.kind)
    const cheaper = near.sort((a, b) => (a.kind === 'chatgpt' ? (a.quotaX ?? 9) - (b.quotaX ?? 9) : (a.usd ?? 9) - (b.usd ?? 9)))[0]
    const chosen = cheaper ?? top
    pick = {
      model: chosen.model,
      label: chosen.label,
      mean: Math.round(chosen.mean),
      why:
        chosen.model === top.model
          ? `함께 본 ${shared.length}개 분야에서 평균 ${Math.round(top.mean)}점으로 가장 높았어요.`
          : `${top.label}(평균 ${Math.round(top.mean)}점)과 ${Math.round(top.mean - chosen.mean)}점 차이로 비슷한데 더 가볍게 쓸 수 있어요.`,
      already: chosen.model === current,
    }
  }
  return {
    rows: rows.sort((a, b) => b.exams - a.exams),
    shared,
    pick,
    need: pick ? null : rows.length < 2 ? '다른 두뇌로 본 시험이 아직 없어요. 칠판 → 실력 시험에서 "두뇌 비교"로 같은 문제를 다른 두뇌에게 풀게 해 보세요.' : '두 두뇌가 같은 분야의 시험을 본 기록이 없어요. 같은 분야를 두 두뇌로 한 번씩 보면 견줄 수 있어요.',
  }
}
