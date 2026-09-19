import { josa } from '../game/josa'
import { useCallback, useEffect, useState } from 'react'
import { bridge, type DiaryInfo } from '../agent/bridge'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const day = (date: string) => date.slice(5).replace('-', '월 ') + '일'

/**
 * 📔 하루 정리 — 주민이 아침에 세운 계획과 밤에 돌아본 하루.
 * 여기서 나온 "기억 후보"는 보호자가 승인해야 진짜 기억이 된다 (글쓰기는 이 컴퓨터의 로컬 두뇌라 한도를 쓰지 않는다).
 */
export function DiarySection({
  profile,
  name,
  onPending,
}: {
  profile: string
  name: string
  onPending: (n: number) => void
}) {
  const [data, setData] = useState<DiaryInfo>()
  const [busy, setBusy] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [history, setHistory] = useState(false)

  const apply = useCallback(
    (d: DiaryInfo) => {
      setData(d)
      onPending(d.pending + d.wishes.length)
    },
    [onPending],
  )

  useEffect(() => {
    bridge
      .diary(profile)
      .then(apply)
      .catch((e) => setError(message(e)))
  }, [profile, apply])

  const guard = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy('')
    }
  }

  const write = (kind: 'plan' | 'reflect') =>
    void guard(kind, async () => {
      setNote(kind === 'plan' ? '오늘 계획을 세우는 중… (이 컴퓨터의 두뇌라 한도를 쓰지 않아요)' : '하루를 돌아보는 중… (이 컴퓨터의 두뇌라 한도를 쓰지 않아요)')
      await bridge.diaryTick({ profile, kind })
      apply(await bridge.diary(profile))
      setNote('')
    })

  const decide = (id: string, action: 'keep' | 'drop', text?: string) =>
    void guard(id, async () => {
      apply(await bridge.diaryDecide(profile, id, action, text))
      setEditing(null)
    })

  const wish = (cycleId: string, action: 'approve' | 'decline') =>
    void guard(cycleId, async () => {
      const r = await bridge.diaryWish(profile, cycleId, action)
      apply(r)
      setNote(r.taught ? `🎓 ${josa(name, '이', '가')} ${josa(r.taught.skillName, '을', '를')} 배웠어요.` : '')
    })

  const teacher = () =>
    void guard('teacher', async () => {
      setNote('선생님(집사)이 오늘 사실과 대조하는 중…')
      const r = await bridge.diaryTeacher(profile)
      apply(r)
      setNote(`선생님이 ${r.polished}개를 다듬고 ${r.dropped}개를 걸렀어요 (${r.tokens.toLocaleString()} 토큰).`)
    })

  const today = data?.today
  const entry = (label: string, kind: 'plan' | 'reflect') => {
    const e = kind === 'plan' ? today?.plan : today?.reflect
    return (
      <div className="diary-entry">
        <small className="review-kind">{label}</small>
        {e ? (
          <p>
            {e.text}
            {e.source === 'template' && <span className="badge"> 두뇌를 못 써서 기본 문장</span>}
          </p>
        ) : (
          <p className="empty">
            아직 없어요.{' '}
            <button className="btn small ghost" disabled={!!busy} onClick={() => write(kind)}>
              {busy === kind ? '쓰는 중…' : kind === 'plan' ? '📔 오늘 계획 세우기' : '🌙 하루 돌아보기'}
            </button>
          </p>
        )}
      </div>
    )
  }

  return (
    <section className="book-section">
      <h3>📔 하루 정리</h3>
      <p className="hint">
        {josa(name, '이', '가')} 아침에 세운 계획과 밤에 돌아본 하루예요. 글쓰기는 이 컴퓨터의 두뇌가 해서 한도를 쓰지 않아요. 아래 <b>기억 후보</b>는 보호자가 승인해야 진짜 기억이 돼요.
      </p>
      {error && <p className="error">{error}</p>}
      {note && <p className="hint">{note}</p>}

      {!data ? (
        <p className="empty">하루 정리를 읽는 중…</p>
      ) : (
        <>
          <div className="diary-today">
            {entry('☀️ 아침 계획', 'plan')}
            {entry('🌙 밤 성찰', 'reflect')}
          </div>

          <h4 className="diary-sub">🧠 기억 후보 ({data.proposals.length})</h4>
          {data.proposals.length === 0 ? (
            <p className="empty">승인을 기다리는 기억 후보가 없어요.</p>
          ) : (
            <ul className="review-list">
              {data.proposals.map((p) => (
                <li key={p.id}>
                  <small className="review-kind">
                    {day(p.date)} · {p.source === 'teacher' ? '🎓 선생님이 다듬음' : '🧠 스스로 적음'}
                  </small>
                  {editing?.id === p.id ? (
                    <>
                      <textarea rows={3} maxLength={400} value={editing.text} onChange={(e) => setEditing({ id: p.id, text: e.target.value })} aria-label="기억 후보 고치기" />
                      <div className="review-actions">
                        <button className="btn small primary" disabled={!!busy || !editing.text.trim()} onClick={() => decide(p.id, 'keep', editing.text)}>
                          이대로 기억하기
                        </button>
                        <button className="btn small ghost" onClick={() => setEditing(null)}>
                          취소
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p>{p.text}</p>
                      {p.draft && <small className="review-kind">처음 쓴 것: {p.draft}</small>}
                      {p.teacherWhy && <small className="review-kind">선생님: {p.teacherWhy}</small>}
                      <div className="review-actions">
                        <button className="btn small" disabled={!!busy} onClick={() => decide(p.id, 'keep')}>
                          👍 기억할래요
                        </button>
                        <button className="btn small ghost" disabled={!!busy} onClick={() => setEditing({ id: p.id, text: p.text })}>
                          ✏️ 고쳐서 기억
                        </button>
                        <button className="btn small ghost" disabled={!!busy} onClick={() => decide(p.id, 'drop')}>
                          🗑 버리기
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!!data.proposals.length && !today?.teacher && (
            <button className="btn small ghost" disabled={!!busy} onClick={teacher}>
              {busy === 'teacher' ? '검토 중…' : '🎓 선생님께 검토 받기 (한도를 조금 써요)'}
            </button>
          )}

          {!!data.wishes.length && (
            <>
              <h4 className="diary-sub">🎓 배우고 싶어요</h4>
              <ul className="review-list">
                {data.wishes.map((w) => (
                  <li key={w.cycleId}>
                    <small className="review-kind">마을에서 {josa(w.fromName, '을', '를')} 만나고</small>
                    <p>
                      <code>{w.skillName}</code> {w.why && `— ${w.why}`}
                    </p>
                    <div className="review-actions">
                      <button className="btn small" disabled={!!busy} onClick={() => wish(w.cycleId, 'approve')}>
                        👍 배우게 하기
                      </button>
                      <button className="btn small ghost" disabled={!!busy} onClick={() => wish(w.cycleId, 'decline')}>
                        나중에
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {data.days.length > 1 && (
            <>
              <button className="btn small ghost" onClick={() => setHistory(!history)}>
                {history ? '지난 날 접기' : `📅 지난 날 보기 (${data.days.length - 1})`}
              </button>
              {history && (
                <ul className="review-list">
                  {data.days.slice(1).map((d) => (
                    <li key={d.date} className="reviewed">
                      <small className="review-kind">{day(d.date)}</small>
                      {d.plan && <p>☀️ {d.plan}</p>}
                      {d.reflect && <p>🌙 {d.reflect}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
