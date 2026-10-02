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

export const ROOM_ITEMS: RoomItem[] = [
  { id: 'shelf', name: '책장', art: 'furniture/shelf.png', x: 11, y: 66, w: 17, starter: true, actions: [{ label: '스킬 책장', action: 'skills' }, { label: '성장 일기', action: 'book' }, { label: '기억과 스킬 살피기', action: 'review' }] },
  { id: 'calendar', name: '달력', art: 'furniture/calendar.png', x: 36, y: 16, w: 7, wall: true, starter: true, actions: [{ label: '이번 주 일과', action: 'schedule' }, { label: '주간 결산', action: 'recap' }] },
  { id: 'clock', name: '벽시계', art: 'furniture/clock.png', x: 27, y: 17, w: 8, wall: true, starter: true, actions: [{ label: '체력과 비용', action: 'stamina' }] },
  { id: 'mailbox', name: '우편함', art: 'furniture/mailbox.png', x: 70, y: 30, w: 8, wall: true, starter: true, actions: [{ label: '이름 불러 일 시키기', action: 'summon' }, { label: '일 맡기기', action: 'work' }, { label: '전령 (받는곳·결과함)', action: 'courier' }] },
  { id: 'wardrobe', name: '옷장', art: 'furniture/wardrobe.png', x: 90, y: 67, w: 15, starter: true, actions: [{ label: '설정', action: 'settings' }] },
  { id: 'chalkboard', name: '칠판', art: 'furniture/chalkboard.png', x: 33, y: 68, w: 12, starter: true, actions: [{ label: '실력 시험', action: 'exam' }, { label: '스스로 연습', action: 'learning' }] },
  { id: 'plant', name: '올리브 화분', art: 'furniture/plant.png', x: 45, y: 67, w: 9, starter: true, actions: [] },
  { id: 'armchair', name: '안락의자', art: 'furniture/armchair.png', x: 62, y: 78, w: 17, starter: true, actions: [{ label: '집사와 상담', action: 'butler' }] },
  { id: 'easel', name: '이젤', art: 'furniture/easel.png', x: 76, y: 74, w: 13, starter: true, actions: [{ label: '작품실', action: 'gallery' }] },
  { id: 'rug', name: '둥근 양탄자', art: 'furniture/rug.png', x: 50, y: 99, w: 34, flat: true, starter: true, actions: [] },
  { id: 'lamp', name: '스탠드', art: 'furniture/lamp.png', x: 58, y: 72, w: 7, actions: [], price: 120, desc: '밤에도 방이 따뜻해요' },
  { id: 'flowers', name: '들꽃 화병', art: 'furniture/flowers.png', x: 38, y: 70, w: 6, actions: [], price: 90, desc: '창가에 두면 향긋해요' },
  { id: 'globe', name: '지구본', art: 'furniture/globe.png', x: 44, y: 72, w: 6, actions: [], price: 160, desc: '가 보고 싶은 곳을 돌려 봐요' },
  { id: 'beanbag', name: '빈백', art: 'furniture/beanbag.png', x: 64, y: 98, w: 13, actions: [], price: 140, desc: '푹 파묻혀 쉬는 자리' },
  { id: 'catbed', name: '낮잠 자는 고양이', art: 'furniture/catbed.png', x: 44, y: 99, w: 8, actions: [], price: 220, desc: '어느새 방에 들어와 자고 있어요' },
  { id: 'telescope', name: '망원경', art: 'furniture/telescope.png', x: 46, y: 64, w: 9, actions: [], price: 260, desc: '창밖 마을을 멀리까지' },
  { id: 'aquarium', name: '어항', art: 'furniture/aquarium.png', x: 36, y: 93, w: 8, actions: [], price: 300, desc: '금붕어가 뻐끔뻐끔' },
  { id: 'piano', name: '작은 피아노', art: 'furniture/piano.png', x: 23, y: 70, w: 15, actions: [], price: 380, desc: '언젠가 노래를 만들 날을 위해' },
  { id: 'fireplace', name: '벽난로', art: 'furniture/fireplace.png', x: 66, y: 66, w: 17, actions: [], price: 450, desc: '장작 타는 소리가 들려요' },
  { id: 'job-coding', name: '개발자의 컴퓨터', art: 'furniture/job-coding.png', x: 65, y: 99, w: 13, actions: [], job: 'coding', desc: '개발 에이전트가 된 기념' },
  { id: 'job-knowledge', name: '탐구자의 책더미', art: 'furniture/job-knowledge.png', x: 65, y: 99, w: 10, actions: [], job: 'knowledge', desc: '리서치 에이전트가 된 기념' },
  { id: 'job-writing', name: '작가의 타자기', art: 'furniture/job-writing.png', x: 65, y: 99, w: 11, actions: [], job: 'writing', desc: '글쓰기 에이전트가 된 기념' },
  { id: 'job-reasoning', name: '비서의 서류함', art: 'furniture/job-reasoning.png', x: 65, y: 99, w: 10, actions: [], job: 'reasoning', desc: '비서 에이전트가 된 기념' },
  { id: 'job-empathy', name: '상담가의 찻상', art: 'furniture/job-empathy.png', x: 65, y: 99, w: 13, actions: [], job: 'empathy', desc: '대화 상담 에이전트가 된 기념' },
  { id: 'job-trust', name: '집사의 열쇠함', art: 'furniture/job-trust.png', x: 65, y: 99, w: 9, actions: [], job: 'trust', desc: '신뢰받는 집사 에이전트가 된 기념' },
  { id: 'job-art', name: '예술가의 물감 수레', art: 'furniture/job-art.png', x: 65, y: 99, w: 12, actions: [], job: 'art', desc: '예술가 에이전트가 된 기념' },
  { id: 'brain', name: '두뇌 수정', art: 'furniture/brain.png', x: 35.5, y: 92, w: 5.5, actions: [{ label: '두뇌 바꾸기', action: 'brain' }], desc: '색은 지금 두뇌, 밝기는 남은 힘' },
  { id: 'bed', name: '침대', art: 'furniture/bed.png', x: 17, y: 99, w: 28, starter: true, actions: [{ label: '하루 돌아보기', action: 'review' }] },
  { id: 'desk', name: '책상', art: 'furniture/desk.png', x: 85, y: 99, w: 28, starter: true, actions: [{ label: '수업', action: 'lessons' }] },
]

export const STARTER_ITEMS = ROOM_ITEMS.filter((i) => i.starter).map((i) => i.id)
export const SHOP_ITEMS = ROOM_ITEMS.filter((i) => i.price != null)
export const roomItem = (id: string) => ROOM_ITEMS.find((i) => i.id === id)
export const jobItem = (stat: SkillStat) => ROOM_ITEMS.find((i) => i.job === stat)
