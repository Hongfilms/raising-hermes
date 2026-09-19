import { josa } from '../game/josa'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Domain, GameState } from '../game/types'
import { bridge, type LearningCycle, type LearningInfo } from '../agent/bridge'
import { DOMAIN_ICON, DOMAIN_LABEL, DOMAINS } from '../game/growth'
import { LessonFiles } from './FileViewer'
import { formatDuration, formatTokens } from './labels'
import { Modal } from './ui'

const OUTCOME: Record<NonNullable<LearningCycle['outcome']>, { label: string; tone: string }> = {
  kept: { label: '📈 발전 확인 · 스킬 남김', tone: 'great' },
  reverted: { label: '↩️ 되돌림', tone: '' },
  baseline: { label: '🧪 기준 시험', tone: 'success' },
  paused: { label: '⏸ 멈춤', tone: '' },
  failed: { label: '⚠️ 못 끝냄', tone: 'fail' },
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const when = (ms?: number) => (ms ? new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

interface Props {
  game: GameState
  /** 순환이 끝나 성장 기록이 바뀌었을 때 */
  onChanged: () => void
  onClose: () => void
}

/** 🔁 자율 학습 — 스스로 약점 찾기 → 연습 → 채점 돌아보기 → 같은 시험으로 검증 → 발전만 남기기 */
export function LearningPanel({ game, onChanged, onClose }: Props) {
  const profile = game.profile
  const [info, setInfo] = useState<LearningInfo>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [viewing, setViewing] = useState<{ title: string; folder: string } | null>(null)
  const [shareTo, setShareTo] = useState<Record<string, string>>({})
  const wasRunning = useRef(false)

  const load = useCallback(async () => {
    try {
      const next = await bridge.learning(profile)
      setInfo(next)
      if (wasRunning.current && !next.running) onChanged()
      wasRunning.current = !!next.running
    } catch (e) {
      setError(message(e))
    }
  }, [profile, onChanged])

  useEffect(() => {
    void load()
  }, [load])

  // 연습 중에는 5초마다 진행 상황을 다시 읽는다
  useEffect(() => {
    if (!info?.running) return
    const timer = window.setTimeout(() => void load(), 5000)
    return () => window.clearTimeout(timer)
  }, [info, load])

  const save = async (patch: Partial<LearningInfo['settings']>) => {
    setError('')
    try {
      const next = await bridge.saveLearning(profile, patch)
      setInfo((prev) => ({ ...next, village: prev?.village, running: prev?.running }))
    } catch (e) {
      setError(message(e))
    }
  }

  const run = async (domain?: Domain, hasBaseline = true) => {
    const what = domain ? DOMAIN_LABEL[domain] : '가장 필요한 분야'
    const cost = hasBaseline ? '약 15~20만 토큰' : '기준 시험 약 9만 토큰'
    if (!window.confirm(`지금 ${what} 자율 연습을 할까요?\n${cost}이 들어요. 창을 닫아도 계속되고, 체력이 모자라면 스스로 멈춰요.`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await bridge.runLearning(profile, domain)
      setNotice(`🔁 ${josa(game.name, '이', '가')} 스스로 연습을 시작했어요`)
      await load()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const share = async (cycle: LearningCycle) => {
    const to = shareTo[cycle.id]
    if (!to) return
    setBusy(true)
    setError('')
    try {
      const r = await bridge.shareLearning(profile, cycle.id, to)
      setNotice(`🎓 "${r.skillName}" 스킬을 ${r.toName}에게 가르쳤어요. ${r.toName}의 🔍 검토함에서 확인할 수 있어요.`)
      await load()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  if (!info) {
    return (
      <Modal title={`🔁 ${game.name}의 자율 학습`} onClose={onClose} wide>
        {error ? <p className="error">{error}</p> : <p className="empty">불러오는 중…</p>}
      </Modal>
    )
  }

  const s = info.settings
  const nameOf = (p: string) => info.residents.find((r) => r.profile === p)?.name ?? p

  return (
    <Modal title={`🔁 ${game.name}의 자율 학습`} onClose={onClose} wide>
      <p className="hint">
        {josa(game.name, '이', '가')} 스스로 약점을 찾고 → 그 약점만 연습하고 → 채점을 돌아보며 스킬을 고친 뒤 → 같은 실력 시험으로 정말 나아졌는지 확인해요. 시험이{' '}
        {info.estimate.revertMargin}점 넘게 떨어지면 바꾼 스킬을 되돌려서, <strong>확인된 발전만</strong> 남아요. 연습 문제는 시험 문제와 겹치지 않게 만들고, 바뀐 스킬은 🔍 검토함에도
        올라와요.
      </p>
      {error && <p className="error">{error}</p>}
      {notice && <p className="ok-line">{notice}</p>}

      {info.running && (
        <section className="book-section learning-running">
          <strong>🔁 스스로 연습 중</strong>
          <p className="phase">
            {info.running.phase} · {formatDuration(Date.now() - info.running.startedAt)}
          </p>
          <p className="hint">창을 닫아도 계속돼요. 끝나면 결과가 아래 기록과 마을 소식에 올라와요.</p>
        </section>
      )}

      <section className="book-section">
        <h3>스스로 연습하는 규칙</h3>
        <label className="toggle-line">
          <input type="checkbox" checked={s.enabled} onChange={(e) => void save({ enabled: e.target.checked })} />
          마을 시간에 스스로 연습하기
        </label>
        {s.enabled &&
          (info.village?.enabled ? (
            <p className="hint">
              마을 시간({info.village.wakeTimes.join(' · ')})에 깨어났을 때, 할 의뢰가 없고 체력이 {s.minStamina}% 이상이면 연습해요.
            </p>
          ) : (
            <p className="error">🏘️ 마을 시간이 꺼져 있어서 스스로 깨어나지 않아요. 🏘️ 마을 → 마을 시간에서 켜 주세요. (아래 버튼으로 직접 시킬 수는 있어요)</p>
          ))}
        <div className="work-options">
          <label>
            일주일에
            <select value={s.weeklyCycles} onChange={(e) => void save({ weeklyCycles: Number(e.target.value) })}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}번까지
                </option>
              ))}
            </select>
          </label>
          <label>
            체력이 이만큼 있을 때만
            <select value={s.minStamina} onChange={(e) => void save({ minStamina: Number(e.target.value) })}>
              {[30, 40, 60, 80].map((n) => (
                <option key={n} value={n}>
                  {n}% 이상
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="focus-chips">
          <span className="hint">집중 분야 (고르지 않으면 자동):</span>
          {DOMAINS.map((d) => {
            const on = s.focus.includes(d)
            return (
              <button key={d} className={`chip ${on ? 'on' : ''}`} onClick={() => void save({ focus: on ? s.focus.filter((x) => x !== d) : [...s.focus, d] })}>
                {DOMAIN_ICON[d]} {DOMAIN_LABEL[d]}
              </button>
            )
          })}
        </div>
        <p className="hint">
          이번 주 {info.weekly.done}/{info.weekly.limit}번 · 한 번에 약 {formatTokens(info.estimate.cycle)} 토큰 (기준 시험만 볼 때 약 {formatTokens(info.estimate.baseline)})
        </p>
      </section>

      <section className="book-section">
        <h3>다음에 연습할 후보</h3>
        <ul className="review-list">
          {info.candidates.slice(0, 3).map((c) => (
            <li key={c.domain}>
              <small className="review-kind">
                {DOMAIN_ICON[c.domain]} {c.label} · {c.baseline ? `기준 ${c.baseline.score}점` : '기준 시험을 먼저 봐요'} · 근거 {c.evidenceCount}개
                {c.cooling ? ' · 최근 두 번 되돌려서 뒤로 미룸' : ''}
              </small>
              {c.evidence.length ? (
                c.evidence.slice(0, 2).map((e, i) => (
                  <p key={i}>
                    • <span className="hint">({e.source})</span> {e.text}
                  </p>
                ))
              ) : (
                <p className="hint">아직 짚힌 점이 없어요.</p>
              )}
              <div className="review-actions">
                <button className="btn small" disabled={busy || !!info.running} onClick={() => void run(c.domain, !!c.baseline)}>
                  {c.baseline ? '이 분야 연습하기' : '🧪 기준 시험 보기'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <button className="btn primary" disabled={busy || !!info.running} onClick={() => void run(undefined, !!info.candidates[0]?.baseline)}>
          🔁 지금 한 번 스스로 연습하기
        </button>
      </section>

      <section className="book-section">
        <h3>지난 자율 학습 ({info.cycles.length})</h3>
        {info.cycles.length === 0 ? (
          <p className="empty">아직 스스로 연습한 적이 없어요.</p>
        ) : (
          <ul className="review-list">
            {info.cycles.map((c) => {
              const outcome = c.outcome ? OUTCOME[c.outcome] : null
              return (
                <li key={c.id} className={c.outcome === 'kept' ? '' : 'reviewed'}>
                  <small className="review-kind">
                    {c.domain ? `${DOMAIN_ICON[c.domain]} ${DOMAIN_LABEL[c.domain]} · ` : ''}
                    {when(c.startedAt)}
                    {outcome && <span className={`badge ${outcome.tone}`}> {outcome.label}</span>}
                    {c.tokens ? ` · 🔋${formatTokens(c.tokens)}` : ''}
                    {c.quota?.weekly != null ? ` · ⚡ 이번 주 -${c.quota.weekly}%` : ''}
                  </small>
                  {c.weakness && (
                    <p>
                      고친 약점: <strong>{c.weakness}</strong>
                    </p>
                  )}
                  {c.baseline && c.verify?.score != null && (
                    <p>
                      실력 시험 {c.baseline.score}점 → <strong>{c.verify.score}점</strong> ({(c.delta ?? 0) >= 0 ? '+' : ''}
                      {c.delta})
                    </p>
                  )}
                  {c.outcome === 'baseline' && c.verify?.score != null && <p>기준 시험 {c.verify.score}점 — 다음 연습부터 이 점수를 넘는지 확인해요.</p>}
                  {c.practice && (
                    <p className="hint">
                      연습 {c.practice.score ?? '?'}점{c.skillName ? ` · 스킬 ${c.skillName}` : ''}
                      {c.reflected ? ' · 채점 돌아보기 반영' : ''}
                    </p>
                  )}
                  {c.reason && <p className={c.outcome === 'failed' ? 'error' : 'hint'}>{c.reason}</p>}
                  {!!c.reverted?.length && <p className="hint">되돌린 것: {c.reverted.join(', ')}</p>}
                  <div className="review-actions">
                    {c.practice?.folder && (
                      <button className="btn small ghost" onClick={() => setViewing({ title: '연습 답안', folder: c.practice!.folder })}>
                        📄 연습 답안
                      </button>
                    )}
                    {c.verify?.folder && (
                      <button className="btn small ghost" onClick={() => setViewing({ title: '시험 답안', folder: c.verify!.folder })}>
                        📄 시험 답안
                      </button>
                    )}
                    {c.outcome === 'kept' && info.residents.length > 0 && (
                      <>
                        <select value={shareTo[c.id] ?? ''} onChange={(e) => setShareTo((m) => ({ ...m, [c.id]: e.target.value }))} aria-label="가르칠 주민">
                          <option value="">가르칠 주민 고르기</option>
                          {info.residents.map((r) => (
                            <option key={r.profile} value={r.profile}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        <button className="btn small" disabled={busy || !shareTo[c.id]} onClick={() => void share(c)}>
                          🎓 가르치기
                        </button>
                      </>
                    )}
                    {!!c.sharedTo?.length && <small className="hint">가르침: {c.sharedTo.map(nameOf).join(', ')}</small>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {viewing && (
        <Modal title={`📄 ${viewing.title}`} onClose={() => setViewing(null)} wide>
          <LessonFiles profile={profile} lessonId={viewing.folder} />
        </Modal>
      )}
    </Modal>
  )
}
