import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type WorldActor, type WorldInfo } from '../agent/bridge'
import { art } from '../assets/art'
import { josa } from '../game/josa'
import type { VillageAction } from './VillageMap'

/**
 * 🏘️ 아이소메트릭 마을 — 방과 같은 각도로 그린 섬 위에 건물·주민·마을 사람이 있다.
 * 주민이 어디에 있는지는 진짜 상태에서 온다(수업 중이면 도서관, 맡긴 일이면 작업실, 지치면 카페…).
 * 건물을 누르면 그 안(아이소메트릭 공간)으로 들어가고, 안의 물건이 기능을 연다.
 */

type PlaceId = 'home' | 'plaza' | 'library' | 'workshop' | 'training' | 'cafe' | 'shop'
interface Choice {
  label: string
  action: VillageAction
  profile?: string
}
interface Dialog {
  who?: WorldActor
  title: string
  text: string
  loading?: boolean
  choices: Choice[]
}

/** 섬의 땅 마름모 (땅 그림 기준 %) */
const LAND = { cx: 50, top: 1.5, halfW: 48, halfH: 43 }
const at = (u: number, v: number) => ({ x: LAND.cx + (u - v) * LAND.halfW, y: LAND.top + (u + v) * LAND.halfH })

const BUILDINGS: { id: string; place: PlaceId; label: string; art: string; u: number; v: number; w: number; house?: number }[] = [
  { id: 'library', place: 'library', label: '도서관', art: 'village/b-library.png', u: 0.18, v: 0.16, w: 17 },
  { id: 'workshop', place: 'workshop', label: '작업실', art: 'village/b-workshop.png', u: 0.78, v: 0.14, w: 15 },
  { id: 'cafe', place: 'cafe', label: '카페', art: 'village/b-cafe.png', u: 0.16, v: 0.78, w: 14 },
  { id: 'shop', place: 'shop', label: '잡화점', art: 'village/b-shop.png', u: 0.8, v: 0.76, w: 14 },
  { id: 'training', place: 'training', label: '훈련장', art: 'village/b-training.png', u: 0.52, v: 0.92, w: 15 },
  { id: 'house-0', place: 'home', label: '집', art: 'village/b-house.png', u: 0.48, v: 0.06, w: 10, house: 0 },
  { id: 'house-1', place: 'home', label: '집', art: 'village/b-house.png', u: 0.06, v: 0.48, w: 10, house: 1 },
  { id: 'house-2', place: 'home', label: '집', art: 'village/b-house.png', u: 0.94, v: 0.46, w: 10, house: 2 },
]
const DECOR: { art: string; u: number; v: number; w: number }[] = [
  { art: 'village/b-tree.png', u: 0.32, v: 0.04, w: 7 },
  { art: 'village/b-tree2.png', u: 0.04, v: 0.3, w: 5 },
  { art: 'village/b-tree.png', u: 0.96, v: 0.28, w: 7 },
  { art: 'village/b-tree2.png', u: 0.66, v: 0.96, w: 5 },
  { art: 'village/b-tree.png', u: 0.3, v: 0.96, w: 7 },
  { art: 'village/b-lamp.png', u: 0.38, v: 0.4, w: 3 },
  { art: 'village/b-lamp.png', u: 0.62, v: 0.6, w: 3 },
]
/** 장소마다 사람이 서는 자리 (건물 앞) */
const STAND: Record<PlaceId, { u: number; v: number }> = {
  plaza: { u: 0.62, v: 0.62 },
  library: { u: 0.3, v: 0.3 },
  workshop: { u: 0.7, v: 0.28 },
  cafe: { u: 0.3, v: 0.68 },
  shop: { u: 0.7, v: 0.66 },
  training: { u: 0.52, v: 0.8 },
  home: { u: 0.5, v: 0.2 },
}

