import { useEffect, useState } from 'react'
import { bridge, type BrainInfo } from '../agent/bridge'
import { josa } from '../game/josa'
import { Intro } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * 🧠 두뇌 바꾸기 — 터미널 없이 화면(폰 포함)에서 고른다. 브릿지가 `hermes -p <주민> config set`을 대신 실행한다.
 * 지금은 같은 로그인(ChatGPT) 안의 모델끼리만 바꿀 수 있다.
 */
export function BrainSection({ profile, name }: { profile: string; name: string }) {
  const [info, setInfo] = useState<BrainInfo>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  useEffect(() => {
    bridge
      .brain(profile)
      .then(setInfo)
      .catch((e) => setError(message(e).includes('not found') ? '브릿지를 새로 켜야 두뇌를 고를 수 있어요 (./start.sh --restart)' : message(e)))
  }, [profile])

  const pick = async (id: string, label: string) => {
    if (!window.confirm(`${name}의 두뇌를 ${josa(label, '으로', '로')} 바꿀까요?\n다음 수업·대화부터 새 두뇌로 생각해요. 배운 스킬과 기억은 그대로예요.`)) return
    setBusy(true)
    setError('')
    setDone('')
    try {
      setInfo(await bridge.setBrain(profile, id))
      setDone(`🧠 이제 ${josa(label, '으로', '로')} 생각해요.`)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="book-section">
      <h3>🧠 {name}의 두뇌</h3>
      {error && <p className="error">{error}</p>}
      {!info && !error && <p className="empty">두뇌를 살피는 중…</p>}
      {info && !info.options.length && (
        <Intro more={<pre className="cmd">hermes -p {profile} model</pre>}>
          이 주민의 두뇌({info.model ?? '?'})는 아직 화면에서 바꿀 수 없어요.
        </Intro>
      )}
      {info && !!info.options.length && (
        <>
          <Intro more="같은 ChatGPT 로그인 안에서 고를 수 있는 두뇌예요. 배운 스킬과 기억은 두뇌를 바꿔도 그대로예요. 어떤 두뇌가 잘 맞는지는 📊 실력 시험의 두뇌 비교로 볼 수 있어요.">
            수업·대화를 누구의 머리로 할지 골라요.
          </Intro>
          <div className="brain-options">
            {info.options.map((o) => {
              const on = o.id === info.model
              return (
                <button key={o.id} className={`brain-option ${on ? 'on' : ''}`} disabled={busy || on} onClick={() => void pick(o.id, o.label)}>
                  <b>{o.label}</b>
                  <small>{o.note}</small>
                  <em>{on ? '지금 두뇌' : `한도 ×${o.cost}`}</em>
                </button>
              )
            })}
          </div>
        </>
      )}
      {done && <p className="ok-line">{done}</p>}
    </section>
  )
}
