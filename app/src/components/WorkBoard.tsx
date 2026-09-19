import { josa } from '../game/josa'
import { useState } from 'react'
import type { Domain, GameState, Lesson } from '../game/types'
import { DOMAIN_ICON, DOMAIN_LABEL, DOMAINS } from '../game/growth'
import { lessonReward } from '../game/state'
import { LessonFiles } from './FileViewer'
import { formatTokens } from './labels'
import { Modal } from './ui'

const LEVELS = [
  { value: 1, label: '가볍게', hint: '짧은 정리·간단한 글' },
  { value: 2, label: '보통', hint: '조사하거나 여러 단계가 필요한 일' },
  { value: 3, label: '공들여', hint: '길고 꼼꼼해야 하는 일 (사용량이 더 들어요)' },
]

/** 요청 내용으로 분야를 짐작한다 (보호자가 바꿀 수 있다) */
export function guessDomain(text: string): Domain {
  const rules: [RegExp, Domain][] = [
    [/그림|그려|일러스트|이미지|디자인|로고|포스터|캐릭터/, 'art'],
    [/코드|코딩|스크립트|프로그램|함수|자동화|엑셀 ?수식|파이썬|자바스크립트|버그/, 'coding'],
    [/조사|찾아|검색|알아봐|비교|리서치|최신|추천해|정보/, 'research'],
    [/위로|고민|상담|답장|사과|감사 인사|마음|편지/, 'empathy'],
    [/사기|보안|개인정보|안전한지|위험한지|피싱/, 'trust'],
    [/계획|일정|정리해|할 ?일|체크리스트|순서|로드맵|준비물/, 'planning'],
  ]
  return rules.find(([re]) => re.test(text))?.[1] ?? 'writing'
}

interface Props {
  game: GameState
  running: boolean
  imageEnabled: boolean
  onStart: (work: Lesson) => void
  onReview: (work: Lesson, verdict: 'good' | 'bad') => void
  onEnableImage: () => void
  onClose: () => void
}

