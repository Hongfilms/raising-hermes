import { useCallback, useEffect, useState } from 'react'
import { bridge, type ActivityInfo } from '../agent/bridge'
import { Intro, Modal } from './ui'

const TOOL_NAME: Record<string, string> = {
  read_file: '파일 읽기',
  write_file: '파일 쓰기',
  patch: '파일 고치기',
  search_files: '파일 찾기',
  terminal: '명령 실행',
  execute_code: '코드 실행',
  web_search: '웹 검색',
  web_extract: '웹 페이지 읽기',
  memory: '기억 저장',
  skill_view: '스킬 읽기',
  skills_list: '스킬 목록',
  image_generate: '그림 그리기',
  vision_analyze: '그림 보기',
  todo: '할 일 정리',
}
const when = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const took = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}초` : `${Math.floor(ms / 60_000)}분 ${Math.round((ms % 60_000) / 1000)}초`)
const short = (path: string) => path.split('/').slice(-2).join('/')

/**
 * 🧾 활동 기록 · 🛑 비상 정지
 * 주민이 지금 무엇을 하고 있고 방금 무엇을 했는지(읽은 것·쓴 것·돌린 명령)를 실제 기록에서 보여 준다.
 * 비상 정지를 누르면 하던 일을 그 자리에서 멈추고, 다시 시작을 누를 때까지 아무 일도 시작하지 않는다.
 */
export function ActivityPanel({ profile, name, onClose, onChange }: { profile: string; name: string; onClose: () => void; onChange?: () => void }) {
  const [info, setInfo] = useState<ActivityInfo>()
  const [mine, setMine] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)

  const load = useCallback(() => {
    bridge
      .activity(mine ? profile : undefined)
      .then((r) => {
        setInfo(r)
        setError('')
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [mine, profile])
  // 열려 있는 동안 3초마다 새로 본다 (지금 하는 일의 시간도 흐르게)
  useEffect(() => {
    load()
    const t = window.setInterval(() => {
      load()
      tick((n) => n + 1)
    }, 3000)
    return () => window.clearInterval(t)
  }, [load])

  const halt = async (on: boolean) => {
    if (on && !window.confirm('주민들이 지금 하는 일을 모두 멈추고, 다시 시작을 누를 때까지 아무 일도 하지 않게 할까요?\n(하던 수업·일은 끝내지 못한 채로 멈춰요)')) return
    setBusy(true)
    try {
      await bridge.halt(on)
      load()
      onChange?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const halted = !!info?.halt.halted
  return (
    <Modal title="🧾 활동 기록" onClose={onClose} wide>
      <Intro more="도구 호출은 Hermes가 남긴 기록에서 읽어요. ChatGPT 두뇌의 내장 웹 검색은 회사 쪽에서 돌아서 검색어가 여기 남지 않아요.">
        주민이 지금 하는 일과 방금 한 일을 실제 기록으로 보여 줘요.
      </Intro>
      {error && <p className="error">{error}</p>}

      <section className={`halt-box ${halted ? 'on' : ''}`}>
        {halted ? (
          <>
            <b>🛑 비상 정지 중</b>
            <span>주민들이 아무 일도 하지 않아요{info?.halt.at ? ` · ${when(info.halt.at)}부터` : ''}. 자동으로 도는 일과도 쉬어요.</span>
            <button className="btn primary" disabled={busy} onClick={() => void halt(false)}>
              ▶️ 다시 시작
            </button>
          </>
        ) : (
          <>
            <b>{info?.now.length ? `지금 ${info.now.length}가지 일을 하는 중` : '지금은 하는 일이 없어요'}</b>
            <span>
              {info?.now.length
                ? info.now.map((n) => `${n.name} · ${n.note} (${took(Date.now() - n.startedAt)}째)`).join(' / ')
                : '수업·일·대화를 시작하면 여기에 보여요.'}
            </span>
            <button className="btn danger" disabled={busy} onClick={() => void halt(true)}>
              🛑 비상 정지
            </button>
          </>
        )}
      </section>

      <div className="activity-filter">
        <button className={`file-chip ${!mine ? 'on' : ''}`} onClick={() => setMine(false)}>
          모두
        </button>
        <button className={`file-chip ${mine ? 'on' : ''}`} onClick={() => setMine(true)}>
          {name}만
        </button>
      </div>

      {!info ? (
        <p className="empty">기록을 읽는 중…</p>
      ) : !info.items.length ? (
        <p className="empty">아직 남은 기록이 없어요. 이 기록은 오늘부터 쌓여요.</p>
      ) : (
        <ul className="activity-list">
          {info.items.map((e, i) => {
            const tools = Object.entries(e.tools ?? {})
            return (
              <li key={`${e.at}-${i}`} className={e.ok ? '' : 'failed'}>
                <div className="activity-head">
                  <b>{e.name}</b>
                  <span>{e.note}</span>
                  <small>
                    {when(e.at)} · {took(e.ms)}
                    {e.tokens ? ` · ${Math.round(e.tokens / 100) / 10}천 토큰` : ''}
                  </small>
                </div>
                {!e.ok && <p className="activity-error">{e.error ?? '끝내지 못했어요'}</p>}
                {!!tools.length && (
                  <p className="activity-tools">
                    {tools.map(([t, n]) => (
                      <span key={t}>
                        {TOOL_NAME[t] ?? t} {n}
                      </span>
                    ))}
                  </p>
                )}
                {!!e.wrote?.length && <p className="activity-line">✍️ 쓴 파일: {e.wrote.map(short).join(', ')}</p>}
                {!!e.commands?.length && <p className="activity-line">⌨️ 돌린 명령: {e.commands.map((c) => c.slice(0, 80)).join(' · ')}</p>}
                {!!e.web?.length && <p className="activity-line">🌐 웹: {e.web.map((w) => w.slice(0, 80)).join(' · ')}</p>}
                {!tools.length && e.ok && <p className="activity-line dim">도구를 쓰지 않고 말로만 답했어요.</p>}
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
