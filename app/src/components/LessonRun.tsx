import { josa } from '../game/josa'
import { useEffect, useState } from 'react'
import type { Grade, GameState, GuardianReview, Learned, LessonJob, Snapshot } from '../game/types'
import { bridge } from '../agent/bridge'
import { domainOfCategory, DOMAIN_LABEL } from '../game/growth'
import { lessonReward } from '../game/state'
import { stageOfGame } from './stage'
import { HermesSprite } from './HermesSprite'
import { LessonFiles } from './FileViewer'
import { formatDuration, formatTokens } from './labels'
import { Bar, Modal } from './ui'

const PASS_SCORE = 60

interface Props {
  game: GameState
  jobId: string
  onFinish: (job: LessonJob | null, review?: GuardianReview, trainedAfter?: Snapshot) => void
  onHide: () => void
}

function LearnedList({ learned, empty }: { learned?: Learned; empty: string }) {
  if (!learned || !(learned.newSkills.length || learned.improvedSkills.length || learned.newMemories.length || learned.newUserMemories.length)) {
    return <p className="empty">{empty}</p>
  }
  return (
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
  )
}

function GradeCard({ grade }: { grade: Grade }) {
  if (grade.score == null) {
    return <p className="hint">📝 집사가 채점하지 못했어요{grade.error ? `: ${grade.error}` : ''}. 에이전트의 보고만으로 판정했어요.</p>
  }
  const tone = grade.score >= 80 ? 'great' : grade.score >= PASS_SCORE ? 'ok' : 'low'
  return (
    <section className="book-section grade-card">
      <h3>
        📝 집사 채점{' '}
        <span className={`grade-score ${tone}`}>
          {grade.score}점 · {grade.verdict}
        </span>
      </h3>
      {grade.summary && <p className="grade-summary">{grade.summary}</p>}
      <ul className="criteria">
        {grade.criteria?.map((c) => (
          <li key={c.name}>
            <span className="crit-name">{c.name}</span>
            <Bar value={c.score ?? 0} max={100} tone={(c.score ?? 0) >= PASS_SCORE ? 'stamina' : 'stress'} />
            <span className="stat-val">{c.score ?? '?'}</span>
            {c.comment && <small className="crit-comment">{c.comment}</small>}
          </li>
        ))}
      </ul>
      {!!grade.links?.found && (
        <p className="hint">
          🔗 결과물 속 링크 {grade.links.found}개 중 {grade.links.checked}개에 직접 접속: 열림 {grade.links.alive} · 접속 제한 {grade.links.blocked} · 끊김 {grade.links.dead.length}
        </p>
      )}
      <div className="grade-notes">
        {!!grade.strengths?.length && (
          <div>
            <strong>잘한 점</strong>
            <ul className="notes">{grade.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        )}
        {!!grade.improvements?.length && (
          <div>
            <strong>고칠 점</strong>
            <ul className="notes">{grade.improvements.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        )}
      </div>
      {!!grade.tokens && <p className="hint">채점 비용 🔋 {formatTokens(grade.tokens)} 토큰</p>}
    </section>
  )
}

export function LessonRun({ game, jobId, onFinish, onHide }: Props) {
  const [job, setJob] = useState<LessonJob>()
  const [error, setError] = useState('')
  const [verdict, setVerdict] = useState<'good' | 'bad' | null>(null)
  const [comment, setComment] = useState('')
  const [training, setTraining] = useState(false)
  const [trained, setTrained] = useState<{ ok: boolean; learned: Learned; tokens: number; after: Snapshot; error: string | null }>()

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

  const teach = async () => {
    if (!job?.result || !verdict) return
    setTraining(true)
    setError('')
    try {
      setTrained(await bridge.feedback(game.profile, job.lesson, job.result.grade, verdict, comment.trim(), game.guardianTitle))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTraining(false)
    }
  }

  const finish = () => {
    if (!job) return
    const review: GuardianReview | undefined = verdict
      ? { verdict, comment: comment.trim(), at: Date.now(), trained: trained ? { ok: trained.ok, learned: trained.learned, tokens: trained.tokens } : undefined }
      : undefined
    onFinish(job, review, trained?.after)
  }

  const result = job?.result
  const done = job && job.status !== 'running'
  const isWork = job?.lesson.source === 'work'
  const isExam = job?.lesson.source === 'exam'

  return (
    <Modal title={isExam ? `📊 ${job?.lesson.title}` : `${isWork ? '📮 맡긴 일' : '📖 수업'}: ${job?.lesson.title ?? '불러오는 중'}`} onClose={done ? undefined : onHide} wide>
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
              {josa(game.name, '이', '가')} {isExam ? '시험을 보고' : isWork ? '맡긴 일을 하고' : '과제를 하고'} 있어요 <span className="dots" />
            </p>
            <p className="phase">
              {job.phase} · {formatDuration(job.elapsedMs)}
            </p>
            <p className="lesson-task">{job.lesson.task}</p>
            <p className="hint">
              {isExam
                ? '같은 문제·같은 기준으로 보는 실력 시험이에요. 시험 중엔 기억을 남기지 않고, 끝나면 집사가 채점해 성장 곡선에 점을 찍어요. 창을 닫아도 계속돼요.'
                : isWork
                ? `Hermes가 격리된 작업 방에서 실제로 도구를 써서 해내요. 끝나면 ${game.guardianTitle}의 👍/👎가 곧 점수예요. 창을 닫아도 계속돼요.`
                : 'Hermes가 격리된 수업 방에서 실제로 도구를 써서 수행하고, 끝나면 집사가 결과물을 채점해요. 창을 닫아도 계속돼요.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="lesson-result pop">
          <p className={`result-banner ${result?.success ? 'ok' : 'no'}`}>
            {isExam ? `📊 ${result?.grade?.score ?? '?'}점${result?.grade?.verdict ? ` · ${result.grade.verdict}` : ''}` : result?.success ? `🎉 ${isWork ? '다 했어요' : '통과'}! +${lessonReward(job.lesson.difficulty, result.grade?.score)}C` : isWork ? '😢 이번 일은 끝내지 못했어요' : '😢 이번 수업은 통과하지 못했어요'}
            <small> · {formatDuration(job.elapsedMs)}</small>
          </p>
          {!result?.success && result?.reason && <p className="error">{result.reason}</p>}

          {result?.grade && <GradeCard grade={result.grade} />}

          {!isExam && (
            <section className="book-section">
              <h3>실제로 배운 것</h3>
              <LearnedList learned={result?.learned} empty="새로 남긴 스킬이나 기억이 없어요." />
            </section>
          )}

          {result && !isExam && (
            <section className="book-section guardian-review">
              <h3>🧑‍🏫 {game.guardianTitle}의 평가 — 직접 가르치기</h3>
              <p className="hint">
                {isWork
                  ? `이 일은 집사가 채점하지 않아요. ${game.guardianTitle}의 👍/👎가 곧 점수라서, 평가해야 능력치에 반영돼요.`
                  : `집사 채점은 참고예요. ${game.name}에게 가장 중요한 기준은 ${game.guardianTitle}의 판단이에요. 평가는 능력치에도 반영돼요.`}
              </p>
              <div className="verdict-buttons">
                <button className={`btn ${verdict === 'good' ? 'primary' : ''}`} disabled={!!trained} onClick={() => setVerdict('good')}>
                  👍 좋았어요
                </button>
                <button className={`btn ${verdict === 'bad' ? 'primary' : ''}`} disabled={!!trained} onClick={() => setVerdict('bad')}>
                  👎 아쉬워요
                </button>
              </div>
              {verdict && !trained && (
                <>
                  <textarea
                    rows={2}
                    value={comment}
                    maxLength={500}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={verdict === 'good' ? '예: 출처를 문장마다 달아 준 게 좋았어. 다음에도 그렇게 해줘.' : '예: 너무 길어. 핵심만 3줄로 정리해줘.'}
                  />
                  <button className="btn" disabled={training} onClick={() => void teach()}>
                    {training ? `${josa(game.name, '이', '가')} 스킬을 고치는 중…` : '🧑‍🏫 이 피드백으로 가르치기 (약 2~3만 토큰)'}
                  </button>
                </>
              )}
              {trained && (
                <div className="pop">
                  <p className={trained.ok ? 'ok-line' : 'error'}>
                    {trained.ok ? `✅ ${josa(game.name, '이', '가')} 피드백을 반영했어요` : `반영하지 못했어요${trained.error ? `: ${trained.error}` : ''}`} · 🔋 {formatTokens(trained.tokens)}
                  </p>
                  <LearnedList learned={trained.learned} empty="스킬이나 기억에 달라진 점이 없어요." />
                </div>
              )}
              {error && <p className="error">{error}</p>}
            </section>
          )}

          {result?.usage && (
            <section className="book-section">
              <h3>{isExam ? '이번 시험 사용량' : isWork ? '이번 일 사용량' : '이번 수업 사용량'}</h3>
              <p className="usage-line">
                <span>🔋 {formatTokens(result.usage.totalTokens)} 토큰</span>
                <span>📞 AI 호출 {result.usage.apiCalls ?? '?'}회</span>
                {result.quota && (
                  <span>
                    ⚡ 체력 {Object.entries(result.quota).map(([k, v]) => `${k === 'weekly' ? '이번 주' : k === 'daily' ? '오늘 예산' : '5시간'} -${v}%`).join(' · ')}
                  </span>
                )}
                {result.web && <span title="웹 조사 경계 안에서 얼마나 썼는지 주민이 스스로 적은 것">🌐 웹: {result.web}</span>}
                {result.settings?.model && <span>🧠 {result.settings.model}</span>}
                {result.settings && (
                  <span>
                    🧰 {result.settings.toolsets.join('·')} · 추론 {result.settings.reasoning}
                    {result.settings.sandbox === 'docker' ? ' · 격리' : ''}
                  </span>
                )}
              </p>
            </section>
          )}
          {result && (
            <section className="book-section">
              <h3>📄 결과물</h3>
              <LessonFiles profile={game.profile} lessonId={job.lesson.id} />
            </section>
          )}
          {result?.text && (
            <details className="soul">
              <summary>{game.name}의 {isExam ? '시험' : isWork ? '작업' : '수업'} 보고 전문</summary>
              <pre>{result.text}</pre>
            </details>
          )}
          <footer className="modal-foot center">
            <button className="btn primary" disabled={training} onClick={finish}>
              확인
            </button>
          </footer>
        </div>
      )}
    </Modal>
  )
}
