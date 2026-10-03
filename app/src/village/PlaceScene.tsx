import { useEffect, useState } from 'react'
import type { WorldActor, WorldInfo } from '../agent/bridge'
import { bridge } from '../agent/bridge'
import { art } from '../assets/art'
import { josa } from '../game/josa'
import { actorArt, NPC_CHOICES } from './IsoVillage'
import type { VillageAction } from './VillageMap'

type PlaceId = 'library' | 'workshop' | 'training' | 'cafe' | 'shop'

interface Prop {
  id: string
  name: string
  art: string
  u: number
  v: number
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
  training: { top: 35, halfH: 31, aspect: 1.27 },
  shop: { top: 40.6, halfH: 27.5, aspect: 1.157 },
}
const floorAt = (place: string) => {
  const f = FLOORS[place] ?? { top: 47, halfH: 24.5, aspect: 1.16 }
  return (u: number, v: number) => ({ x: 50 + (u - v) * 46, y: f.top + (u + v) * f.halfH })
}

/**
 * 🏛️ 마을 속 공간 — 건물 안에 들어가면 그 공간의 물건이 기능을 연다.
 * 도서관 = 수업·시험, 작업실 = 맡긴 일·공방, 훈련장 = 스스로 연습·대회, 카페 = 쉬기·수다, 잡화점 = 상점.
 */
export const PLACES: Record<PlaceId, { name: string; npc: string; about: string; room: string; props: Prop[] }> = {
  library: {
    name: '도서관',
    npc: 'npc-lumi',
    about: '수업을 듣고 실력 시험을 보는 곳',
    room: 'village/r-library.png',
    props: [
      { id: 'bookwall', name: '큰 책장', art: 'village/p-bookwall.png', u: 0.25, v: 0.05, w: 22, action: 'lessons', label: '수업' },
      { id: 'lectern', name: '시험대', art: 'village/p-lectern.png', u: 0.7, v: 0.25, w: 11, action: 'exam', label: '실력 시험' },
      { id: 'readtable', name: '열람 책상', art: 'village/p-readtable.png', u: 0.45, v: 0.6, w: 22, action: 'skills', label: '스킬 책장' },
      { id: 'globe', name: '지구본', art: 'iso/globe.png', u: 0.1, v: 0.45, w: 7 },
    ],
  },
  workshop: {
    name: '작업실',
    npc: 'npc-bolt',
    about: '보호자가 맡긴 진짜 일을 하는 곳',
    room: 'village/r-workshop.png',
    props: [
      { id: 'workbench', name: '작업대', art: 'village/p-workbench.png', u: 0.35, v: 0.15, w: 24, action: 'work', label: '일 맡기기' },
      { id: 'easel', name: '공방 이젤', art: 'iso/easel.png', u: 0.82, v: 0.2, w: 9, action: 'studio', label: '공방 (여럿이 이어서)' },
      { id: 'crates', name: '나무 상자', art: 'village/p-crates.png', u: 0.08, v: 0.55, w: 12 },
      { id: 'mailbox', name: '우편함', art: 'iso/mailbox.png', u: 0.75, v: 0.7, w: 7, action: 'courier', label: '전령' },
    ],
  },
  training: {
    name: '훈련장',
    npc: 'npc-sage',
    about: '스스로 약점을 연습하고 실력을 겨루는 곳',
    room: 'village/r-training.png',
    props: [
      { id: 'mat', name: '연습 매트', art: 'village/p-mat.png', u: 0.5, v: 0.5, w: 30, flat: true },
      { id: 'dummy', name: '연습 인형', art: 'village/p-dummy.png', u: 0.3, v: 0.2, w: 9, action: 'learning', label: '스스로 연습' },
      { id: 'target', name: '과녁', art: 'village/p-target.png', u: 0.78, v: 0.18, w: 11, action: 'contest', label: '대회' },
      { id: 'chalkboard', name: '기록판', art: 'iso/chalkboard.png', u: 0.12, v: 0.62, w: 9, action: 'recap', label: '주간 결산' },
    ],
  },
  cafe: {
    name: '카페',
    npc: 'npc-mocha',
    about: '지친 주민들이 쉬어 가는 곳',
    room: 'village/r-cafe.png',
    props: [
      { id: 'counter', name: '계산대', art: 'village/p-counter.png', u: 0.35, v: 0.08, w: 24, action: 'stamina', label: '체력과 비용' },
      { id: 'table1', name: '카페 탁자', art: 'village/p-cafetable.png', u: 0.25, v: 0.62, w: 14 },
      { id: 'table2', name: '카페 탁자', art: 'village/p-cafetable.png', u: 0.72, v: 0.5, w: 14, flip: true },
      { id: 'plant', name: '화분', art: 'iso/plant.png', u: 0.9, v: 0.12, w: 7 },
    ],
  },
  shop: {
    name: '잡화점',
    npc: 'npc-dotori',
    about: '가구와 물건을 파는 곳',
    room: 'village/r-shop.png',
    props: [
      { id: 'shopcounter', name: '계산대', art: 'village/p-shopcounter.png', u: 0.6, v: 0.25, w: 20, action: 'shop', label: '가구 사기' },
      { id: 'goods', name: '물건 선반', art: 'village/p-goods.png', u: 0.2, v: 0.06, w: 16, action: 'shop', label: '가구 사기' },
      { id: 'barrel', name: '통', art: 'village/p-barrel.png', u: 0.1, v: 0.6, w: 10 },
      { id: 'beanbag', name: '진열 빈백', art: 'iso/beanbag.png', u: 0.82, v: 0.68, w: 11 },
    ],
  },
}

const PLACE_NPC_NAME: Record<PlaceId, string> = { library: '루미', workshop: '볼트', training: '세이지', cafe: '모카', shop: '도토리' }

export const placeReady = (id: string) => !!PLACES[id as PlaceId] && !!art(PLACES[id as PlaceId].room)

export function PlaceScene({ place, guardianTitle, onLeave, onOpen }: { place: PlaceId; guardianTitle: string; onLeave: () => void; onOpen: (action: VillageAction, profile?: string) => void }) {
  const info = PLACES[place]
  const at = floorAt(place)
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
    const q = at(p.u, p.v)
    const src = art(p.art)
    // 건물 안 방 그림은 벽이 높게 그려져서, 물건을 집 방보다 조금 크게 놓는다
    const style = { left: `${q.x}%`, bottom: `${100 - q.y}%`, width: `${p.w * 1.35}%` }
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
  // 그림이 아직 없는 마을 사람은 세우지 않는다 (말은 위쪽 단추로 건다)
  const people: WorldActor[] = [...(actorArt(npc as WorldActor) ? [npc as WorldActor] : []), ...here]
  people.forEach((a, i) => {
    const q = at(0.45 + i * 0.12, 0.38 + (i % 2) * 0.12)
    const src = actorArt(a)
    nodes.push({
      key: a.id,
      y: q.y,
      el: (
        <button key={a.id} className={`v-actor ${a.kind}`} style={{ left: `${q.x}%`, bottom: `${100 - q.y}%`, width: '11%' }} onClick={() => speak(a)} aria-label={a.name}>
          {src ? <img src={src} alt="" draggable={false} /> : <span className="v-dot">{a.name.slice(0, 1)}</span>}
          <span className="v-name">{a.name}</span>
        </button>
      ),
    })
  })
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
