import { useState } from 'react'
import type { Look, RaceId, Stage } from '../game/types'
import { RACES, HAIR_COLORS } from '../game/data/races'
import { STAGE_NAME } from '../game/growth'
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

export function StageUp({ from, to, name, look, race, hair, onClose }: { from: Stage; to: Stage; name: string; look: Look; race: RaceId; hair: string; onClose: () => void }) {
  return (
    <Modal title="✨ 성장했어요!" onClose={onClose}>
      <div className="stageup">
        <HermesSprite race={race} look={look} hair={hair} stage={from} size={130} />
        <span className="arrow">➜</span>
        <HermesSprite race={race} look={look} hair={hair} stage={to} mood="happy" size={180} className="hop-once" />
      </div>
      <p className="center big-line">
        {name}(이)가 <strong>{STAGE_NAME[to]}</strong>(으)로 자랐어요!
      </p>
      <p className="center hint">실제로 쌓은 스킬과 기억이 늘어서 자란 거예요. 말투도 함께 바뀌어요.</p>
      <footer className="modal-foot center">
        <button className="btn primary" onClick={onClose}>좋아!</button>
      </footer>
    </Modal>
  )
}
