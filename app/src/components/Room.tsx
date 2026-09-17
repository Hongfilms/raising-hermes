import type { FurnitureSpot, GameState, Stage } from '../game/types'
import { furnitureById, wallpaperById } from '../game/data/furniture'
import { art } from '../assets/art'
import { HermesSprite } from './HermesSprite'

const SPOT_POS: Record<FurnitureSpot, { left: string; top: string; size: string }> = {
  wall: { left: '50%', top: '16%', size: '3.2rem' },
  shelf: { left: '14%', top: '30%', size: '3.6rem' },
  desk: { left: '84%', top: '46%', size: '3.4rem' },
  bed: { left: '14%', top: '72%', size: '4.2rem' },
  floorL: { left: '32%', top: '84%', size: '2.8rem' },
  floorR: { left: '70%', top: '84%', size: '2.8rem' },
}

type Mood = 'happy' | 'normal' | 'tired' | 'upset'

interface Props {
  game: GameState
  stage: Stage
  mood: Mood
  bounce?: boolean
  /** 작품실에서 가장 최근에 전시한 그림 — 벽에 액자로 건다 */
  artwork?: { url: string; title: string }
  onArtwork?: () => void
  /** 🚪 문을 열고 도트 마을로 나간다 */
  onGoOutside?: () => void
}

export function Room({ game, stage, mood, bounce, artwork, onArtwork, onGoOutside }: Props) {
  const wp = wallpaperById(game.wallpaper)
  const bg = art(`room/${wp.id}.png`)

  return (
    <div className="room" style={{ ['--wall' as string]: wp.wall, ['--floor' as string]: wp.floor }}>
      {bg ? <img className="room-bg" src={bg} alt="" /> : <div className="room-window" aria-hidden />}
      {(Object.keys(SPOT_POS) as FurnitureSpot[]).map((spot) => {
        const f = game.placed[spot] ? furnitureById(game.placed[spot]!) : undefined
        if (!f) return null
        const pos = SPOT_POS[spot]
        return (
          <span key={spot} className="furniture" title={`${f.name} · ${f.desc}`} style={{ left: pos.left, top: pos.top, fontSize: pos.size }}>
            {f.icon}
          </span>
        )
      })}
      {artwork && (
        <button className="wall-art" onClick={onArtwork} title={`${artwork.title} · 작품실 열기`}>
          <img src={artwork.url} alt={artwork.title} />
        </button>
      )}
      {onGoOutside && (
        <button className="room-door" onClick={onGoOutside} title="문을 열고 마을로 나가기">
          🚪<span>마을로</span>
        </button>
      )}
      <div className={`room-hero ${bounce ? 'hop' : ''}`}>
        <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={stage} mood={mood} size={200} className="idle" />
      </div>
    </div>
  )
}
