import { useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type DiaryProposal } from '../agent/bridge'
import { Intro, Modal } from './ui'

const TILT = [-3, 2, -1.5, 3, -2.5, 1, 2.5, -1]
const PAPER = ['#fff7c9', '#ffe1e1', '#e3f3ff', '#e8ffe0', '#f3e6ff']

/**
 * 📌 기억 쪽지판 — 주민이 실제로 남긴 기억이 쪽지로 붙어 있다.
 * 노란 쪽지 = 스스로 남긴 기억, 분홍 쪽지 = 보호자에 대해 알게 된 것, 흔들리는 쪽지 = 승인을 기다리는 기억 후보(하루 정리에서 나온 것).
 */
export function MemoryBoard({ game, onReview, onClose }: { game: GameState; onReview: () => void; onClose: () => void }) {
  const snap = game.lastSnapshot
  const [pending, setPending] = useState<DiaryProposal[]>([])
  useEffect(() => {
    bridge
      .diary(game.profile)
      .then((d) => setPending(d.proposals.filter((p) => p.status === 'pending')))
      .catch(() => undefined)
  }, [game.profile])
  const notes = [
    ...(snap?.memory ?? []).map((text) => ({ text, kind: 'self' as const })),
    ...(snap?.userMemory ?? []).map((text) => ({ text, kind: 'user' as const })),
  ]

  return (
    <Modal title={`📌 ${game.name}의 기억 쪽지판`} onClose={onClose} wide>
      <Intro more="주민의 진짜 기억 파일(MEMORY.md, USER.md)에 적힌 것들이에요. 틀린 기억은 🔍 검토함에서 고치거나 지울 수 있어요. 흔들리는 쪽지는 하루 정리에서 나온 기억 후보라, 보호자가 승인해야 진짜 기억이 돼요.">
        기억 {notes.length}개{pending.length ? ` · 승인 기다림 ${pending.length}개` : ''}
      </Intro>
      <div className="corkboard">
        {pending.map((p, i) => (
          <button key={p.id} className="note pending" style={{ ['--tilt' as string]: `${TILT[i % TILT.length]}deg` }} onClick={onReview} title="하루 정리에서 승인하기">
            <i className="pin" />
            <span>{p.text}</span>
            <small>승인 기다림</small>
          </button>
        ))}
        {notes.map((n, i) => (
          <div key={i} className={`note ${n.kind}`} style={{ ['--tilt' as string]: `${TILT[(i + 3) % TILT.length]}deg`, background: n.kind === 'user' ? '#ffe1e1' : PAPER[i % PAPER.length] }}>
            <i className="pin" />
            <span>{n.text}</span>
            {n.kind === 'user' && <small>보호자에 대해</small>}
          </div>
        ))}
        {!notes.length && !pending.length && <p className="empty">아직 붙은 쪽지가 없어요. 수업과 대화를 하면 하나씩 늘어요.</p>}
      </div>
    </Modal>
  )
}
