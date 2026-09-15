import { useEffect, useState } from 'react'
import type { GameState, LessonJob } from '../game/types'
import { bridge } from '../agent/bridge'
import { domainOfCategory, DOMAIN_LABEL } from '../game/growth'
import { lessonReward } from '../game/state'
import { stageOfGame } from './stage'
import { HermesSprite } from './HermesSprite'
import { formatDuration, formatTokens } from './labels'
import { Modal } from './ui'

interface Props {
  game: GameState
  jobId: string
  onFinish: (job: LessonJob | null) => void
  onHide: () => void
}

export function LessonRun({ game, jobId, onFinish, onHide }: Props) {
  const [job, setJob] = useState<LessonJob>()
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const j = await bridge.job(jobId)
        if (!alive) return
        setJob(j)
        setError('')
        if (j.status === 'running') timer = setTimeout(poll, 2500)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : String(e))
        timer = setTimeout(poll, 5000)
      }
    }
    void poll()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [jobId])

  const result = job?.result
  const learned = result?.learned
  const done = job && job.status !== 'running'

  return (
    <Modal title={`📖 수업: ${job?.lesson.title ?? '불러오는 중'}`} onClose={done ? undefined : onHide} wide>
      {!job ? (
        error ? (
          <section className="book-section">
            <p className="error">{error}</p>
            <p className="hint">브릿지가 다시 시작돼 수업 기록이 사라졌을 수 있어요.</p>
            <button className="btn" onClick={() => onFinish(null)}>
              기록 지우기
            </button>
          </section>
        ) : (
          <p className="empty">불러오는 중…</p>
        )
      ) : job.status === 'running' ? (
        <div className="lesson-running">
          <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={stageOfGame(game)} mood="normal" size={150} className="idle" />
          <div>
            <p className="big-line">
              {game.name}이(가) 과제를 하고 있어요 <span className="dots" />
            </p>
            <p className="phase">
              {job.phase} · {formatDuration(job.elapsedMs)}
            </p>
            <p className="lesson-task">{job.lesson.task}</p>
            <p className="hint">Hermes가 실제로 도구를 써서 수행하는 중이라 몇 분 걸릴 수 있어요. 창을 닫아도 수업은 계속돼요.</p>
          </div>
        </div>
      ) : (
        <div className="lesson-result pop">
          <p className={`result-banner ${result?.success ? 'ok' : 'no'}`}>
            {result?.success ? `🎉 통과! +${lessonReward(job.lesson.difficulty)}C` : '😢 이번 수업은 실패했어요'}
            <small> · {formatDuration(job.elapsedMs)}</small>
          </p>
          {!result?.success && result?.reason && <p className="error">{result.reason}</p>}

          <section className="book-section">
            <h3>실제로 배운 것</h3>
            {learned && (learned.newSkills.length || learned.improvedSkills.length || learned.newMemories.length || learned.newUserMemories.length) ? (
              <ul className="notes">
                {learned.newSkills.map((s) => (
                  <li key={`n-${s.name}`}>
                    ✨ 새 스킬 <code>{s.name}</code> <small>({DOMAIN_LABEL[domainOfCategory(s.category)]})</small> {s.description}
                  </li>
                ))}
                {learned.improvedSkills.map((s) => (
                  <li key={`i-${s.name}`}>
                    🔧 스킬 개선 <code>{s.name}</code>
                  </li>
                ))}
                {learned.newMemories.map((m) => (
                  <li key={`m-${m}`}>🧠 기억: {m}</li>
                ))}
                {learned.newUserMemories.map((m) => (
                  <li key={`u-${m}`}>💌 보호자에 대한 기억: {m}</li>
                ))}
              </ul>
            ) : (
              <p className="empty">새로 남긴 스킬이나 기억이 없어요. 경험치는 오르지 않았어요.</p>
            )}
          </section>

          {result?.usage && (
            <section className="book-section">
              <h3>이번 수업 사용량</h3>
              <p className="usage-line">
                <span>🔋 {formatTokens(result.usage.totalTokens)} 토큰</span>
                <span>📞 AI 호출 {result.usage.apiCalls ?? '?'}회</span>
                {result.usage.cacheReadTokens ? <span>♻️ 재사용 {formatTokens(result.usage.cacheReadTokens)}</span> : null}
                {result.settings && (
                  <span>
                    🧰 {result.settings.toolsets.join('·')} · 추론 {result.settings.reasoning}
                    {result.settings.sandbox === 'docker' ? ' · 격리' : ''}
                  </span>
                )}
              </p>
            </section>
          )}
          {!!result?.files?.length && (
            <section className="book-section">
              <h3>결과물</h3>
              <p className="hint">
                {result.workdir}: {result.files.join(', ')}
              </p>
            </section>
          )}
          {result?.text && (
            <details className="soul">
              <summary>{game.name}의 수업 보고 전문</summary>
              <pre>{result.text}</pre>
            </details>
          )}
          <footer className="modal-foot center">
            <button className="btn primary" onClick={() => onFinish(job)}>
              확인
            </button>
          </footer>
        </div>
      )}
    </Modal>
  )
}
