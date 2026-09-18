import { useCallback, useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type CourierInfo, type CourierRequest } from '../agent/bridge'
import { DOMAIN_ICON, DOMAIN_LABEL } from '../game/growth'
import { Modal } from './ui'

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
      .then((v) => setResidents(v.residents.map((r) => ({ profile: r.profile, name: r.name }))))
      .catch(() => setResidents([]))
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
      setNote(`${r.profileName ?? ''}이(가) "${r.title}"을(를) 시작했어요. 끝나면 결과함과 알림으로 알려 드려요.`)
    })

  const decline = (r: CourierRequest) =>
    void guard(r.id, async () => {
      setData(await bridge.courierDecline(r.id))
    })

  const pending = (data?.requests ?? []).filter((r) => r.status === 'pending')
  const rest = (data?.requests ?? []).filter((r) => r.status !== 'pending')

  return (
    <Modal title="🕊️ 전령" onClose={onClose} wide>
      <p className="hint">
        Finder의 <b>받는곳</b> 폴더에 파일이나 메모를 떨어뜨리면, 이 컴퓨터의 두뇌가 무슨 일인지 정리하고 그 분야를 가장 잘하는 주민에게 배달해요. 승인하면 주민이 진짜로
        일하고, 끝나면 <b>결과함</b> 폴더에 결과물이 들어오고 맥 알림이 떠요.
      </p>
      {error && <p className="error">{error}</p>}
      {note && <p className="hint">{note}</p>}

      <div className="courier-head">
        <button className="btn small" disabled={!!busy} onClick={() => void bridge.courierReveal('inbox')}>
          📂 받는곳 열기
        </button>
        <button className="btn small ghost" disabled={!!busy} onClick={() => void bridge.courierReveal('outbox')}>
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
            <h3>📥 기다리는 일 ({pending.length})</h3>
            {pending.length === 0 ? (
              <p className="empty">받는곳이 비어 있어요. 폴더에 파일을 떨어뜨려 보세요.</p>
            ) : (
              <ul className="review-list">
                {pending.map((r) => (
                  <li key={r.id}>
                    <small className="review-kind">
                      📄 {r.file} · {when(r.at)} {r.source === 'local' ? '· 🧠 두뇌가 정리함' : '· 규칙으로 정리함'}
                    </small>
                    <p>
                      <b>{r.title}</b> — {r.task}
                    </p>
                    <small className="review-kind">
                      {DOMAIN_ICON[r.domain]} {DOMAIN_LABEL[r.domain]} · {r.profileName ? `${r.profileName} — ${r.why}` : r.why}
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
                        <button className="btn small ghost" onClick={() => void bridge.courierReveal('outbox')}>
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
