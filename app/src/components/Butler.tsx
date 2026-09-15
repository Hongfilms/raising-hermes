import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, Curriculum, GameState } from '../game/types'
import { bridge } from '../agent/bridge'
import { setCurriculum } from '../game/state'
import { DOMAIN_ICON, DOMAIN_LABEL } from '../game/growth'
import { Modal } from './ui'

type Update = (fn: (g: GameState) => GameState) => void

export function Butler({ game, onUpdate, onClose }: { game: GameState; onUpdate: Update; onClose: () => void }) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState<'' | 'reply' | 'plan'>('')
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Curriculum>()
  const greeted = useRef(false)
  const logRef = useRef<HTMLDivElement>(null)

  const ask = async (messages: ChatMessage[]) => {
    setBusy('reply')
    setError('')
    try {
      const { text } = await bridge.butler(messages, game.guardianTitle, game.name)
      onUpdate((g) => ({ ...g, butlerChat: [...messages, { role: 'assistant', content: text }] }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    if (greeted.current || game.butlerChat.length) return
    greeted.current = true
    void ask([])
    // 첫 인사는 창이 열릴 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.butlerChat.length, busy, draft])

  const send = () => {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    const messages: ChatMessage[] = [...game.butlerChat, { role: 'user', content: text }]
    onUpdate((g) => ({ ...g, butlerChat: messages }))
    void ask(messages)
  }

  const plan = async () => {
    setBusy('plan')
    setError('')
    try {
      setDraft(await bridge.curriculum(game.butlerChat, game.guardianTitle, game.name))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }

  const userTurns = game.butlerChat.filter((m) => m.role === 'user').length

  return (
    <Modal title="🎩 집사 헤스티아와 상담" onClose={onClose} wide>
      <p className="hint">
        {game.name}이(가) 어떤 모습으로 자라길 바라는지 이야기해 주세요. 집사가 그에 맞는 커리큘럼(실제 과제)을 짜 드려요.
      </p>
      <div className="chat-log butler-log" ref={logRef}>
        {game.butlerChat.map((m, i) => (
          <p key={i} className={`bubble ${m.role}`}>
            {m.role === 'assistant' && <span className="speaker">🎩 헤스티아</span>}
            {m.content}
          </p>
        ))}
        {busy === 'reply' && <p className="bubble assistant typing">🎩 …</p>}
        {busy === 'plan' && <p className="bubble assistant typing">🎩 커리큘럼을 짜는 중이에요. 1~2분 걸릴 수 있어요…</p>}
      </div>
      {error && <p className="error">{error}</p>}

      {draft ? (
        <section className="draft pop">
          <h3>
            📜 {draft.goal.job} 커리큘럼
          </h3>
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
            <button className="btn ghost" disabled={!!busy} onClick={() => void plan()}>
              다시 짜기
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (game.curriculum && !window.confirm('지금 커리큘럼을 새 커리큘럼으로 바꿀까요? (통과한 수업의 실제 학습은 그대로 남아요)')) return
                onUpdate((g) => setCurriculum(g, draft))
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
          <button className="btn" disabled={!!busy || !input.trim()}>
            말하기
          </button>
          <button type="button" className="btn primary" disabled={!!busy || userTurns < 1} onClick={() => void plan()}>
            📜 커리큘럼 짜 주세요
          </button>
        </form>
      )}
    </Modal>
  )
}
