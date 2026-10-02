import { useRef, useState } from 'react'
import type { GameState, Stage } from '../game/types'
import { wallpaperById } from '../game/data/furniture'
import { ROOM_ITEMS, roomItem, type RoomAction, type RoomItem } from '../game/data/roomItems'
import { itemPos, placedItems, storedItems } from '../game/room'
import { art } from '../assets/art'
import { HermesSprite } from './HermesSprite'
import { josa } from '../game/josa'

type Mood = 'happy' | 'normal' | 'tired' | 'upset'

/** 바닥의 깊이감 — 뒤(y 62)는 0.8배, 맨 앞(y 100)은 1배 */
const depth = (y: number) => 0.8 + 0.2 * Math.min(1, Math.max(0, (y - 62) / 38))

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
  /** ✏️ 꾸미기 중 — 가구를 끌어서 옮기고, 보관하고, 꺼내 놓는다 */
  editing?: boolean
  onMove?: (id: string, x: number, y: number) => void
  onStore?: (id: string) => void
  onPlace?: (id: string) => void
  onResetLayout?: () => void
  onEditDone?: () => void
  /** 수업이 끝났을 때 떠오르는 "+N" 같은 알림 */
  floaters?: { key: string; text: string; tone: 'stat' | 'gold' | 'stage' }[]
  /** 지금 하는 일 — 주민이 그 가구 앞으로 가서 한다 (책상에서 수업, 칠판에서 시험, 이젤에서 그림) */
  activity?: { item: string; text: string; detail?: string }
  /** 🔮 두뇌 수정의 빛 — 색은 어느 두뇌인지, 밝기는 남은 한도·예산 */
  brain?: { color: string; light: number; thinking: boolean }
  /** 🚪 손님이 찾아왔다 — 누르면 맞이한다 */
  knock?: { name: string; onOpen: () => void }
}

/**
 * 🏠 방이 곧 화면 — 버튼 격자 대신 방 안의 물건을 누른다.
 * 책상 = 수업, 칠판 = 시험·연습, 책장 = 기록, 우편함 = 일 시키기, 안락의자 = 집사, 이젤 = 작품, 시계 = 체력, 옷장 = 설정,
 * 창문 = 마을로, 주민 = 대화.
 */
