import type { GameState, Snapshot } from '../game/types'
import { SKILL_STATS } from '../game/types'
import type { Growth } from '../game/growth'
import { CAREER_SWITCH, STAGE_NAME, statIcon, statLabel } from '../game/growth'
import { Bar } from './ui'

interface Props {
  game: GameState
  growth: Growth
  snapshot?: Snapshot
  refreshing: boolean
  onRefresh: () => void
  /** 청년이면 독립 증서를 다시 볼 수 있다 */
  onDiploma?: () => void
}

export function GrowthPanel({ game, growth, snapshot, refreshing, onRefresh, onDiploma }: Props) {
  const span = (growth.nextStageXp ?? growth.xp + 1) - growth.stageFloor
  // 해 본 적 있는 능력만 막대로, 0인 것은 한 줄로 접는다 (빈 막대 7개가 늘어서지 않게)
  const tried = SKILL_STATS.filter((k) => growth.stats[k] > 0 || growth.verified[k])
  const untried = SKILL_STATS.filter((k) => !tried.includes(k))
  return (
    <aside className="frame stat-panel">
      <div className="job-card">
        <span className="job-icon">{growth.job.icon}</span>
        <div>
          <p className="job-kicker">요즘 모습</p>
          <h3>{growth.job.title}</h3>
          <p className="hint">{growth.job.desc}</p>
        </div>
      </div>
      {growth.rival && (
        <p className="hint rival-line" title="직업은 쉽게 바뀌지 않아요. 새 분야가 채점·평가로 여러 번 확인되고 지금 직업보다 뚜렷이 앞서야 바뀌어요.">
          {statIcon[growth.rival.stat]} {statLabel[growth.rival.stat]} 실력이 따라오고 있어요 · 직업이 바뀌려면 확인 {CAREER_SWITCH.verified}번(지금 {growth.rival.verified}번)과 {CAREER_SWITCH.lead}점 넘는 차이가 필요해요
        </p>
      )}
      {game.curriculum && (
        <p className="goal-line">
          <span title="집사와 정한 바라는 모습에 얼마나 가까워졌는지">
            🎯 <strong>{game.curriculum.goal.job}</strong>
            {growth.goalMatch !== null && <small> · {growth.goalMatch}% 닮았어요</small>}
          </span>
        </p>
      )}

      <div className="stage-line">
        <b>
          {STAGE_NAME[growth.stage]}
          {game.bornAt && <small className="age"> · 태어난 지 {Math.max(1, Math.ceil((Date.now() - game.bornAt) / 86_400_000))}일째</small>}
        </b>
        <small>
          {growth.nextStageXp ? (
            `다음 성장까지 ${growth.nextStageXp - growth.xp}`
          ) : onDiploma ? (
            <button className="link" onClick={onDiploma}>
              🎓 독립 증서
            </button>
          ) : (
            '다 자랐어요'
          )}
        </small>
      </div>
      <Bar value={growth.xp - growth.stageFloor} max={span} tone="xp" />

      <h3 className="panel-title" title="시험·채점·보호자 평가로 확인된 만큼만 올라요. 아직 확인 전인 능력은 25까지만 차요.">
        능력
      </h3>
      <ul className="stat-list">
        {tried.map((k) => (
          <li key={k} className={growth.verified[k] ? 'verified' : 'unverified'} title={growth.verified[k] ? `시험·채점으로 ${growth.verified[k]}번 확인했어요` : '아직 시험으로 확인하기 전이에요'}>
            <span className="stat-name">
              {statIcon[k]} {statLabel[k]}
            </span>
            <Bar value={growth.stats[k]} max={100} tone={k} />
            <span className="stat-val">
              {Math.round(growth.stats[k])}
              {!!growth.verified[k] && <i className="stat-star">★</i>}
            </span>
          </li>
        ))}
      </ul>
      {!!untried.length && <p className="hint untried">아직 안 해 본 것 · {untried.map((k) => statLabel[k]).join(', ')}</p>}

      <div className="heart-row">
        <span title="대화와 보호자에 대한 기억이 쌓일수록 올라요">🤝 유대 <b>{growth.stats.bond}</b></span>
        <span title="수업이 잘 되면 오르고, 잘 안 되면 내려가요">🌤️ 기분 <b>{growth.stats.mood}</b></span>
      </div>

      <p className="skill-line">
        스스로 익힌 스킬 <b>{growth.learnedCount}</b> · 기억 <b>{growth.memoryCount}</b>
        {growth.traits.length ? ` · ${growth.traits.join(', ')}` : ''}
      </p>
      <p className="hint sync">
        <button className="link" onClick={onRefresh} disabled={refreshing} title={snapshot ? `마지막 확인 ${new Date(snapshot.at).toLocaleTimeString('ko-KR')}` : ''}>
          {refreshing ? '살펴보는 중…' : '↻ 다시 살펴보기'}
        </button>
      </p>
    </aside>
  )
}
