/**
 * 🏠 방이 곧 화면 — 방 안의 가구를 누르면 그 기능이 열린다 (버튼 격자 대신).
 * 가구는 바닥 격자의 칸에 놓인다. 가구마다 차지하는 칸 수와 등을 붙이는 벽이 정해져 있다.
 * 가구는 능력에 영향을 주지 않는다 — 기능으로 가는 문일 뿐이다.
 */
import type { SkillStat } from '../types'

export type RoomAction =
  | 'lessons'
  | 'exam'
  | 'learning'
  | 'butler'
  | 'gallery'
  | 'stamina'
  | 'review'
  | 'book'
  | 'courier'
  | 'summon'
  | 'work'
  | 'settings'
  | 'schedule'
  | 'recap'
  | 'skills'
  | 'brain'
  | 'memory'
  | 'tools'
  | 'life'

export interface RoomItem {
  id: string
  name: string
  art: string
  /** 처음 놓이는 칸 (가구가 차지하는 칸들의 뒤 모서리) */
  cell: [number, number]
  /** 차지하는 칸 수 [오른쪽 벽 방향, 왼쪽 벽 방향] — 뒤집으면 서로 바뀐다 */
  span: [number, number]
  /** 그림 폭 (방 그림 기준 %, 오두막 방 크기에서) */
  w: number
  /** 바닥에 닿는 부분의 폭 — 화분·스탠드처럼 위가 넓은 물건은 그림 폭보다 좁다 (없으면 w) */
  base?: number
  /** 벽에 등을 붙이는 가구 — 칸 가운데에서 벽 쪽으로 이만큼(칸) 붙인다 */
  back?: number
  /** 그림이 오른쪽 벽을 등지게 그려졌다 (대부분은 왼쪽 벽을 등진다) */
  alt?: boolean
  /** 바닥에 까는 것 (양탄자) — 늘 다른 가구보다 아래에 그리고, 칸을 차지하지 않는다 */
  flat?: boolean
  /** 처음부터 좌우를 뒤집어 놓는다 (오른쪽 벽에 붙이는 가구) */
  flip?: boolean
  /** 누르면 열 수 있는 것 (하나면 바로 열고, 여럿이면 고르게 한다) */
  actions: { label: string; action: RoomAction }[]
  /** 처음부터 방에 있는 가구 */
  starter?: boolean
  /** 상점에서 파는 가구 (골드) */
  price?: number
  desc?: string
  /** 🎁 직업 물건 — 그 분야의 직업을 얻으면(견습을 떼면) 방에 놓인다. 사는 물건이 아니다 */
  job?: SkillStat
}

/**
 * 🧊 아이소메트릭 방 — 모든 가구를 같은 각도로 그려서 어디에 놓아도 원근이 어긋나지 않는다.
 * 바닥은 마름모다. 뒤 모서리가 (u 0, v 0), 오른쪽 모서리가 u 1, 왼쪽 모서리가 v 1.
 * 방 그림마다 바닥의 자리와 크기가 조금씩 달라서, 방마다 따로 잰 값을 쓴다 (방 그림 기준 %).
 */
