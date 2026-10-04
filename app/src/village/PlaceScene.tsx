import { useEffect, useState } from 'react'
import type { WorldActor, WorldInfo } from '../agent/bridge'
import { bridge } from '../agent/bridge'
import { art } from '../assets/art'
import { josa } from '../game/josa'
import { actorArt, NPC_CHOICES } from './IsoVillage'
import { Chibi } from '../components/Chibi'
import type { VillageAction } from './VillageMap'

type PlaceId = 'library' | 'workshop' | 'training' | 'cafe' | 'shop'

interface Prop {
  id: string
  name: string
  art: string
  /** 놓이는 칸 (뒤 모서리가 0,0 · 오른쪽 벽을 따라 i · 왼쪽 벽을 따라 j)과 차지하는 칸 수 */
  cell: [number, number]
  size?: 1 | 2
  /** 방 그림 폭에 대한 물건의 폭 (%) */
  w: number
  flat?: boolean
  flip?: boolean
  /** 누르면 여는 기능 (없으면 장식) */
  action?: VillageAction
  label?: string
}

/** 방 그림마다 잰 바닥 마름모 (방 그림 기준 %)와 그림의 가로세로 비 */
const FLOORS: Record<string, { top: number; halfH: number; aspect: number }> = {
  library: { top: 49, halfH: 23, aspect: 1.131 },
  cafe: { top: 47.4, halfH: 24.5, aspect: 1.069 },
  workshop: { top: 44.5, halfH: 26.5, aspect: 1.107 },
  training: { top: 38, halfH: 29.5, aspect: 1.27 },
  shop: { top: 42, halfH: 27, aspect: 1.161 },
}
const G = 10
/** 칸(i, j)에 놓인 것의 발끝 자리 (size칸짜리는 그 칸들의 가운데) */
const cellAt = (place: string) => {
  const f = FLOORS[place] ?? { top: 47, halfH: 24.5, aspect: 1.16 }
  return (i: number, j: number, size = 1) => {
    const u = (i + size / 2) / G
    const v = (j + size / 2) / G
    return { x: 50 + (u - v) * 46, y: f.top + (u + v) * f.halfH }
  }
}

/**
 * 🏛️ 마을 속 공간 — 건물 안에 들어가면 그 공간의 물건이 기능을 연다.
 * 도서관 = 수업·시험, 작업실 = 맡긴 일·공방, 훈련장 = 스스로 연습·대회, 카페 = 쉬기·수다, 잡화점 = 상점.
 * 물건은 벽을 따라, 마을 사람은 자기 자리(시험대·계산대 옆)에, 찾아온 주민은 가운데 빈 칸에 선다.
 */
