import type { Furniture, FurnitureSpot, Wallpaper } from '../types'

/** 가구는 수업 보상(크레딧)으로 사는 꾸미기 요소 — 에이전트 능력에는 영향을 주지 않는다 */
export const FURNITURE: Furniture[] = [
  { id: 'shelf-old', name: '낡은 책장', icon: '📚', spot: 'shelf', price: 120, desc: '배운 것들을 꽂아 두는 책장' },
  { id: 'shelf-scroll', name: '두루마리 서가', icon: '📜', spot: 'shelf', price: 320, desc: '알렉산드리아에서 온 서가' },
  { id: 'desk-keyboard', name: '기계식 키보드', icon: '⌨️', spot: 'desk', price: 150, desc: '타닥타닥 경쾌한 소리' },
  { id: 'desk-monitor', name: '듀얼 모니터 책상', icon: '🖥️', spot: 'desk', price: 380, desc: '진지한 작업용 책상' },
  { id: 'bed-basic', name: '폭신한 침대', icon: '🛏️', spot: 'bed', price: 200, desc: '수업 뒤 푹 쉬는 곳' },
  { id: 'bed-cloud', name: '구름 침대', icon: '☁️', spot: 'bed', price: 450, desc: '올림포스 구름으로 만든 침대' },
  { id: 'wall-painting', name: '명화 액자', icon: '🖼️', spot: 'wall', price: 180, desc: '영감을 주는 그림' },
  { id: 'wall-scales', name: '테미스의 천칭', icon: '⚖️', spot: 'wall', price: 160, desc: '원칙을 잊지 않게' },
  { id: 'floor-plant', name: '올리브 화분', icon: '🪴', spot: 'floorL', price: 60, desc: '초록빛 휴식' },
  { id: 'floor-chess', name: '체스판', icon: '♟️', spot: 'floorL', price: 140, desc: '생각을 정리할 때' },
  { id: 'floor-bear', name: '곰 인형', icon: '🧸', spot: 'floorR', price: 80, desc: '보호자가 사 준 첫 인형' },
  { id: 'floor-lyre', name: '아폴론의 리라', icon: '🪕', spot: 'floorR', price: 220, desc: '마음을 가라앉히는 소리' },
  { id: 'trophy-first-skill', name: '첫 스킬 트로피', icon: '🏆', spot: 'shelf', price: 0, desc: '처음으로 스스로 스킬을 만든 날', shopHidden: true },
  { id: 'trophy-memory', name: '기억의 수정구', icon: '🔮', spot: 'desk', price: 0, desc: '기억이 5개 쌓인 날', shopHidden: true },
]

export const SPOT_LABEL: Record<FurnitureSpot, string> = {
  wall: '벽',
  shelf: '선반',
  desk: '책상',
  bed: '침대',
  floorL: '바닥 왼쪽',
  floorR: '바닥 오른쪽',
}

export const WALLPAPERS: Wallpaper[] = [
  { id: 'cottage', name: '아늑한 다락방', price: 0, wall: '#f3e3c3', floor: '#b98a5e' },
  { id: 'marble', name: '올림포스 대리석', price: 250, wall: '#eef1f6', floor: '#c7ccd8' },
  { id: 'demon', name: '마왕성 서재', price: 250, wall: '#3b2a4a', floor: '#241a2e' },
  { id: 'cyber', name: '사이버 네온', price: 300, wall: '#1c2440', floor: '#0e1326' },
  { id: 'forest', name: '세계수 둥지', price: 250, wall: '#dcebc9', floor: '#8a6d45' },
]

export const furnitureById = (id: string) => FURNITURE.find((f) => f.id === id)
export const wallpaperById = (id: string) => WALLPAPERS.find((w) => w.id === id) ?? WALLPAPERS[0]
