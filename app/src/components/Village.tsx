import { particle } from '../game/josa'
import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  BoardItem,
  GameState,
  QuestJob,
  QuestOutcome,
  QuestRole,
  QuestStep,
  QuestStepView,
  ResearchDepth,
  Snapshot,
  VillageInfo,
  VillageSchedule,
  VillageTime,
} from '../game/types'
import { bridge } from '../agent/bridge'
import { computeGrowth, STAGE_NAME } from '../game/growth'
import { loadGame, saveQuestJob, savedQuestJob } from '../game/save'
import { newGame, QUEST_REWARD } from '../game/state'
import { HermesSprite } from './HermesSprite'
import { Markdown } from './Markdown'
import { formatDuration, formatTokens } from './labels'
import { Bar, Modal } from './ui'

interface Props {
  activeProfile: string
  onSwitch: (profile: string) => void
  onNewResident: (profile: string) => void
  onQuestFinished: (outcome: QuestOutcome) => void
  onClose: () => void
}

const BUDGETS = [150_000, 300_000, 600_000, 1_000_000]

const residentGame = (profile: string, info: VillageInfo['residents'][number]): GameState =>
  loadGame(profile) ??
  newGame({
    profile,
    name: info.meta.name || profile,
    guardianTitle: info.meta.guardianTitle || '보호자',
    race: info.meta.race ?? 'human',
    look: info.meta.look ?? 'boy',
    hair: info.meta.hair ?? '#8b5a3c',
  })

const outcomeOf = (title: string, status: 'done' | 'failed', steps: { profile: string; label: string; status: QuestStepView['status'] }[]): QuestOutcome => ({
  title,
  status,
  steps,
})

