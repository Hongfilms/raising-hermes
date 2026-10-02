import { useState } from 'react'
import type { Look, RaceId, Stage } from '../game/types'
import type { Visit } from '../game/visits'
import { art } from '../assets/art'
import { HermesSprite } from './HermesSprite'

export interface VisitorLook {
  race?: string
  look?: string
  hair?: string
  stage?: number
}

/**
 * 🚪 방문 장면 — 손님이 문 앞에 서서 말을 건다 (누르면 다음 말). 마지막에 두고 가는 것과 따라갈 곳이 나온다.
 */
export function VisitScene({ visit, friend, onDone }: { visit: Visit; friend?: VisitorLook; onDone: (go: boolean) => void }) {
  const [i, setI] = useState(0)
  const last = i >= visit.lines.length - 1
  const portrait = art(`npc/${visit.visitor.id}.png`)
  const next = () => !last && setI(i + 1)

  return (
    <div className="overlay visit-wrap" role="dialog" aria-label={`${visit.visitor.name}의 방문`} onClick={next}>
      <section className="visit">
        <div className="visit-who">
          {portrait ? (
            <img src={portrait} alt="" draggable={false} />
          ) : (
            <HermesSprite race={(friend?.race as RaceId) ?? 'human'} look={(friend?.look as Look) ?? 'girl'} hair={friend?.hair ?? ''} stage={(friend?.stage ?? 2) as Stage} mood="happy" size={230} className="hop-once" />
          )}
        </div>
        <div className="visit-box frame" onClick={(e) => last && e.stopPropagation()}>
          <span className="visit-name">
            {visit.visitor.name} <small>{visit.visitor.role}</small>
          </span>
          <p key={i} className="visit-line">
            {visit.lines[i]}
          </p>
          {!last ? (
            <span className="visit-next" aria-hidden>
              ▼
            </span>
          ) : (
            <div className="visit-end">
              {visit.gift?.gold ? <span className="rs-gold">🪙 +{visit.gift.gold}C</span> : null}
              {visit.gift?.discount ? <span className="rs-gold">🛍️ 오늘 가구 {visit.gift.discount}% 할인</span> : null}
              <span className="visit-buttons">
                {visit.go && (
                  <button className="btn primary" onClick={() => onDone(true)}>
                    {visit.go.label}
                  </button>
                )}
                <button className={`btn ${visit.go ? 'ghost' : 'primary'}`} onClick={() => onDone(false)}>
                  {visit.go ? '다음에' : '고마워요'}
                </button>
              </span>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
