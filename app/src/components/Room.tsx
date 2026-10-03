import { useEffect, useRef, useState } from 'react'
import type { GameState, Stage } from '../game/types'
import { wallpaperById } from '../game/data/furniture'
import { GRID, ROOM_ITEMS, cellCenter, floorOf, isoAt, roomItem, type RoomAction, type RoomItem } from '../game/data/roomItems'
import { cellUnder, freeCell, itemCell, itemPos, occupied, placedItems, storedItems } from '../game/room'
import { animOf, art } from '../assets/art'
import { HermesSprite } from './HermesSprite'
import { josa } from '../game/josa'

type Mood = 'happy' | 'normal' | 'tired' | 'upset'

/** 성장 단계마다 방 안 모습의 크기 (갓난아기 → 청년) */
const STAGE_SCALE = [0.62, 0.76, 0.9, 1]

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
  /** ✏️ 꾸미기 중 — 가구를 끌어서 옮기고, 돌리고, 보관하고, 꺼내 놓는다 */
  editing?: boolean
  /** 가구를 칸 (i, j)로 옮긴다 */
  onMove?: (id: string, i: number, j: number) => void
  onFlip?: (id: string) => void
  onStore?: (id: string) => void
  onPlace?: (id: string) => void
  onResetLayout?: () => void
  onEditDone?: () => void
  /** ✏️ 꾸미기 시작 */
  onEdit?: () => void
  /** 수업이 끝났을 때 떠오르는 "+N" 같은 알림 */
  floaters?: { key: string; text: string; tone: 'stat' | 'gold' | 'stage' }[]
  /** 지금 하는 일 — 주민이 그 가구 앞으로 가서 한다 (책상에서 수업, 칠판에서 시험, 이젤에서 그림) */
  activity?: { item: string; text: string; detail?: string }
  /** 🔮 두뇌 수정의 빛 — 색은 어느 두뇌인지, 밝기는 남은 한도·예산 */
  brain?: { color: string; light: number; thinking: boolean }
  /** 🚪 손님이 찾아왔다 — 누르면 맞이한다 */
  knock?: { name: string; onOpen: () => void }
  /** 👔 직업 (직업 옷 그림이 있으면 그것을 입는다) */
  job?: string | null
}

/**
 * 🧊 방이 곧 화면 — 아이소메트릭 방 안의 물건을 누른다.
 * 모든 가구와 주민을 같은 각도로 그려서 어디에 놓아도 한 장의 그림처럼 보인다 (대화 장면에서는 원래 그림체의 큰 그림이 나온다).
 * 책상 = 수업, 칠판 = 시험·연습, 책장 = 스킬·기록, 우편함 = 일 시키기, 안락의자 = 집사, 이젤 = 작품, 시계 = 체력, 옷장 = 설정, 창문 = 마을로, 주민 = 대화.
 */
