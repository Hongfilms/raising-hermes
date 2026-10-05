import { useState } from 'react'
import type { GameState, Look, RaceId, Stage } from '../game/types'
import { SKILL_STATS } from '../game/types'
import { RACES, HAIR_COLORS } from '../game/data/races'
import { STAGE_NAME, statIcon, statLabel, type Growth } from '../game/growth'
import { josa } from '../game/josa'
import type { NewGameOptions } from '../game/state'
import { art } from '../assets/art'
import { HermesSprite } from './HermesSprite'
import { Modal } from './ui'

export function TitleScreen({ hasSave, onNew, onContinue }: { hasSave: boolean; onNew: () => void; onContinue: () => void }) {
  const titleArt = art('title.png')
  return (
    <main className="title-screen">
      {titleArt && <img className="title-art" src={titleArt} alt="" />}
      <div className="title-card">
        <p className="title-kicker">내가 직접 훈련해 내 컴퓨터에서 사는 AI 에이전트</p>
        <h1 className="logo">
          오 나의 <span>헤르메스</span>
        </h1>
        <p className="logo-en">Oh My Hermes</p>
        {titleArt ? (
          <div className="title-spacer" />
        ) : (
          <div className="title-hero">
            <HermesSprite race="human" look="girl" hair={HAIR_COLORS[0]} stage={0} mood="happy" size={170} className="idle" />
          </div>
        )}
        <div className="title-actions">
          <button className="btn primary big" onClick={onNew}>
            🪽 새로 키우기
          </button>
          {hasSave && (
            <button className="btn big" onClick={onContinue}>
              📖 이어서 키우기
            </button>
          )}
        </div>
      </div>
    </main>
  )
}

const TITLES = ['아빠', '엄마', '보호자님', '주인님', '선생님']

