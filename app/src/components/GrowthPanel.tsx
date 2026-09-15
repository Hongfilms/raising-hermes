import type { GameState, Snapshot } from '../game/types'
import { SKILL_STATS } from '../game/types'
import type { Growth } from '../game/growth'
import { STAGE_NAME, statIcon, statLabel } from '../game/growth'
import { Bar } from './ui'

interface Props {
  game: GameState
  growth: Growth
  snapshot?: Snapshot
  refreshing: boolean
  onRefresh: () => void
}

export function GrowthPanel({ game, growth, snapshot, refreshing, onRefresh }: Props) {
  const span = (growth.nextStageXp ?? growth.xp + 1) - growth.stageFloor
  return (
    <aside className="frame stat-panel">
      <div className="job-card">
        <span className="job-icon">{growth.job.icon}</span>
        <div>
          <p className="job-kicker">지금 드러난 직업</p>
          <h3>{growth.job.title}</h3>
          <p className="hint">{growth.job.desc}</p>
        </div>
      </div>
      {game.curriculum && (
        <p className="goal-line">
          🎯 바라는 모습: <strong>{game.curriculum.goal.job}</strong>
          {growth.goalMatch !== null && <> · 닮은 정도 {growth.goalMatch}%</>}
        </p>
      )}

      <h3 className="panel-title">
        {STAGE_NAME[growth.stage]} <small>경험치 {growth.xp}</small>
      </h3>
      <Bar value={growth.xp - growth.stageFloor} max={span} tone="xp" />
      <p className="hint">{growth.nextStageXp ? `다음 성장까지 ${growth.nextStageXp - growth.xp}` : '다 자랐어요!'}</p>

      <h3 className="panel-title">
        능력치 <small>집사 채점·보호자 평가 기준 (미검증은 최대 25)</small>
      </h3>
      <ul className="stat-list">
        {SKILL_STATS.map((k) => (
          <li key={k}>
            <span className="stat-name">
              {statIcon[k]} {statLabel[k]}
            </span>
            <Bar value={growth.stats[k]} max={100} tone={k} />
            <span className="stat-val">{Math.round(growth.stats[k])}</span>
            <span className={`stat-tier ${growth.verified[k] ? 'verified' : ''}`} title={growth.verified[k] ? `채점을 거친 수업 ${growth.verified[k]}회` : '아직 채점으로 확인하지 않았어요'}>
              {growth.verified[k] ? `✓ ${growth.verified[k]}회` : '미검증'}
            </span>
          </li>
        ))}
        <li>
          <span className="stat-name">🤝 유대</span>
          <Bar value={growth.stats.bond} max={100} tone="bond" />
          <span className="stat-val">{growth.stats.bond}</span>
          <span className="stat-tier" />
        </li>
        <li>
          <span className="stat-name">🌤️ 기분</span>
          <Bar value={growth.stats.mood} max={100} tone="stamina" />
          <span className="stat-val">{growth.stats.mood}</span>
          <span className="stat-tier" />
        </li>
      </ul>

      <p className="skill-line">
        <strong>
          스스로 익힌 스킬 {growth.learnedCount}개 · 기억 {growth.memoryCount}개
        </strong>
        {growth.traits.length ? ` · ${growth.traits.join(', ')}` : ''}
      </p>
      <p className="hint sync">
        {snapshot ? `Hermes 기록 확인 ${new Date(snapshot.at).toLocaleTimeString('ko-KR')}` : '아직 Hermes 기록을 읽지 않았어요'}{' '}
        <button className="link" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? '읽는 중…' : '새로고침'}
        </button>
      </p>
    </aside>
  )
}
