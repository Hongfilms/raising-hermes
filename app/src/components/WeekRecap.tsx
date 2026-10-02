import { useMemo, useState } from 'react'
import type { GameState } from '../game/types'
import { statIcon, statLabel } from '../game/growth'
import { activeWeeks, recapFor, weekStart, type RecapItem } from '../game/recap'
import { josa } from '../game/josa'
import { Modal } from './ui'

const DAYS = ['월', '화', '수', '목', '금', '토', '일']
const KIND = { lesson: '📚', work: '📮', exam: '📊' } as const
const man = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString())
const md = (t: number) => new Date(t).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })

/** 그 주를 한 줄로 — 실제 기록에서만 고른다 */
function lineOf(name: string, r: ReturnType<typeof recapFor>) {
  if (r.empty) return `${josa(name, '은', '는')} 이 주에 푹 쉬었어요.`
  if (r.failed > r.passed) return `쉽지 않은 한 주였어요. ${r.failed}번 넘어졌지만 끝까지 해 봤어요.`
  if (r.avg != null && r.avg >= 90) return `눈부신 한 주였어요. 평균 ${r.avg}점!`
  if (r.focus) return `${statLabel[r.focus]}에 푹 빠져 지낸 한 주였어요.`
  return `차근차근 해낸 한 주였어요.`
}

/** 📜 주간 결산 — 프린세스 메이커의 "이달의 결과"처럼, 한 주를 한 장으로 돌아본다 */
export function WeekRecap({ game, initial, onClose }: { game: GameState; initial?: number; onClose: () => void }) {
  const weeks = useMemo(() => {
    const set = new Set([...activeWeeks(game), weekStart(Date.now())])
    return [...set].sort((a, b) => a - b)
  }, [game])
  const [start, setStart] = useState(initial ?? (weeks.length > 1 ? weeks[weeks.length - 2] : weeks[weeks.length - 1]))
  const r = useMemo(() => recapFor(game, start), [game, start])
  const idx = weeks.indexOf(start)
  const thisWeek = start === weekStart(Date.now())

  return (
    <Modal title={`📜 ${game.name}의 한 주`} onClose={onClose}>
      <div className="recap-nav">
        <button className="btn small ghost" disabled={idx <= 0} onClick={() => setStart(weeks[idx - 1])} aria-label="앞 주">
          ◀
        </button>
        <b>
          {md(r.start)} ~ {md(r.end - 1)}
          {thisWeek ? ' · 이번 주' : ''}
        </b>
        <button className="btn small ghost" disabled={idx < 0 || idx >= weeks.length - 1} onClick={() => setStart(weeks[idx + 1])} aria-label="다음 주">
          ▶
        </button>
      </div>

      <div className="recap-days">
        {r.days.map((items, i) => (
          <div key={i} className={`recap-day ${items.length ? 'on' : ''}`} title={items.map((x) => x.title).join('\n')}>
            <small>{DAYS[i]}</small>
            <span>{items.length ? items.slice(0, 3).map((x: RecapItem, j) => <i key={j}>{KIND[x.kind]}</i>) : '·'}</span>
            {items.length > 3 && <em>+{items.length - 3}</em>}
          </div>
        ))}
      </div>

      <p className="recap-line">{lineOf(game.name, r)}</p>

      {!r.empty && (
        <>
          <div className="recap-nums">
            <div>
              <b>{r.passed}</b>
              <small>해낸 일</small>
            </div>
            <div>
              <b>{r.failed}</b>
              <small>아쉬운 일</small>
            </div>
            <div>
              <b>{r.avg ?? '–'}</b>
              <small>평균 점수</small>
            </div>
            <div>
              <b>{r.goldIn ? `+${r.goldIn}` : 0}</b>
              <small>번 골드{r.goldOut ? ` · 쓴 ${r.goldOut}` : ''}</small>
            </div>
          </div>

          {r.best && (
            <p className="recap-best">
              🏅 가장 잘한 일: <b>{r.best.title}</b> ({r.best.score}점)
            </p>
          )}

          {r.gains && !!r.gains.length && (
            <ul className="recap-gains">
              {r.gains.map((g) => (
                <li key={g.key}>
                  {statIcon[g.key]} {statLabel[g.key]} <b className={g.to < g.from ? 'down' : ''}>{g.to >= g.from ? '+' : ''}{Math.round(g.to - g.from)}</b>
                </li>
              ))}
            </ul>
          )}

          <p className="hint center">이 주에 쓴 한도: {man(r.tokens)} 토큰</p>
        </>
      )}
      <footer className="modal-foot center">
        <button className="btn primary" onClick={onClose}>
          {thisWeek ? '이번 주도 힘내자' : '수고했어'}
        </button>
      </footer>
    </Modal>
  )
}