export function Room({ game, stage, mood, bounce, artwork, onArtwork, onGoOutside, onAction, onTalk, badges = {}, editing = false, onMove, onFlip, onStore, onPlace, onResetLayout, onEditDone, onEdit, floaters = [], activity, knock, brain, job }: Props) {
  const wp = wallpaperById(game.wallpaper)
  const bg = art(`iso/room-${wp.id}.png`) ?? art('iso/room-cottage.png')
  // 방 그림마다 바닥의 자리와 크기가 다르다
  const floor = floorOf(game.wallpaper)
  // 🎨 방 테마에 맞춰 그린 가구가 있으면 그것을, 없으면 나무 가구를 쓴다 (iso/<테마>/<가구>)
  const pic = (item: RoomItem) => art(item.art.replace('iso/', `iso/${wp.id}/`)) ?? art(item.art)
  const [menu, setMenu] = useState<string | null>(null)
  // ✏️ 꾸미기 중 고른 가구 — 그 가구에만 돌리기·보관 단추를 띄운다
  const [picked, setPicked] = useState<string | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; px: number; py: number; sx: number; sy: number; x: number; y: number } | null>(null)
  const placed = new Set(placedItems(game))
  // 끄는 동안에는 놓일 칸에 딱 맞춰 보여 준다 (다른 가구가 있으면 옆 빈 칸)
  const dropCell = drag ? { ...freeCell(game, drag.id, cellUnder(game, drag.id, drag.x, drag.y)), n: itemCell(game, drag.id).n, m: itemCell(game, drag.id).m } : null
  const posOf = (id: string) => itemPos(game, id, drag?.id === id && dropCell ? dropCell : undefined)
  // 바닥에 까는 것 먼저, 그다음은 뒤(위쪽)에 있는 것부터 그린다
  const items = ROOM_ITEMS.filter((i) => placed.has(i.id) && art(i.art)).sort((a, b) => posOf(a.id).depth - posOf(b.id).depth)
  const stored = storedItems(game)
    .map((id) => roomItem(id))
    .filter((i): i is RoomItem => !!i && !!art(i.art))

  const startDrag = (e: React.PointerEvent, item: RoomItem) => {
    if (!editing) return
    e.preventDefault()
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      /* 포인터를 잡지 못해도 끌기는 된다 */
    }
    setPicked(item.id)
    // 끄는 점은 가구가 차지한 칸들의 가운데
    const c = itemCell(game, item.id)
    const p = isoAt(floor, (c.i + c.n / 2) / GRID, (c.j + c.m / 2) / GRID)
    setDrag({ id: item.id, px: e.clientX, py: e.clientY, sx: p.x, sy: p.y, x: p.x, y: p.y })
  }
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag || !stageRef.current) return
    const r = stageRef.current.getBoundingClientRect()
    setDrag({ ...drag, x: drag.sx + ((e.clientX - drag.px) / r.width) * 100, y: drag.sy + ((e.clientY - drag.py) / r.height) * 100 })
  }
  const endDrag = () => {
    if (!drag) return
    if (dropCell) onMove?.(drag.id, dropCell.i, dropCell.j)
    setDrag(null)
  }

  // 🚶 한가할 때는 방 안을 천천히 걸어 다니고, 가끔 두리번거린다 (가구와 겹치지 않는 빈 바닥으로)
  const [spot, setSpot] = useState(() => cellCenter(floor, 5, 6))
  const [facing, setFacing] = useState<1 | -1>(1)
  const [walking, setWalking] = useState(false)
  const busyItem = activity && placed.has(activity.item) ? roomItem(activity.item) : undefined
  const idle = !activity && !editing && !menu
  const takenKey = [...occupied(game)].sort().join('|') + game.wallpaper
  useEffect(() => {
    if (!idle) return
    let alive = true
    let timer = 0
    // 가구가 차지하지 않은 칸의 가운데로만 걷는다 (벽에 붙은 맨 뒷줄은 빼고)
    const taken = occupied(game)
    const free: { x: number; y: number }[] = []
    for (let i = 1; i < GRID; i++) for (let j = 1; j < GRID; j++) if (!taken.has(`${i},${j}`)) free.push(cellCenter(floor, i, j))
    // 방이 바뀌었거나 서 있던 자리에 가구가 놓였으면 빈 칸으로 비킨다
    if (free.length) setSpot((cur) => (free.some((f) => f.x === cur.x && f.y === cur.y) ? cur : free[Math.floor(free.length / 2)]))
    const step = () => {
      timer = window.setTimeout(() => {
        if (!alive) return
        if (Math.random() < 0.3 || !free.length) {
          setFacing((f) => (f === 1 ? -1 : 1)) // 두리번
        } else {
          const next = free[Math.floor(Math.random() * free.length)]
          setSpot((cur) => {
            setFacing(next.x < cur.x ? -1 : 1)
            return next
          })
          setWalking(true)
          window.setTimeout(() => alive && setWalking(false), 2400)
        }
        step()
      }, 6000 + Math.random() * 7000)
    }
    step()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idle, takenKey])
  // 주민이 서는 자리: 일하는 중이면 그 가구 앞(조금 앞쪽), 아니면 걸어 다니는 자리
  const heroAt = busyItem && !editing ? (() => {
    const p = posOf(busyItem.id)
    const side = p.x > 50 ? -1 : 1
    return { x: p.x + side * (p.w / 2 + 2), y: Math.min(96, p.y + 1) }
  })() : spot
  // 그 주민의 지금 단계에 맞춰 그린 모습(같은 얼굴)이 있으면 그것을, 없으면 종족·성별의 기본 모습을 단계 크기로 줄여 쓴다
  const stageName = `char-${game.race}-${game.look}-${stage}`
  const ownName = job && art(`iso/${stageName}-${job}.png`) ? `${stageName}-${job}` : stageName
  const own = art(`iso/${ownName}.png`)
  const chibi = own ?? art(`iso/char-${game.race}-${game.look}.png`)
  // 🎞️ 움직임 프레임이 있으면 눈을 깜빡이고 날갯짓을 한다
  const anim = own ? animOf(ownName) : undefined
  const animKey = anim?.frames[0]
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (!animKey || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    // 날갯짓: 기본 → 올림 → 기본 → 내림을 천천히 되풀이하고, 몇 초에 한 번 눈을 깜빡인다
    const seq = [0, 2, 0, 3]
    let k = 0
    let blinking = false
    const flap = window.setInterval(() => {
      k = (k + 1) % seq.length
      if (!blinking) setFrame(seq[k])
    }, 440)
    let wait = 0
    let open = 0
    const blink = () => {
      wait = window.setTimeout(() => {
        blinking = true
        setFrame(1)
        open = window.setTimeout(() => {
          blinking = false
          setFrame(seq[k])
        }, 170)
        blink()
      }, 2600 + Math.random() * 3400)
    }
    blink()
    return () => {
      window.clearInterval(flap)
      window.clearTimeout(wait)
      window.clearTimeout(open)
    }
  }, [animKey])
  const heroW = (own ? 12 * Math.max(0.8, STAGE_SCALE[stage]) : 12 * STAGE_SCALE[stage]) * (floor.halfW / 46) * (anim?.scale ?? 1)

  const pick = (item: RoomItem) => {
    if (!item.actions.length) return
    if (item.actions.length === 1) {
      setMenu(null)
      onAction?.(item.actions[0].action)
    } else {
      setMenu(menu === item.id ? null : item.id)
    }
  }

  // 주민도 가구와 같은 순서로 그린다 (뒤에 있으면 가구에 가려진다)
  const heroIndex = items.filter((i) => i.flat || posOf(i.id).depth <= heroAt.y).length

  const hero = (
    <button
      key="hero"
      className={`room-hero iso ${bounce ? 'hop' : ''} ${editing ? 'faded' : ''} ${activity ? 'busy' : ''} ${walking ? 'walking' : ''}`}
      style={{ left: `${heroAt.x}%`, bottom: `${100 - heroAt.y}%`, width: `${heroW}%` }}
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
      {chibi ? (
        <span className="chibi-wrap" style={{ transform: `scaleX(${facing})` }}>
          {anim ? (
            <span className="chibi chibi-anim">
              {anim.frames.map((src, k) => (
                <img key={src} src={src} alt="" draggable={false} className={k === frame ? 'on' : undefined} />
              ))}
            </span>
          ) : (
            <img src={chibi} alt="" draggable={false} className="chibi" />
          )}
        </span>
      ) : <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={stage} mood={mood} size={120} className="idle" />}
      {!activity && <span className="furn-label">말 걸기</span>}
    </button>
  )

  const nodes = items.map((item) => {
    const p = posOf(item.id)
    const style = { left: `${p.x}%`, bottom: `${100 - p.y}%`, width: `${p.w}%` }
    const interactive = item.actions.length > 0
    const badge = badges[item.id]
    const img = <img src={pic(item)} alt="" draggable={false} className={item.id === 'brain' ? 'brain-img' : undefined} style={p.flip ? { transform: 'scaleX(-1)' } : undefined} />
    if (editing) {
      // 꾸미기 중에는 transform을 쓰지 않는다 — 가구마다 쌓임 맥락이 생기면 뒤 가구의 단추·이름표가 앞 가구에 묻힌다
      return (
        <div key={item.id} className={`furn ${item.flat ? 'flat' : ''} edit ${drag?.id === item.id ? 'dragging' : ''} ${picked === item.id ? 'picked' : ''}`} style={{ ...style, left: `${p.x - p.w / 2}%` }} onPointerDown={(e) => startDrag(e, item)}>
          {img}
          {picked === item.id && <span className="furn-label show">{item.name}</span>}
          {picked === item.id && <><button className="furn-flip" onPointerDown={(e) => e.stopPropagation()} onClick={() => onFlip?.(item.id)} aria-label={`${item.name} 좌우로 돌리기`} title="방향 돌리기">
            ⇄
          </button>
          <button
            className="furn-store"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onStore?.(item.id)}
            aria-label={`${item.name} 보관하기`}
            title={interactive ? `보관하면 ${josa(item.actions.map((a) => a.label).join('·'), '은', '는')} "모든 메뉴"에서 열어요` : '보관하기'}
          >
            ✕
          </button></>}
        </div>
      )
    }
    return (
      <div
        key={item.id}
        className={`furn ${item.flat ? 'flat' : ''} ${interactive ? 'live' : 'deco'} ${menu === item.id ? 'open' : ''} ${item.id === 'brain' && brain?.thinking ? 'thinking' : ''}`}
        style={item.id === 'brain' && brain ? { ...style, ['--brain' as string]: brain.color, ['--brain-light' as string]: String(brain.light) } : style}
      >
        {item.id === 'brain' && <span className="brain-glow" aria-hidden />}
        {interactive ? (
          <button className="furn-hit" onClick={() => pick(item)} aria-label={`${item.name} — ${item.actions.map((a) => a.label).join(', ')}`}>
            {img}
            <span className="furn-label">
              {item.name} · {item.actions.length === 1 ? item.actions[0].label : '…'}
            </span>
            {!!badge && <span className="furn-badge">{badge}</span>}
          </button>
        ) : (
          img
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
  })
  nodes.splice(heroIndex, 0, hero)

  return (
    <div className={`room iso ${editing ? 'editing' : ''}`} onClick={(e) => e.target === e.currentTarget && setMenu(null)}>
      <div ref={stageRef} className="iso-stage" onClick={(e) => e.target === e.currentTarget && setMenu(null)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        {bg && <img className="iso-room" src={bg} alt="" draggable={false} />}

        {editing && (
          <svg className="floor-grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {Array.from({ length: GRID + 1 }, (_, k) => {
              const a = isoAt(floor, k / GRID, 0)
              const b = isoAt(floor, k / GRID, 1)
              const c = isoAt(floor, 0, k / GRID)
              const d = isoAt(floor, 1, k / GRID)
              return (
                <g key={k}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                  <line x1={c.x} y1={c.y} x2={d.x} y2={d.y} />
                </g>
              )
            })}
            {dropCell && (() => {
              const { i, j, n, m } = dropCell
              const p = [isoAt(floor, i / GRID, j / GRID), isoAt(floor, (i + n) / GRID, j / GRID), isoAt(floor, (i + n) / GRID, (j + m) / GRID), isoAt(floor, i / GRID, (j + m) / GRID)]
              return <polygon className="drop" points={p.map((q) => `${q.x},${q.y}`).join(' ')} />
            })()}
          </svg>
        )}

        {onGoOutside && (
          <button className="room-window-spot" style={{ left: `${floor.win[0]}%`, top: `${floor.win[1]}%` }} onClick={onGoOutside} aria-label="창밖으로 — 마을로 나가기">
            <span className="furn-label">창밖 · 마을로</span>
          </button>
        )}

        {artwork && (
          <button className="wall-art" onClick={onArtwork} title={`${artwork.title} · 작품실 열기`}>
            <img src={artwork.url} alt={artwork.title} />
          </button>
        )}

        {nodes}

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
      </div>

      {!editing && onEdit && (
        <button className="room-edit-btn" onClick={onEdit} title="가구 옮기기·돌리기">
          ✏️ 꾸미기
        </button>
      )}
      {editing && (
        <div className="edit-bar">
          <span>끌면 칸에 맞춰 놓여요 · ⇄ 방향 돌리기 · ✕ 보관</span>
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
              <img src={pic(i)} alt="" />
              <small>{i.name}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
