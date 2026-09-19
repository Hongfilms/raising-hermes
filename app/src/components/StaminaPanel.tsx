import { josa, particle } from '../game/josa'
import { useCallback, useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type CostInfo, type StaminaInfo } from '../agent/bridge'
import { formatTokens } from './labels'
import { Bar, Modal, Intro } from './ui'

const KIND_LABEL: Record<string, string> = {
  lesson: '📚 수업',
  work: '📮 맡긴 일',
  exam: '📊 시험',
  grade: '📝 집사 채점',
  chat: '💬 대화',
  butler: '🎩 집사 상담',
  quest: '🏘️ 마을 의뢰',
  diary: '📔 일기',
  feedback: '🧑‍🏫 피드백 훈련',
  skills: '🧹 스킬 정리',
  learning: '🔁 자율 학습',
}
const kb = (b: number) => `${(b / 1024).toFixed(1)}KB`
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** "3시간 12분 뒤" / "3일 20시간 뒤" */
export function untilText(at: number | null | undefined) {
  if (!at) return ''
  const min = Math.max(0, Math.round((at - Date.now()) / 60_000))
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  return d ? `${d}일 ${h}시간 뒤` : h ? `${h}시간 ${m}분 뒤` : `${m}분 뒤`
}

interface Props {
  game: GameState
  stamina?: StaminaInfo
  running: boolean
  onRefresh: () => void
  onClose: () => void
}