export function Room({ game, stage, mood, bounce, artwork, onArtwork, onGoOutside, onAction, onTalk, badges = {}, editing = false, onMove, onStore, onPlace, onResetLayout, onEditDone, floaters = [], activity, knock, brain }: Props) {
  const wp = wallpaperById(game.wallpaper)
  const bg = art(`room/${wp.id}.png`)
  const [menu, setMenu] = useState<string | null>(null)
  const roomRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; px: number; py: number; sx: number; sy: number; x: number; y: number } | null>(null)
  const placed = new Set(placedItems(game))
  const posOf = (id: string) => (drag?.id === id ? { x: drag.x, y: drag.y } : itemPos(game, id))
  // 뒤에 있는 것부터 그린다 (벽 → 바닥에 까는 것 → 바닥 안쪽 → 바닥 앞쪽)
  const layer = (i: RoomItem) => (i.wall ? 0 : i.flat ? 1 : 2)
  const items = ROOM_ITEMS.filter((i) => placed.has(i.id) && art(i.art)).sort((a, b) => layer(a) - layer(b) || (layer(a) === 2 ? posOf(a.id).y - posOf(b.id).y : 0))
  const stored = storedItems(game)
    .map((id) => roomItem(id))
    .filter((i): i is RoomItem => !!i && !!art(i.art))

  const startDrag = (e: React.PointerEvent, item: RoomItem) => {
    if (!editing) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const p = itemPos(game, item.id)
    setDrag({ id: item.id, px: e.clientX, py: e.clientY, sx: p.x, sy: p.y, x: p.x, y: p.y })
  }
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag || !roomRef.current) return
    const r = roomRef.current.getBoundingClientRect()
    setDrag({ ...drag, x: drag.sx + ((e.clientX - drag.px) / r.width) * 100, y: drag.sy + ((e.clientY - drag.py) / r.height) * 100 })
  }
  const endDrag = () => {
    if (!drag) return
    onMove?.(drag.id, drag.x, drag.y)
    setDrag(null)
  }

  // 일하는 중이면 그 가구 옆에 선다 (가구를 치웠으면 제자리에서)
  const busyItem = activity && placed.has(activity.item) ? roomItem(activity.item) : undefined
  const busyAt = busyItem && !editing ? (() => {
    const p = posOf(busyItem.id)
    const side = p.x > 50 ? -1 : 1
    return { x: Math.min(88, Math.max(12, p.x + side * (busyItem.w / 2 + 3))), bottom: Math.max(1, 100 - Math.max(p.y, 92)) }
  })() : null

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
    <div
      ref={roomRef}
      className={`room ${editing ? 'editing' : ''}`}
      style={{ ['--wall' as string]: wp.wall, ['--floor' as string]: wp.floor }}
      onClick={(e) => e.target === e.currentTarget && setMenu(null)}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {bg ? <img className="room-bg" src={bg} alt="" /> : <div className="room-window" aria-hidden />}

      {onGoOutside && (
        <button className="room-window-spot" onClick={onGoOutside} aria-label="창밖으로 — 마을로 나가기">
          <span className="furn-label">창밖 · 마을로</span>
        </button>
      )}

      {items.map((item) => {
        const p = posOf(item.id)
        // 멀리(위쪽) 놓으면 조금 작게, 앞으로 당기면 조금 크게 — 원래 자리에서의 크기를 기준으로
        const w = item.wall || item.flat ? item.w : Math.round(item.w * (depth(p.y) / depth(item.y)) * 10) / 10
        const style = item.wall ? { left: `${p.x}%`, top: `${p.y}%`, width: `${w}%` } : { left: `${p.x}%`, bottom: `${100 - p.y}%`, width: `${w}%` }
        const interactive = item.actions.length > 0
        const badge = badges[item.id]
        if (editing) {
          // 꾸미기 중에는 transform을 쓰지 않는다 — 가구마다 쌓임 맥락이 생기면 뒤 가구의 ✕·이름표가 앞 가구에 묻힌다
          const at = { ...style, left: `${p.x - w / 2}%` }
          return (
            <div key={item.id} className={`furn ${item.wall ? 'wall' : ''} ${item.flat ? 'flat' : ''} edit ${drag?.id === item.id ? 'dragging' : ''}`} style={at} onPointerDown={(e) => startDrag(e, item)}>
              <img src={art(item.art)} alt="" draggable={false} />
              <span className="furn-label show">{item.name}</span>
              <button
                className="furn-store"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onStore?.(item.id)}
                aria-label={`${item.name} 보관하기`}
                title={interactive ? `보관하면 ${josa(item.actions.map((a) => a.label).join('·'), '은', '는')} "모든 메뉴"에서 열어요` : '보관하기'}
              >
                ✕
              </button>
            </div>
          )
        }
        return (
          <div
            key={item.id}
            className={`furn ${item.wall ? 'wall' : ''} ${item.flat ? 'flat' : ''} ${interactive ? 'live' : 'deco'} ${menu === item.id ? 'open' : ''} ${item.id === 'brain' && brain?.thinking ? 'thinking' : ''}`}
            style={item.id === 'brain' && brain ? { ...style, ['--brain' as string]: brain.color, ['--brain-light' as string]: String(brain.light) } : style}
          >
            {item.id === 'brain' && <span className="brain-glow" aria-hidden />}
            {interactive ? (
              <button className="furn-hit" onClick={() => pick(item)} aria-label={`${item.name} — ${item.actions.map((a) => a.label).join(', ')}`}>
                <img src={art(item.art)} alt="" draggable={false} className={item.id === 'brain' ? 'brain-img' : undefined} />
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

      {knock && !editing && (
        <button className="room-knock" onClick={knock.onOpen}>
          똑똑! {knock.name}
        </button>
      )}

      {floaters.map((f) => (
        <span key={f.key} className={`floater ${f.tone}`}>
          {f.text}
        </span>
      ))}

      {editing && (
        <div className="edit-bar">
          <span>가구를 끌어서 옮겨요 · ✕ 는 보관</span>
          <button className="btn small ghost" onClick={onResetLayout}>
            처음 자리로
          </button>
          <button className="btn small primary" onClick={onEditDone}>
            다 했어요
          </button>
        </div>
      )}
      {editing && !!stored.length && (
        <div className="edit-tray">
          {stored.map((i) => (
            <button key={i.id} onClick={() => onPlace?.(i.id)} title={`${i.name} 꺼내 놓기`}>
              <img src={art(i.art)} alt="" />
              <small>{i.name}</small>
            </button>
          ))}
        </div>
      )}

      <button
        className={`room-hero ${bounce ? 'hop' : ''} ${editing ? 'faded' : ''} ${busyAt ? 'busy' : ''}`}
        style={busyAt ? { left: `${busyAt.x}%`, bottom: `${busyAt.bottom}%` } : undefined}
        onClick={editing ? undefined : activity ? () => onAction?.('lessons') : onTalk}
        aria-label={activity ? `${game.name} — ${activity.text}` : `${game.name}에게 말 걸기`}
      >
        {activity && !editing && (
          <span className="hero-bubble">
            {activity.text}
            <i className="dots" />
            {activity.detail && <small>{activity.detail}</small>}
          </span>
        )}
        {activity && !editing && (
          <span className="think-sparks" aria-hidden>
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        )}
        <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={stage} mood={mood} size={busyAt ? 150 : 200} className="idle" />
        {!activity && <span className="furn-label">말 걸기</span>}
      </button>
    </div>
  )
}
