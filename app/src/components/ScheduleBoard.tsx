import { useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type Activity, type DayId, type ScheduleInfo } from '../agent/bridge'
import { josa } from '../game/josa'
import { Modal } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 월요일부터 보여 준다 */
const ORDER: DayId[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const STATUS = { started: '하는 중', done: '했어요', rested: '쉬었어요', skipped: '넘어갔어요', failed: '못 했어요' } as const
const man = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString())

/** 📅 이번 주 일과 — 요일마다 할 일을 정해 두면 주민이 그 시각에 알아서 한다 */
export function ScheduleBoard({ game, onClose }: { game: GameState; onClose: () => void }) {
  const [data, setData] = useState<ScheduleInfo>()
  const [picking, setPicking] = useState<DayId | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    bridge
      .schedule(game.profile)
      .then(setData)
      .catch((e) => setError(message(e).includes('not found') ? '브릿지를 새로 켜야 일과표가 보여요 (./start.sh --restart)' : message(e)))
  }, [game.profile])

  const save = async (change: Parameters<typeof bridge.saveSchedule>[1]) => {
    setError('')
    try {
      setData(await bridge.saveSchedule(game.profile, change))
    } catch (e) {
      setError(message(e))
    }
  }

  if (!data) return <Modal title="📅 이번 주 일과" onClose={onClose}>{error ? <p className="error">{error}</p> : <p className="empty">달력을 펼치는 중…</p>}</Modal>

  const act = (a: Activity) => data.activities[a]
  const cloudDays = ORDER.filter((d) => act(data.week[d]).cloud).length

  return (
    <Modal title={`📅 ${game.name}의 이번 주`} onClose={onClose} wide>
      <div className="sched-head">
        <label className="via-toggle">
          <input type="checkbox" checked={data.enabled} onChange={(e) => void save({ enabled: e.target.checked })} />
          {data.enabled ? '일과대로 지내는 중' : '쉬는 중 (켜면 일과대로 지내요)'}
        </label>
        <select aria-label="하루를 시작하는 시각" className="courier-pick" value={data.hour} onChange={(e) => void save({ hour: Number(e.target.value) })}>
          {Array.from({ length: 15 }, (_, i) => i + 6).map((h) => (
            <option key={h} value={h}>
              매일 {h}시에 시작
            </option>
          ))}
        </select>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="week">
        {ORDER.map((d) => {
          const a = act(data.week[d])
          const isToday = d === data.today.day
          const done = isToday ? data.today.done : null
          return (
            <div key={d} className={`day ${isToday ? 'today' : ''} ${a.cloud ? 'cloud' : 'free'}`}>
              <button className={`day-card ${picking === d ? 'picking' : ''}`} onClick={() => setPicking(picking === d ? null : d)}>
                <small>
                  {data.dayLabel[d]}
                  {isToday ? ' · 오늘' : ''}
                </small>
                <span className="day-icon">{a.icon}</span>
                <b>{a.label}</b>
                {done && <em className={`day-status ${done.status}`}>{STATUS[done.status]}</em>}
              </button>
            </div>
          )
        })}
      </div>

      {picking && (
        <section className="day-picker">
          <b>{data.dayLabel[picking]}요일에 할 일</b>
          <div>
            {(Object.keys(data.activities) as Activity[]).map((k) => (
              <button
                key={k}
                className={k === data.week[picking] ? 'on' : ''}
                onClick={() => {
                  const day = picking
                  setPicking(null)
                  void save({ week: { [day]: k } })
                }}
              >
                <span>{data.activities[k].icon}</span>
                {data.activities[k].label}
                <small>{data.activities[k].cloud ? '한도 씀' : '무료'}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="sched-cost">
        <div>
          <b>이번 주 예상 {man(data.estimate.tokens)} 토큰</b>
          {data.estimate.share != null && <span> · 평소 한 주의 {data.estimate.share}%</span>}
        </div>
        <small>
          한도를 쓰는 날 {cloudDays}일 · 체력이 40% 아래면 그날은 쉬어요 · 쉬는 날엔 자동으로 도는 일도 멈춰요
        </small>
      </section>

      {!!data.log.length && (
        <section className="book-section">
          <h3>지난 일과</h3>
          <ul className="sched-log">
            {data.log.slice(0, 10).map((l) => (
              <li key={l.date}>
                <span className="log-day">
                  {l.date.slice(5).replace('-', '/')} ({data.dayLabel[l.day]})
                </span>
                <span>
                  {act(l.activity).icon} {act(l.activity).label} · <b>{STATUS[l.status]}</b>
                </span>
                {l.note && <small>{l.note}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!data.log.length && !data.enabled && (
        <p className="hint">요일 칸을 눌러 할 일을 바꿔 보세요. 켜 두면 {josa(game.name, '이', '가')} 매일 {data.hour}시에 그날 일과를 해요.</p>
      )}
    </Modal>
  )
}
