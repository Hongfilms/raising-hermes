import { useState } from 'react'
import type { GameState, SkillInfo, SkillStat } from '../game/types'
import { DOMAIN_STAT, domainOfCategory, statIcon, statLabel } from '../game/growth'
import { Intro, Modal } from './ui'

const COLOR: Record<SkillStat, string> = { reasoning: '#7a6ad8', coding: '#3f8fb5', writing: '#e08a4a', knowledge: '#5fa86a', empathy: '#e07a9a', trust: '#c9a23a', art: '#b76ad0' }
const short = (name: string) => name.replace(/^omh-/, '').replace(/[-_]/g, ' ')

/**
 * 📚 스킬 책장 — 책 한 권이 주민이 스스로 익힌 진짜 스킬 하나.
 * 색은 분야, 두께는 얼마나 자주 썼는지(쓴 횟수 + 고친 횟수), 금테는 여러 번 다듬은 스킬.
 */
export function SkillShelf({ game, onClose }: { game: GameState; onClose: () => void }) {
  const skills = [...(game.lastSnapshot?.learnedSkills ?? [])].sort((a, b) => a.category.localeCompare(b.category) || b.use - a.use)
  const [open, setOpen] = useState<SkillInfo | null>(skills[0] ?? null)
  const statOf = (s: SkillInfo) => DOMAIN_STAT[domainOfCategory(s.category)]
  // 선반 하나에 여덟 권씩
  const rows: SkillInfo[][] = []
  for (let i = 0; i < skills.length; i += 8) rows.push(skills.slice(i, i + 8))

  return (
    <Modal title={`📚 ${game.name}의 스킬 책장`} onClose={onClose} wide>
      <Intro more="주민이 수업과 일을 하며 스스로 써 둔 진짜 스킬 파일이에요. 색은 분야, 두께는 얼마나 자주 꺼내 썼는지, 금테는 여러 번 고쳐 다듬은 책이에요.">
        책 한 권이 스스로 익힌 스킬 하나예요 · {skills.length}권
      </Intro>
      {!skills.length ? (
        <p className="empty">아직 책장이 비어 있어요. 수업을 해내면 책이 한 권씩 꽂혀요.</p>
      ) : (
        <>
          <div className="shelf">
            {rows.map((row, r) => (
              <div key={r} className="shelf-row">
                {row.map((s) => (
                  <button
                    key={s.name}
                    className={`spine ${open?.name === s.name ? 'on' : ''} ${s.patch >= 2 ? 'gilt' : ''}`}
                    style={{ background: COLOR[statOf(s)], width: `${Math.min(64, 30 + (s.use + s.patch) * 4)}px`, height: `${118 + ((s.name.length * 7) % 26)}px` }}
                    onClick={() => setOpen(s)}
                    title={short(s.name)}
                  >
                    <span>{short(s.name)}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          {open && (
            <section className="book-open">
              <h3>
                {statIcon[statOf(open)]} {short(open.name)}
              </h3>
              <p>{open.description || '설명이 적혀 있지 않아요.'}</p>
              <p className="hint">
                {statLabel[statOf(open)]} · 꺼내 쓴 횟수 {open.use} · 고쳐 쓴 횟수 {open.patch}
                {open.updatedAt ? ` · 마지막으로 손본 날 ${new Date(open.updatedAt).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })}` : ''}
              </p>
            </section>
          )}
        </>
      )}
    </Modal>
  )
}