export const PLACES: Record<PlaceId, { name: string; npc: string; about: string; room: string; npcCell: [number, number]; guests: [number, number][]; props: Prop[] }> = {
  library: {
    name: '도서관',
    npc: 'npc-lumi',
    about: '수업을 듣고 실력 시험을 보는 곳',
    room: 'village/r-library.png',
    npcCell: [8, 3],
    guests: [[5, 7], [7, 7], [3, 8]],
    props: [
      { id: 'bookwall', name: '큰 책장', art: 'village/p-bookwall.png', cell: [3, 0], w: 16, action: 'lessons', label: '수업' },
      { id: 'lectern', name: '시험대', art: 'village/p-lectern.png', cell: [7, 1], w: 13, action: 'exam', label: '실력 시험' },
      { id: 'readtable', name: '열람 책상', art: 'village/p-readtable.png', cell: [1, 4], size: 2, w: 26, action: 'skills', label: '스킬 책장' },
      { id: 'globe', name: '지구본', art: 'iso/globe.png', cell: [0, 7], w: 10 },
    ],
  },
  workshop: {
    name: '작업실',
    npc: 'npc-bolt',
    about: '보호자가 맡긴 진짜 일을 하는 곳',
    room: 'village/r-workshop.png',
    npcCell: [6, 4],
    guests: [[4, 7], [6, 8], [2, 8]],
    props: [
      { id: 'workbench', name: '작업대', art: 'village/p-workbench.png', cell: [3, 0], size: 2, w: 30, action: 'work', label: '일 맡기기' },
      { id: 'easel', name: '공방 이젤', art: 'iso/easel.png', cell: [8, 1], w: 12, action: 'studio', label: '공방 (여럿이 이어서)' },
      { id: 'crates', name: '나무 상자', art: 'village/p-crates.png', cell: [0, 2], w: 15 },
      { id: 'mailbox', name: '우편함', art: 'iso/mailbox.png', cell: [8, 7], w: 9, action: 'courier', label: '전령' },
    ],
  },
  training: {
    name: '훈련장',
    npc: 'npc-sage',
    about: '스스로 약점을 연습하고 실력을 겨루는 곳',
    room: 'village/r-training.png',
    npcCell: [7, 3],
    guests: [[4, 5], [6, 7], [3, 8]],
    props: [
      { id: 'mat', name: '연습 매트', art: 'village/p-mat.png', cell: [3, 4], size: 2, w: 34, flat: true },
      { id: 'dummy', name: '연습 인형', art: 'village/p-dummy.png', cell: [2, 0], w: 11, action: 'learning', label: '스스로 연습' },
      { id: 'target', name: '과녁', art: 'village/p-target.png', cell: [8, 0], w: 13, action: 'contest', label: '대회' },
      { id: 'chalkboard', name: '기록판', art: 'iso/chalkboard.png', cell: [0, 4], w: 10, action: 'recap', label: '주간 결산' },
    ],
  },
  cafe: {
    name: '카페',
    npc: 'npc-mocha',
    about: '지친 주민들이 쉬어 가는 곳',
    room: 'village/r-cafe.png',
    npcCell: [7, 2],
    guests: [[3, 7], [5, 8], [8, 8]],
    props: [
      { id: 'counter', name: '계산대', art: 'village/p-counter.png', cell: [4, 0], size: 2, w: 30, action: 'stamina', label: '체력과 비용' },
      { id: 'table1', name: '카페 탁자', art: 'village/p-cafetable.png', cell: [1, 4], w: 18 },
      { id: 'table2', name: '카페 탁자', art: 'village/p-cafetable.png', cell: [6, 6], w: 18, flip: true },
      { id: 'plant', name: '화분', art: 'iso/plant.png', cell: [9, 0], w: 9 },
    ],
  },
  shop: {
    name: '잡화점',
    npc: 'npc-dotori',
    about: '가구와 물건을 파는 곳',
    room: 'village/r-shop.png',
    npcCell: [5, 3],
    guests: [[4, 7], [6, 8], [2, 8]],
    props: [
      { id: 'goods', name: '물건 선반', art: 'village/p-goods.png', cell: [1, 0], w: 16, action: 'shop', label: '가구 사기' },
      { id: 'shopcounter', name: '계산대', art: 'village/p-shopcounter.png', cell: [6, 0], size: 2, w: 24, action: 'shop', label: '가구 사기' },
      { id: 'barrel', name: '사과 통', art: 'village/p-barrel.png', cell: [0, 3], w: 13 },
      { id: 'beanbag', name: '진열 빈백', art: 'iso/beanbag.png', cell: [8, 7], w: 14 },
    ],
  },
}

const PLACE_NPC_NAME: Record<PlaceId, string> = { library: '루미', workshop: '볼트', training: '세이지', cafe: '모카', shop: '도토리' }

export const placeReady = (id: string) => !!PLACES[id as PlaceId] && !!art(PLACES[id as PlaceId].room)

