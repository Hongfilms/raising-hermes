import { josa } from '../game/josa'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type WorldActor, type WorldInfo } from '../agent/bridge'
import { BOARD, BUILDINGS, COLS, FIELD, ROWS, TILE, buildMap, findPath, placeSpots, walkable, type Point } from './map'
import { GUARDIAN_LOOK, NPC_LOOKS, drawBuilding, drawCharacter, drawTile, loadSheet, residentLook, sheetReady, type Dir, type Look } from './sprites'

/** 마을에서 열 수 있는 기존 기능 창 */
export type VillageAction = 'talk' | 'work' | 'exam' | 'learning' | 'lessons' | 'stamina' | 'village' | 'shop' | 'room' | 'studio' | 'contest' | 'skills' | 'courier' | 'recap'

interface Props {
  game: GameState
  onGoHome: () => void
  onOpen: (action: VillageAction, profile?: string) => void
}

interface Mover {
  id: string
  x: number
  y: number
  path: Point[]
  dir: Dir
  moving: boolean
  wanderAt: number
  place: string
  talkingUntil: number
}
type Pending = { kind: 'actor'; id: string } | { kind: 'building'; id: string } | { kind: 'board' } | { kind: 'field' } | null
interface Choice {
  label: string
  action: VillageAction
  profile?: string
}
interface Dialog {
  title: string
  text: string
  loading?: boolean
  source?: string
  choices: Choice[]
  home?: boolean
}
interface Bubble {
  key: string
  id: string
  text: string
  until: number
}

const SPEED = { resident: 2.2, npc: 1.3, guardian: 4.5 }
const PERIOD_NAME = { dawn: '이른 아침', day: '낮', evening: '저녁', night: '밤' } as const
const TINT = { dawn: 'rgba(255,170,90,0.10)', day: '', evening: 'rgba(255,110,50,0.16)', night: 'rgba(15,25,80,0.40)' } as const
const ICON: Record<string, string> = { lesson: '📚', exam: '📝', work: '📮', learning: '🔁', quest: '📜', sleep: '💤', rest: '☕' }
const KEY_DIRS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  KeyW: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  KeyS: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  KeyA: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  KeyD: { x: 1, y: 0 },
}

/** NPC와 장소가 이어 주는 기존 기능 */
const NPC_CHOICES: Record<string, Choice[]> = {
  'npc-lumi': [
    { label: '📊 실력 시험', action: 'exam' },
    { label: '🔁 자율 학습', action: 'learning' },
    { label: '📚 수업', action: 'lessons' },
  ],
  'npc-felix': [{ label: '🏘️ 마을 게시판', action: 'village' }],
  'npc-mocha': [{ label: '⚡ 체력·비용', action: 'stamina' }],
  'npc-dotori': [
    { label: '🛍️ 잡화점', action: 'shop' },
    { label: '🏠 방 꾸미기', action: 'room' },
  ],
  'npc-bolt': [{ label: '📮 일 맡기기', action: 'work' }],
  'npc-sage': [{ label: '🔁 자율 학습', action: 'learning' }],
}
const PLACE_INFO: Record<string, { text: string; choices: Choice[] }> = {
  library: { text: '수업을 듣고 실력 시험을 보는 곳이에요. 사서 루미가 점수를 꼼꼼히 기록해요.', choices: NPC_CHOICES['npc-lumi'] },
  workshop: { text: '보호자가 맡긴 진짜 일을 하는 곳이에요. 작업반장 볼트가 지켜봐요.', choices: NPC_CHOICES['npc-bolt'] },
  cafe: { text: '지친 주민들이 쉬어 가는 곳이에요. 모카가 체력을 챙겨 줘요.', choices: NPC_CHOICES['npc-mocha'] },
  shop: { text: '가구와 물건을 파는 곳이에요.', choices: NPC_CHOICES['npc-dotori'] },
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const roundPt = (m: { x: number; y: number }): Point => ({ x: Math.round(m.x), y: Math.round(m.y) })
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]
const pos = (x: number, y: number) => ({ left: `${((x + 0.5) / COLS) * 100}%`, top: `${(y / ROWS) * 100}%` })

