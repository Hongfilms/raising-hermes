/**
 * 🏠 방이 곧 화면 — 방 안의 가구를 누르면 그 기능이 열린다 (버튼 격자 대신).
 * 가구마다 자리가 정해져 있다 (프린세스 메이커식). 자리는 방 그림 기준 백분율:
 *   x = 가로 가운데, y = 바닥(물건 발끝) 또는 벽이면 위쪽, w = 폭.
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
  /** 방 그림 기준 자리 (%) */
  x: number
  y: number
  w: number
  /** 벽에 거는 물건은 y가 위쪽 기준 */
  wall?: boolean
  /** 바닥에 까는 것 (양탄자) — 늘 다른 가구보다 아래에 그린다 */
  flat?: boolean
  /** 처음부터 좌우를 뒤집어 놓는다 (왼쪽 벽에 붙이는 가구) */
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
 * 🧊 아이소메트릭 방 — 모든 가구를 같은 각도(30°)로 그려서 어디에 놓아도 원근이 어긋나지 않는다.
 * 바닥은 마름모다. 뒤 모서리가 (u 0, v 0), 오른쪽 모서리가 u 1, 왼쪽 모서리가 v 1.
 * iso(u, v) → 방 그림 기준 발끝 위치(%).
 */
export const FLOOR = { cx: 50, top: 47, halfW: 46, halfH: 24.5 }
export const iso = (u: number, v: number) => ({ x: Math.round((FLOOR.cx + (u - v) * FLOOR.halfW) * 10) / 10, y: Math.round((FLOOR.top + (u + v) * FLOOR.halfH) * 10) / 10 })
/** 바닥 마름모 안으로 끌어들인다 (가구를 벽 밖으로 못 끌게) */
export function clampToFloor(x: number, y: number) {
  const cy = FLOOR.top + FLOOR.halfH
  let dx = (x - FLOOR.cx) / FLOOR.halfW
  let dy = (y - cy) / FLOOR.halfH
  const d = Math.abs(dx) + Math.abs(dy)
  if (d > 0.96) {
    dx *= 0.96 / d
    dy *= 0.96 / d
  }
  return { x: Math.round((FLOOR.cx + dx * FLOOR.halfW) * 10) / 10, y: Math.round((cy + dy * FLOOR.halfH) * 10) / 10 }
}
const at = (u: number, v: number, w: number) => ({ ...iso(u, v), w })

