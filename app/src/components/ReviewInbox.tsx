import { josa } from '../game/josa'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type ReviewData } from '../agent/bridge'
import { DOMAIN_ICON, DOMAIN_LABEL, domainOfCategory } from '../game/growth'
import { DiarySection } from './DiarySection'
import { Markdown } from './Markdown'
import { Modal } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const SKILL_STATUS = { new: '새로 생김', changed: '바뀜', reviewed: '확인함' } as const

/** 🔍 에이전트가 스스로 남긴 기억·스킬을 보호자가 확인하고, 고치거나 치운다 */
export function ReviewInbox({ game, onChanged, onClose }: { game: GameState; onChanged: (pending: number) => void; onClose: () => void }) {
  const profile = game.profile
  const [data, setData] = useState<ReviewData>()
  const [diaryPending, setDiaryPending] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [skillView, setSkillView] = useState<{ name: string; text: string } | null>(null)
  const [error, setError] = useState('')

  /** 검토함(기억·스킬)과 📔 하루 정리의 확인할 것을 함께 센다 */
  const counts = useRef({ review: 0, diary: 0 })
  const report = useCallback(() => onChanged(counts.current.review + counts.current.diary), [onChanged])

  const apply = useCallback(
    (d: ReviewData) => {
      setData(d)
      counts.current.review = d.pending
      report()
    },
    [report],
  )

  const onDiaryPending = useCallback(
    (n: number) => {
      setDiaryPending(n)
      counts.current.diary = n
      report()
    },
    [report],
  )

  useEffect(() => {
    bridge
      .review(profile)
      .then(apply)
      .catch((e) => setError(message(e)))
  }, [profile, apply])

  const act = async (action: string, id?: string, text?: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true)
    setError('')
    try {
      apply(await bridge.reviewAction(profile, action, id, text))
      setEditing(null)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const openSkill = async (name: string) => {
    setError('')
    try {
      setSkillView({ name, text: (await bridge.reviewSkill(profile, name)).text })
    } catch (e) {
      setError(message(e))
    }
  }

  const memories = (data?.memories ?? []).filter((m) => showAll || !m.reviewed)
  const skills = (data?.skills ?? []).filter((s) => showAll || s.status !== 'reviewed')

  return (
    <Modal title={`🔍 ${game.name}의 검토함`} onClose={onClose} wide>
      <p className="hint">
        {josa(game.name, '이', '가')} 스스로 남긴 기억과 스킬이에요. 틀린 기억은 고치거나 지우고, 이상한 스킬은 보관함으로 치워 주세요. 웹에서 읽은 글이 기억에 섞여 드는 걸 막는
        안전장치이기도 해요. 치운 것은 아래에서 되돌릴 수 있어요.
      </p>
      <div className="shop-head">
        <div className="tabs">
          <button className={`tab ${!showAll ? 'on' : ''}`} onClick={() => setShowAll(false)}>
            확인할 것 ({data ? data.pending + diaryPending : '…'})
          </button>
          <button className={`tab ${showAll ? 'on' : ''}`} onClick={() => setShowAll(true)}>
            전체 보기
          </button>
        </div>
        {!!data?.pending && (
          <button className="btn small" disabled={busy} onClick={() => void act('keep-all', undefined, undefined, `기억·스킬 ${data.pending}개를 모두 괜찮다고 표시할까요? (하루 정리의 기억 후보는 그대로 둬요)`)}>
            👍 모두 괜찮아요
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}

      <DiarySection profile={profile} name={game.name} onPending={onDiaryPending} />

      {!data ? (
        <p className="empty">기억과 스킬을 읽는 중…</p>
      ) : (
        <>
          <section className="book-section">
            <h3>🧠 기억 ({memories.length})</h3>
            {memories.length === 0 ? (
              <p className="empty">{showAll ? '기억이 없어요.' : '새로 확인할 기억이 없어요.'}</p>
            ) : (
              <ul className="review-list">
                {memories.map((m) => (
                  <li key={m.id} className={m.reviewed ? 'reviewed' : ''}>
                    <small className="review-kind">
                      {m.kind === 'user' ? `💌 ${game.guardianTitle}에 대한 기억` : '🧠 배운 것'}
                      {m.reviewed ? ' · 확인함' : ''}
                    </small>
                    {editing?.id === m.id ? (
                      <>
                        <textarea rows={3} maxLength={600} value={editing.text} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} aria-label="기억 고치기" />
                        <div className="review-actions">
                          <button className="btn small primary" disabled={busy || !editing.text.trim()} onClick={() => void act('edit', m.id, editing.text)}>
                            저장
                          </button>
                          <button className="btn small ghost" onClick={() => setEditing(null)}>
                            취소
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p>{m.text}</p>
                        <div className="review-actions">
                          {!m.reviewed && (
                            <button className="btn small" disabled={busy} onClick={() => void act('keep', m.id)}>
                              👍 괜찮아요
                            </button>
                          )}
                          <button className="btn small ghost" disabled={busy} onClick={() => setEditing({ id: m.id, text: m.text })}>
                            ✏️ 고치기
                          </button>
                          <button
                            className="btn small ghost"
                            disabled={busy}
                            onClick={() => void act('delete', m.id, undefined, '이 기억을 지울까요? (아래 "최근에 치운 것"에서 되돌릴 수 있어요)')}
                          >
                            🗑 지우기
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="book-section">
            <h3>🛠 스킬 ({skills.length})</h3>
            {skills.length === 0 ? (
              <p className="empty">{showAll ? '스스로 만든 스킬이 없어요.' : '새로 확인할 스킬이 없어요.'}</p>
            ) : (
              <ul className="review-list">
                {skills.map((s) => {
                  const domain = domainOfCategory(s.category)
                  return (
                    <li key={s.id} className={s.status === 'reviewed' ? 'reviewed' : ''}>
                      <small className="review-kind">
                        {DOMAIN_ICON[domain]} {DOMAIN_LABEL[domain]} · <span className={`badge ${s.status === 'reviewed' ? '' : 'great'}`}>{SKILL_STATUS[s.status]}</span> · {when(s.updatedAt)}
                      </small>
                      <p>
                        <code>{s.name}</code> {s.description}
                      </p>
                      <div className="review-actions">
                        {s.status !== 'reviewed' && (
                          <button className="btn small" disabled={busy} onClick={() => void act('keep', s.id)}>
                            👍 괜찮아요
                          </button>
                        )}
                        <button className="btn small ghost" disabled={busy} onClick={() => void openSkill(s.name)}>
                          📄 내용 보기
                        </button>
                        <button
                          className="btn small ghost"
                          disabled={busy}
                          onClick={() =>
                            void act('archive', s.id, undefined, `"${s.name}" 스킬을 보관함으로 치울까요?\n${josa(game.name, '이', '가')} 이 스킬을 더 이상 쓰지 않아요. 언제든 되돌릴 수 있어요.`)
                          }
                        >
                          📦 치우기
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {!!data.trash.length && (
            <section className="book-section">
              <h3>↩️ 최근에 치운 것</h3>
              <ul className="review-list">
                {data.trash.map((t) => (
                  <li key={t.at} className="reviewed">
                    <small className="review-kind">
                      {t.kind === 'skill' ? '📦 보관한 스킬' : t.kind === 'memory-edit' ? '✏️ 고치기 전 기억' : '🗑 지운 기억'} · {when(t.at)}
                    </small>
                    <p>{t.kind === 'skill' ? `${t.name} — ${t.description ?? ''}` : t.text}</p>
                    <div className="review-actions">
                      <button className="btn small ghost" disabled={busy} onClick={() => void act('restore', String(t.at))}>
                        되돌리기
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {skillView && (
        <Modal title={`📄 ${skillView.name}`} onClose={() => setSkillView(null)} wide>
          <div className="file-body">
            <Markdown text={skillView.text} />
          </div>
        </Modal>
      )}
    </Modal>
  )
}
