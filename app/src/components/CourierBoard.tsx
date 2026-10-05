import { josa, particle } from '../game/josa'
import { useCallback, useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type CourierInfo, type CourierRequest, type ProposalList } from '../agent/bridge'
import { DOMAIN_ICON, DOMAIN_LABEL } from '../game/growth'
import { Modal, Intro } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const STATUS = { pending: '기다리는 중', running: '하는 중', done: '끝났어요', failed: '못 끝냈어요', declined: '안 하기로 했어요' } as const

/**
 * 🕊️ 전령 — Finder의 "받는곳"에 떨어뜨린 일을 가장 잘하는 주민이 맡고, 결과함으로 배달한다.
 * 실행은 보호자의 사용 한도를 쓰기 때문에, 기본은 승인을 받고 시작한다.
 */
export function CourierBoard({ game, running, onClose }: { game: GameState; running: boolean; onClose: () => void }) {
  const [data, setData] = useState<CourierInfo>()
  const [residents, setResidents] = useState<{ profile: string; name: string }[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [drop, setDrop] = useState('')
  const [duty, setDuty] = useState({ task: '', everyDays: 1 as 1 | 7, hour: 9 })
  const [asks, setAsks] = useState<ProposalList>()

  const load = useCallback(async () => {
    try {
      setData(await bridge.courier())
      setError('')
    } catch (e) {
      setError(message(e))
    }
  }, [])

  useEffect(() => {
    bridge
      .village()
      .then((v) => setResidents(v.residents.map((r) => ({ profile: r.profile, name: r.meta?.name ?? r.profile }))))
      .catch(() => setResidents([]))
  }, [])

  useEffect(() => {
    bridge.proposals().then(setAsks).catch(() => setAsks(undefined))
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 15_000)
    return () => window.clearInterval(timer)
  }, [load])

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

  const scan = () =>
    void guard('scan', async () => {
      setNote('받는곳을 살펴보는 중… (이 컴퓨터의 두뇌가 정리해요)')
      setData(await bridge.courierScan())
      setNote('')
    })

  const approve = (r: CourierRequest, profile?: string) =>
    void guard(r.id, async () => {
      const res = await bridge.courierApprove(r.id, profile)
      setData(res)
      setNote(`${josa(r.profileName ?? '', '이', '가')} "${r.title}"${particle(r.title, '을', '를')} 시작했어요. 끝나면 결과함과 알림으로 알려 드려요.`)
    })

  const send = () =>
    void guard('drop', async () => {
      setNote('일을 정리하는 중… (이 컴퓨터의 두뇌가 맡을 주민을 골라요)')
      setData(await bridge.courierDrop(drop))
      setDrop('')
      setNote('')
    })

  const open = (which: 'inbox' | 'outbox') =>
    void guard(which, async () => {
      await bridge.courierReveal(which).catch(() => {
        throw new Error('폴더는 이 컴퓨터에서만 열 수 있어요. 폰에서는 아래 "바로 던지기"를 써 주세요.')
      })
    })

  const decideAsk = (id: string, action: 'approve' | 'decline') =>
    void guard(id, async () => {
      const r = await bridge.decideProposal(id, action)
      setAsks(r)
      setData(await bridge.courier())
      setNote(r.started ? (r.started.skillName ? `🎓 ${josa(r.started.skillName, '을', '를')} 배웠어요.` : `시작했어요${r.started.title ? `: ${r.started.title}` : ''}.`) : '')
    })

  const lookForAsks = () =>
    void guard('asks', async () => {
      setNote('주민들에게 하고 싶은 일이 있는지 물어보는 중…')
      setAsks(await bridge.refreshProposals())
      setNote('')
    })

  const addDuty = () =>
    void guard('duty', async () => {
      setNote('정기 업무를 정리하는 중…')
      setData(await bridge.courierAddDuty(duty.task.trim(), duty.everyDays, duty.hour))
      setDuty({ task: '', everyDays: 1, hour: 9 })
      setNote('')
    })

  const decline = (r: CourierRequest) =>
    void guard(r.id, async () => {
      setData(await bridge.courierDecline(r.id))
    })

  const pending = (data?.requests ?? []).filter((r) => r.status === 'pending')
  const rest = (data?.requests ?? []).filter((r) => r.status !== 'pending')

  return (
    <Modal title="🕊️ 전령" onClose={onClose} wide>
      <Intro more="이 컴퓨터의 두뇌가 무슨 일인지 정리하고 그 분야를 가장 잘하는 주민에게 배달해요. 승인하면 주민이 진짜로 일하고, 끝나면 결과함 폴더에 결과물이 들어오고 맥 알림이 떠요.">
        <b>받는곳</b> 폴더에 넣으면 알맞은 주민에게 가요.
      </Intro>
      {error && <p className="error">{error}</p>}
      {note && <p className="hint">{note}</p>}

      <div className="courier-head">
        <button className="btn small" disabled={!!busy} onClick={() => open('inbox')}>
          📂 받는곳 열기
        </button>
        <button className="btn small ghost" disabled={!!busy} onClick={() => open('outbox')}>
          🎁 결과함 열기
        </button>
        <button className="btn small ghost" disabled={busy === 'scan'} onClick={scan}>
          {busy === 'scan' ? '살펴보는 중…' : '🔄 지금 살펴보기'}
        </button>
        {data && (
          <label className="via-toggle" title={`체력이 ${data.autoMinStamina}% 이상이고 다른 일이 없을 때만 스스로 시작해요.`}>
            <input type="checkbox" checked={data.settings.autoRun} onChange={(e) => void guard('auto', async () => setData(await bridge.courierSettings(e.target.checked)))} />{' '}
            승인 없이 알아서 하기 (체력 {data.autoMinStamina}% 이상일 때)
          </label>
        )}
      </div>

      {!data ? (
        <p className="empty">전령을 부르는 중…</p>
      ) : (
        <>
          <section className="book-section">
            <h3>🙋 주민이 먼저 하고 싶어 하는 일 ({asks?.count ?? 0})</h3>
            <Intro more="아직 안 본 시험, 제일 약한 분야, 친구가 가진 스킬, 받는곳에서 기다리는 일을 보고 물어봐요.">
              {josa(game.guardianTitle, '이', '가')} 승인해야 시작해요.
            </Intro>
            {asks?.pending.length ? (
              <ul className="review-list">
                {asks.pending.map((a) => (
                  <li key={a.id}>
                    <small className="review-kind">
                      {a.kind === 'exam' ? '📊 실력 시험' : a.kind === 'learning' ? '🔁 스스로 연습' : a.kind === 'share' ? '🎓 친구에게 배우기' : '🕊️ 기다리는 일'} · {a.name} ·{' '}
                      {a.why}
                    </small>
                    <p>“{a.text}”</p>
                    <div className="review-actions">
                      <button className="btn small" disabled={!!busy || running} onClick={() => decideAsk(a.id, 'approve')} title={running ? '다른 일이 진행 중이에요' : ''}>
                        ✅ 그렇게 해
                      </button>
                      <button className="btn small ghost" disabled={!!busy} onClick={() => decideAsk(a.id, 'decline')}>
                        나중에
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">
                지금은 부탁할 게 없대요.{' '}
                <button className="btn small ghost" disabled={!!busy} onClick={lookForAsks}>
                  {busy === 'asks' ? '물어보는 중…' : '🙋 물어보기'}
                </button>
              </p>
            )}
          </section>

          <section className="book-section work-form">
            <h3>✍️ 바로 던지기</h3>
            <p className="hint">폴더까지 갈 것도 없이 여기에 적어도 돼요. 폰에서도 똑같이 쓸 수 있어요.</p>
            <textarea
              rows={3}
              maxLength={1500}
              value={drop}
              onChange={(e) => setDrop(e.target.value)}
              placeholder="예: 다음 주 제주 2박 3일 일정을 표로 짜줘. 아이 둘이랑 버스로 다닐 거야."
              aria-label="바로 던질 일"
            />
            <div className="review-actions">
              <button className="btn small primary" disabled={!!busy || drop.trim().length < 2} onClick={send}>
                {busy === 'drop' ? '정리하는 중…' : '🕊️ 전령에게 주기'}
              </button>
            </div>
          </section>

          <section className="book-section work-form">
            <h3>⏰ 정기적으로 맡기는 일 ({data.duties.length})</h3>
            <Intro>정해 둔 시간에 승인 없이 시작해요 · 체력 {data.autoMinStamina}% 아래면 쉬어요</Intro>
            {!!data.duties.length && (
              <ul className="review-list">
                {data.duties.map((d) => (
                  <li key={d.id} className={d.enabled ? '' : 'reviewed'}>
                    <small className="review-kind">
                      {d.everyDays === 7 ? '매주' : '매일'} {d.hour}시 · {DOMAIN_ICON[d.domain]} {DOMAIN_LABEL[d.domain]} · {d.profileName ?? '맡을 주민 없음'}
                      {d.lastRunAt ? ` · 마지막 ${when(d.lastRunAt)}` : ' · 아직 안 했어요'}
                    </small>
                    <p>
                      <b>{d.title}</b> — {d.task}
                    </p>
                    <div className="review-actions">
                      <button className="btn small ghost" disabled={!!busy} onClick={() => void guard(d.id, async () => setData(await bridge.courierDuty(d.id, { enabled: !d.enabled })))}>
                        {d.enabled ? '⏸ 잠시 멈춤' : '▶️ 다시 켜기'}
                      </button>
                      <button className="btn small ghost" disabled={!!busy} onClick={() => void guard(d.id, async () => setData(await bridge.courierDuty(d.id, { remove: true })))}>
                        🗑 없애기
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <textarea
              rows={2}
              maxLength={600}
              value={duty.task}
              onChange={(e) => setDuty({ ...duty, task: e.target.value })}
              placeholder="예: 어제 받은 메일 중 답장이 필요한 것만 골라 정리해줘"
              aria-label="정기적으로 맡길 일"
            />
            <div className="review-actions">
              <select aria-label="주기" value={duty.everyDays} onChange={(e) => setDuty({ ...duty, everyDays: Number(e.target.value) === 7 ? 7 : 1 })} className="courier-pick">
                <option value={1}>매일</option>
                <option value={7}>매주</option>
              </select>
              <select aria-label="시각" value={duty.hour} onChange={(e) => setDuty({ ...duty, hour: Number(e.target.value) })} className="courier-pick">
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {h}시
                  </option>
                ))}
              </select>
              <button className="btn small" disabled={!!busy || duty.task.trim().length < 2} onClick={addDuty}>
                {busy === 'duty' ? '정리하는 중…' : '⏰ 정기 업무로 두기'}
              </button>
            </div>
          </section>

          <section className="book-section">
            <h3>📥 기다리는 일 ({pending.length})</h3>
            {pending.length === 0 ? (
              <p className="empty">받는곳이 비어 있어요. 폴더에 파일을 떨어뜨려 보세요.</p>
            ) : (
              <ul className="review-list">
                {pending.map((r) => (
                  <li key={r.id}>
                    <small className="review-kind">
                      📄 {r.file} · {when(r.at)}{r.from ? ` · ${r.from}에서` : ''} {r.source === 'local' ? '· 🧠 두뇌가 정리함' : '· 규칙으로 정리함'}
                    </small>
                    <p>
                      <b>{r.title}</b> — {r.task}
                    </p>
                    <small className="review-kind">
                      {DOMAIN_ICON[r.domain]} {DOMAIN_LABEL[r.domain]} · {r.profileName ? `${r.profileName} — ${r.why}` : r.why}
                      {(r.risk ?? 0) >= 0.5 && <b className="risk-tag" title="결제·보내기·삭제·로그인처럼 조심할 일로 보여요. 알아서 시작하지 않고 승인을 기다려요"> ⚠️ 조심할 일</b>}
                    </small>
                    <div className="review-actions">
                      <button className="btn small" disabled={!!busy || running || !r.profile} onClick={() => approve(r)} title={running ? '다른 일이 진행 중이에요' : ''}>
                        ✅ 맡기기
                      </button>
                      {residents.length > 1 && (
                        <select
                          aria-label="다른 주민에게 맡기기"
                          value=""
                          disabled={!!busy || running}
                          onChange={(e) => e.target.value && approve(r, e.target.value)}
                          className="courier-pick"
                        >
                          <option value="">다른 주민에게…</option>
                          {residents
                            .filter((p) => p.profile !== r.profile)
                            .map((p) => (
                              <option key={p.profile} value={p.profile}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      )}
                      <button className="btn small ghost" disabled={!!busy} onClick={() => decline(r)}>
                        🗑 안 할래요
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!!rest.length && (
            <section className="book-section">
              <h3>📦 지난 전령</h3>
              <ul className="review-list">
                {rest.map((r) => (
                  <li key={r.id} className={r.status === 'running' ? '' : 'reviewed'}>
                    <small className="review-kind">
                      {r.status === 'done' ? '🎁' : r.status === 'running' ? '⏳' : r.status === 'failed' ? '⚠️' : '🗑'} {STATUS[r.status]} · {r.profileName ?? '—'} ·{' '}
                      {when(r.finishedAt ?? r.startedAt ?? r.at)}
                    </small>
                    <p>
                      <b>{r.title}</b>
                      {r.reason ? ` — ${r.reason}` : ''}
                    </p>
                    {!!r.files?.length && <small className="review-kind">결과물: {r.files.join(', ')}</small>}
                    {r.status === 'done' && (
                      <div className="review-actions">
                        <button className="btn small ghost" onClick={() => open('outbox')}>
                          🎁 결과함에서 보기
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="hint">
            받는곳: <code>{data.inbox}</code>
            <br />
            결과함: <code>{data.outbox}</code>
          </p>
          <p className="hint">일은 {game.guardianTitle}의 사용 한도를 써요. 큰 일을 여러 개 맡길 때는 ⚡ 체력을 먼저 확인해 주세요.</p>
        </>
      )}
    </Modal>
  )
}
