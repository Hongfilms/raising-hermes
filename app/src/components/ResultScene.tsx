import { useEffect, useState } from 'react'
import type { GameState, SkillStat, Stage } from '../game/types'
import { STAGE_NAME, statIcon, statLabel } from '../game/growth'
import { josa } from '../game/josa'
import { HermesSprite } from './HermesSprite'

export interface ResultSceneData {
  kind: 'lesson' | 'work' | 'exam'
  title: string
  success: boolean
  score: number | null
  gold: number
  stats: { key: SkillStat; from: number; to: number }[]
  xp: { from: number; to: number; floor: number; next: number | null }
  stage: Stage
}

/** 점수로 정하는 결과 도장 — 진짜 채점 결과만 쓴다 */
function verdictOf(d: ResultSceneData) {
  if (d.kind === 'exam') return { stamp: d.score != null ? `${d.score}점` : '시험 끝', tone: (d.score ?? 0) >= 80 ? 'great' : (d.score ?? 0) >= 60 ? 'good' : 'sad' }
  if (!d.success) return { stamp: '아쉬워요…', tone: 'sad' }
  if ((d.score ?? 0) >= 90) return { stamp: '대성공!', tone: 'great' }
  return { stamp: d.kind === 'work' ? '해냈어요!' : '성공!', tone: 'good' }
}

const LINES: Record<string, (name: string, title: string) => string> = {
  great: (_n, t) => `${t}! 저 이번엔 정말 잘한 것 같아요!`,
  good: (_n, t) => `${t}, 보셨어요? 조금 더 자란 것 같아요.`,
  sad: (_n, t) => `${t}… 이번엔 잘 안 됐어요. 다음엔 꼭 해낼게요.`,
}

/**
 * 🎬 결과 장면 — 수업·일·시험이 끝나면 프린세스 메이커처럼 한 장면으로 보여 준다.
 * 도장(대성공/성공/아쉬움) → 능력 막대가 차오름 → 골드 → 다음 성장까지. 숫자는 모두 진짜 채점과 기록에서 온다.
 */
export function ResultScene({ game, data, onClose }: { game: GameState; data: ResultSceneData; onClose: () => void }) {
  const [filled, setFilled] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setFilled(true), 650)
    const onKey = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === 'Escape') && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const v = verdictOf(data)
  const span = (data.xp.next ?? data.xp.to + 1) - data.xp.floor
  const pct = (x: number) => `${Math.max(0, Math.min(100, ((x - data.xp.floor) / span) * 100))}%`
  const kindLabel = data.kind === 'exam' ? '실력 시험' : data.kind === 'work' ? '맡긴 일' : '수업'

  return (
    <div className="overlay result-scene-wrap" role="dialog" aria-label={`${kindLabel} 결과`}>
      <section className={`result-scene frame ${v.tone}`}>
        <p className="rs-kicker">
          {kindLabel} · {data.title}
        </p>
        <div className="rs-stage">
          <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={data.stage} mood={v.tone === 'sad' ? 'upset' : 'happy'} size={190} className={v.tone === 'sad' ? 'idle' : 'hop-once'} />
          <span className={`rs-stamp ${v.tone}`}>{v.stamp}</span>
        </div>
        <p className="rs-line">
          <span className="rs-who">{game.name}</span>
          {LINES[v.tone](game.name, game.guardianTitle)}
        </p>

        <ul className="rs-gains">
          {data.stats.map((s, i) => (
            <li key={s.key} style={{ animationDelay: `${0.5 + i * 0.18}s` }}>
              <span className="rs-name">
                {statIcon[s.key]} {statLabel[s.key]}
              </span>
              <span className="rs-bar">
                <i className="was" style={{ width: `${Math.min(100, s.from)}%` }} />
                <i className={`now ${s.to < s.from ? 'down' : ''}`} style={{ width: `${Math.min(100, filled ? s.to : s.from)}%` }} />
              </span>
              <b className={s.to < s.from ? 'down' : ''}>
                {s.to >= s.from ? '+' : ''}
                {Math.round(s.to - s.from)}
              </b>
            </li>
          ))}
          {!data.stats.length && <li className="rs-none">{data.success ? '능력치는 그대로예요. 꾸준히 하면 올라요.' : '능력치는 오르지 않았어요.'}</li>}
        </ul>

        <div className="rs-foot">
          {data.gold > 0 && <span className="rs-gold">🪙 +{data.gold}C</span>}
          <span className="rs-xp">
            <small>
              {STAGE_NAME[data.stage]}
              {data.xp.next ? ` · 다음 성장까지 ${Math.max(0, data.xp.next - data.xp.to)}` : ' · 다 자랐어요'}
            </small>
            <span className="rs-bar xp">
              <i className="was" style={{ width: pct(data.xp.from) }} />
              <i className="now" style={{ width: pct(filled ? data.xp.to : data.xp.from) }} />
            </span>
          </span>
        </div>
        <button className="btn primary rs-ok" autoFocus onClick={onClose}>
          {v.tone === 'sad' ? `${josa(game.name, '을', '를')} 다독여 주기` : '잘했어!'}
        </button>
      </section>
    </div>
  )
}