export interface Floor {
  cx: number
  top: number
  halfW: number
  halfH: number
  /** 창문 가운데 (마을로 나가는 단추) */
  win: [number, number]
  /** 방 그림에 이미 무언가 그려져 있어 가구를 놓지 않는 칸 (마왕성의 촛대) */
  blocked?: string[]
  /** 이 방에서만 처음 자리가 다른 가구 */
  cells?: Record<string, [number, number]>
}
export const FLOORS: Record<string, Floor> = {
  cottage: { cx: 50, top: 47.5, halfW: 46, halfH: 24.2, win: [28.3, 33] },
  marble: { cx: 50, top: 46, halfW: 41, halfH: 24, win: [29.4, 36] },
  forest: { cx: 50.2, top: 51, halfW: 42, halfH: 22.3, win: [28.6, 35.6] },
  demon: { cx: 50, top: 49.5, halfW: 46, halfH: 23.5, win: [28.8, 31], blocked: ['0,0', '8,0', '0,8'], cells: { door: [0, 1], corkboard: [0, 6], calendar: [9, 1] } },
  cyber: { cx: 50, top: 47.5, halfW: 45.5, halfH: 24, win: [28.8, 36] },
}
export const floorOf = (wallpaper?: string) => FLOORS[wallpaper ?? ''] ?? FLOORS.cottage
/** 예전 이름 유지 — 오두막 방의 바닥 */
export const FLOOR = FLOORS.cottage
/** 바닥 격자 — 가구는 칸에 딱 맞춰 놓인다 (뒤 모서리가 0,0 · 오른쪽 벽을 따라 i · 왼쪽 벽을 따라 j) */
export const GRID = 10
const r1 = (n: number) => Math.round(n * 10) / 10
/** 바닥 좌표 (u, v) → 방 그림 기준 자리(%) */
export const isoAt = (f: Floor, u: number, v: number) => ({ x: r1(f.cx + (u - v) * f.halfW), y: r1(f.top + (u + v) * f.halfH) })
/** 화면 % → 바닥 좌표 (u, v) */
export const uvAt = (f: Floor, x: number, y: number) => {
  const a = (x - f.cx) / f.halfW
  const b = (y - f.top) / f.halfH
  return { u: (a + b) / 2, v: (b - a) / 2 }
}
/** 칸 (i, j)의 가운데 */
export const cellCenter = (f: Floor, i: number, j: number) => isoAt(f, (i + 0.5) / GRID, (j + 0.5) / GRID)
/** 오두막 방 기준 (마을 공간 등 예전 코드용) */
export const iso = (u: number, v: number) => isoAt(FLOOR, u, v)
export const uvOf = (x: number, y: number) => uvAt(FLOOR, x, y)
export const cellPos = (i: number, j: number, size = 1) => iso((i + size / 2) / GRID, (j + size / 2) / GRID)
export function cellOf(x: number, y: number, size = 1) {
  const { u, v } = uvOf(x, y)
  const clamp = (n: number) => Math.min(GRID - size, Math.max(0, Math.round(n * GRID - size / 2)))
  return { i: clamp(u), j: clamp(v) }
}
export function clampToFloor(x: number, y: number) {
  const c = cellOf(x, y)
  return cellPos(c.i, c.j)
}

/** 뒤집으면 차지하는 칸의 가로세로가 바뀐다 */
export const spanOf = (item: RoomItem, flip: boolean): [number, number] => (flip ? [item.span[1], item.span[0]] : item.span)

/**
 * 가구 그림을 놓을 자리 — 그림의 가로 가운데는 차지한 칸들의 가운데에 맞추고,
 * 아래 끝(앞 모서리)은 바닥에 닿는 폭의 절반만큼 앞으로 내린다. 그래야 가구가 바닥에 서고 벽에 등을 붙인다.
 *   x = 가로 가운데, y = 그림 아래 끝, w = 그림 폭, depth = 그리는 순서 (칸들의 가운데 높이)
 */
export function drawPos(f: Floor, item: RoomItem, i: number, j: number, flip: boolean, turned = false) {
  const [n, m] = spanOf(item, flip)
  let ci = i + n / 2
  let cj = j + m / 2
  // 등을 붙이는 벽: 뒤집지 않은 그림은 왼쪽 벽(i 방향으로 붙임), 뒤집으면 오른쪽 벽 — alt 그림은 반대
  // 뒤돌려 놓은 가구는 등이 방 쪽을 보므로 벽에 붙이지 않는다
  if (item.back && !turned) {
    if (flip !== !!item.alt) cj -= item.back
    else ci -= item.back
  }
  const c = isoAt(f, ci / GRID, cj / GRID)
  const k = f.halfW / 46
  const w = r1(item.w * k)
  if (item.flat) return { x: c.x, y: c.y, w, depth: -1 }
  const foot = (item.base ?? item.w) * k * (f.halfH / (2 * f.halfW))
  return { x: c.x, y: r1(c.y + foot), w, depth: c.y }
}

const def = (i: number, j: number, n: number, m: number, w: number, more: Partial<RoomItem> = {}) => ({ cell: [i, j] as [number, number], span: [n, m] as [number, number], w, ...more })