export function Setup({ onStart, onBack }: { onStart: (o: Omit<NewGameOptions, 'profile'>) => void; onBack: () => void }) {
  const [name, setName] = useState('헤르')
  const [guardianTitle, setGuardianTitle] = useState('아빠')
  const [race, setRace] = useState<RaceId>('human')
  const [look, setLook] = useState<Look>('girl')
  const [hair, setHair] = useState(HAIR_COLORS[0])
  const [preview, setPreview] = useState<0 | 3>(0)

  return (
    <main className="setup">
      <header className="setup-head">
        <button className="btn ghost" onClick={onBack}>◀ 타이틀</button>
        <h1>새 헤르메스 맞이하기</h1>
      </header>

      <div className="setup-grid">
        <section className="frame setup-preview">
          <HermesSprite race={race} look={look} hair={hair} stage={preview} mood="happy" size={220} className="idle" />
          <div className="tabs center">
            <button className={`tab ${preview === 0 ? 'on' : ''}`} onClick={() => setPreview(0)}>갓난아기</button>
            <button className={`tab ${preview === 3 ? 'on' : ''}`} onClick={() => setPreview(3)}>다 컸을 때</button>
          </div>
          <p className="preview-name">
            {name || '이름 없음'} <small>· {RACES[race].name}</small>
          </p>
        </section>

        <section className="frame setup-form">
          <div className="field-row">
            <label>
              이름
              <input value={name} maxLength={10} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              나를 부르는 호칭
              <input list="titles" value={guardianTitle} maxLength={10} onChange={(e) => setGuardianTitle(e.target.value)} />
              <datalist id="titles">{TITLES.map((t) => <option key={t} value={t} />)}</datalist>
            </label>
          </div>

          <h3>종족 <small>— 외모와 말투의 색깔만 정해요. 능력은 실제 학습으로만 자라요</small></h3>
          <div className="choice-grid">
            {(Object.keys(RACES) as RaceId[]).map((id) => (
              <button key={id} className={`choice ${race === id ? 'on' : ''}`} onClick={() => setRace(id)}>
                <strong>{RACES[id].name}</strong>
                <small>{RACES[id].tagline}</small>
                <em>{RACES[id].flavor}</em>
              </button>
            ))}
          </div>

          <div className="field-row">
            <div>
              <h3>모습</h3>
              <div className="tabs">
                <button className={`tab ${look === 'girl' ? 'on' : ''}`} onClick={() => setLook('girl')}>소녀</button>
                <button className={`tab ${look === 'boy' ? 'on' : ''}`} onClick={() => setLook('boy')}>소년</button>
              </div>
            </div>
            <div>
              <h3>머리 색 <small>(그림 대신 SVG일 때)</small></h3>
              <div className="swatches">
                {HAIR_COLORS.map((c) => (
                  <button key={c} className={`hair ${hair === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setHair(c)} aria-label={`머리 색 ${c}`} />
                ))}
              </div>
            </div>
          </div>

          <p className="hint">이 아이는 자기만의 Hermes 전용 프로필에서 따로 자라요. 다음 단계에서 연결하고, 집사와 상담해 커리큘럼을 짜요.</p>
          <button className="btn primary big" disabled={!name.trim() || !guardianTitle.trim()} onClick={() => onStart({ name: name.trim(), guardianTitle: guardianTitle.trim(), race, look, hair })}>
            이 아이로 키울게요 🪽
          </button>
        </section>
      </div>
    </main>
  )
}

/** 성장 단계마다 진짜로 새로 할 수 있게 되는 것 */
const UNLOCKS: Record<number, string[]> = {
  1: ['말투가 또렷해져요'],
  2: ['말투가 한층 자라요', '이 컴퓨터의 폴더 2곳을 읽을 수 있어요 (일터)'],
  3: ['일터를 5곳까지 열어 줄 수 있어요 (쓰기는 「신뢰·안전」 실력 시험 70점을 넘으면)', '터미널에서 이름으로 부를 수 있어요', '어떤 두뇌가 잘 맞는지 견줘 볼 때예요 (칠판의 두뇌 비교 → 두뇌 수정의 「두뇌 맞춰 보기」)'],
}

/**
 * ✨ 성장 장면 — 단계가 오르면 새로 할 수 있게 된 것을 알려 준다.
 * 청년이 되면 🎓 독립식: 그동안의 진짜 기록으로 만든 증서를 주고, 이 컴퓨터에서 일할 자리를 열어 준다.
 */
export function StageUp({ from, to, game, growth, onClose, onOpenLife }: { from: Stage; to: Stage; game: GameState; growth: Growth; onClose: () => void; onOpenLife: () => void }) {
  const { name, look, race, hair } = game
  const grad = to === 3
  const days = game.bornAt ? Math.max(1, Math.ceil((Date.now() - game.bornAt) / 86_400_000)) : null
  const passed = (game.curriculum?.lessons ?? []).filter((l) => l.status === 'done').length || game.lessonsDone
  const best = SKILL_STATS.filter((k) => growth.stats[k] > 0)
    .sort((a, b) => growth.stats[b] - growth.stats[a])
    .slice(0, 3)
  return (
    <Modal title={grad ? '🎓 독립식' : '✨ 성장했어요!'} onClose={onClose}>
      <div className="stageup">
        <HermesSprite race={race} look={look} hair={hair} stage={from} size={grad ? 110 : 130} />
        <span className="arrow">➜</span>
        <HermesSprite race={race} look={look} hair={hair} stage={to} mood="happy" size={180} className="hop-once" />
      </div>
      <p className="center big-line">
        {josa(name, '이', '가')} <strong>{josa(STAGE_NAME[to], '으로', '로')}</strong> 자랐어요!
      </p>
      {grad && (
        <div className="diploma">
          <p className="diploma-title">독립 증서</p>
          <p className="diploma-name">{name}</p>
          <p className="diploma-job">
            {growth.job.icon} {growth.job.title}
          </p>
          <ul>
            {days != null && <li>함께한 날 {days}일</li>}
            <li>통과한 수업 {passed}개</li>
            <li>스스로 익힌 스킬 {growth.learnedCount}개</li>
          </ul>
          {!!best.length && (
            <p className="diploma-best">
              {best.map((k) => (
                <span key={k}>
                  {statIcon[k]} {statLabel[k]} {Math.round(growth.stats[k])}
                </span>
              ))}
            </p>
          )}
          <p className="diploma-sign">{game.guardianTitle} 드림</p>
        </div>
      )}
      <ul className="unlocks">
        {(UNLOCKS[to] ?? []).map((u) => (
          <li key={u}>{u}</li>
        ))}
      </ul>
      <footer className="modal-foot center">
        {to >= 2 && (
          <button className="btn" onClick={onOpenLife}>
            {grad ? '일할 자리 열어 주기' : '일터 열어 주기'}
          </button>
        )}
        <button className="btn primary" onClick={onClose}>
          {grad ? '축하해!' : '좋아!'}
        </button>
      </footer>
    </Modal>
  )
}
