import { useState } from 'react'
import type { GameState, Stage } from '../game/types'
import { wallpaperById } from '../game/data/furniture'
import { ROOM_ITEMS, STARTER_ITEMS, type RoomAction, type RoomItem } from '../game/data/roomItems'
import { art } from '../assets/art'
import { HermesSprite } from './HermesSprite'

type Mood = 'happy' | 'normal' | 'tired' | 'upset'

interface Props {
  game: GameState
  stage: Stage
  mood: Mood
  bounce?: boolean
  /** 작품실에서 가장 최근에 전시한 그림 — 벽에 액자로 건다 */
  artwork?: { url: string; title: string }
  onArtwork?: () => void
  /** 창밖(마을)으로 나간다 */
  onGoOutside?: () => void
  /** 가구를 눌러 기능을 연다 */
  onAction?: (action: RoomAction) => void
  /** 주민을 누르면 말을 건다 */
  onTalk?: () => void
  /** 가구 위에 띄울 알림 수 (책장 = 확인할 것, 우편함 = 기다리는 일) */
  badges?: Partial<Record<string, number>>
}

/**
 * 🏠 방이 곧 화면 — 버튼 격자 대신 방 안의 물건을 누른다.
 * 책상 = 수업, 칠판 = 시험·연습, 책장 = 기록, 우편함 = 일 시키기, 안락의자 = 집사, 이젤 = 작품, 시계 = 체력, 옷장 = 설정,
 * 창문 = 마을로, 주민 = 대화.
 */
export function Room({ game, stage, mood, bounce, artwork, onArtwork, onGoOutside, onAction, onTalk, badges = {} }: Props) {
  const wp = wallpaperById(game.wallpaper)
  const bg = art(`room/${wp.id}.png`)
  const [menu, setMenu] = useState<string | null>(null)
  const owned = new Set(game.roomItems ?? STARTER_ITEMS)
  // 뒤에 있는 것부터 그린다 (벽 → 바닥 안쪽 → 바닥 앞쪽)
  const items = ROOM_ITEMS.filter((i) => owned.has(i.id) && art(i.art)).sort((a, b) => (a.wall ? -1 : b.wall ? 1 : a.y - b.y))

  const pick = (item: RoomItem) => {
    if (!item.actions.length) return
    if (item.actions.length === 1) {
      setMenu(null)
      onAction?.(item.actions[0].action)
    } else {
      setMenu(menu === item.id ? null : item.id)
    }
  }

  return (
    <div className="room" style={{ ['--wall' as string]: wp.wall, ['--floor' as string]: wp.floor }} onClick={(e) => e.target === e.currentTarget && setMenu(null)}>
      {bg ? <img className="room-bg" src={bg} alt="" /> : <div className="room-window" aria-hidden />}

      {onGoOutside && (
        <button className="room-window-spot" onClick={onGoOutside} aria-label="창밖으로 — 마을로 나가기">
          <span className="furn-label">창밖 · 마을로</span>
        </button>
      )}

      {items.map((item) => {
        const style = item.wall
          ? { left: `${item.x}%`, top: `${item.y}%`, width: `${item.w}%` }
          : { left: `${item.x}%`, bottom: `${100 - item.y}%`, width: `${item.w}%` }
        const interactive = item.actions.length > 0
        const badge = badges[item.id]
        return (
          <div key={item.id} className={`furn ${item.wall ? 'wall' : ''} ${interactive ? 'live' : 'deco'} ${menu === item.id ? 'open' : ''}`} style={style}>
            {interactive ? (
              <button className="furn-hit" onClick={() => pick(item)} aria-label={`${item.name} — ${item.actions.map((a) => a.label).join(', ')}`}>
                <img src={art(item.art)} alt="" draggable={false} />
                <span className="furn-label">
                  {item.name} · {item.actions.length === 1 ? item.actions[0].label : '…'}
                </span>
                {!!badge && <span className="furn-badge">{badge}</span>}
              </button>
            ) : (
              <img src={art(item.art)} alt="" draggable={false} />
            )}
            {menu === item.id && (
              <div className="furn-menu" role="menu">
                <b>{item.name}</b>
                {item.actions.map((a) => (
                  <button
                    key={a.action + a.label}
                    role="menuitem"
                    onClick={() => {
                      setMenu(null)
                      onAction?.(a.action)
                    }}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}

      {artwork && (
        <button className="wall-art" onClick={onArtwork} title={`${artwork.title} · 작품실 열기`}>
          <img src={artwork.url} alt={artwork.title} />
        </button>
      )}

      <button className={`room-hero ${bounce ? 'hop' : ''}`} onClick={onTalk} aria-label={`${game.name}에게 말 걸기`}>
        <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={stage} mood={mood} size={200} className="idle" />
        <span className="furn-label">말 걸기</span>
      </button>
    </div>
  )
}
