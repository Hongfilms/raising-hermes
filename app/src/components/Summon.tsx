import { josa, particle } from '../game/josa'
import { useEffect, useRef, useState } from 'react'
import { bridge } from '../agent/bridge'
import { Modal } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * 📣 부르기 — "@미르 포스터 하나 그려줘". 이름을 찍어 부르면 그 주민이 바로 일을 시작한다.
 * 부른 것 자체가 보호자의 승인이다. 다른 일이 돌아가는 중이면 끝난 뒤에 시작한다. 폰에서도 같다.
 */
export function Summon({ onClose }: { onClose: () => void }) {
  const [residents, setResidents] = useState<{ profile: string; name: string; loggedIn: boolean }[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bridge
      .village()
      .then((v) => setResidents(v.residents.map((r) => ({ profile: r.profile, name: r.meta?.name ?? r.profile, loggedIn: r.loggedIn }))))
      .catch((e) => setError(message(e)))
  }, [])

  const pick = (name: string) => {
    const rest = text.replace(/^\s*@\S+\s*/, '')
    setText(`@${name} ${rest}`)
    box.current?.focus()
  }

  const send = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await bridge.summon(text.trim())
      setDone(
        r.started
          ? `📣 ${josa(r.name, '이', '가')} "${r.request.title}"${particle(r.request.title, '을', '를')} 시작했어요. 끝나면 🕊️ 결과함에 넣고 알림으로 알려 드려요.`
          : `📣 ${josa(r.name, '이', '가')} 부름을 받았어요. 지금 다른 일이 돌아가고 있어서, 끝나면 이어서 시작해요.`,
      )
      setText('')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const who = /^\s*@(\S+)/.exec(text)?.[1]

  return (
    <Modal title="📣 부르기" onClose={onClose}>
      <p className="hint">
        이름을 찍어 부르면 그 주민이 <b>바로</b> 일을 시작해요 (ChatGPT 사용 한도를 써요). 가장 잘하는 주민에게 맡기고 싶으면 🕊️ 전령에 던지면 돼요.
      </p>
      <div className="summon-chips">
        {residents.map((r) => (
          <button key={r.profile} className={`btn small ${who === r.name ? 'primary' : 'ghost'}`} disabled={!r.loggedIn} onClick={() => pick(r.name)} title={r.loggedIn ? '' : '두뇌 로그인이 필요해요'}>
            @{r.name}
          </button>
        ))}
      </div>
      <textarea
        ref={box}
        className="summon-box"
        rows={3}
        maxLength={1500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) void send()
        }}
        placeholder="@미르 동네 빵집 새 메뉴 포스터 하나 그려줘"
        aria-label="부를 주민과 할 일"
        autoFocus
      />
      {error && <p className="error">{error}</p>}
      {done && <p className="hint">{done}</p>}
      <div className="review-actions">
        <button className="btn primary" disabled={busy || !who || text.replace(/^\s*@\S+\s*/, '').trim().length < 2} onClick={() => void send()}>
          {busy ? '부르는 중…' : who ? `📣 ${who} 부르기` : '📣 부르기'}
        </button>
        <small className="review-kind">⌘+Enter로도 보낼 수 있어요</small>
      </div>
    </Modal>
  )
}