export const ROOM_ITEMS: RoomItem[] = [
  { id: 'rug', name: '둥근 양탄자', art: 'iso/rug.png', ...def(3, 4, 3, 3, 30, { flat: true }), starter: true, actions: [] },
  // 오른쪽 벽 (그림을 뒤집어서 등을 붙인다): 책장 · 시계 · 도구 걸이 · 옷장 · 달력 · 화분
  { id: 'shelf', name: '책장', art: 'iso/shelf.png', ...def(1, 0, 1, 2, 13, { back: 0.1, flip: true }), starter: true, actions: [{ label: '스킬 책장', action: 'skills' }, { label: '성장 일기', action: 'book' }, { label: '기억과 스킬 살피기', action: 'review' }] },
  { id: 'clock', name: '괘종시계', art: 'iso/clock.png', ...def(3, 0, 1, 1, 7, { back: 0.2, flip: true }), starter: true, actions: [{ label: '체력과 비용', action: 'stamina' }] },
  { id: 'toolrack', name: '도구 걸이', art: 'iso/toolrack.png', ...def(4, 0, 1, 2, 9, { back: 0.2, flip: true }), starter: true, actions: [{ label: '도구 걸이', action: 'tools' }] },
  { id: 'wardrobe', name: '옷장', art: 'iso/wardrobe.png', ...def(6, 0, 1, 2, 13, { back: 0.1, flip: true }), starter: true, actions: [{ label: '설정', action: 'settings' }] },
  { id: 'calendar', name: '달력', art: 'iso/calendar.png', ...def(8, 0, 1, 1, 7, { back: 0.2, alt: true }), starter: true, actions: [{ label: '이번 주 일과', action: 'schedule' }, { label: '주간 결산', action: 'recap' }] },
  { id: 'plant', name: '올리브 화분', art: 'iso/plant.png', ...def(9, 0, 1, 1, 8, { base: 3.6 }), starter: true, actions: [] },
  // 왼쪽 벽 (창문 아래는 낮은 가구): 쪽지판 · 침대 · 일터 문 · 우편함
  { id: 'corkboard', name: '기억 쪽지판', art: 'iso/corkboard.png', ...def(0, 1, 1, 2, 9, { back: 0.2 }), starter: true, actions: [{ label: '기억 쪽지판', action: 'memory' }] },
  { id: 'bed', name: '침대', art: 'iso/bed.png', ...def(0, 3, 3, 3, 24, { back: 0.17 }), starter: true, actions: [{ label: '하루 돌아보기', action: 'review' }] },
  { id: 'door', name: '일터 문', art: 'iso/door.png', ...def(0, 6, 1, 2, 8, { back: 0.35 }), starter: true, actions: [{ label: '일터와 터미널 이름', action: 'life' }] },
  { id: 'mailbox', name: '우편함', art: 'iso/mailbox.png', ...def(0, 9, 1, 1, 7, { base: 2 }), starter: true, actions: [{ label: '이름 불러 일 시키기', action: 'summon' }, { label: '일 맡기기', action: 'work' }, { label: '전령 (받는곳·결과함)', action: 'courier' }] },
  // 방 안쪽
  { id: 'desk', name: '책상', art: 'iso/desk.png', ...def(6, 4, 2, 2, 18.4), starter: true, actions: [{ label: '수업', action: 'lessons' }] },
  { id: 'chalkboard', name: '칠판', art: 'iso/chalkboard.png', ...def(9, 3, 1, 1, 9), starter: true, actions: [{ label: '실력 시험', action: 'exam' }, { label: '스스로 연습', action: 'learning' }] },
  { id: 'armchair', name: '안락의자', art: 'iso/armchair.png', ...def(2, 7, 2, 2, 15), starter: true, actions: [{ label: '집사와 상담', action: 'butler' }] },
  { id: 'easel', name: '이젤', art: 'iso/easel.png', ...def(9, 8, 1, 1, 9, { base: 6.5 }), starter: true, actions: [{ label: '작품실', action: 'gallery' }] },
  { id: 'brain', name: '두뇌 수정', art: 'iso/brain.png', ...def(5, 8, 1, 1, 6, { base: 5 }), actions: [{ label: '두뇌 바꾸기', action: 'brain' }], desc: '색은 지금 두뇌, 밝기는 남은 힘' },
  { id: 'lamp', name: '스탠드', art: 'iso/lamp.png', ...def(3, 3, 1, 1, 6, { base: 2.5 }), actions: [], price: 120, desc: '밤에도 방이 따뜻해요' },
  { id: 'flowers', name: '들꽃 화병', art: 'iso/flowers.png', ...def(3, 1, 1, 1, 6, { base: 4 }), actions: [], price: 90, desc: '창가에 두면 향긋해요' },
  { id: 'globe', name: '지구본', art: 'iso/globe.png', ...def(8, 2, 1, 1, 7, { base: 4 }), actions: [], price: 160, desc: '가 보고 싶은 곳을 돌려 봐요' },
  { id: 'beanbag', name: '빈백', art: 'iso/beanbag.png', ...def(5, 6, 1, 1, 10), actions: [], price: 140, desc: '푹 파묻혀 쉬는 자리' },
  { id: 'catbed', name: '낮잠 자는 고양이', art: 'iso/catbed.png', ...def(3, 6, 1, 1, 9), actions: [], price: 220, desc: '어느새 방에 들어와 자고 있어요' },
  { id: 'telescope', name: '망원경', art: 'iso/telescope.png', ...def(2, 9, 1, 1, 8, { base: 5 }), actions: [], price: 260, desc: '창밖 마을을 멀리까지' },
  { id: 'aquarium', name: '어항', art: 'iso/aquarium.png', ...def(9, 5, 1, 1, 8, { base: 4.5 }), actions: [], price: 300, desc: '금붕어가 뻐끔뻐끔' },
  { id: 'piano', name: '작은 피아노', art: 'iso/piano.png', ...def(4, 2, 1, 2, 14, { flip: true }), actions: [], price: 380, desc: '언젠가 노래를 만들 날을 위해' },
  { id: 'fireplace', name: '벽난로', art: 'iso/fireplace.png', ...def(4, 2, 1, 2, 14, { flip: true }), actions: [], price: 450, desc: '장작 타는 소리가 들려요' },
  { id: 'job-coding', name: '개발자의 컴퓨터', art: 'iso/job-coding.png', ...def(7, 8, 1, 1, 10), actions: [], job: 'coding', desc: '개발 에이전트가 된 기념' },
  { id: 'job-knowledge', name: '탐구자의 책더미', art: 'iso/job-knowledge.png', ...def(7, 8, 1, 1, 8), actions: [], job: 'knowledge', desc: '리서치 에이전트가 된 기념' },
  { id: 'job-writing', name: '작가의 타자기', art: 'iso/job-writing.png', ...def(7, 8, 1, 1, 9), actions: [], job: 'writing', desc: '글쓰기 에이전트가 된 기념' },
  { id: 'job-reasoning', name: '비서의 서류함', art: 'iso/job-reasoning.png', ...def(7, 8, 1, 1, 8), actions: [], job: 'reasoning', desc: '비서 에이전트가 된 기념' },
  { id: 'job-empathy', name: '상담가의 찻상', art: 'iso/job-empathy.png', ...def(7, 8, 1, 1, 10), actions: [], job: 'empathy', desc: '대화 상담 에이전트가 된 기념' },
  { id: 'job-trust', name: '집사의 열쇠함', art: 'iso/job-trust.png', ...def(7, 8, 1, 1, 8), actions: [], job: 'trust', desc: '신뢰받는 집사 에이전트가 된 기념' },
  { id: 'job-art', name: '예술가의 물감 수레', art: 'iso/job-art.png', ...def(7, 8, 1, 1, 10, { base: 9 }), actions: [], job: 'art', desc: '예술가 에이전트가 된 기념' },
]

export const STARTER_ITEMS = ROOM_ITEMS.filter((i) => i.starter).map((i) => i.id)
export const SHOP_ITEMS = ROOM_ITEMS.filter((i) => i.price != null)
export const roomItem = (id: string) => ROOM_ITEMS.find((i) => i.id === id)
export const jobItem = (stat: SkillStat) => ROOM_ITEMS.find((i) => i.job === stat)
