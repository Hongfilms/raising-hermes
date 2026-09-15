import type { GameState, Snapshot } from '../game/types'
import { DOMAIN_LABEL, domainOfCategory } from '../game/growth'
import { MILESTONES } from '../game/state'
import { Modal } from './ui'

export function GrowthBook({ game, snapshot, onClose }: { game: GameState; snapshot?: Snapshot; onClose: () => void }) {
  const learned = snapshot?.learnedSkills ?? []
  return (
    <Modal title={`📖 ${game.name}의 성장 일기`} onClose={onClose} wide>
      <p className="hint">
        여기 보이는 스킬과 기억은 Hermes 전용 프로필(<code>{snapshot?.profile ?? 'ohmyhermes'}</code>)에 실제로 저장된 것이에요.
      </p>

      <section className="book-section">
        <h3>스스로 익힌 스킬 ({learned.length})</h3>
        {learned.length ? (
          <ul className="notes">
            {[...learned]
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .map((s) => (
                <li key={s.name}>
                  <code>{s.name}</code> <small>{DOMAIN_LABEL[domainOfCategory(s.category)]} · 사용 {s.use} · 개선 {s.patch}</small>
                  <br />
                  {s.description}
                </li>
              ))}
          </ul>
        ) : (
          <p className="empty">아직 스스로 만든 스킬이 없어요. 수업을 통과하면 생겨요.</p>
        )}
      </section>

      <section className="book-section two-col">
        <div>
          <h3>배운 것 (MEMORY.md · {snapshot?.memory.length ?? 0})</h3>
          {snapshot?.memory.length ? <ul className="notes">{snapshot.memory.map((m, i) => <li key={i}>{m}</li>)}</ul> : <p className="empty">아직 없어요.</p>}
        </div>
        <div>
          <h3>{game.guardianTitle}에 대해 아는 것 (USER.md · {snapshot?.userMemory.length ?? 0})</h3>
          {snapshot?.userMemory.length ? <ul className="notes">{snapshot.userMemory.map((m, i) => <li key={i}>{m}</li>)}</ul> : <p className="empty">대화하며 알려 주세요.</p>}
        </div>
      </section>

      <section className="book-section">
        <h3>달성한 순간</h3>
        <div className="skill-grid">
          {MILESTONES.map((m) => (
            <div key={m.id} className={`skill ${game.trophies.includes(m.id) ? 'on' : ''}`}>
              <span>{game.trophies.includes(m.id) ? '🏅' : '🔒'} {m.title}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="book-section">
        <h3>지나온 날들</h3>
        <ul className="notes log">
          {[...game.log].reverse().map((l, i) => (
            <li key={i}>
              <small>{new Date(l.at).toLocaleString('ko-KR')}</small> {l.text}
            </li>
          ))}
        </ul>
      </section>
    </Modal>
  )
}
