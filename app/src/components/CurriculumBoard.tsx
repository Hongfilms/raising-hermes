import { josa } from '../game/josa'
import { Fragment, useState } from 'react'
import type { GameState, Lesson } from '../game/types'
import { bridge } from '../agent/bridge'
import { LESSON_LIBRARY } from '../game/data/lessonLibrary'
import { addLessons, lessonReward } from '../game/state'
import { updateResident } from '../game/residentUpdate'
import { DOMAIN_ICON, DOMAIN_LABEL } from '../game/growth'
import { formatTokens } from './labels'
import { LessonFiles } from './FileViewer'
import { Modal } from './ui'

type Update = (fn: (g: GameState) => GameState) => void

interface Props {
  game: GameState
  running: boolean
  onStart: (lesson: Lesson) => void
  onRetest: (lesson: Lesson) => void
  imageEnabled: boolean
  onEnableImage: () => void
  onUpdate: Update
  onButler: () => void
  onClose: () => void
}

const STATUS = { todo: '대기', done: '통과', failed: '다시 도전' } as const

export function CurriculumBoard({ game, running, onStart, onRetest, imageEnabled, onEnableImage, onUpdate, onButler, onClose }: Props) {
  const [tab, setTab] = useState<'curriculum' | 'library'>('curriculum')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState<Lesson | null>(null)
  const [comparing, setComparing] = useState<Lesson | null>(null)
  // 📎 보호자가 수업에 붙인 자료 (수업마다) — 시작할 때 수업 폴더의 reference.md로 들어간다
  const [refs, setRefs] = useState<Record<string, string>>({})

  const attachFiles = async (lessonId: string, files: FileList | null) => {
    if (!files?.length) return
    const parts: string[] = []
    for (const f of [...files].slice(0, 5)) {
      if (f.size > 200_000) {
        parts.push(`# ${f.name}\n(파일이 너무 커서 앞부분만 넣었어요)\n${(await f.text()).slice(0, 8000)}`)
        continue
      }
      parts.push(`# ${f.name}\n${await f.text()}`)
    }
    setRefs((r) => ({ ...r, [lessonId]: [r[lessonId], ...parts].filter(Boolean).join('\n\n').slice(0, 20_000) }))
  }
  const lessons = game.curriculum?.lessons ?? []
  const order = { failed: 0, todo: 1, done: 2 }
  const sorted = [...lessons].sort((a, b) => order[a.status ?? 'todo'] - order[b.status ?? 'todo'])

  const moreFromButler = async () => {
    setBusy(true)
    setError('')
    const profile = game.profile
    try {
      const c = await bridge.curriculum(game.butlerChat, game.guardianTitle, game.name, lessons, 3)
      updateResident(profile, onUpdate, (g) => addLessons(g, c.lessons, 'butler'))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const LessonCard = ({ lesson, inLibrary }: { lesson: Lesson; inLibrary?: boolean }) => {
    const status = lesson.status ?? 'todo'
    // 앞 수업 결과물을 재료로 쓰는 수업인데 앞 수업을 아직 안 했으면 미리 알려 준다
    const idx = lessons.findIndex((l) => l.id === lesson.id)
    const prev = idx > 0 ? lessons[idx - 1] : null
    const needsMaterial = /자료|보고서|폴더|초안|목록|결과물|원문/.test(lesson.task)
    const prevMissing = !inLibrary && status !== 'done' && needsMaterial && prev && prev.status !== 'done'
    const ref = refs[lesson.id] ?? ''
    return (
      <article className={`lesson ${inLibrary ? '' : status}`}>
        <header className="lesson-head">
          <span className="act-icon">{DOMAIN_ICON[lesson.domain]}</span>
          <span className="act-name">{lesson.title}</span>
          {!inLibrary && lesson.result?.grade?.score != null && (
            <span className={`badge ${lesson.result.grade.score >= 80 ? 'great' : lesson.result.grade.score >= 60 ? 'success' : 'fail'}`}>📝 {lesson.result.grade.score}점</span>
          )}
          {!inLibrary && lesson.result?.guardian && <span title={lesson.result.guardian.comment}>{lesson.result.guardian.verdict === 'good' ? '👍' : '👎'}</span>}
          {!inLibrary && <span className={`badge ${status === 'done' ? 'success' : status === 'failed' ? 'fail' : ''}`}>{STATUS[status]}</span>}
        </header>
        <p className="hint">
          {DOMAIN_LABEL[lesson.domain]} · 난이도 {'★'.repeat(lesson.difficulty)} · 보상 {lessonReward(lesson.difficulty)}C
          {lesson.attempts ? ` · ${lesson.attempts}번 수업함` : ''}
          {lesson.result?.usage?.totalTokens ? ` · 지난번 🔋${formatTokens(lesson.result.usage.totalTokens)}` : ''}
        </p>
        {lesson.why && <p className="lesson-why">{lesson.why}</p>}
        {lesson.domain === 'art' && !imageEnabled && (
          <p className="art-hint">
            🎨 AI 그림 도구가 꺼져 있어서 지금은 코드(SVG)로 그려요.{' '}
            <button className="link" onClick={onEnableImage}>
              그림 도구 켜기
            </button>
          </p>
        )}
        <details>
          <summary>실제 과제 보기</summary>
          <p className="lesson-task">{lesson.task}</p>
          <p className="hint">익힐 스킬 이름: <code>{lesson.skillName}</code></p>
        </details>
        {!inLibrary && status === 'failed' && lesson.result?.reason && <p className="error">지난 실패: {lesson.result.reason}</p>}
        {prevMissing && (
          <p className="art-hint">
            💡 앞 수업 「{prev!.title}」의 결과물을 재료로 쓰는 수업이에요. 앞 수업을 먼저 하면 더 좋아요. 그냥 시작해도 {josa(game.name, '이', '가')} 연습 재료를 스스로 준비해요.
          </p>
        )}
        {!inLibrary && (
          <details className="lesson-attach" open={!!ref}>
            <summary>📎 자료 붙이기 (선택){ref ? ` · ${ref.length.toLocaleString()}자 붙임` : ''}</summary>
            <p className="hint">쓰게 하고 싶은 글이 있으면 붙여 넣거나 파일을 고르세요 (txt·md·csv, 5개까지). 폴더를 만질 필요 없어요.</p>
            <textarea
              rows={4}
              maxLength={20_000}
              value={ref}
              onChange={(e) => setRefs((r) => ({ ...r, [lesson.id]: e.target.value }))}
              placeholder="예: 참고할 기사 본문, 메모, 표 등을 그대로 붙여 넣기"
              aria-label="수업에 쓸 자료"
            />
            <div className="review-actions">
              <label className="btn small ghost">
                📂 파일 고르기
                <input type="file" multiple accept=".txt,.md,.csv,.json,.tsv,text/*" hidden onChange={(e) => void attachFiles(lesson.id, e.target.files)} />
              </label>
              {ref && (
                <button className="btn small ghost" onClick={() => setRefs((r) => ({ ...r, [lesson.id]: '' }))}>
                  비우기
                </button>
              )}
            </div>
          </details>
        )}
        <footer className="lesson-foot">
          {inLibrary ? (
            <button
              className="btn small"
              onClick={() => {
                onUpdate((g) => addLessons(g, [{ ...lesson, id: `${lesson.id}-${Date.now().toString(36)}` }], 'library'))
                setTab('curriculum')
              }}
            >
              커리큘럼에 넣기
            </button>
          ) : (
            <>
              {lesson.retestOf && !!lesson.attempts && (
                <button className="btn small ghost" onClick={() => setComparing(lesson)}>
                  ↔️ 처음과 비교
                </button>
              )}
              {!!lesson.attempts && (
                <button className="btn small ghost" onClick={() => setViewing(lesson)}>
                  📄 결과물 보기
                </button>
              )}
              {status === 'done' && (
                <button className="btn small" disabled={running} title="같은 스킬이 다른 주제에서도 통하는지 새 과제로 확인해요" onClick={() => onRetest(lesson)}>
                  🔁 재시험
                </button>
              )}
              <button className="btn small primary" disabled={running} onClick={() => onStart(ref.trim() ? { ...lesson, reference: ref.trim() } : lesson)}>
                {status === 'done' ? '한 번 더 (스킬 다듬기)' : status === 'failed' ? '다시 도전' : '수업 시작'}
              </button>
            </>
          )}
        </footer>
      </article>
    )
  }

  return (
    <Modal title="📚 수업" onClose={onClose} wide>
      <div className="shop-head">
        <div className="tabs">
          <button className={`tab ${tab === 'curriculum' ? 'on' : ''}`} onClick={() => setTab('curriculum')}>
            내 커리큘럼 {lessons.length ? `(${lessons.filter((l) => l.status === 'done').length}/${lessons.length})` : ''}
          </button>
          <button className={`tab ${tab === 'library' ? 'on' : ''}`} onClick={() => setTab('library')}>
            추가 수업 고르기
          </button>
        </div>
        {running && <span className="pill live">📖 지금 수업 중</span>}
      </div>
      <p className="hint">수업은 {josa(game.name, '이', '가')} 전용 프로필의 수업 폴더 안에서 실제로 수행하는 과제예요. 해내면서 스스로 스킬과 기억을 남기면 그만큼 자라요.</p>
      {error && <p className="error">{error}</p>}

      {tab === 'curriculum' ? (
        lessons.length === 0 ? (
          <div className="empty">
            <p>아직 커리큘럼이 없어요. 집사와 상담해서 {josa(game.name, '이', '가')} 어떤 모습으로 자라면 좋을지 정해 보세요.</p>
            <button className="btn primary" onClick={onButler}>
              🎩 집사와 상담하기
            </button>
          </div>
        ) : (
          <>
            {game.curriculum && (
              <p className="goal-line">
                🎯 <strong>{game.curriculum.goal.job}</strong> {game.curriculum.goal.summary}
              </p>
            )}
            <div className="lesson-grid">
              {sorted.map((l) => (
                <Fragment key={l.id}>{LessonCard({ lesson: l })}</Fragment>
              ))}
            </div>
            <footer className="modal-foot">
              <button className="btn ghost" onClick={onButler}>
                🎩 집사와 다시 상담
              </button>
              <button className="btn" disabled={busy || !game.butlerChat.length} onClick={() => void moreFromButler()}>
                {busy ? '집사가 고민 중…' : '집사에게 다음 수업 3개 받기'}
              </button>
            </footer>
          </>
        )
      ) : (
        <div className="lesson-grid">
          {LESSON_LIBRARY.map((l) => (
            <Fragment key={l.skillName}>{LessonCard({ lesson: { ...l, id: `lib-${l.skillName}` }, inLibrary: true })}</Fragment>
          ))}
        </div>
      )}
      {viewing && (
        <Modal title={`📄 ${viewing.title} — 결과물`} onClose={() => setViewing(null)} wide>
          <LessonFiles profile={game.profile} lessonId={viewing.id} />
        </Modal>
      )}
      {comparing && (
        <Modal title="↔️ 처음 수업과 재시험 비교 — 얼마나 자랐을까?" onClose={() => setComparing(null)} wide>
          {(() => {
            const original = lessons.find((l) => l.id === comparing.retestOf)
            const score = (l?: Lesson) => (l?.result?.grade?.score != null ? `📝 ${l.result.grade.score}점` : '채점 없음')
            return (
              <div className="compare-grid">
                <section>
                  <h3>처음 · {original?.title ?? '원래 수업'}</h3>
                  <p className="hint">{score(original)}</p>
                  {original ? <LessonFiles profile={game.profile} lessonId={original.id} /> : <p className="empty">원래 수업 기록이 없어요.</p>}
                </section>
                <section>
                  <h3>재시험 · {comparing.title}</h3>
                  <p className="hint">{score(comparing)}</p>
                  <LessonFiles profile={game.profile} lessonId={comparing.id} />
                </section>
              </div>
            )
          })()}
        </Modal>
      )}
    </Modal>
  )
}
