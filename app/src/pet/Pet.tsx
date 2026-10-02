import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GameState } from '../game/types'
import { computeGrowth } from '../game/growth'
import { loadGame, syncGame } from '../game/save'
import { bridge } from '../agent/bridge'
import { HermesSprite } from '../components/HermesSprite'
import './pet.css'

type Msg = { role: 'user' | 'assistant'; content: string; via?: 'local' | 'hermes' }
type Native = { type: 'move'; dx: number; dy: number } | { type: 'size'; w: number; h: number } | { type: 'open'; url: string } | { type: 'quit' }

/** 맥의 떠 있는 창(desktop/pet.swift)에게 부탁한다 — 브라우저에서 열었을 땐 아무 일도 없다 */
const native = (msg: Native) => (window as unknown as { webkit?: { messageHandlers?: { pet?: { postMessage: (m: Native) => void } } } }).webkit?.messageHandlers?.pet?.postMessage(msg)
const SMALL = { w: 180, h: 220 }
const BIG = { w: 340, h: 500 }
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * 🪽 책상 위의 주민 — 맥 화면 구석에 떠 있다가, 누르면 바로 말을 건다.
 * 게임 기록은 읽기만 한다(저장하지 않는다). 대화는 게임의 대화와 같은 Hermes 세션으로 이어진다.
 */
export function Pet({ profile }: { profile: string }) {
  const [game, setGame] = useState<GameState | undefined>(() => loadGame(profile))
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`omh.pet.${profile}`) ?? '[]') as Msg[]
    } catch {
      return []
    }
  })
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  const refresh = useCallback(() => {
    syncGame(profile)
      .then((g) => g && setGame(g))
      .catch(() => setError('게임이 꺼져 있어요'))
  }, [profile])

  useEffect(() => {
    refresh()
    const t = window.setInterval(refresh, 30_000)
    return () => window.clearInterval(t)
  }, [refresh])

  useEffect(() => {
    native({ type: 'size', ...(open ? BIG : SMALL) })
  }, [open])

  useEffect(() => {
    try {
      sessionStorage.setItem(`omh.pet.${profile}`, JSON.stringify(msgs.slice(-30)))
    } catch {
      /* 저장소를 못 써도 대화는 된다 */
    }
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [msgs, busy, profile])

  const growth = useMemo(() => (game ? computeGrowth(game, game.lastSnapshot) : undefined), [game])

  const send = async () => {
    const text = input.trim()
    if (!text || busy || !game) return
    setInput('')
    setError('')
    const history = msgs.slice(-4).map((m) => ({ role: m.role, content: m.content }))
    setMsgs((m) => [...m, { role: 'user', content: text }])
    setBusy(true)
    try {
      const reply = await bridge.chat(profile, text, { history })
      setMsgs((m) => [...m, { role: 'assistant', content: reply.text, via: reply.via }])
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  // 끌면 창이 따라오고, 그냥 누르면 대화 창을 여닫는다
  const down = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { x: e.screenX, y: e.screenY, moved: false }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.screenX - d.x
    const dy = e.screenY - d.y
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 5) return
    d.moved = true
    d.x = e.screenX
    d.y = e.screenY
    native({ type: 'move', dx, dy })
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved) setOpen((o) => !o)
  }

  if (!game || !growth)
    return (
      <div className="pet">
        <p className="pet-bubble">{error || '찾아오는 중…'}</p>
      </div>
    )

  const working = !!game.activeJobId
  return (
    <div className={`pet ${open ? 'open' : ''}`}>
      {open ? (
        <section className="pet-chat">
          <header>
            <b>{game.name}</b>
            <span>
              <button onClick={() => native({ type: 'open', url: `${location.origin}/` })} title="방 열기">
                🏠
              </button>
              <button onClick={() => native({ type: 'quit' })} title="들여보내기">
                ✕
              </button>
            </span>
          </header>
          <div className="pet-log" ref={logRef}>
            {!msgs.length && <p className="pet-empty">{game.name}에게 말을 걸어 보세요.</p>}
            {msgs.map((m, i) => (
              <p key={i} className={m.role}>
                {m.content}
                {m.via === 'local' && <small>이 컴퓨터 두뇌</small>}
              </p>
            ))}
            {busy && (
              <p className="assistant">
                <span className="dots" />
              </p>
            )}
            {error && <p className="pet-error">{error}</p>}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={`${game.name}에게 말하기`} autoFocus />
            <button disabled={busy || !input.trim()}>보내기</button>
          </form>
        </section>
      ) : (
        working && <p className="pet-bubble">일하는 중…</p>
      )}
      <button className={`pet-body ${working ? 'working' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)} aria-label={`${game.name} — 누르면 대화, 끌면 이동`}>
        <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={growth.stage} mood={busy ? 'normal' : 'happy'} size={150} className="idle" />
      </button>
    </div>
  )
}