/** ⚡ 체력(실제 사용 한도)과 🧹 비용·스킬 정리 */
export function StaminaPanel({ game, stamina, running, onRefresh, onClose }: Props) {
  const [tab, setTab] = useState<'stamina' | 'costs'>('stamina')
  const [costs, setCosts] = useState<CostInfo>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const loadCosts = useCallback(async () => {
    setError('')
    try {
      setCosts(await bridge.costs(game.profile))
    } catch (e) {
      setError(message(e))
    }
  }, [game.profile])

  useEffect(() => {
    if (tab === 'costs' && !costs) void loadCosts()
  }, [tab, costs, loadCosts])

  const archive = async (name: string) => {
    if (!window.confirm(`"${name}" 스킬을 보관함으로 치울까요?\n${josa(game.name, '이', '가')} 더 이상 이 스킬을 쓰지 않아요. 🔍 검토함에서 되돌릴 수 있어요.`)) return
    setBusy(true)
    setNotice('')
    try {
      await bridge.reviewAction(game.profile, 'archive', name)
      setNotice(`📦 "${name}"${particle(name, '을', '를')} 보관함으로 치웠어요`)
      await loadCosts()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const merge = async (keep: string, drop: string) => {
    if (!window.confirm(`"${drop}"의 내용을 "${keep}"에 합칠까요?\n${josa(game.name, '이', '가')} 두 스킬을 읽고 하나로 합쳐요 (약 1~2만 토큰). 합친 뒤 "${drop}"${particle(drop, '은', '는')} 보관함으로 가요.`)) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const r = await bridge.mergeSkills(game.profile, keep, drop)
      setCosts(r.cleanup)
      if (r.ok) setNotice(`🧹 "${drop}"${particle(drop, '을', '를')} "${keep}"에 합쳤어요 · 🔋 ${formatTokens(r.tokens)}`)
      else setError(r.error ?? '합치지 못했어요')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const account = stamina?.account
  const perMillion = stamina?.stats.quotaPerMillion
  const kinds = Object.entries(stamina?.today.byKind ?? {}).sort((a, b) => b[1] - a[1])
  const maxKind = Math.max(1, ...kinds.map(([, t]) => t))
  const averages = Object.entries(stamina?.stats.byKind ?? {}).sort((a, b) => b[1].avg - a[1].avg)
  const maxMode = Math.max(1, ...(costs?.weight.modes.map((m) => m.bytes) ?? [1]))

  return (
    <Modal title="⚡ 체력 · 비용" onClose={onClose} wide>
      <div className="tabs">
        <button className={`tab ${tab === 'stamina' ? 'on' : ''}`} onClick={() => setTab('stamina')}>
          ⚡ 체력
        </button>
        <button className={`tab ${tab === 'costs' ? 'on' : ''}`} onClick={() => setTab('costs')}>
          🧹 비용 · 스킬 정리
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="ok-line">{notice}</p>}

      {tab === 'stamina' ? (
        <>
          {!stamina ? (
            <p className="empty">체력을 재는 중…</p>
          ) : !account?.supported || !account.available ? (
            <p className="hint">{account?.reason ?? '체력 정보를 받지 못했어요'}</p>
          ) : (
            <section className="book-section">
              <p>
                주민들은 {game.guardianTitle}의 ChatGPT {account.plan ?? ''} 요금제를 함께 써요. 여기 체력은 {josa(game.guardianTitle, '이', '가')} ChatGPT·Codex에서 쓰는 몫과 같은 주머니예요.
              </p>
              <div className="stamina-windows">
                {account.windows?.map((w) => (
                  <div key={w.key} className="stamina-window">
                    <div className="stamina-head">
                      <strong>{w.name}</strong>
                      <span className={`stamina-value ${(w.remainingPercent ?? 100) < stamina.tiredAt ? 'low' : ''}`}>{w.remainingPercent ?? '?'}%</span>
                    </div>
                    <Bar value={w.remainingPercent ?? 0} max={100} tone={(w.remainingPercent ?? 100) < stamina.tiredAt ? 'stress' : 'stamina'} />
                    <small className="hint">
                      {w.hint}
                      {w.resetAt ? ` · ${untilText(w.resetAt)} 회복 (${new Date(w.resetAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })})` : ''}
                    </small>
                  </div>
                ))}
              </div>
              {account.stamina != null && account.stamina < stamina.tiredAt && (
                <p className="error">
                  🪫 체력이 {account.stamina}%밖에 없어요. 큰 일(수업·시험·조사 의뢰)은 회복한 뒤에 하는 게 좋아요. 마을은 체력이 {stamina.villageReserve}%보다 적으면 스스로 일하지 않고 쉬어요.
                </p>
              )}
              <button className="btn small ghost" onClick={onRefresh}>
                ↻ 지금 다시 재기
              </button>
            </section>
          )}

          {stamina && (
            <>
              <section className="book-section">
                <h3>오늘 쓴 양 · 🔋 {formatTokens(stamina.today.tokens)}</h3>
                {kinds.length === 0 ? (
                  <p className="empty">오늘은 아직 쓴 게 없어요.</p>
                ) : (
                  <ul className="criteria">
                    {kinds.map(([kind, tokens]) => (
                      <li key={kind}>
                        <span className="crit-name">{KIND_LABEL[kind] ?? kind}</span>
                        <Bar value={tokens} max={maxKind} tone="stamina" />
                        <span className="stat-val">{formatTokens(tokens)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="book-section">
                <h3>일 한 번에 드는 양 (최근 {stamina.stats.days}일 평균)</h3>
                <ul className="notes">
                  {averages.map(([kind, v]) => (
                    <li key={kind}>
                      {KIND_LABEL[kind] ?? kind}: 약 {formatTokens(v.avg)} ({v.runs}번)
                      {perMillion ? ` · 이번 주 체력 약 ${Math.max(0.1, Math.round((v.avg / 1e6) * perMillion.weekly * 10) / 10)}%` : ''}
                    </li>
                  ))}
                </ul>
                <p className="hint">
                  {perMillion
                    ? `체력 환산은 일하기 전후의 실제 한도 차이로 잰 추정이에요 (${perMillion.samples}번 측정). 같은 시간에 ChatGPT를 따로 쓰면 섞여요.`
                    : '체력 환산(%)은 수업·시험을 몇 번 더 하면 실제 한도 차이로 계산돼요.'}
                </p>
              </section>
            </>
          )}
        </>
      ) : !costs ? (
        <p className="empty">호출 무게를 재는 중… (인터넷 없이 계산해요)</p>
      ) : (
        <>
          <section className="book-section">
            <h3>📐 AI를 한 번 부를 때 기본으로 실리는 양</h3>
            <ul className="criteria">
              {costs.weight.modes.map((m) => (
                <li key={m.key}>
                  <span className="crit-name">{m.label}</span>
                  <Bar value={m.bytes} max={maxMode} tone={m.key === 'all' ? 'stress' : 'stamina'} />
                  <span className="stat-val">≈{formatTokens(m.tokens)}</span>
                </li>
              ))}
            </ul>
            <Intro
              more={
                <>
                  기본 안내문 {kb(costs.weight.systemPrompt)} (그중 스킬 목록 {kb(costs.weight.skillsIndex)} · 기억 {kb(costs.weight.memory)}) + 도구 설명서 최대 {kb(costs.weight.tools.bytes)} ({costs.weight.tools.count}개).
                  수업은 분야에 필요한 도구만, 대화는 가벼운 도구만 켜요. 한 번의 수업·대화는 AI를 여러 번 부르므로 실제 사용량은 이보다 커요.
                </>
              }
            >
              가장 무거운 건 도구 설명서예요.
            </Intro>
          </section>

          <section className="book-section">
            <h3>🧹 {josa(game.name, '이', '가')} 만든 스킬 ({costs.skills.length})</h3>
            <Intro more="스킬이 수십 개로 늘면 무거워지고 비슷한 스킬끼리 헷갈려요. 치운 스킬은 🔍 검토함에서 되돌릴 수 있어요.">
              지금 {kb(costs.weight.skillsIndex)} · 안 쓰는 건 치우고 겹치는 건 합쳐 주세요.
            </Intro>
            {!!costs.similar.length && (
              <ul className="review-list">
                {costs.similar.map((p) => (
                  <li key={`${p.keep}-${p.drop}`}>
                    <small className="review-kind">비슷한 스킬 · 겹침 {p.score}%</small>
                    <p>
                      <code>{p.drop}</code> → <code>{p.keep}</code>
                    </p>
                    <div className="review-actions">
                      <button className="btn small" disabled={busy || running} onClick={() => void merge(p.keep, p.drop)}>
                        🧹 합치기 (약 1~2만 토큰)
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {costs.skills.length === 0 ? (
              <p className="empty">아직 스스로 만든 스킬이 없어요.</p>
            ) : (
              <ul className="review-list">
                {[...costs.skills]
                  .sort((a, b) => Number(!!b.suggestion) - Number(!!a.suggestion) || a.use + a.view - (b.use + b.view))
                  .map((s) => (
                    <li key={s.name} className={s.suggestion ? '' : 'reviewed'}>
                      <small className="review-kind">
                        사용 {s.use} · 열람 {s.view} · 고침 {s.patch} · 마지막 {s.lastActivity === 'never' ? '아직 안 씀' : s.lastActivity.replace(' ago', ' 전')}
                        {s.suggestion === 'idle' && <span className="badge fail"> 2주 넘게 안 씀 · 정리 후보</span>}
                      </small>
                      <p>
                        <code>{s.name}</code> {s.description}
                      </p>
                      <small className="hint">
                        매 호출 목록 부담 {s.indexBytes}B · 본문 {kb(s.skillMdBytes)} (쓸 때만 읽음)
                      </small>
                      <div className="review-actions">
                        <button className="btn small ghost" disabled={busy || running} onClick={() => void archive(s.name)}>
                          📦 치우기
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            )}
            {!costs.similar.length && !!costs.skills.length && <p className="hint">겹치는 스킬은 없어요 👍</p>}
          </section>
        </>
      )}
    </Modal>
  )
}