export const ROOM_ITEMS: RoomItem[] = [
  { id: 'rug', name: '둥근 양탄자', art: 'iso/rug.png', ...at(0.52, 0.62, 30), flat: true, starter: true, actions: [] },
  { id: 'shelf', name: '책장', art: 'iso/shelf.png', ...at(0.2, 0.06, 12), starter: true, actions: [{ label: '스킬 책장', action: 'skills' }, { label: '성장 일기', action: 'book' }, { label: '기억과 스킬 살피기', action: 'review' }] },
  { id: 'calendar', name: '달력', art: 'iso/calendar.png', ...at(0.4, 0.05, 8), starter: true, actions: [{ label: '이번 주 일과', action: 'schedule' }, { label: '주간 결산', action: 'recap' }] },
  { id: 'clock', name: '괘종시계', art: 'iso/clock.png', ...at(0.57, 0.05, 7), starter: true, actions: [{ label: '체력과 비용', action: 'stamina' }] },
  { id: 'wardrobe', name: '옷장', art: 'iso/wardrobe.png', ...at(0.8, 0.07, 12), starter: true, actions: [{ label: '설정', action: 'settings' }] },
  { id: 'plant', name: '올리브 화분', art: 'iso/plant.png', ...at(0.05, 0.05, 8), starter: true, actions: [] },
  { id: 'bed', name: '침대', art: 'iso/bed.png', ...at(0.14, 0.42, 23), flip: true, starter: true, actions: [{ label: '하루 돌아보기', action: 'review' }] },
  { id: 'chalkboard', name: '칠판', art: 'iso/chalkboard.png', ...at(0.45, 0.24, 10), starter: true, actions: [{ label: '실력 시험', action: 'exam' }, { label: '스스로 연습', action: 'learning' }] },
  { id: 'desk', name: '책상', art: 'iso/desk.png', ...at(0.82, 0.4, 19), starter: true, actions: [{ label: '수업', action: 'lessons' }] },
  { id: 'easel', name: '이젤', art: 'iso/easel.png', ...at(0.93, 0.12, 9), starter: true, actions: [{ label: '작품실', action: 'gallery' }] },
  { id: 'armchair', name: '안락의자', art: 'iso/armchair.png', ...at(0.22, 0.82, 14), starter: true, actions: [{ label: '집사와 상담', action: 'butler' }] },
  { id: 'mailbox', name: '우편함', art: 'iso/mailbox.png', ...at(0.06, 0.93, 7), starter: true, actions: [{ label: '이름 불러 일 시키기', action: 'summon' }, { label: '일 맡기기', action: 'work' }, { label: '전령 (받는곳·결과함)', action: 'courier' }] },
  { id: 'corkboard', name: '기억 쪽지판', art: 'iso/corkboard.png', ...at(0.06, 0.2, 9), flip: true, starter: true, actions: [{ label: '기억 쪽지판', action: 'memory' }] },
  { id: 'toolrack', name: '도구 걸이', art: 'iso/toolrack.png', ...at(0.68, 0.06, 9), starter: true, actions: [{ label: '도구 걸이', action: 'tools' }] },
  { id: 'door', name: '일터 문', art: 'iso/door.png', ...at(0.04, 0.62, 8), flip: true, starter: true, actions: [{ label: '일터와 터미널 이름', action: 'life' }] },
  { id: 'brain', name: '두뇌 수정', art: 'iso/brain.png', ...at(0.9, 0.6, 6), actions: [{ label: '두뇌 바꾸기', action: 'brain' }], desc: '색은 지금 두뇌, 밝기는 남은 힘' },
  { id: 'lamp', name: '스탠드', art: 'iso/lamp.png', ...at(0.03, 0.3, 6), actions: [], price: 120, desc: '밤에도 방이 따뜻해요' },
  { id: 'flowers', name: '들꽃 화병', art: 'iso/flowers.png', ...at(0.3, 0.2, 6), actions: [], price: 90, desc: '창가에 두면 향긋해요' },
  { id: 'globe', name: '지구본', art: 'iso/globe.png', ...at(0.66, 0.2, 7), actions: [], price: 160, desc: '가 보고 싶은 곳을 돌려 봐요' },
  { id: 'beanbag', name: '빈백', art: 'iso/beanbag.png', ...at(0.5, 0.92, 12), actions: [], price: 140, desc: '푹 파묻혀 쉬는 자리' },
  { id: 'catbed', name: '낮잠 자는 고양이', art: 'iso/catbed.png', ...at(0.38, 0.72, 9), actions: [], price: 220, desc: '어느새 방에 들어와 자고 있어요' },
  { id: 'telescope', name: '망원경', art: 'iso/telescope.png', ...at(0.04, 0.68, 8), actions: [], price: 260, desc: '창밖 마을을 멀리까지' },
  { id: 'aquarium', name: '어항', art: 'iso/aquarium.png', ...at(0.72, 0.9, 8), actions: [], price: 300, desc: '금붕어가 뻐끔뻐끔' },
  { id: 'piano', name: '작은 피아노', art: 'iso/piano.png', ...at(0.62, 0.07, 14), actions: [], price: 380, desc: '언젠가 노래를 만들 날을 위해' },
  { id: 'fireplace', name: '벽난로', art: 'iso/fireplace.png', ...at(0.36, 0.06, 15), actions: [], price: 450, desc: '장작 타는 소리가 들려요' },
  { id: 'job-coding', name: '개발자의 컴퓨터', art: 'iso/job-coding.png', ...at(0.9, 0.82, 12), actions: [], job: 'coding', desc: '개발 에이전트가 된 기념' },
  { id: 'job-knowledge', name: '탐구자의 책더미', art: 'iso/job-knowledge.png', ...at(0.9, 0.82, 8), actions: [], job: 'knowledge', desc: '리서치 에이전트가 된 기념' },
  { id: 'job-writing', name: '작가의 타자기', art: 'iso/job-writing.png', ...at(0.9, 0.82, 10), actions: [], job: 'writing', desc: '글쓰기 에이전트가 된 기념' },
  { id: 'job-reasoning', name: '비서의 서류함', art: 'iso/job-reasoning.png', ...at(0.9, 0.82, 8), actions: [], job: 'reasoning', desc: '비서 에이전트가 된 기념' },
  { id: 'job-empathy', name: '상담가의 찻상', art: 'iso/job-empathy.png', ...at(0.9, 0.82, 12), actions: [], job: 'empathy', desc: '대화 상담 에이전트가 된 기념' },
  { id: 'job-trust', name: '집사의 열쇠함', art: 'iso/job-trust.png', ...at(0.9, 0.82, 8), actions: [], job: 'trust', desc: '신뢰받는 집사 에이전트가 된 기념' },
  { id: 'job-art', name: '예술가의 물감 수레', art: 'iso/job-art.png', ...at(0.9, 0.82, 10), actions: [], job: 'art', desc: '예술가 에이전트가 된 기념' },
]

export const STARTER_ITEMS = ROOM_ITEMS.filter((i) => i.starter).map((i) => i.id)
export const SHOP_ITEMS = ROOM_ITEMS.filter((i) => i.price != null)
export const roomItem = (id: string) => ROOM_ITEMS.find((i) => i.id === id)
export const jobItem = (stat: SkillStat) => ROOM_ITEMS.find((i) => i.job === stat)
