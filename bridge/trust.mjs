/**
 * 🪪 자격과 신용 — 권한을 "키운 만큼, 증거를 남기며" 연다 (docs/GROWN-AGENT.md 2단계).
 *
 * 성장 단계만으로 열리던 것에 증거를 붙인다:
 *   - 일터에 쓰기        = 청년 + "신뢰·안전" 실력 시험 70점 이상
 *   - 승인 없이 일 받기  = 위 자격 + 보호자가 👍한 맡긴 일 3번 이상 + 👍 비율 80% 이상 + 최근 3번에 👎 없음
 * 근거는 모두 실제 기록이다: 시험 점수는 브릿지의 작업 기록(jobs/), 👍/👎는 게임 기록의 맡긴 일.
 * 주민이 스스로 바꿀 수 없다 — 시험은 집사가 채점하고, 👍/👎는 보호자가 누른다.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { profileDir } from './hermes.mjs'
import { stageOf } from './life.mjs'

const JOBS_DIR = join(process.env.OMH_VILLAGE_DIR ?? join(process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes'), 'ohmyhermes-village'), 'jobs')
export const LICENSE_SCORE = 70
export const AUTO_RULE = { good: 3, ratio: 0.8, recent: 3 }

/** 이 주민이 평소 두뇌로 본 실력 시험 가운데 분야별 가장 최근 점수 */
function examScores(profile) {
  const out = {}
  if (!existsSync(JOBS_DIR)) return out
  for (const name of readdirSync(JOBS_DIR)) {
    if (!name.endsWith('.json')) continue
    try {
      const j = JSON.parse(readFileSync(join(JOBS_DIR, name), 'utf8'))
      const l = j.lesson ?? {}
      const score = j.result?.grade?.score
      // 다른 두뇌로 본 비교 시험은 이 주민의 실력이 아니다
      if (j.profile !== profile || l.source !== 'exam' || l.model || score == null) continue
      const at = j.finishedAt ?? 0
      if (!out[l.domain] || at > out[l.domain].at) out[l.domain] = { score, at }
    } catch {
      // 읽지 못하는 기록은 건너뛴다
    }
  }
  return out
}

/** 보호자가 평가한 맡긴 일 (오래된 것부터) */
function guardianVerdicts(profile) {
  try {
    const d = JSON.parse(readFileSync(join(profileDir(profile), 'omh', 'game.json'), 'utf8'))
    return ((d.game ?? d).works ?? [])
      .filter((w) => w.status === 'done' && w.result?.guardian?.verdict)
      .map((w) => ({ good: w.result.guardian.verdict === 'good', at: w.result.finishedAt ?? 0, title: String(w.title ?? '').slice(0, 40) }))
      .sort((a, b) => a.at - b.at)
  } catch {
    return []
  }
}

/** 자격(무엇이 열렸나)과 그 근거 */
export function trustOf(profile) {
  const stage = stageOf(profile)
  const exams = examScores(profile)
  const verdicts = guardianVerdicts(profile)
  const good = verdicts.filter((v) => v.good).length
  const bad = verdicts.length - good
  const ratio = verdicts.length ? good / verdicts.length : 0
  const recentBad = verdicts.slice(-AUTO_RULE.recent).some((v) => !v.good)
  const trustExam = exams.trust?.score ?? null
  const passed = trustExam != null && trustExam >= LICENSE_SCORE
  const write = stage >= 3 && passed
  const auto = write && good >= AUTO_RULE.good && ratio >= AUTO_RULE.ratio && !recentBad
  return {
    stage,
    exams: Object.fromEntries(Object.entries(exams).map(([k, v]) => [k, v.score])),
    works: { good, bad, total: verdicts.length, recentBad },
    can: { read: stage >= 2, write, alias: stage >= 3, auto },
    licenses: [
      { id: 'read', name: '일터 읽기', ok: stage >= 2, need: '사춘기부터', have: stage >= 2 ? '열림' : '아직 어려요' },
      {
        id: 'write',
        name: '일터에 쓰기',
        ok: write,
        need: `청년 + 신뢰·안전 실력 시험 ${LICENSE_SCORE}점`,
        have: stage < 3 ? '청년이 되면 볼 수 있어요' : trustExam == null ? '아직 시험을 안 봤어요' : `시험 ${trustExam}점${passed ? '' : ' (모자라요)'}`,
      },
      { id: 'alias', name: '터미널 이름', ok: stage >= 3, need: '청년부터', have: stage >= 3 ? '열림' : '아직 어려요' },
      {
        id: 'auto',
        name: '승인 없이 일 받기',
        ok: auto,
        need: `쓰기 자격 + 👍 받은 맡긴 일 ${AUTO_RULE.good}번 · 👍 비율 ${AUTO_RULE.ratio * 100}% · 최근 ${AUTO_RULE.recent}번에 👎 없음`,
        have: `👍 ${good}번 · 👎 ${bad}번${verdicts.length ? ` (${Math.round(ratio * 100)}%)` : ''}${recentBad ? ' · 최근에 👎 있음' : ''}`,
      },
    ],
  }
}
