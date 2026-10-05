import { useEffect, useState } from 'react'
import { DOMAIN_LABEL } from '../game/growth'
import type { Domain } from '../game/types'
import { bridge, type BrainInfo, type JevStatus } from '../agent/bridge'
import { josa } from '../game/josa'
import { Intro } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const usd = (n: number | null | undefined) => (n == null ? '?' : `$${n < 1 ? n.toFixed(2) : n.toFixed(1)}`)
const BUDGETS = [0.3, 0.5, 1, 2, 5, 10]

/**
 * 🧠 두뇌 바꾸기 — 터미널 없이 화면(폰 포함)에서 고른다. 브릿지가 `hermes -p <주민> config set`을 대신 실행한다.
 * ChatGPT 로그인 두뇌(구독 한도)와 OpenRouter 두뇌(쓴 만큼 크레딧) 사이를 오갈 수 있다.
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

  const pick = async (id: string, label: string, paid: boolean) => {
    const warn = paid ? '\nOpenRouter 크레딧이 쓴 만큼 나가요.' : ''
    if (!window.confirm(`${name}의 두뇌를 ${josa(label, '으로', '로')} 바꿀까요?\n다음 수업·대화부터 새 두뇌로 생각해요. 배운 스킬과 기억은 그대로예요.${warn}`)) return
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

  const setBudget = async (value: number) => {
    setError('')
    try {
      const wallet = await bridge.setBudget(value)
      setInfo((i) => (i?.openrouter ? { ...i, openrouter: { ...i.openrouter, wallet } } : i))
    } catch (e) {
      setError(message(e))
    }
  }

  // 🧭 Jev 길잡이 상태
  const [jev, setJev] = useState<JevStatus>()
  useEffect(() => {
    bridge.jev().then(setJev).catch(() => undefined)
  }, [])
  const or = info?.openrouter
  const w = or?.wallet

  return (
    <section className="book-section">
      <h3>🧠 {name}의 두뇌</h3>
      {error && <p className="error">{error}</p>}
      {!info && !error && <p className="empty">두뇌를 살피는 중…</p>}
      {info && (
        <Intro more="배운 스킬과 기억은 두뇌를 바꿔도 그대로예요. 어떤 두뇌가 잘 맞는지는 📊 실력 시험으로 견줘 볼 수 있어요.">
          수업·대화를 누구의 머리로 할지 골라요.
        </Intro>
      )}

      {info?.fit && (
        <div className="brain-fit">
          <h4 className="brain-group">🔍 두뇌 맞춰 보기</h4>
          {info.fit.pick ? (
            <p className="ok-line">
              {info.fit.pick.already ? `지금 두뇌(${info.fit.pick.label})가 가장 잘 맞아요.` : `${name}에게는 ${info.fit.pick.label} 두뇌가 더 잘 맞아 보여요.`} {info.fit.pick.why}
            </p>
          ) : (
            <p className="hint">{info.fit.need}</p>
          )}
          {!!info.fit.rows.length && (
            <ul className="fit-rows">
              {info.fit.rows.map((r) => (
                <li key={r.model} className={r.current ? 'on' : ''}>
                  <b>
                    {r.label}
                    {r.current ? ' (지금)' : ''}
                  </b>
                  <span>
                    {Object.entries(r.domains)
                      .map(([d, s]) => `${DOMAIN_LABEL[d as Domain] ?? d} ${s}점`)
                      .join(' · ')}
                  </span>
                  <em>{r.kind === 'chatgpt' ? `한도 ×${r.quotaX ?? '?'}` : r.usd != null ? `시험 한 번에 약 $${r.usd.toFixed(3)}` : 'OpenRouter'}</em>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {info?.ok === false && (
        <p className="error">지금 고른 두뇌의 설정이 어긋나 있어서 실제로는 답하지 못해요. 아래에서 같은 두뇌를 한 번 더 눌러 바로잡아 주세요.</p>
      )}

      {info && !!info.options.length && (
        <>
          <h4 className="brain-group">ChatGPT 로그인 · 구독 한도</h4>
          <div className="brain-options">
            {info.options.map((o) => {
              const on = info.provider === 'openai-codex' && o.id === info.model
              return (
                <button key={o.id} className={`brain-option ${on ? 'on' : ''}`} disabled={busy || (on && info.ok !== false)} onClick={() => void pick(o.id, o.label, false)}>
                  <b>{o.label}</b>
                  <small>{o.note}</small>
                  <em>{on ? '지금 두뇌' : `한도 ×${o.cost}`}</em>
                </button>
              )
            })}
          </div>
        </>
      )}

      {or && w && (
        <>
          <h4 className="brain-group">OpenRouter · 쓴 만큼 크레딧</h4>
          {w.key.state !== 'ready' ? (
            <div className="key-help">
              <p>{w.key.state === 'invalid' ? '열쇠 파일은 있는데 모양이 맞지 않아요 (sk-or-로 시작하는 한 줄이어야 해요).' : '열쇠를 넣으면 여러 회사의 두뇌를 고를 수 있어요.'}</p>
              <p>이 파일에 열쇠 한 줄을 넣어 주세요:</p>
              <pre className="cmd">{w.key.file}</pre>
            </div>
          ) : (
            <>
              <div className="wallet">
                <span>
                  {w.known ? (
                    <>
                      오늘 <b>{usd(w.spentToday)}</b> 썼어요 · 예산의 {w.remainingPercent}% 남음
                    </>
                  ) : (
                    <>지갑을 확인하지 못했어요{w.error ? ` (${w.error})` : ''} — 자동으로 도는 일은 쉬어요</>
                  )}
                </span>
                <select aria-label="하루 예산" className="courier-pick" value={w.dailyBudget} onChange={(e) => void setBudget(Number(e.target.value))}>
                  {[...new Set([...BUDGETS, w.dailyBudget])].sort((a, b) => a - b).map((b) => (
                    <option key={b} value={b}>
                      하루 {usd(b)}까지
                    </option>
                  ))}
                </select>
              </div>
              {w.key.loose && <p className="hint">열쇠 파일을 다른 사용자도 읽을 수 있어요. 터미널에서 chmod 600 으로 잠가 주세요.</p>}
              <div className="brain-options">
                {or.brains.map((o) => {
                  const on = info?.provider === 'openrouter' && o.id === info.model
                  return (
                    <button key={o.id} className={`brain-option ${on ? 'on' : ''}`} disabled={busy || (on && info.ok !== false)} onClick={() => void pick(o.id, o.label, !o.free)}>
                      <b>{o.label}</b>
                      <small>
                        {o.maker} · {o.note}
                      </small>
                      <em>{on ? '지금 두뇌' : o.free ? '무료' : `100만 토큰 ${usd(o.in)} / ${usd(o.out)}`}</em>
                    </button>
                  )
                })}
              </div>
              <p className="hint">하루 예산의 40%보다 적게 남으면 일과표·전령처럼 자동으로 도는 일은 쉬어요. 직접 시키는 일은 그대로 돼요.</p>
              {jev && (
                <label className="jev-toggle" title="Jev는 글을 쓰지 않고 답만 고르는 결정 모델이에요. 켜면 대화 한마디와 받는곳의 일이 판단을 위해 OpenRouter(TypeSafe)로 나가요.">
                  <input
                    type="checkbox"
                    checked={jev.enabled}
                    onChange={(e) =>
                      bridge
                        .setJev(e.target.checked)
                        .then(setJev)
                        .catch(() => undefined)
                    }
                  />
                  <span>
                    🧭 Jev 길잡이 — 이 말이 가벼운 수다인지 진짜 일인지, 받는곳의 일이 조심할 일인지 판단해요
                    <small>
                      {jev.ready ? `오늘 ${jev.calls}번 물었고 $${jev.usd.toFixed(5)} 썼어요` : jev.enabled ? '열쇠가 있어야 켜져요' : '꺼져 있어요 — 규칙과 이 컴퓨터 두뇌가 판단해요'}
                      {jev.misses ? ` · 답을 못 받은 것 ${jev.misses}번` : ''}
                    </small>
                  </span>
                </label>
              )}
            </>
          )}
        </>
      )}
      {done && <p className="ok-line">{done}</p>}
    </section>
  )
}
