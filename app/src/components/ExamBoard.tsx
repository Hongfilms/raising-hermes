import { josa } from '../game/josa'
import { useEffect, useState } from 'react'
import type { Domain, GameState, Lesson } from '../game/types'
import { bridge, type ExamInfo } from '../agent/bridge'
import { DOMAIN_ICON, DOMAIN_LABEL } from '../game/growth'
import { LessonFiles } from './FileViewer'
import { formatTokens } from './labels'
import { Modal, Intro } from './ui'

const BRAIN_COST: Record<string, string> = { 'gpt-5.6-luna': '가격 1배', 'gpt-5.6-terra': '가격 2.5배', 'gpt-5.6-sol': '가격 5배' }
const day = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) : '')

/** 점수 변화를 작은 선 그래프로 */
function Sparkline({ scores }: { scores: number[] }) {
  if (scores.length < 2) return null
  const w = 160
  const h = 44
  const points = scores.map((s, i) => [(i / (scores.length - 1)) * (w - 10) + 5, h - 5 - (s / 100) * (h - 10)] as const)
  const [lx, ly] = points[points.length - 1]
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`점수 변화 ${scores.join(' → ')}`}>
      <line x1="5" x2={w - 5} y1={h - 5 - 0.6 * (h - 10)} y2={h - 5 - 0.6 * (h - 10)} className="pass-line" />
      <polyline points={points.map((p) => p.join(',')).join(' ')} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="3.5" />
    </svg>
  )
}

interface Props {
  game: GameState
  running: boolean
  onStart: (domain: Domain, model?: string) => void
  onClose: () => void
}

