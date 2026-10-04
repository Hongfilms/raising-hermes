import { Modal } from './ui'

type Id = 'schedule' | 'lessons' | 'exam' | 'learning' | 'butler' | 'talk' | 'work' | 'summon' | 'courier' | 'studio' | 'village' | 'gallery' | 'book' | 'review' | 'stamina' | 'shop' | 'room' | 'settings' | 'life' | 'recap' | 'contest' | 'memory' | 'tools' | 'activity'

/** 방에 가구가 없거나 무엇이 어디 있는지 헷갈릴 때 — 모든 기능을 무리 지어 한눈에 */
const GROUPS: { title: string; items: { id: Id; label: string; where: string; needsBrain?: boolean }[] }[] = [
  {
    title: '키우기',
    items: [
      { id: 'schedule', label: '이번 주 일과', where: '달력' },
      { id: 'lessons', label: '수업', where: '책상', needsBrain: true },
      { id: 'exam', label: '실력 시험', where: '칠판', needsBrain: true },
      { id: 'learning', label: '스스로 연습', where: '칠판', needsBrain: true },
      { id: 'contest', label: '대회', where: '주민들이 시험으로 겨뤄요' },
      { id: 'butler', label: '집사와 상담', where: '안락의자' },
      { id: 'talk', label: '대화', where: '주민을 눌러요', needsBrain: true },
    ],
  },
  {
    title: '일 시키기',
    items: [
      { id: 'summon', label: '이름 불러 일 시키기', where: '우편함' },
      { id: 'work', label: '일 맡기기', where: '우편함', needsBrain: true },
      { id: 'courier', label: '전령', where: '우편함' },
      { id: 'studio', label: '공방', where: '아래 메뉴', needsBrain: true },
      { id: 'life', label: '일터와 터미널 이름', where: '다 큰 주민이 진짜 폴더에서 일해요' },
    ],
  },
  {
    title: '기록',
    items: [
      { id: 'recap', label: '주간 결산', where: '달력' },
      { id: 'memory', label: '기억 쪽지판', where: '방 벽 쪽지판' },
      { id: 'tools', label: '도구 걸이', where: '쓸 수 있는 도구' },
      { id: 'activity', label: '활동 기록 · 비상 정지', where: '위쪽 🧾 활동' },
      { id: 'book', label: '성장 일기', where: '책장' },
      { id: 'review', label: '기억과 스킬 · 하루 정리', where: '책장 · 침대' },
      { id: 'gallery', label: '작품실', where: '이젤' },
      { id: 'village', label: '마을 게시판', where: '아래 메뉴' },
    ],
  },
  {
    title: '살림',
    items: [
      { id: 'shop', label: '상점', where: '아래 메뉴' },
      { id: 'room', label: '방 꾸미기', where: '상점 옆' },
      { id: 'stamina', label: '체력과 비용', where: '벽시계' },
      { id: 'settings', label: '설정', where: '옷장' },
    ],
  },
]

export function AllMenu({
  connected,
  loginNeeded,
  badges,
  onPick,
  onClose,
}: {
  connected: boolean
  loginNeeded: boolean
  badges: { review: number; courier: number }
  onPick: (id: Id) => void
  onClose: () => void
}) {
  const badge = (id: Id) => (id === 'review' ? badges.review : id === 'courier' ? badges.courier : 0)
  return (
    <Modal title="모든 메뉴" onClose={onClose}>
      <div className="all-menu">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <ul>
              {g.items.map((it) => {
                const off = (it.needsBrain && (!connected || loginNeeded)) || (!connected && !['book', 'shop', 'room', 'settings', 'recap'].includes(it.id))
                return (
                  <li key={it.id}>
                    <button disabled={off} onClick={() => onPick(it.id)}>
                      <span>
                        {it.label}
                        {!!badge(it.id) && <em className="menu-badge">{badge(it.id)}</em>}
                      </span>
                      <small>{it.where}</small>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  )
}
