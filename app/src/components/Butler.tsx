import { josa } from '../game/josa'
import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, GameState } from '../game/types'
import { bridge } from '../agent/bridge'
import { setCurriculum } from '../game/state'
import { updateResident } from '../game/residentUpdate'
import { DOMAIN_ICON, DOMAIN_LABEL } from '../game/growth'
import { Modal } from './ui'

type Update = (fn: (g: GameState) => GameState) => void

/** 요청이 이보다 오래 "진행 중"이면 (새로고침 등으로) 끊긴 것으로 본다 */
const PENDING_STALE_MS = 10 * 60_000

export function Butler({ game, onUpdate, onClose }: { game: GameState; onUpdate: Update; onClose: () => void }) {
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const greeted = useRef(false)
  const logRef = useRef<HTMLDivElement>(null)

  // 결과는 창이 아니라 이 주민의 저장 데이터에 넣는다 → 창을 닫아도, 다른 주민으로 바꿔도 안전
  const profile = game.profile
  const forMe = (fn: (g: GameState) => GameState) => updateResident(profile, onUpdate, fn)

  const pending = game.butlerPending && Date.now() - game.butlerPending.at < PENDING_STALE_MS ? game.butlerPending : undefined
  const draft = game.curriculumDraft

  const ask = async (messages: ChatMessage[]) => {
    setError('')
    forMe((g) => ({ ...g, butlerChat: messages, butlerPending: { kind: 'reply', at: Date.now() } }))
    try {
      const { text } = await bridge.butler(messages, game.guardianTitle, game.name)
      forMe((g) => ({ ...g, butlerChat: [...messages, { role: 'assistant', content: text }], butlerPending: undefined }))
    } catch (e) {
      forMe((g) => ({ ...g, butlerPending: undefined }))
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    if (greeted.current || game.butlerChat.length || pending) return
    greeted.current = true
    void ask([])
    // 첫 인사는 창이 처음 열릴 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.butlerChat.length, pending, draft])

  const send = () => {
    const text = input.trim()
    if (!text || pending) return
    setInput('')
    void ask([...game.butlerChat, { role: 'user', content: text }])
  }

  const plan = async () => {
    setError('')
    forMe((g) => ({ ...g, butlerPending: { kind: 'plan', at: Date.now() } }))
    try {
      const curriculum = await bridge.curriculum(game.butlerChat, game.guardianTitle, game.name)
      forMe((g) => ({ ...g, curriculumDraft: curriculum, butlerPending: undefined }))
    } catch (e) {
      forMe((g) => ({ ...g, butlerPending: undefined }))
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const userTurns = game.butlerChat.filter((m) => m.role === 'user').length

  return (
    <Modal title="🎩 집사 헤스티아와 상담" onClose={onClose} wide>
      <p className="hint">
        {josa(game.name, '이', '가')} 어떤 모습으로 자라길 바라는지 이야기해 주세요. 집사가 그에 맞는 커리큘럼(실제 과제)을 짜 드려요.
      </p>
      <div className="chat-log butler-log" ref={logRef}>
        {game.butlerChat.map((m, i) => (
          <p key={i} className={`bubble ${m.role}`}>
            {m.role === 'assistant' && <span className="speaker">🎩 헤스티아</span>}
            {m.content}
          </p>
        ))}
        {pending?.kind === 'reply' && <p className="bubble assistant typing">🎩 …</p>}
        {pending?.kind === 'plan' && (
          <p className="bubble assistant typing">🎩 커리큘럼을 짜는 중이에요. 1~2분 걸릴 수 있어요. 이 창을 닫아도 계속 짜고, 다 되면 알려 드릴게요.</p>
        )}
      </div>
      {error && <p className="error">{error}</p>}

      {draft ? (
        <section className="draft pop">
          <h3>📜 {draft.goal.job} 커리큘럼</h3>
          {draft.goal.summary && <p>{draft.goal.summary}</p>}
          {!!draft.goal.traits.length && <p className="hint">바라는 성향: {draft.goal.traits.join(', ')}</p>}
          {!!draft.goal.principles.length && <p className="hint">지킬 원칙: {draft.goal.principles.join(' / ')}</p>}
          <ol className="draft-lessons">
            {draft.lessons.map((l) => (
              <li key={l.id}>
                {DOMAIN_ICON[l.domain]} <strong>{l.title}</strong> <small>{DOMAIN_LABEL[l.domain]} · {'★'.repeat(l.difficulty)}</small>
                <p className="hint">{l.task}</p>
              </li>
            ))}
          </ol>
          <footer className="modal-foot">
            <span className="board-actions">
              <button className="btn ghost" disabled={!!pending} onClick={() => forMe((g) => ({ ...g, curriculumDraft: undefined }))}>
                상담 더 하기
              </button>
              <button className="btn ghost" disabled={!!pending} onClick={() => void plan()}>
                다시 짜기
              </button>
            </span>
            <button
              className="btn primary"
              disabled={!!pending}
              onClick={() => {
                if (game.curriculum && !window.confirm('지금 커리큘럼을 새 커리큘럼으로 바꿀까요? (통과한 수업의 실제 학습은 그대로 남아요)')) return
                forMe((g) => (g.curriculumDraft ? setCurriculum(g, g.curriculumDraft) : g))
                onClose()
              }}
            >
              이 커리큘럼으로 키울게요
            </button>
          </footer>
        </section>
      ) : (
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              send()
            }}
            placeholder="예: 블로그 글과 자료조사를 도와주는 다정한 비서로 컸으면 해"
            aria-label="집사에게 말하기"
          />
          <button className="btn" disabled={!!pending || !input.trim()}>
            말하기
          </button>
          <button type="button" className="btn primary" disabled={!!pending || userTurns < 1} onClick={() => void plan()}>
            📜 커리큘럼 짜 주세요
          </button>
        </form>
      )}
    </Modal>
  )
}
