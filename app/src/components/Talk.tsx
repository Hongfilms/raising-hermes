import { josa } from '../game/josa'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { GameState } from '../game/types'
import type { Growth } from '../game/growth'
import { bridge, galleryImageUrl, type ChatRouting } from '../agent/bridge'
import { buildSoul } from '../game/persona'
import { updateResident } from '../game/residentUpdate'
import { HermesSprite } from './HermesSprite'
import { Modal, Intro } from './ui'

type Update = (fn: (g: GameState) => GameState) => void

export function Talk({ game, growth, onUpdate, onClose }: { game: GameState; growth: Growth; onUpdate: Update; onClose: () => void }) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [routing, setRouting] = useState<ChatRouting>()
  const logRef = useRef<HTMLDivElement>(null)

  // 💬 가벼운 수다를 이 컴퓨터의 두뇌가 받을지 (한도 아끼기)
  useEffect(() => {
    bridge.chatRouting().then(setRouting).catch(() => setRouting(undefined))
  }, [])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.chat.length, busy])

  const send = async (forced?: { text: string; via: 'hermes' }) => {
    const text = forced?.text ?? input.trim()
    if (!text || busy) return
    if (!forced) setInput('')
    setError('')
    const profile = game.profile
    const history = game.chat.slice(-4).map((m) => ({ role: m.role, content: m.content }))
    updateResident(profile, onUpdate, (g) => ({ ...g, chat: [...g.chat, { role: 'user' as const, content: text }].slice(-60) }))
    setBusy(true)
    try {
      const reply = await bridge.chat(profile, text, { history, via: forced?.via })
      // 답을 기다리는 사이 다른 주민으로 바꿨어도, 물어본 주민의 대화에만 붙인다
      updateResident(profile, onUpdate, (g) => ({
        ...g,
        chat: [...g.chat, { role: 'assistant' as const, content: reply.text, via: reply.via, ...(reply.images?.length ? { images: reply.images } : {}) }].slice(-60),
      }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`💬 ${josa(game.name, '과', '와')} 대화하기`} onClose={onClose} wide>
      <div className="talk">
        <div className="talk-side">
          <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={growth.stage} mood="happy" size={150} className="idle" job={growth.jobStat} />
          <p className="conn on">🟢 내 헤르메스 (전용 프로필)</p>
          {routing && (
            <label className="via-toggle" title="인사·안부 같은 가벼운 말만 이 컴퓨터의 두뇌가 받아요. 도구가 필요한 말은 언제나 진짜 에이전트가 해요.">
              <input
                type="checkbox"
                checked={routing.enabled && routing.brain.ready}
                disabled={!routing.brain.ready}
                onChange={(e) => void bridge.saveChatRouting(e.target.checked).then(setRouting)}
              />{' '}
              가벼운 수다는 이 컴퓨터 두뇌로 {routing.brain.ready ? '' : '(두뇌 준비 안 됨)'}
            </label>
          )}
          <Intro more={<>{josa(game.name, '이', '가')} 보호자에 대해 알게 된 건 스스로 기억으로 남겨요. 그림을 그리면 🖼️ 작품실에 모여요. 대화는 가벼운 도구만 써서 아껴요 — 파일을 만드는 긴 일은 📮 일 맡기기로 맡겨 주세요.</>}>
            나눈 이야기는 기억으로 남아요.
          </Intro>
        </div>

        <div className="talk-main">
          <div className="chat-log" ref={logRef}>
            {game.chat.length === 0 && <p className="empty">{game.name}에게 말을 걸어 보세요. 좋아하는 것, 부탁하고 싶은 일을 알려주면 기억할 거예요.</p>}
            {game.chat.map((m, i) => (
              <Fragment key={i}>
                <p className={`bubble ${m.role}`}>{m.content}</p>
                {m.role === 'assistant' && m.via === 'local' && (
                  <div className="via-note">
                    <span title="이 컴퓨터의 작은 두뇌가 답했어요 (사용 한도를 쓰지 않아요)">💭 이 컴퓨터 두뇌</span>
                    <button
                      className="btn small ghost"
                      disabled={busy}
                      onClick={() => void send({ text: game.chat[i - 1]?.content ?? '', via: 'hermes' })}
                      title={`${game.name}에게 직접 물어봐요 (사용 한도를 써요)`}
                    >
                      🔁 {game.name}에게 진짜로 물어보기
                    </button>
                  </div>
                )}
                {!!m.images?.length && (
                  <div className="bubble-images">
                    {m.images.map((id) => (
                      <a key={id} href={galleryImageUrl(game.profile, id)} target="_blank" rel="noopener noreferrer" title="눌러서 크게 보기">
                        <img src={galleryImageUrl(game.profile, id)} alt={`${game.name}의 그림`} loading="lazy" />
                      </a>
                    ))}
                    <small>🖼️ 작품실에 보관됐어요</small>
                  </div>
                )}
              </Fragment>
            ))}
            {busy && <p className="bubble assistant typing">…</p>}
          </div>
          {error && <p className="error">{error}</p>}
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                void send()
              }}
              placeholder={`${game.name}에게 말하기`}
              aria-label="메시지"
            />
            <button className="btn primary" disabled={busy || !input.trim()}>
              보내기
            </button>
          </form>
          <details className="soul">
            <summary>🔍 지금 {game.name}의 SOUL.md (오마이헤르메스 섹션)</summary>
            <pre>{buildSoul(game, growth)}</pre>
          </details>
        </div>
      </div>
    </Modal>
  )
}