export function Village({ activeProfile, onSwitch, onNewResident, onQuestFinished, onClose }: Props) {
  const [village, setVillage] = useState<VillageInfo>()
  const [time, setTime] = useState<VillageTime>()
  const [snaps, setSnaps] = useState<Record<string, Snapshot>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [title, setTitle] = useState('')
  const [request, setRequest] = useState('')
  const [steps, setSteps] = useState<QuestStep[]>([])
  const [depth, setDepth] = useState<ResearchDepth>('quick')
  const [newTime, setNewTime] = useState('21:00')
  const [jobId, setJobId] = useState<string | null>(() => savedQuestJob())
  const [job, setJob] = useState<QuestJob>()
  const [viewing, setViewing] = useState<{ name: string; text: string }>()
  const claiming = useRef(new Set<string>())

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  const load = useCallback(async () => {
    setError('')
    try {
      const [v, t] = await Promise.all([bridge.village(), bridge.villageTime()])
      setVillage(v)
      setTime(t)
      const loggedIn = v.residents.filter((r) => r.loggedIn).map((r) => r.profile)
      setSteps((prev) =>
        prev.length
          ? prev
          : [
              { profile: loggedIn[1] ?? loggedIn[0] ?? '', role: 'research' },
              { profile: loggedIn[0] ?? '', role: 'writing' },
            ],
      )
      // 마을 시간에 시작된 의뢰도 따라간다
      if (v.running?.type === 'quest') {
        setJobId((current) => current ?? v.running!.id)
        saveQuestJob(v.running.id)
      }
      // 보호자가 없을 때 끝난 게시판 의뢰의 보상 받기 (한 번만)
      for (const item of t.board) {
        if (item.rewarded || !['done', 'failed'].includes(item.status) || claiming.current.has(item.id)) continue
        if (item.jobId && item.jobId === savedQuestJob()) continue
        claiming.current.add(item.id)
        try {
          await bridge.claimBoard(item.id)
          onQuestFinished(outcomeOf(item.title, item.status === 'done' ? 'done' : 'failed', item.summary ?? []))
          setNotice(`🎁 마을 시간에 끝난 "${item.title}" 의뢰 보상을 받았어요`)
        } catch {
          // 다른 창에서 이미 받았으면 무시
        }
      }
      const entries = await Promise.all(v.residents.map(async (r) => [r.profile, await bridge.growth(r.profile)] as const))
      setSnaps(Object.fromEntries(entries))
    } catch (e) {
      fail(e)
    }
  }, [onQuestFinished])

  useEffect(() => {
    void load()
  }, [load])

  // 진행 중인 의뢰 따라가기
  useEffect(() => {
    if (!jobId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const j = await bridge.questJob(jobId)
        if (!alive) return
        setJob(j)
        if (j.status === 'running') timer = setTimeout(poll, 3000)
      } catch (e) {
        if (!alive) return
        fail(e)
        saveQuestJob(null)
        setJobId(null)
      }
    }
    void poll()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [jobId])

  const saveSchedule = async (patch: Partial<VillageSchedule>) => {
    setError('')
    try {
      const { schedule } = await bridge.saveVillageTime(patch)
      setTime((t) => (t ? { ...t, schedule } : t))
      void bridge.villageTime().then(setTime)
    } catch (e) {
      fail(e)
    }
  }

  const wakeNow = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await bridge.tick()
      const label: Record<string, string> = {
        quest: '주민들이 게시판 의뢰를 시작했어요',
        diary: '주민들이 일기를 썼어요',
        deferred: '체력이 부족해 의뢰를 미뤘어요',
        'deferred-diary': '체력이 부족해 일기를 쉬었어요',
        busy: '다른 일이 진행 중이에요',
        idle: '할 일이 없어 다시 잠들었어요',
        skipped: '이미 마을 시간이 진행 중이에요',
      }
      setNotice(`🌅 ${label[r.result] ?? r.result}`)
      await load()
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const startNow = async () => {
    setBusy(true)
    setError('')
    try {
      const { jobId: id } = await bridge.startQuest(title.trim(), request.trim(), steps, depth)
      saveQuestJob(id)
      setJob(undefined)
      setJobId(id)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const postBoard = async () => {
    setBusy(true)
    setError('')
    try {
      const item = await bridge.postBoard(title.trim(), request.trim(), steps, depth)
      setNotice(`📌 "${item.title}"${particle(item.title, '을', '를')} 게시판에 붙였어요. 다음 마을 시간에 주민들이 맡아요.`)
      setTitle('')
      setRequest('')
      await load()
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const cancel = async (item: BoardItem) => {
    try {
      await bridge.cancelBoard(item.id)
      await load()
    } catch (e) {
      fail(e)
    }
  }

  const welcome = async () => {
    setBusy(true)
    setError('')
    try {
      const info = await bridge.createResident()
      onNewResident(info.profile)
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }

  const readFile = async (quest: string, name: string) => {
    try {
      const { text } = await bridge.questFile(quest, name)
      setViewing({ name, text })
    } catch (e) {
      fail(e)
    }
  }

  const confirmJob = async (j: QuestJob) => {
    const outcome = outcomeOf(j.quest.title, j.status === 'done' ? 'done' : 'failed', j.steps ?? [])
    if (j.boardId) {
      // 마을 시간에 시작된 의뢰는 게시판에서 보상을 한 번만 받는다
      try {
        await bridge.claimBoard(j.boardId)
        onQuestFinished(outcome)
      } catch {
        // 이미 받은 보상
      }
    } else onQuestFinished(outcome)
    saveQuestJob(null)
    setJobId(null)
    setJob(undefined)
    setViewing(undefined)
    void load()
  }

  const residents = village?.residents ?? []
  const nameOf = (profile: string) => residents.find((r) => r.profile === profile)?.meta.name || profile
  const roles = village?.roles
  const finished = job && job.status !== 'running'
  const formReady = !busy && title.trim() && request.trim() && steps.every((s) => s.profile)
  const hasResearch = steps.some((s) => s.role === 'research')
  const estimate = time
    ? steps.reduce((sum, s) => sum + (s.role === 'research' ? time.estimates.research[depth] : time.estimates.other), 0)
    : 0
  const schedule = time?.schedule
  const used = time?.today.tokens ?? 0
  const budget = schedule?.dailyTokenBudget ?? 1
  const board = (time?.board ?? []).filter((b) => b.status === 'pending' || b.status === 'running' || !b.rewarded).reverse()

  return (
    <Modal title="🏘️ 오 나의 헤르메스 마을" onClose={onClose} wide>
      {error && <p className="error">{error}</p>}
      {notice && (
        <p className="notice" onClick={() => setNotice('')}>
          {notice}
        </p>
      )}

      <section className="book-section">
        <h3>주민들</h3>
        <div className="houses">
          {residents.map((r) => {
            const g = residentGame(r.profile, r)
            const growth = computeGrowth(g, snaps[r.profile])
            return (
              <article key={r.profile} className={`house ${r.profile === activeProfile ? 'mine' : ''}`}>
                <div className="house-roof" aria-hidden />
                <HermesSprite race={g.race} look={g.look} hair={g.hair} stage={growth.stage} mood="happy" size={110} className="idle" />
                <strong>{g.name}</strong>
                <small>
                  {STAGE_NAME[growth.stage]} · {growth.job.icon} {growth.job.title}
                </small>
                <small>
                  스킬 {growth.learnedCount} · 기억 {growth.memoryCount}
                </small>
                <small className={r.loggedIn ? 'ok' : 'warn'}>{r.loggedIn ? `🧠 ${r.model}` : '🔑 두뇌 로그인 필요'}</small>
                {r.profile === activeProfile ? (
                  <span className="pill live">지금 키우는 중</span>
                ) : (
                  <button className="btn small" onClick={() => onSwitch(r.profile)}>
                    {loadGame(r.profile) ? '키우러 가기' : '맞이하기'}
                  </button>
                )}
              </article>
            )
          })}
          <article className="house new">
            <span className="shop-icon">🏠</span>
            <strong>빈 집</strong>
            <small>새 주민을 맞이하면 아기부터 따로 키워요. 두뇌 로그인이 한 번 필요해요.</small>
            <button className="btn small primary" disabled={busy || !!village?.running} onClick={() => void welcome()}>
              새 주민 맞이하기
            </button>
          </article>
        </div>
      </section>

      {schedule && (
        <section className="book-section village-time">
          <h3>⏰ 마을 시간</h3>
          <div className="time-grid">
            <label className="switch">
              <input type="checkbox" checked={schedule.enabled} onChange={(e) => void saveSchedule({ enabled: e.target.checked })} />
              <span>{schedule.enabled ? '주민들이 스스로 깨어나요' : '꺼짐 — 보호자가 깨울 때만 움직여요'}</span>
            </label>
            <div className="wake-times">
              {schedule.wakeTimes.map((t) => (
                <span key={t} className="chip-time">
                  🌅 {t}
                  {schedule.wakeTimes.length > 1 && (
                    <button className="icon-btn" aria-label={`${t} 빼기`} onClick={() => void saveSchedule({ wakeTimes: schedule.wakeTimes.filter((x) => x !== t) })}>
                      ✕
                    </button>
                  )}
                </span>
              ))}
              {schedule.wakeTimes.length < 6 && (
                <span className="add-time">
                  <input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} aria-label="깨어날 시각" />
                  <button className="btn small" onClick={() => void saveSchedule({ wakeTimes: [...schedule.wakeTimes, newTime] })}>
                    추가
                  </button>
                </span>
              )}
            </div>
            <label className="field-inline">
              하루 체력
              <select value={schedule.dailyTokenBudget} onChange={(e) => void saveSchedule({ dailyTokenBudget: Number(e.target.value) })}>
                {[...new Set([...BUDGETS, schedule.dailyTokenBudget])].sort((a, b) => a - b).map((b) => (
                  <option key={b} value={b}>
                    {formatTokens(b)} 토큰
                  </option>
                ))}
              </select>
            </label>
            <label className="switch">
              <input type="checkbox" checked={schedule.diary} onChange={(e) => void saveSchedule({ diary: e.target.checked })} />
              <span>할 일이 없으면 마을 일기 쓰기 (주민당 약 {formatTokens(Math.round((time?.diaryEstimate ?? 0) / Math.max(1, residents.filter((r) => r.loggedIn).length)))})</span>
            </label>
          </div>
          <div className="stamina">
            <span>🔋 오늘 쓴 체력</span>
            <Bar value={used} max={budget} tone={used > budget * 0.8 ? 'stress' : 'stamina'} />
            <span>
              {formatTokens(used)} / {formatTokens(budget)}
            </span>
          </div>
          <footer className="modal-foot">
            <span className="hint">
              {time?.nextWake ? `다음 마을 시간: ${time.nextWake.day === 'today' ? '오늘' : '내일'} ${time.nextWake.time}` : '마을 시간이 꺼져 있어요.'} 브릿지가 켜져 있어야 주민들이 깨어나요.
            </span>
            <button className="btn" disabled={busy || !!village?.running} onClick={() => void wakeNow()}>
              🌅 지금 마을 깨우기
            </button>
          </footer>
        </section>
      )}

      <section className="book-section quest-board">
        <h3>📜 마을 의뢰 게시판</h3>
        {!!board.length && (
          <ul className="board-list">
            {board.map((b) => (
              <li key={b.id} className={`board-item ${b.status}`}>
                <span>
                  {{ pending: '📌 대기', running: '⏳ 진행 중', done: '✅ 완료', failed: '😢 실패' }[b.status]} <strong>{b.title}</strong>{' '}
                  <small>
                    {b.steps.map((s) => `${roles?.[s.role].icon ?? ''}${nameOf(s.profile)}`).join(' → ')} · 예상 {formatTokens(b.estimate ?? 0)}
                    {b.tokens ? ` · 실제 ${formatTokens(b.tokens)}` : ''}
                  </small>
                </span>
                {b.status === 'pending' && (
                  <button className="link" onClick={() => void cancel(b)}>
                    떼기
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {jobId && job ? (
          <div className="quest-progress">
            <p className="big-line">
              "{job.quest.title}"{' '}
              {job.quest.depth && village?.depths && job.quest.steps.some((s) => s.role === 'research') && (
                <span className="pill">
                  {village.depths[job.quest.depth].icon} {village.depths[job.quest.depth].label}
                </span>
              )}{' '}
              <small>
                {finished ? (job.status === 'done' ? '🎉 완료' : '😢 중단') : `진행 중 · ${job.phase}`} · {formatDuration(job.elapsedMs)}
                {job.boardId ? ' · 마을 시간에 시작' : ''}
              </small>
            </p>
            <ol className="quest-steps">
              {(job.steps ?? job.quest.steps.map((s): QuestStepView => ({ ...s, name: nameOf(s.profile), label: roles?.[s.role].label ?? s.role, status: 'waiting' }))).map((s, i) => (
                <li key={i} className={`quest-step ${s.status}`}>
                  <span className="step-head">
                    {roles?.[s.role].icon} <strong>{s.name}</strong> — {s.label}{' '}
                    <span className="badge">{{ waiting: '대기', running: '일하는 중…', done: '완료', failed: '실패' }[s.status]}</span>
                  </span>
                  {s.status === 'failed' && s.reason && <span className="error">{s.reason}</span>}
                  {!!s.files?.length && (
                    <span className="step-files">
                      {s.files.map((f) => (
                        <button key={f} className="link" onClick={() => void readFile(job.quest.id, f)}>
                          📄 {f}
                        </button>
                      ))}
                    </span>
                  )}
                  {s.learned && (s.learned.newSkills.length > 0 || s.learned.improvedSkills.length > 0 || s.learned.newMemories.length > 0) && (
                    <span className="hint">
                      배운 것: {[...s.learned.newSkills.map((k) => `✨${k.name}`), ...s.learned.improvedSkills.map((k) => `🔧${k.name}`), ...s.learned.newMemories.map(() => '🧠기억')].join(' · ')}
                    </span>
                  )}
                  {s.usage?.totalTokens ? <span className="hint">🔋 {formatTokens(s.usage.totalTokens)} 토큰</span> : null}
                </li>
              ))}
            </ol>
            {viewing && (
              <div className="file-body">
                <p className="file-title">
                  📄 {viewing.name}{' '}
                  <button className="link" onClick={() => void bridge.revealQuest(job.quest.id).catch(fail)}>
                    📂 Finder에서 폴더 열기
                  </button>
                </p>
                {viewing.name.endsWith('.md') ? <Markdown text={viewing.text} /> : <pre className="file-raw">{viewing.text}</pre>}
              </div>
            )}
            {finished && (
              <footer className="modal-foot">
                <span className="hint">{job.status === 'done' ? `참여한 주민마다 +${QUEST_REWARD}C` : '실패한 단계부터는 진행되지 않았어요.'}</span>
                <button className="btn primary" onClick={() => void confirmJob(job)}>
                  확인
                </button>
              </footer>
            )}
          </div>
        ) : (
          <div className="quest-form">
            <label>
              의뢰 제목
              <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="예: 가을 캠핑 준비물 블로그 글" />
            </label>
            <label>
              의뢰 내용
              <textarea rows={3} value={request} maxLength={1000} onChange={(e) => setRequest(e.target.value)} placeholder="예: 초보자를 위한 가을 캠핑 준비물을 조사해서, 다정한 말투의 블로그 초안으로 만들어 주세요." />
            </label>
            <div className="quest-builder">
              {steps.map((s, i) => (
                <div key={i} className="builder-step">
                  <span className="step-no">{i + 1}</span>
                  <select value={s.role} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, role: e.target.value as QuestRole } : x)))}>
                    {roles && (Object.keys(roles) as QuestRole[]).map((k) => <option key={k} value={k}>{roles[k].icon} {roles[k].label}</option>)}
                  </select>
                  <select value={s.profile} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, profile: e.target.value } : x)))}>
                    {residents.filter((r) => r.loggedIn).map((r) => <option key={r.profile} value={r.profile}>{r.meta.name || r.profile}</option>)}
                  </select>
                  {steps.length > 1 && (
                    <button className="icon-btn" aria-label="단계 빼기" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                  )}
                </div>
              ))}
              {steps.length < 4 && (
                <button className="btn small ghost" onClick={() => setSteps([...steps, { profile: residents.find((r) => r.loggedIn)?.profile ?? '', role: 'planning' }])}>
                  + 단계 추가
                </button>
              )}
            </div>
            {hasResearch && village?.depths && (
              <fieldset className="depth-choice">
                <legend>조사 깊이</legend>
                {(Object.keys(village.depths) as ResearchDepth[]).map((k) => (
                  <label key={k} className={`depth ${depth === k ? 'on' : ''}`}>
                    <input type="radio" name="depth" value={k} checked={depth === k} onChange={() => setDepth(k)} />
                    <strong>
                      {village.depths[k].icon} {village.depths[k].label}
                    </strong>
                    <small>
                      {k === 'quick' ? '검색 3번 · 핵심 5개 · 출처 적음' : '검색 8번 · 핵심 8개 · 출처 5곳 이상 교차 확인'} · {village.depths[k].estimate}
                    </small>
                  </label>
                ))}
              </fieldset>
            )}
            <footer className="modal-foot">
              <span className="hint">
                예상 체력 {formatTokens(estimate)} · 오늘 남은 체력 {formatTokens(Math.max(0, budget - used))}
              </span>
              <span className="board-actions">
                <button className="btn" disabled={!formReady} onClick={() => void postBoard()}>
                  📌 게시판에 붙이기
                </button>
                <button className="btn primary" disabled={!formReady || !!village?.running} onClick={() => void startNow()}>
                  {village?.running ? '다른 일이 진행 중' : '지금 바로 맡기기'}
                </button>
              </span>
            </footer>
          </div>
        )}
      </section>

      <section className="book-section">
        <h3>📰 마을 소식</h3>
        {village?.news.length ? (
          <ul className="notes log">
            {village.news.map((n, i) => (
              <li key={i}>
                <small>{new Date(n.at).toLocaleString('ko-KR')}</small> {n.icon} {n.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">아직 조용한 마을이에요.</p>
        )}
      </section>
    </Modal>
  )
}