export function PlaceScene({ place, guardianTitle, onLeave, onOpen }: { place: PlaceId; guardianTitle: string; onLeave: () => void; onOpen: (action: VillageAction, profile?: string) => void }) {
  const info = PLACES[place]
  const at = cellAt(place)
  const [world, setWorld] = useState<WorldInfo | null>(null)
  useEffect(() => {
    bridge.world().then(setWorld).catch(() => undefined)
  }, [place])
  const [talk, setTalk] = useState<{ who: WorldActor; text: string; loading: boolean } | null>(null)
  const npc = world?.npcs.find((n) => n.id === info.npc) ?? { id: info.npc, kind: 'npc' as const, name: '', role: '', place, activity: '', label: '' }
  const here = (world?.residents ?? []).filter((r) => r.place === place)

  const speak = (a: WorldActor) => {
    if (a.kind === 'resident') return onOpen('talk', a.id)
    setTalk({ who: a, text: '', loading: true })
    bridge
      .worldTalk(a.id, guardianTitle)
      .then((r) => setTalk((t) => (t?.who.id === a.id ? { ...t, text: r.text, loading: false } : t)))
      .catch(() => setTalk((t) => (t ? { ...t, text: `${info.name}에 어서 오세요.`, loading: false } : t)))
  }

  type Node = { key: string; y: number; flat?: boolean; el: React.ReactNode }
  const nodes: Node[] = info.props.map((p) => {
    const q = at(p.cell[0], p.cell[1], p.size ?? 1)
    const src = art(p.art)
    const style = { left: `${q.x}%`, bottom: `${100 - q.y}%`, width: `${p.w}%` }
    const img = <img src={src} alt="" draggable={false} style={p.flip ? { transform: 'scaleX(-1)' } : undefined} />
    return {
      key: p.id,
      y: q.y,
      flat: p.flat,
      el: p.action ? (
        <div key={p.id} className="furn live" style={style}>
          <button className="furn-hit" onClick={() => onOpen(p.action!)} aria-label={`${p.name} — ${p.label}`}>
            {img}
            <span className="furn-label">
              {p.name} · {p.label}
            </span>
          </button>
        </div>
      ) : (
        <div key={p.id} className={`furn deco ${p.flat ? 'flat' : ''}`} style={style}>
          {img}
        </div>
      ),
    }
  })
  // 마을 사람은 자기 자리에, 찾아온 주민은 빈 칸에 선다 (그림이 아직 없는 마을 사람은 세우지 않는다)
  const people: { a: WorldActor; cell: [number, number] }[] = [
    ...(actorArt(npc as WorldActor) ? [{ a: npc as WorldActor, cell: info.npcCell }] : []),
    ...here.slice(0, info.guests.length).map((a, i) => ({ a, cell: info.guests[i] })),
  ]
  for (const { a, cell } of people) {
    const q = at(cell[0], cell[1])
    const src = actorArt(a)
    nodes.push({
      key: a.id,
      y: q.y,
      el: (
        <button key={a.id} className={`v-actor tall ${a.kind}`} style={{ left: `${q.x}%`, bottom: `${100 - q.y}%` }} onClick={() => speak(a)} aria-label={a.name}>
          {src ? <Chibi name={a.id} src={src} /> : <span className="v-dot">{a.name.slice(0, 1)}</span>}
          <span className="v-name">{a.name}</span>
        </button>
      ),
    })
  }
  nodes.sort((a, b) => Number(!!b.flat) - Number(!!a.flat) || a.y - b.y)

  return (
    <div className="room iso place">
      <div className="iso-stage" style={{ aspectRatio: String(FLOORS[place]?.aspect ?? 1.16) }}>
        <img className="iso-room" src={art(info.room)} alt="" draggable={false} />
        {nodes.map((n) => n.el)}
      </div>
      <div className="v-top">
        <button className="btn small" onClick={onLeave}>
          ← 마을로
        </button>
        <span className="pill">
          {info.name} · {info.about}
        </span>
        <button className="btn small" onClick={() => speak(npc as WorldActor)}>
          💬 {PLACE_NPC_NAME[place]}에게 말 걸기
        </button>
      </div>
      {talk && (
        <div className="v-dialog frame">
          {art(`npc/${talk.who.id}.png`) && <img className="v-dialog-face" src={art(`npc/${talk.who.id}.png`)} alt="" />}
          <span className="visit-name">{talk.who.name || info.name}</span>
          <p>{talk.loading ? <span className="dots" /> : talk.text}</p>
          <div className="v-choices">
            {(NPC_CHOICES[talk.who.id] ?? []).map((c) => (
              <button
                key={c.label}
                className="btn small primary"
                onClick={() => {
                  setTalk(null)
                  onOpen(c.action)
                }}
              >
                {c.label}
              </button>
            ))}
            <button className="btn small ghost" onClick={() => setTalk(null)}>
              닫기
            </button>
          </div>
        </div>
      )}
      {here.length > 0 && !talk && <p className="v-here">{here.map((r) => `${josa(r.name, '이', '가')} ${r.label}`).join(' · ')}</p>}
    </div>
  )
}