/** 📮 보호자가 실제로 필요한 일을 맡기고, 👍/👎로 평가한다 — 수업보다 성장에 크게 반영된다 */
export function WorkBoard({ game, running, imageEnabled, onStart, onReview, onEnableImage, onClose }: Props) {
  const [task, setTask] = useState('')
  const [domain, setDomain] = useState<Domain | null>(null)
  const [difficulty, setDifficulty] = useState(2)
  const [reference, setReference] = useState('')
  const [viewing, setViewing] = useState<Lesson | null>(null)
  const works = game.works ?? []
  const guessed = guessDomain(task)
  const picked = domain ?? guessed

  const submit = () => {
    const text = task.trim()
    if (!text || running) return
    const firstLine = text.split('\n')[0]
    onStart({
      id: `work-${Date.now().toString(36)}`,
      title: firstLine.length > 32 ? `${firstLine.slice(0, 32)}…` : firstLine,
      domain: picked,
      difficulty,
      task: text,
      skillName: `omh-guardian-${picked}`,
      why: `${josa(game.guardianTitle, '이', '가')} 맡긴 진짜 일`,
      source: 'work',
      ...(reference.trim() ? { reference: reference.trim() } : {}),
    })
  }

  return (
    <Modal title="📮 일 맡기기" onClose={onClose} wide>
      <p className="hint">
        {game.name}에게 실제로 필요한 일을 맡겨 보세요. 끝나면 {game.guardianTitle}의 👍/👎가 곧 점수예요 — 수업보다 성장에 더 크게 반영되고, {game.guardianTitle} 맞춤 요령이
        분야별 스킬로 쌓여요.
      </p>
      <section className="book-section work-form">
        <textarea
          rows={4}
          value={task}
          maxLength={4000}
          onChange={(e) => setTask(e.target.value)}
          placeholder="예: 다음 주 제주 2박 3일 여행 일정을 표로 짜줘. 아이 둘이랑 가고, 렌터카 없이 버스로 다닐 거야."
          aria-label="맡길 일"
        />
        <details>
          <summary>📎 참고 자료 붙여넣기 (선택)</summary>
          <textarea
            rows={5}
            value={reference}
            maxLength={20000}
            onChange={(e) => setReference(e.target.value)}
            placeholder="요약할 글, 고칠 원고, 메모 등을 붙여 넣으면 작업 폴더에 reference.md로 넣어 줘요."
            aria-label="참고 자료"
          />
        </details>
        <div className="work-options">
          <label>
            분야
            <select value={domain ?? ''} onChange={(e) => setDomain((e.target.value || null) as Domain | null)}>
              <option value="">
                자동: {DOMAIN_ICON[guessed]} {DOMAIN_LABEL[guessed]}
              </option>
              {DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {DOMAIN_ICON[d]} {DOMAIN_LABEL[d]}
                </option>
              ))}
            </select>
          </label>
          <label>
            얼마나 공들일까요
            <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))}>
              {LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label} — {l.hint}
                </option>
              ))}
            </select>
          </label>
        </div>
        {picked === 'art' && !imageEnabled && (
          <p className="art-hint">
            🎨 AI 그림 도구가 꺼져 있어서 코드(SVG)로 그려요.{' '}
            <button className="link" onClick={onEnableImage}>
              그림 도구 켜기
            </button>
          </p>
        )}
        <footer className="modal-foot">
          <span className="hint">완료 보상 {lessonReward(difficulty)}C · 사용량은 일의 크기에 따라 달라요</span>
          <button className="btn primary" disabled={running || !task.trim()} onClick={submit}>
            {running ? '다른 일을 하는 중이에요' : `📮 ${game.name}에게 맡기기`}
          </button>
        </footer>
      </section>

      <section className="book-section">
        <h3>맡긴 일 ({works.length})</h3>
        {works.length === 0 ? (
          <p className="empty">아직 맡긴 일이 없어요.</p>
        ) : (
          <div className="lesson-grid">
            {works.map((w) => {
              const status = w.status ?? 'todo'
              return (
                <article key={w.id} className={`lesson ${status}`}>
                  <header className="lesson-head">
                    <span className="act-icon">{DOMAIN_ICON[w.domain]}</span>
                    <span className="act-name">{w.title}</span>
                    {w.result?.guardian && (
                      <span className="badge success" title={w.result.guardian.comment}>
                        {w.result.guardian.verdict === 'good' ? '👍 좋았어요' : '👎 아쉬워요'}
                      </span>
                    )}
                    <span className={`badge ${status === 'done' ? 'success' : status === 'failed' ? 'fail' : ''}`}>
                      {status === 'done' ? '끝냄' : status === 'failed' ? '못 끝냄' : '진행 전'}
                    </span>
                  </header>
                  <p className="hint">
                    {DOMAIN_LABEL[w.domain]} · {LEVELS.find((l) => l.value === w.difficulty)?.label ?? ''}
                    {w.result?.finishedAt ? ` · ${new Date(w.result.finishedAt).toLocaleDateString('ko-KR')}` : ''}
                    {w.result?.usage?.totalTokens ? ` · 🔋${formatTokens(w.result.usage.totalTokens)}` : ''}
                  </p>
                  <details>
                    <summary>맡긴 내용</summary>
                    <p className="lesson-task">{w.task}</p>
                  </details>
                  {status === 'failed' && w.result?.reason && <p className="error">{w.result.reason}</p>}
                  {status === 'done' && !w.result?.guardian && (
                    <div className="review-actions">
                      <small className="hint">아직 평가 전 — 평가해야 능력치에 반영돼요</small>
                      <button className="btn small" onClick={() => onReview(w, 'good')}>
                        👍
                      </button>
                      <button className="btn small" onClick={() => onReview(w, 'bad')}>
                        👎
                      </button>
                    </div>
                  )}
                  <footer className="lesson-foot">
                    {!!w.attempts && (
                      <button className="btn small ghost" onClick={() => setViewing(w)}>
                        📄 결과물 보기
                      </button>
                    )}
                    <button className="btn small" disabled={running} onClick={() => onStart(w)}>
                      🔁 다시 맡기기
                    </button>
                  </footer>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {viewing && (
        <Modal title={`📄 ${viewing.title} — 결과물`} onClose={() => setViewing(null)} wide>
          <LessonFiles profile={game.profile} lessonId={viewing.id} />
        </Modal>
      )}
    </Modal>
  )
}
