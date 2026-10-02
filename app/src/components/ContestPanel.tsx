import { useCallback, useEffect, useRef, useState } from 'react'
import type { Look, RaceId, Stage } from '../game/types'
import { bridge, type Contest, type ContestInfo } from '../agent/bridge'
import { HermesSprite } from './HermesSprite'
import { Intro, Modal } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const STATUS = { waiting: '차례를 기다려요', running: '시험 보는 중', done: '끝', failed: '끝내지 못했어요', skipped: '나가지 못했어요' } as const
const MEDAL = ['🥇', '🥈', '🥉']

/**
 * 🏆 대회 — 프린세스 메이커의 수확제처럼, 주민들이 같은 실력 시험으로 겨룬다.
 * 진짜 시험·진짜 채점이라 한도를 쓴다(주민마다 시험 한 번). 점수는 각자의 성장 곡선에도 남는다.
 */
export function ContestPanel({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [info, setInfo] = useState<ContestInfo>()
  const [domain, setDomain] = useState('')
  const [error, setError] = useState('')
  const [setup, setSetup] = useState(false)
  const wasRunning = useRef(false)

  const load = useCallback(() => {
    bridge
      .contest()
      .then((i) => {
        setInfo(i)
        setDomain((d) => d || i.domains[0]?.domain || '')
        const running = i.current?.status === 'running'
        if (wasRunning.current && !running) onDone()
        wasRunning.current = running
      })
      .catch((e) => setError(message(e).includes('not found') ? '브릿지를 새로 켜야 대회를 열 수 있어요 (./start.sh --restart)' : message(e)))
  }, [onDone])

  useEffect(() => {
    load()
    const t = window.setInterval(load, 4000)
    return () => window.clearInterval(t)
  }, [load])

  const start = async () => {
    if (!info) return
    const who = info.entrants.filter((e) => e.loggedIn)
    const d = info.domains.find((x) => x.domain === domain)
    if (!window.confirm(`${d?.label} 대회를 열까요?\n${who.map((e) => e.name).join(', ')} — 한 명씩 차례로 진짜 시험을 봐요.\n시험 ${who.length}번만큼 한도를 써요 (한 번에 수업 한 번 정도).`)) return
    setError('')
    try {
      setInfo(await bridge.startContest(domain))
      setSetup(false)
      wasRunning.current = true
    } catch (e) {
      setError(message(e))
    }
  }

  if (!info)
    return (
      <Modal title="🏆 대회" onClose={onClose}>
        {error ? <p className="error">{error}</p> : <p className="empty">대회장을 여는 중…</p>}
      </Modal>
    )

  const look = (profile: string) => info.entrants.find((e) => e.profile === profile)
  const sprite = (profile: string, size: number, mood: 'happy' | 'normal' | 'upset' = 'normal') => {
    const e = look(profile)
    return <HermesSprite race={(e?.meta?.race as RaceId) ?? 'human'} look={(e?.meta?.look as Look) ?? 'girl'} hair={e?.meta?.hair ?? ''} stage={(e?.stage ?? 2) as Stage} mood={mood} size={size} className={mood === 'happy' ? 'hop-once' : 'idle'} />
  }
  const c = info.current
  const showing = !setup && c ? c : null

  return (
    <Modal title="🏆 대회" onClose={onClose} wide>
      {error && <p className="error">{error}</p>}

      {showing ? (
        <ContestView c={showing} prizes={info.prizes} sprite={sprite} />
      ) : (
        <>
          <Intro more="한 명씩 차례로 같은 문제를 풀고 집사가 같은 기준으로 채점해요. 점수는 각자의 성장 곡선에도 남고, 결과는 평소 시험처럼 방에서 확인해요. 확인하지 않은 지난 결과가 있는 주민은 나가지 못해요.">
            같은 시험으로 겨뤄요 · 상금 {info.prizes.join(' / ')}C
          </Intro>
          <div className="contest-domains">
            {info.domains.map((d) => (
              <button key={d.domain} className={`brain-option ${domain === d.domain ? 'on' : ''}`} onClick={() => setDomain(d.domain)}>
                <b>{d.label}</b>
                <small>{d.title}</small>
              </button>
            ))}
          </div>
          <div className="contest-lineup">
            {info.entrants.map((e) => (
              <div key={e.profile} className={e.loggedIn && !e.pending ? '' : 'out'}>
                {sprite(e.profile, 90)}
                <b>{e.name}</b>
                <small>{!e.loggedIn ? '두뇌 로그인 필요' : e.pending ? '지난 결과 확인 먼저' : '나갈 수 있어요'}</small>
              </div>
            ))}
          </div>
        </>
      )}

      <footer className="modal-foot center">
        {showing ? (
          showing.status !== 'running' && (
            <button className="btn" onClick={() => setSetup(true)}>
              새 대회 열기
            </button>
          )
        ) : (
          <>
            {c && (
              <button className="btn ghost" onClick={() => setSetup(false)}>
                지난 대회 보기
              </button>
            )}
            <button className="btn primary" disabled={info.busy || !domain} onClick={() => void start()}>
              {info.busy ? '다른 일이 끝나면 열 수 있어요' : '대회 열기'}
            </button>
          </>
        )}
      </footer>
    </Modal>
  )
}

function ContestView({ c, prizes, sprite }: { c: Contest; prizes: number[]; sprite: (profile: string, size: number, mood?: 'happy' | 'normal' | 'upset') => React.ReactNode }) {
  const ranked = c.entrants.filter((e) => e.rank).sort((a, b) => a.rank! - b.rank! || a.name.localeCompare(b.name))
  const rest = c.entrants.filter((e) => !e.rank)
  return (
    <div className="contest">
      <p className="contest-title">
        <b>{c.label} 대회</b> · {c.title}
        {c.status === 'running' && <span className="pill live">진행 중</span>}
      </p>
      {c.status === 'stopped' && <p className="error">{c.note ?? '대회가 멈췄어요'}</p>}

      {c.status === 'done' && !!ranked.length && (
        <div className="podium">
          {ranked.map((e) => (
            <div key={e.profile} className={`podium-step r${e.rank}`}>
              {sprite(e.profile, e.rank === 1 ? 130 : 100, e.rank === 1 ? 'happy' : 'normal')}
              <b>
                {MEDAL[e.rank! - 1] ?? `${e.rank}등`} {e.name}
              </b>
              <span className="podium-score">{e.score}점</span>
              {!!e.prize && <small>🪙 +{e.prize}C</small>}
            </div>
          ))}
        </div>
      )}
      {c.status === 'done' && !ranked.length && <p className="empty">끝까지 치른 주민이 없어서 순위가 없어요.</p>}

      {(c.status !== 'done' || !!rest.length) && (
        <ul className="contest-list">
          {(c.status === 'done' ? rest : c.entrants).map((e) => (
            <li key={e.profile} className={e.status}>
              {sprite(e.profile, 54)}
              <b>{e.name}</b>
              <span>
                {e.status === 'done' ? `${e.score}점` : STATUS[e.status]}
                {e.status === 'running' && <i className="dots" />}
              </span>
              {e.note && e.status !== 'done' && <small>{e.note}</small>}
            </li>
          ))}
        </ul>
      )}
      {c.status === 'running' && <p className="hint center">창을 닫아도 대회는 계속돼요. 상금은 {prizes.join(' / ')}C.</p>}
    </div>
  )
}