/** 마을 사람과 장소가 이어 주는 기능 */
export const NPC_CHOICES: Record<string, Choice[]> = {
  'npc-lumi': [
    { label: '📊 실력 시험', action: 'exam' },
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

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 주민의 방 안 모습 — 그 주민 단계의 같은 얼굴 그림이 있으면 그것 */
export const actorArt = (a: Pick<WorldActor, 'id' | 'kind' | 'race' | 'look'>) =>
  a.kind === 'npc' ? art(`village/${a.id}.png`) : [3, 2, 1, 0].map((s) => art(`iso/char-${a.race}-${a.look}-${s}.png`)).find(Boolean) ?? art(`iso/char-${a.race}-${a.look}.png`)

export function IsoVillage({ game, onGoHome, onOpen, onEnter }: { game: GameState; onGoHome: () => void; onOpen: (action: VillageAction, profile?: string) => void; onEnter: (place: PlaceId) => void }) {
  const [world, setWorld] = useState<WorldInfo | null>(null)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [bubbles, setBubbles] = useState<Record<string, { text: string; until: number }>>({})
  const [jitter, setJitter] = useState<Record<string, { du: number; dv: number; flip: boolean }>>({})
  const chatterAt = useRef(0)

  const load = useCallback(() => {
    bridge
      .world()
      .then(setWorld)
      .catch((e) => setError(message(e)))
  }, [])
  useEffect(() => {
    load()
    const t = window.setInterval(load, 15_000)
    return () => window.clearInterval(t)
  }, [load])

  // 사람들이 제자리에서 조금씩 서성인다
  useEffect(() => {
    const t = window.setInterval(() => {
      setJitter((j) => {
        const next = { ...j }
        for (const a of [...(world?.residents ?? []), ...(world?.npcs ?? [])]) if (Math.random() < 0.35) next[a.id] = { du: (Math.random() - 0.5) * 0.08, dv: (Math.random() - 0.5) * 0.08, flip: Math.random() < 0.5 }
        return next
      })
    }, 4000)
    return () => window.clearInterval(t)
  }, [world])

  // 💬 같은 곳에 있는 둘이 가끔 수다를 떤다 (이 컴퓨터 두뇌, 한도 0)
  useEffect(() => {
    const t = window.setInterval(() => {
      if (!world || dialog || Date.now() - chatterAt.current < 45_000) return
      const all = [...world.residents.filter((r) => !r.busy && r.activity !== 'sleep'), ...world.npcs]
      const pairs: [WorldActor, WorldActor][] = []
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (all[i].place === all[j].place && (all[i].kind === 'resident' || all[j].kind === 'resident')) pairs.push([all[i], all[j]])
      if (!pairs.length) return
      const [a, b] = pairs[Math.floor(Math.random() * pairs.length)]
      chatterAt.current = Date.now()
      bridge
        .worldChatter(a.id, b.id)
        .then((r) => {
          r.lines.forEach((l, i) => {
            const id = l.id ?? (l.speaker === a.name ? a.id : b.id)
            window.setTimeout(() => setBubbles((bs) => ({ ...bs, [id]: { text: l.text, until: Date.now() + 7000 } })), i * 3500)
          })
        })
        .catch(() => undefined)
    }, 10_000)
    return () => window.clearInterval(t)
  }, [world, dialog])
  const now = Date.now()

  const speakTo = (a: WorldActor) => {
    if (a.kind === 'resident') {
      setDialog({
        who: a,
        title: a.name,
        text: `${josa(a.name, '은', '는')} 지금 ${a.label}이에요.`,
        choices: [
          { label: `💬 ${josa(a.name, '과', '와')} 진짜 대화`, action: 'talk', profile: a.id },
          { label: '📮 일 맡기기', action: 'work', profile: a.id },
          { label: '📊 실력 시험', action: 'exam', profile: a.id },
        ],
      })
      return
    }
    setDialog({ who: a, title: a.name, text: '', loading: true, choices: NPC_CHOICES[a.id] ?? [] })
    bridge
      .worldTalk(a.id, game.guardianTitle)
      .then((r) => setDialog((d) => (d?.who?.id === a.id ? { ...d, text: r.text, loading: false } : d)))
      .catch(() => setDialog((d) => (d?.who?.id === a.id ? { ...d, text: `${a.role} ${a.name}이에요.`, loading: false } : d)))
  }

  const enter = (b: (typeof BUILDINGS)[number]) => {
    if (b.house == null) return onEnter(b.place)
    const owner = world?.residents.find((r) => r.house === b.house)
    if (owner?.id === game.profile || (!owner && b.house === 0)) return onGoHome()
    setDialog(
      owner
        ? { title: `🏠 ${owner.name}의 집`, text: `${josa(owner.name, '은', '는')} 지금 ${owner.label}이에요.`, choices: [{ label: `💬 ${josa(owner.name, '과', '와')} 대화`, action: 'talk', profile: owner.id }] }
        : { title: '🏠 빈 집', text: '아직 아무도 살지 않아요. 마을 게시판에서 새 주민을 맞이할 수 있어요.', choices: [{ label: '🏘️ 마을 게시판', action: 'village' }] },
    )
  }

  const ground = art('village/ground.png')
  // 그림이 아직 없는 마을 사람은 세우지 않는다 (흰 동그라미로 서 있지 않게)
  const actors = [...(world?.residents ?? []).filter((r) => !(r.activity === 'sleep' && r.place === 'home')), ...(world?.npcs ?? []).filter((n) => actorArt(n))]
  // 같은 곳에 여럿이면 옆으로 나란히
  const slot = new Map<string, number>()
  type Node = { key: string; y: number; el: React.ReactNode }
  const nodes: Node[] = []
  for (const b of BUILDINGS) {
    const p = at(b.u, b.v)
    const src = art(b.art)
    if (!src) continue
    nodes.push({
      key: b.id,
      y: p.y,
      el: (
        <button key={b.id} className="v-building" style={{ left: `${p.x}%`, bottom: `${100 - p.y}%`, width: `${b.w}%` }} onClick={() => enter(b)} aria-label={b.label}>
          <img src={src} alt="" draggable={false} />
          <span className="furn-label">{b.house != null ? world?.residents.find((r) => r.house === b.house)?.name ?? '빈 집' : b.label}</span>
        </button>
      ),
    })
  }
  for (const [i, d] of DECOR.entries()) {
    const p = at(d.u, d.v)
    const src = art(d.art)
    if (src) nodes.push({ key: `d${i}`, y: p.y, el: <img key={`d${i}`} className="v-decor" src={src} alt="" draggable={false} style={{ left: `${p.x}%`, bottom: `${100 - p.y}%`, width: `${d.w}%` }} /> })
  }
  const fountain = art('village/b-fountain.png')
  if (fountain) {
    const p = at(0.5, 0.5)
    nodes.push({ key: 'fountain', y: p.y, el: <img key="fountain" className="v-decor" src={fountain} alt="" draggable={false} style={{ left: `${p.x}%`, bottom: `${100 - p.y}%`, width: '10%' }} /> })
  }
  const board = art('village/b-board.png')
  if (board) {
    const p = at(0.42, 0.56)
    nodes.push({
      key: 'board',
      y: p.y,
      el: (
        <button key="board" className="v-building" style={{ left: `${p.x}%`, bottom: `${100 - p.y}%`, width: '6%' }} onClick={() => setDialog({ title: '📜 마을 게시판', text: '마을 의뢰와 주민 소식이 붙어 있어요. 게시판지기 펠릭스가 관리해요.', choices: NPC_CHOICES['npc-felix'] })} aria-label="마을 게시판">
          <img src={board} alt="" draggable={false} />
          <span className="furn-label">마을 게시판</span>
        </button>
      ),
    })
  }
  for (const a of actors) {
    const place = (STAND[a.place as PlaceId] ? a.place : 'plaza') as PlaceId
    const k = slot.get(place) ?? 0
    slot.set(place, k + 1)
    const j = jitter[a.id] ?? { du: 0, dv: 0, flip: false }
    const s = STAND[place]
    const p = at(s.u + (k % 3) * 0.06 - 0.06 + j.du, s.v + Math.floor(k / 3) * 0.06 + (k % 2) * 0.03 + j.dv)
    const src = actorArt(a)
    const bubble = bubbles[a.id]
    nodes.push({
      key: a.id,
      y: p.y,
      el: (
        <button key={a.id} className={`v-actor ${a.kind} ${a.busy ? 'busy' : ''}`} style={{ left: `${p.x}%`, bottom: `${100 - p.y}%` }} onClick={() => speakTo(a)} aria-label={`${a.name} — ${a.label}`}>
          {bubble && bubble.until > now && <span className="hero-bubble">{bubble.text}</span>}
          {src ? <img src={src} alt="" draggable={false} style={{ transform: `scaleX(${j.flip ? -1 : 1})` }} /> : <span className="v-dot">{a.name.slice(0, 1)}</span>}
          <span className="v-name">{a.name}</span>
        </button>
      ),
    })
  }
  nodes.sort((x, y) => x.y - y.y)

  return (
    <div className={`iso-village ${world?.period ?? 'day'}`}>
      <div className="iso-village-stage">
        {ground ? <img className="iso-room" src={ground} alt="" draggable={false} /> : <p className="empty">마을을 그리는 중이에요…</p>}
        {nodes.map((n) => n.el)}
      </div>
      <div className="v-top">
        <button className="btn small" onClick={onGoHome}>
          🏠 집으로
        </button>
        {world && <span className="pill">{world.residents.filter((r) => r.busy).length ? `일하는 주민 ${world.residents.filter((r) => r.busy).length}명` : '모두 쉬는 중'}</span>}
      </div>
      {error && <p className="error banner">{error}</p>}

      {dialog && (
        <div className="v-dialog frame">
          {dialog.who && actorArt(dialog.who) && (
            <img className="v-dialog-face" src={dialog.who.kind === 'npc' ? art(`npc/${dialog.who.id}.png`) ?? actorArt(dialog.who) : actorArt(dialog.who)} alt="" />
          )}
          <span className="visit-name">{dialog.title}</span>
          <p>{dialog.loading ? <span className="dots" /> : dialog.text}</p>
          <div className="v-choices">
            {dialog.choices.map((c) => (
              <button
                key={c.label}
                className="btn small primary"
                onClick={() => {
                  setDialog(null)
                  onOpen(c.action, c.profile)
                }}
              >
                {c.label}
              </button>
            ))}
            <button className="btn small ghost" onClick={() => setDialog(null)}>
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
