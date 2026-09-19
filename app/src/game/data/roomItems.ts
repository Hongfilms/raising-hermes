/**
 * 🏠 방이 곧 화면 — 방 안의 가구를 누르면 그 기능이 열린다 (버튼 격자 대신).
 * 가구마다 자리가 정해져 있다 (프린세스 메이커식). 자리는 방 그림 기준 백분율:
 *   x = 가로 가운데, y = 바닥(물건 발끝) 또는 벽이면 위쪽, w = 폭.
 * 가구는 능력에 영향을 주지 않는다 — 기능으로 가는 문일 뿐이다.
 */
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
  /** 누르면 열 수 있는 것 (하나면 바로 열고, 여럿이면 고르게 한다) */
  actions: { label: string; action: RoomAction }[]
  /** 처음부터 방에 있는 가구 */
  starter?: boolean
}

export const ROOM_ITEMS: RoomItem[] = [
  { id: 'shelf', name: '책장', art: 'furniture/shelf.png', x: 11, y: 66, w: 17, starter: true, actions: [{ label: '성장 일기', action: 'book' }, { label: '기억과 스킬 살피기', action: 'review' }] },
  { id: 'calendar', name: '달력', art: 'furniture/calendar.png', x: 36, y: 16, w: 7, wall: true, starter: true, actions: [{ label: '이번 주 일과', action: 'schedule' }] },
  { id: 'clock', name: '벽시계', art: 'furniture/clock.png', x: 27, y: 17, w: 8, wall: true, starter: true, actions: [{ label: '체력과 비용', action: 'stamina' }] },
  { id: 'mailbox', name: '우편함', art: 'furniture/mailbox.png', x: 70, y: 30, w: 8, wall: true, starter: true, actions: [{ label: '이름 불러 일 시키기', action: 'summon' }, { label: '일 맡기기', action: 'work' }, { label: '전령 (받는곳·결과함)', action: 'courier' }] },
  { id: 'wardrobe', name: '옷장', art: 'furniture/wardrobe.png', x: 90, y: 67, w: 15, starter: true, actions: [{ label: '설정', action: 'settings' }] },
  { id: 'chalkboard', name: '칠판', art: 'furniture/chalkboard.png', x: 33, y: 68, w: 12, starter: true, actions: [{ label: '실력 시험', action: 'exam' }, { label: '스스로 연습', action: 'learning' }] },
  { id: 'plant', name: '올리브 화분', art: 'furniture/plant.png', x: 45, y: 67, w: 9, starter: true, actions: [] },
  { id: 'armchair', name: '안락의자', art: 'furniture/armchair.png', x: 62, y: 78, w: 17, starter: true, actions: [{ label: '집사와 상담', action: 'butler' }] },
  { id: 'easel', name: '이젤', art: 'furniture/easel.png', x: 76, y: 74, w: 13, starter: true, actions: [{ label: '작품실', action: 'gallery' }] },
  { id: 'rug', name: '둥근 양탄자', art: 'furniture/rug.png', x: 50, y: 99, w: 34, starter: true, actions: [] },
  { id: 'lamp', name: '스탠드', art: 'furniture/lamp.png', x: 4, y: 96, w: 9, actions: [] },
  { id: 'bed', name: '침대', art: 'furniture/bed.png', x: 17, y: 99, w: 32, starter: true, actions: [{ label: '하루 돌아보기', action: 'review' }] },
  { id: 'desk', name: '책상', art: 'furniture/desk.png', x: 85, y: 99, w: 28, starter: true, actions: [{ label: '수업', action: 'lessons' }] },
]

export const STARTER_ITEMS = ROOM_ITEMS.filter((i) => i.starter).map((i) => i.id)
export const roomItem = (id: string) => ROOM_ITEMS.find((i) => i.id === id)