/** 📊 분야별 고정 시험 — 같은 문제로 다시 보며 성장 곡선을 그린다 */
export function ExamBoard({ game, running, onStart, onClose }: Props) {
  const [exams, setExams] = useState<ExamInfo[]>()
  const [brains, setBrains] = useState<string[]>([])
  const [brain, setBrain] = useState('')
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState<Lesson | null>(null)
  const [selfViewing, setSelfViewing] = useState<{ folder: string; at: number } | null>(null)

  useEffect(() => {
    bridge
      .exams()
      .then((r) => {
        setExams(r.exams)
        setBrains(r.brains ?? [])
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  const historyOf = (exam: ExamInfo) =>
    (game.exams ?? [])
      .filter((e) => e.domain === exam.domain && e.examVersion === exam.version && e.result?.grade?.score != null)
      .sort((a, b) => (a.result?.finishedAt ?? 0) - (b.result?.finishedAt ?? 0))

  return (
    <Modal title="📊 실력 시험" onClose={onClose} wide>
      <Intro more={<>수업은 주제가 매번 달라 비교가 어렵지만, 시험은 같은 문제·같은 기준으로 집사가 채점해서 {josa(game.name, '이', '가')} 정말 늘었는지 곡선으로 보여줘요. 시험 중에는 기억을 남기지 않고 스킬도 고치지 않아요. 한 번에 수업 한 번 정도의 사용량이 들어요.</>}>
        같은 문제로 다시 보면 얼마나 늘었는지 보여요.
      </Intro>
      {error && <p className="error">{error}</p>}
      {!!brains.length && (
        <div className="work-options">
          <label>
            🧠 두뇌 비교 (선택)
            <select value={brain} onChange={(e) => setBrain(e.target.value)}>
              <option value="">평소 두뇌로 보기 (성장 곡선에 기록)</option>
              {brains.map((b) => (
                <option key={b} value={b}>
                  {b} — 비교용 · {BRAIN_COST[b] ?? ''}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {brain && <p className="hint">비교 시험 점수는 성장 곡선·능력치에 넣지 않고 "지난 결과"에만 🧠 표시로 남아요. 평소 두뇌가 이 두뇌와 같으면 평소 시험으로 기록돼요.</p>}
      {!exams ? (
        <p className="empty">시험지를 가져오는 중…</p>
      ) : (
        <div className="exam-grid">
          {exams.map((exam) => {
            const history = historyOf(exam)
            // 🔁 자율 학습에서 발전이 확인된 검증 시험도 같은 곡선에 잇는다
            const selfRuns = (game.lastSnapshot?.selfExams ?? []).filter((s) => s.domain === exam.domain && s.version === exam.version)
            const scores = [
              ...history.filter((h) => !h.model).map((h) => ({ score: h.result!.grade!.score!, at: h.result?.finishedAt ?? 0 })),
              ...selfRuns.map((s) => ({ score: s.score, at: s.at })),
            ]
              .sort((a, b) => a.at - b.at)
              .map((t) => t.score)
            const first = scores[0]
            const last = scores[scores.length - 1]
            const delta = scores.length > 1 ? last - first : null
            return (
              <article key={exam.domain} className="exam-card">
                <header className="lesson-head">
                  <span className="act-icon">{DOMAIN_ICON[exam.domain]}</span>
                  <span className="act-name">
                    {DOMAIN_LABEL[exam.domain]} <small>· {exam.title}</small>
                  </span>
                </header>
                {scores.length ? (
                  <div className="exam-score">
                    <strong className={last >= 80 ? 'great' : last >= 60 ? 'ok' : 'low'}>{last}점</strong>
                    <span className="hint">
                      {delta == null ? '첫 시험' : `처음 ${first}점 → 지금 ${last}점 (${delta >= 0 ? '+' : ''}${delta})`} · {scores.length}회
                    </span>
                    <Sparkline scores={scores} />
                  </div>
                ) : (
                  <p className="hint">아직 본 적 없어요. 첫 점수가 기준점이 돼요.</p>
                )}
                <details>
                  <summary>문제 보기</summary>
                  <p className="lesson-task">{exam.task}</p>
                </details>
                {!!(history.length || selfRuns.length) && (
                  <details>
                    <summary>지난 결과</summary>
                    <ul className="exam-history">
                      {[...history].reverse().map((h) => (
                        <li key={h.id}>
                          <span>
                            {day(h.result?.finishedAt)} · <strong>{h.result?.grade?.score}점</strong>
                            {h.model ? <span className="badge"> 🧠 {h.model.replace('gpt-5.6-', '')}</span> : null}
                            {h.result?.usage?.totalTokens ? ` · 🔋${formatTokens(h.result.usage.totalTokens)}` : ''}
                          </span>
                          <button className="btn small ghost" onClick={() => setViewing(h)}>
                            📄 답안
                          </button>
                        </li>
                      ))}
                      {[...selfRuns].reverse().map((r) => (
                        <li key={r.cycleId}>
                          <span>
                            {day(r.at)} · <strong>{r.score}점</strong>
                            <span className="badge success"> 🔁 자율 학습 검증</span>
                          </span>
                          <button className="btn small ghost" onClick={() => setSelfViewing({ folder: r.folder, at: r.at })}>
                            📄 답안
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <footer className="lesson-foot">
                  <button className="btn small primary" disabled={running} onClick={() => onStart(exam.domain, brain || undefined)}>
                    {brain ? `🧠 ${brain.replace('gpt-5.6-', '')}로 비교 시험` : scores.length ? '📝 다시 보기' : '📝 시험 보기'}
                  </button>
                </footer>
              </article>
            )
          })}
        </div>
      )}
      {selfViewing && (
        <Modal title={`📄 자율 학습 검증 시험 — ${day(selfViewing.at)} 답안`} onClose={() => setSelfViewing(null)} wide>
          <LessonFiles profile={game.profile} lessonId={selfViewing.folder} />
        </Modal>
      )}
      {viewing && (
        <Modal title={`📄 ${viewing.title} — ${day(viewing.result?.finishedAt)} 답안`} onClose={() => setViewing(null)} wide>
          <LessonFiles profile={game.profile} lessonId={viewing.id} />
        </Modal>
      )}
    </Modal>
  )
}