function advance(m: Mover, speed: number, dt: number) {
  if (!m.path.length) {
    m.moving = false
    return
  }
  const next = m.path[0]
  const dx = next.x - m.x
  const dy = next.y - m.y
  const dist = Math.hypot(dx, dy)
  const stepLen = speed * dt
  m.moving = true
  if (dist > 0.001) m.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
  if (dist <= stepLen) {
    m.x = next.x
    m.y = next.y
    m.path.shift()
  } else {
    m.x += (dx / dist) * stepLen
    m.y += (dy / dist) * stepLen
  }
}

/** 🏘️ 도트 마을 — 주민·NPC가 실제 상태대로 움직이고, 가까이 있으면 로컬 두뇌로 대화한다 */
export function VillageMap({ game, onGoHome, onOpen }: Props) {
  const grid = useMemo(() => buildMap(), [])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const worldRef = useRef<WorldInfo | null>(null)
  const movers = useRef(new Map<string, Mover>())
  const guardian = useRef<Mover>({ id: 'guardian', x: 20, y: 13, path: [], dir: 'down', moving: false, wanderAt: 0, place: 'plaza', talkingUntil: 0 })
  const placed = useRef(false)
  const keys = useRef(new Set<string>())
  const pending = useRef<Pending>(null)
  const pairCooldown = useRef(new Map<string, number>())
  const chatterBusy = useRef(false)
  const dialogOpen = useRef(false)
  const [world, setWorld] = useState<WorldInfo | null>(null)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const [, setTick] = useState(0)
  dialogOpen.current = !!dialog

  const actorOf = (id: string): WorldActor | undefined => {
    const w = worldRef.current
    return w ? [...w.residents, ...w.npcs].find((a) => a.id === id) : undefined
  }
  const myHouse = () => worldRef.current?.residents.find((r) => r.id === game.profile)?.house ?? 0
  const spotFor = (a: WorldActor): Point => {
    const spots = placeSpots(grid, a.place, a.house)
    return spots.length ? pick(spots) : { x: 20, y: 13 }
  }
  /** 자는 주민은 집에 들어가 있다 (그림을 숨기고 이름표만 집 앞에) */
  const hidden = (m: Mover, a: WorldActor) => a.activity === 'sleep' && !m.path.length && m.place === 'home'

  const syncMovers = (w: WorldInfo) => {
    const all = [...w.residents, ...w.npcs]
    for (const a of all) {
      const m = movers.current.get(a.id)
      if (!m) {
        const s = spotFor(a)
        movers.current.set(a.id, { id: a.id, x: s.x, y: s.y, path: [], dir: 'down', moving: false, wanderAt: performance.now() + Math.random() * 5000, place: a.place, talkingUntil: 0 })
      } else if (m.place !== a.place) {
        m.place = a.place
        m.talkingUntil = 0
        m.path = findPath(grid, roundPt(m), spotFor(a)) ?? []
      }
    }
    for (const id of [...movers.current.keys()]) if (!all.some((a) => a.id === id)) movers.current.delete(id)
    if (!placed.current) {
      placed.current = true
      const door = BUILDINGS.find((b) => b.house === (w.residents.find((r) => r.id === game.profile)?.house ?? 0))?.door
      if (door) {
        guardian.current.x = door.x
        guardian.current.y = door.y
      }
    }
  }

  // 마을 상태(온톨로지) 읽기
  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const w = await bridge.world()
        if (!alive) return
        worldRef.current = w
        syncMovers(w)
        setWorld(w)
        setError('')
      } catch (e) {
        if (!alive) return
        setError(message(e).includes('not found') ? '브릿지를 새로 켜야 마을이 살아나요. 터미널에서 ./start.sh --restart 를 실행해 주세요.' : message(e))
      }
    }
    void load()
    const timer = window.setInterval(load, 8000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 📔 하루 정리 — 아침·밤에 주민이 스스로 계획하고 돌아본다 (필요한 주민이 없으면 아무 일도 안 한다, 토큰 0)
  useEffect(() => {
    let alive = true
    const tick = () => {
      if (!alive || chatterBusy.current || dialogOpen.current || document.hidden) return
      void bridge.diaryTick().catch(() => {})
    }
    const timer = window.setInterval(tick, 90_000)
    const first = window.setTimeout(tick, 6000)
    return () => {
      alive = false
      window.clearInterval(timer)
      window.clearTimeout(first)
    }
  }, [])

  const speakTo = (a: WorldActor) => {
    const choices: Choice[] =
      a.kind === 'resident'
        ? [
            { label: `💬 ${josa(a.name, '과', '와')} 진짜 대화`, action: 'talk', profile: a.id },
            { label: '📮 일 맡기기', action: 'work', profile: a.id },
            { label: '📊 실력 시험', action: 'exam', profile: a.id },
          ]
        : NPC_CHOICES[a.id] ?? []
    const title = `${a.name} · ${a.role}`
    setDialog({ title, text: '', loading: true, choices })
    const m = movers.current.get(a.id)
    const g = guardian.current
    if (m) {
      m.path = []
      m.talkingUntil = performance.now() + 10_000
      m.dir = Math.abs(g.x - m.x) > Math.abs(g.y - m.y) ? (g.x > m.x ? 'right' : 'left') : g.y > m.y ? 'down' : 'up'
    }
    bridge
      .worldTalk(a.id, game.guardianTitle)
      .then((r) => setDialog((d) => (d?.title === title ? { ...d, text: r.text, loading: false, source: r.source } : d)))
      .catch((e) => setDialog((d) => (d?.title === title ? { ...d, text: message(e), loading: false } : d)))
  }

  const enterBuilding = (id: string) => {
    const b = BUILDINGS.find((x) => x.id === id)
    if (!b) return
    if (b.house != null) {
      if (b.house === myHouse()) {
        setDialog({ title: '🏠 우리 집', text: `${josa(game.name, '이', '가')} 기다리는 집이에요.`, choices: [], home: true })
        return
      }
      const owner = worldRef.current?.residents.find((r) => r.house === b.house)
      setDialog(
        owner
          ? { title: `🏠 ${owner.name}의 집`, text: `${josa(owner.name, '은', '는')} 지금 ${owner.label}이에요.`, choices: [{ label: `💬 ${josa(owner.name, '과', '와')} 대화`, action: 'talk', profile: owner.id }] }
          : { title: '🏠 빈 집', text: '아직 아무도 살지 않아요. 마을 게시판에서 새 주민을 맞이할 수 있어요.', choices: [{ label: '🏘️ 마을 게시판', action: 'village' }] },
      )
      return
    }
    const info = PLACE_INFO[b.place]
    if (info) setDialog({ title: `${b.icon} ${b.label}`, text: info.text, choices: info.choices })
  }

  const arrive = (p: NonNullable<Pending>) => {
    const g = guardian.current
    if (p.kind === 'actor') {
      const m = movers.current.get(p.id)
      const a = actorOf(p.id)
      if (m && a && Math.hypot(m.x - g.x, m.y - g.y) <= 1.9) speakTo(a)
    } else if (p.kind === 'building') enterBuilding(p.id)
    else if (p.kind === 'board') setDialog({ title: '📜 마을 게시판', text: '마을 의뢰와 주민 소식이 붙어 있어요. 게시판지기 펠릭스가 관리해요.', choices: NPC_CHOICES['npc-felix'] })
    else setDialog({ title: '🔁 훈련장', text: '주민들이 스스로 약점을 연습하는 곳이에요. 교관 세이지가 발전을 확인해요.', choices: NPC_CHOICES['npc-sage'] })
  }

  const interactNearby = () => {
    const g = guardian.current
    let best: Mover | null = null
    let bestD = 1.8
    for (const m of movers.current.values()) {
      const a = actorOf(m.id)
      if (!a || hidden(m, a)) continue
      const d = Math.hypot(m.x - g.x, m.y - g.y)
      if (d < bestD) {
        best = m
        bestD = d
      }
    }
    if (best) return speakTo(actorOf(best.id)!)
    const here = roundPt(g)
    const b = BUILDINGS.find((x) => Math.abs(x.door.x - here.x) + Math.abs(x.door.y - here.y) <= 1)
    if (b) return enterBuilding(b.id)
    if (Math.abs(BOARD.x - here.x) + Math.abs(BOARD.y - here.y) <= 1) return arrive({ kind: 'board' })
    if (grid[here.y]?.[here.x] === 'field') return arrive({ kind: 'field' })
  }

  // 렌더링 함수에서 최신 핸들러를 쓰도록
  const handlers = useRef({ arrive, interactNearby })
  handlers.current = { arrive, interactNearby }

  // CC0 타일 그림을 읽어 오면 배경을 한 번 다시 그린다 (읽기 전에는 코드 그림)
  const [tiles, setTiles] = useState(sheetReady())
  useEffect(() => {
    loadSheet(() => setTiles(true))
  }, [])

  // 배경(타일·건물)은 한 번만 그린다
  const background = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = COLS * TILE
    c.height = ROWS * TILE
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, grid, x, y)
    for (const b of BUILDINGS) drawBuilding(ctx, b)
    return c
  }, [grid, tiles])

  // 움직임과 그리기
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.imageSmoothingEnabled = false
    let last = performance.now()
    let raf = 0
    const lookOf = (id: string): Look => {
      if (id === 'guardian') return GUARDIAN_LOOK
      const a = actorOf(id)
      return a?.kind === 'npc' ? NPC_LOOKS[id] ?? GUARDIAN_LOOK : residentLook(a?.race, a?.hair, a?.look)
    }
    const frameLoop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const g = guardian.current
      if (!g.path.length && !dialogOpen.current) {
        const code = [...keys.current].reverse().find((c) => KEY_DIRS[c])
        if (code) {
          const d = KEY_DIRS[code]
          const here = roundPt(g)
          g.dir = d.x ? (d.x > 0 ? 'right' : 'left') : d.y > 0 ? 'down' : 'up'
          if (walkable(grid[here.y + d.y]?.[here.x + d.x])) {
            g.path = [{ x: here.x + d.x, y: here.y + d.y }]
            pending.current = null
          }
        }
      }
      advance(g, SPEED.guardian, dt)
      if (!g.path.length && pending.current) {
        const p = pending.current
        pending.current = null
        handlers.current.arrive(p)
      }
      for (const m of movers.current.values()) {
        const a = actorOf(m.id)
        if (!a) continue
        if (now < m.talkingUntil) {
          m.moving = false
          continue
        }
        if (!m.path.length && now > m.wanderAt && a.activity !== 'sleep') {
          m.path = findPath(grid, roundPt(m), spotFor(a)) ?? []
          m.wanderAt = now + (a.kind === 'npc' ? 7000 : 4000) + Math.random() * (a.busy ? 16000 : 9000)
        }
        advance(m, a.kind === 'npc' ? SPEED.npc : SPEED.resident, dt)
      }

      ctx.drawImage(background, 0, 0)
      const drawn = [...movers.current.values()].filter((m) => {
        const a = actorOf(m.id)
        return a && !hidden(m, a)
      })
      for (const m of [...drawn, g].sort((a, b) => a.y - b.y)) {
        drawCharacter(ctx, Math.round(m.x * TILE), Math.round(m.y * TILE) - 4, lookOf(m.id), m.dir, m.moving ? Math.floor(now / 160) : 0)
      }
      const tint = worldRef.current ? TINT[worldRef.current.period] : ''
      if (tint) {
        ctx.fillStyle = tint
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      raf = requestAnimationFrame(frameLoop)
    }
    raf = requestAnimationFrame(frameLoop)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [background, grid])

  // 이름표·말풍선 위치 갱신
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTick((t) => t + 1)
      setBubbles((bs) => (bs.some((b) => b.until < Date.now()) ? bs.filter((b) => b.until >= Date.now()) : bs))
    }, 120)
    return () => window.clearInterval(timer)
  }, [])

  // 키보드 (다른 창에서 글을 쓰는 중이면 건드리지 않는다)
  useEffect(() => {
    const busy = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]') || !!document.querySelector('.modal')
    const down = (e: KeyboardEvent) => {
      if (busy(e)) return
      if (e.code === 'Escape') return setDialog(null)
      if (dialogOpen.current) return
      if (KEY_DIRS[e.code]) {
        keys.current.add(e.code)
        e.preventDefault()
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        handlers.current.interactNearby()
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const addBubble = useCallback((id: string, text: string) => {
    setBubbles((bs) => [...bs.filter((b) => b.id !== id), { key: `${id}-${Date.now()}`, id, text, until: Date.now() + 3300 }])
  }, [])

  // 가까이 있는 주민끼리 가끔 대화 (한 번에 한 쌍, 로컬 두뇌)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const w = worldRef.current
      if (!w || chatterBusy.current || dialogOpen.current || document.hidden) return
      const now = performance.now()
      const list = [...movers.current.values()].filter((m) => {
        const a = actorOf(m.id)
        return a && a.activity !== 'sleep' && now > m.talkingUntil
      })
      const pairs: [Mover, Mover, string][] = []
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const [a, b] = [list[i], list[j]]
          if (actorOf(a.id)?.kind === 'npc' && actorOf(b.id)?.kind === 'npc') continue
          if (Math.hypot(a.x - b.x, a.y - b.y) > 2.6) continue
          const key = [a.id, b.id].sort().join('|')
          if ((pairCooldown.current.get(key) ?? 0) > now) continue
          pairs.push([a, b, key])
        }
      }
      if (!pairs.length) return
      const [a, b, key] = pick(pairs)
      pairCooldown.current.set(key, now + 120_000)
      chatterBusy.current = true
      a.path = []
      b.path = []
      a.talkingUntil = b.talkingUntil = now + 15_000
      a.dir = b.x > a.x ? 'right' : 'left'
      b.dir = a.x > b.x ? 'right' : 'left'
      bridge
        .worldChatter(a.id, b.id)
        .then((r) => {
          const gap = 3400
          a.talkingUntil = b.talkingUntil = performance.now() + r.lines.length * gap + 500
          r.lines.forEach((line, i) => window.setTimeout(() => addBubble(line.id ?? (line.speaker === actorOf(a.id)?.name ? a.id : b.id), line.text), i * gap))
          window.setTimeout(() => (chatterBusy.current = false), r.lines.length * gap)
        })
        .catch(() => {
          chatterBusy.current = false
          a.talkingUntil = b.talkingUntil = 0
        })
    }, 9000)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addBubble])

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dialogOpen.current) return setDialog(null)
    const rect = e.currentTarget.getBoundingClientRect()
    const fx = ((e.clientX - rect.left) / rect.width) * COLS
    const fy = ((e.clientY - rect.top) / rect.height) * ROWS
    const tx = Math.floor(fx)
    const ty = Math.floor(fy)
    const g = guardian.current
    let best: Mover | null = null
    let bestD = 1.1
    for (const m of movers.current.values()) {
      const a = actorOf(m.id)
      if (!a || hidden(m, a)) continue
      const d = Math.hypot(m.x + 0.5 - fx, m.y + 0.3 - fy)
      if (d < bestD) {
        best = m
        bestD = d
      }
    }
    if (best) {
      const path = findPath(grid, roundPt(g), roundPt(best)) ?? []
      path.pop()
      g.path = path
      pending.current = { kind: 'actor', id: best.id }
      // 보호자가 다가가는 동안 그 자리에서 기다린다
      best.path = []
      best.talkingUntil = performance.now() + (path.length / SPEED.guardian) * 1000 + 2500
      return
    }
    const b = BUILDINGS.find((x) => (tx === x.door.x && ty === x.door.y) || (tx >= x.x && tx < x.x + x.w && ty >= x.y && ty < x.y + x.h))
    if (b) {
      g.path = findPath(grid, roundPt(g), b.door) ?? []
      pending.current = { kind: 'building', id: b.id }
    } else if (tx === BOARD.x && ty === BOARD.y) {
      g.path = findPath(grid, roundPt(g), { x: BOARD.x, y: BOARD.y + 1 }) ?? []
      pending.current = { kind: 'board' }
    } else if (grid[ty]?.[tx] === 'field') {
      g.path = findPath(grid, roundPt(g), { x: tx, y: ty }) ?? []
      pending.current = { kind: 'field' }
    } else if (walkable(grid[ty]?.[tx])) {
      g.path = findPath(grid, roundPt(g), { x: tx, y: ty }) ?? []
      pending.current = null
    }
  }

  const toggleBrain = async () => {
    if (!world) return
    try {
      const brain = await bridge.worldBrain({ enabled: !world.brain.enabled })
      setWorld((w) => (w ? { ...w, brain } : w))
    } catch (e) {
      setError(message(e))
    }
  }

  const g = guardian.current
  const brain = world?.brain
  const houseOwner = (house: number) => world?.residents.find((r) => r.house === house)

  return (
    <div className="village">
      <div className="village-hud">
        <div className="pills">
          <span className="pill">🏘️ 오마이 마을 · {world ? `${PERIOD_NAME[world.period]} ${world.hour}시` : '불러오는 중'}</span>
          {world?.stamina != null && <span className={`pill ${world.tired ? 'warn' : ''}`}>⚡ {world.stamina}%</span>}
          {brain && (
            <button className={`pill ${brain.ready ? 'live' : ''}`} onClick={() => void toggleBrain()} title="주민·NPC 대화를 이 컴퓨터의 작은 모델로 만들어요 (ChatGPT 한도를 쓰지 않아요). 누르면 켜고 꺼요.">
              🧠 로컬 두뇌 {brain.ready ? brain.model : !brain.enabled ? '꺼짐 (틀 문장)' : brain.ollama ? `${brain.model} 없음` : 'Ollama 꺼짐'}
            </button>
          )}
        </div>
        <button className="btn small" onClick={onGoHome}>
          🏠 집으로
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="village-stage">
        <canvas ref={canvasRef} width={COLS * TILE} height={ROWS * TILE} onPointerDown={onPointer} aria-label="도트 마을 지도" />
        <div className="village-overlay">
          {BUILDINGS.map((b) => {
            const owner = b.house != null ? houseOwner(b.house) : null
            const label = b.house == null ? `${b.icon} ${b.label}` : b.house === myHouse() ? '🏠 우리 집' : owner ? `🏠 ${owner.name}` : null
            return label ? (
              <span key={b.id} className="sign" style={pos(b.x + b.w / 2 - 0.5, b.y + 0.55)}>
                {label}
              </span>
            ) : null
          })}
          <span className="sign" style={pos(BOARD.x, BOARD.y - 0.3)}>
            📜 게시판
          </span>
          <span className="sign" style={pos(FIELD.x + FIELD.w / 2 - 0.5, FIELD.y + 0.6)}>
            🔁 훈련장
          </span>
          {[...movers.current.values()].map((m) => {
            const a = actorOf(m.id)
            if (!a) return null
            const inside = hidden(m, a)
            return (
              <span key={m.id} className={`nametag ${a.kind} ${inside ? 'inside' : ''}`} style={pos(m.x, m.y - (inside ? 0.1 : 0.3))} title={a.label}>
                {a.kind === 'resident' && ICON[a.activity] ? `${ICON[a.activity]} ` : ''}
                {a.name}
              </span>
            )
          })}
          <span className="nametag me" style={pos(g.x, g.y - 0.3)}>
            {game.guardianTitle}
          </span>
          {bubbles
            .filter((bb) => bb.until >= Date.now())
            .map((bb) => {
              const m = movers.current.get(bb.id)
              return m ? (
                <span key={bb.key} className="speech" style={pos(m.x, m.y - 0.9)}>
                  {bb.text}
                </span>
              ) : null
            })}
          {dialog && (
            <div className="village-dialog" role="dialog" aria-label={dialog.title}>
              <h3>
                <span>{dialog.title}</span>
                <button className="btn small ghost" onClick={() => setDialog(null)} aria-label="닫기">
                  ✕
                </button>
              </h3>
              <p>{dialog.loading ? '…' : dialog.text}</p>
              {dialog.source && <small className="source-badge">{dialog.source === 'local' ? '🧠 로컬 두뇌가 만든 말' : '📜 틀 문장 (로컬 두뇌가 꺼져 있거나 준비 중)'}</small>}
              <div className="actions">
                {dialog.home && (
                  <button className="btn small primary" onClick={onGoHome}>
                    🚪 집으로 들어가기
                  </button>
                )}
                {dialog.choices.map((c) => (
                  <button
                    key={c.label}
                    className="btn small"
                    onClick={() => {
                      setDialog(null)
                      onOpen(c.action, c.profile)
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <p className="hint">
        방향키·WASD로 걷고 스페이스로 말을 걸어요. 화면을 누르면 그곳으로 걸어가요. 주민들은 실제로 하는 일(수업·시험·맡긴 일·자율 학습·의뢰)에 따라 장소를 옮기고, 가까이 있으면 로컬 두뇌로
        대화해요 (ChatGPT 한도를 쓰지 않아요).
      </p>
      {!!world?.events.length && (
        <section className="book-section">
          <h3>🗨️ 마을 이야기</h3>
          <ul className="village-story">
            {world.events.slice(0, 6).map((ev, i) => (
              <li key={`${ev.at}-${i}`}>
                {(ev.lines ?? []).map((l, j) => (
                  <div key={j}>
                    <strong>{l.speaker}</strong> {l.text}
                  </div>
                ))}
                <small className="source-badge">
                  {new Date(ev.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} · {ev.source === 'local' ? '🧠 로컬 두뇌' : '📜 틀 문장'}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
