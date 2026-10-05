import { useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { STAGE_NAME } from '../game/growth'
import { bridge, type LifeInfo } from '../agent/bridge'
import { josa } from '../game/josa'
import { Intro, Modal } from './ui'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const LOG: Record<string, string> = { open: '일터를 열어 줌', close: '일터를 닫음', mode: '권한을 바꿈', alias: '터미널 이름을 줌', 'alias-off': '터미널 이름을 거둠', note: '일러두기를 고침', import: '공부한 것을 가져옴' }

/**
 * 🎓 독립 — 다 큰 주민은 게임 밖, 이 컴퓨터에서 진짜로 일한다.
 * 사춘기부터 보호자가 열어 준 폴더(일터)를 읽고, 청년이 되면 쓰고, 터미널에서 이름으로 불린다.
 */
export function LifePanel({ game, onClose, onGiveWork }: { game: GameState; onClose: () => void; onGiveWork: () => void }) {
  const [info, setInfo] = useState<LifeInfo>()
  const [path, setPath] = useState('')
  const [alias, setAlias] = useState('')
  const [newName, setNewName] = useState('')
  const [done, setDone] = useState('')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const name = game.name

  useEffect(() => {
    bridge
      .life(game.profile)
      .then((i) => {
        setInfo(i)
        setAlias(i.alias ?? '')
      })
      .catch((e) => setError(message(e).includes('not found') ? '브릿지를 새로 켜야 보여요 (./start.sh --restart)' : message(e)))
  }, [game.profile])

  const act = async (fn: () => Promise<LifeInfo>) => {
    setBusy(true)
    setError('')
    try {
      const next = await fn()
      setInfo(next)
      setAlias(next.alias ?? '')
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const choose = async () => {
    setError('')
    try {
      const r = await bridge.chooseFolder(game.profile)
      if (r.path) setPath(r.path)
    } catch (e) {
      setError(message(e))
    }
  }

  const create = async () => {
    if (await act(() => bridge.createWorkplace(game.profile, newName.trim()))) setNewName('')
  }
  const noteOf = (w: LifeInfo['workplaces'][number]) => notes[w.id] ?? w.note ?? ''

  const open = async () => {
    if (!path.trim()) return
    if (!window.confirm(`${name}에게 이 폴더를 열어 줄까요?\n${path.trim()}\n\n처음엔 읽기만 할 수 있어요. 언제든 닫을 수 있어요.`)) return
    if (await act(() => bridge.addWorkplace(game.profile, path.trim(), 'ro'))) setPath('')
  }

  if (!info)
    return (
      <Modal title="🎓 일터와 터미널 이름" onClose={onClose}>
        {error ? <p className="error">{error}</p> : <p className="empty">살펴보는 중…</p>}
      </Modal>
    )

  const r = info.rules
  return (
    <Modal title={`🎓 ${name}의 일터`} onClose={onClose} wide>
      <Intro more="일터는 주민의 격리된 작업 공간에 붙어요. 열어 주지 않은 폴더는 주민에게 여전히 보이지 않아요. 열쇠·로그인·시스템 폴더는 열 수 없고, 바꾸는 건 이 컴퓨터에서만 돼요(폰에서는 보기만).">
        키운 만큼 이 컴퓨터에서 손이 닿는 곳이 넓어져요.
      </Intro>
      {error && <p className="error">{error}</p>}
      {done && <p className="ok-line">{done}</p>}

      <div className="life-ladder">
        {info.ladder.map((l) => (
          <div key={l.stage} className={`life-step ${info.stage >= l.stage ? 'on' : ''}`}>
            <b>{STAGE_NAME[l.stage]}</b>
            <span>
              일터 {l.workplaces}곳 · {l.write ? '읽고 쓰기' : '읽기만'}
              {l.alias ? ' · 터미널 이름' : ''}
            </span>
            <em>{info.stage >= l.stage ? '열렸어요' : '아직'}</em>
          </div>
        ))}
      </div>

      {info.trust && (
        <section className="book-section">
          <h3>🪪 자격과 신용</h3>
          <p className="hint">나이만으로는 열리지 않아요. 시험 점수와 보호자의 👍 기록이 근거가 돼요. 주민이 스스로 바꿀 수 없어요.</p>
          <ul className="license-list">
            {info.trust.licenses.map((l) => (
              <li key={l.id} className={l.ok ? 'on' : ''}>
                <b>
                  {l.ok ? '✅' : '🔒'} {l.name}
                </b>
                <span>조건: {l.need}</span>
                <em>지금: {l.have}</em>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="book-section">
        <h3>
          📂 일터 ({info.workplaces.length}/{r.workplaces})
        </h3>
        {!r.workplaces && <p className="empty">{josa(name, '이', '가')} 사춘기가 되면 폴더를 열어 줄 수 있어요.</p>}
        {!!info.workplaces.length && (
          <ul className="review-list">
            {info.workplaces.map((w) => (
              <li key={w.id}>
                <div className="life-place">
                  <b>{w.name}</b>
                  <small>{w.path}</small>
                  {w.missing && <small className="error">폴더가 없어졌어요</small>}
                </div>
                <label className="life-note">
                  <span>이 폴더에서 지킬 것 (일을 맡길 때마다 함께 전해요)</span>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={noteOf(w)}
                    placeholder="예: 초안은 drafts 폴더에 날짜를 붙여 저장해. 말투는 담백하게."
                    onChange={(e) => setNotes((n) => ({ ...n, [w.id]: e.target.value }))}
                  />
                  {noteOf(w) !== (w.note ?? '') && (
                    <button className="btn small primary" disabled={busy} onClick={() => void act(() => bridge.setWorkplaceNote(game.profile, w.id, noteOf(w))).then((ok) => ok && setNotes((n) => ({ ...n, [w.id]: undefined as unknown as string })))}>
                      일러두기 저장
                    </button>
                  )}
                </label>
                <div className="life-actions">
                  <select
                    aria-label={`${w.name} 권한`}
                    className="courier-pick"
                    value={w.mode}
                    disabled={busy}
                    onChange={(e) => {
                      const mode = e.target.value as 'ro' | 'rw'
                      if (mode === 'rw' && !window.confirm(`${josa(name, '이', '가')} "${w.name}" 폴더에 파일을 만들고 고칠 수 있게 할까요?\n있던 파일은 지우지 말라고 일러두지만, 중요한 폴더라면 먼저 백업해 두세요.`)) return
                      void act(() => bridge.setWorkplaceMode(game.profile, w.id, mode))
                    }}
                  >
                    <option value="ro">읽기만</option>
                    <option value="rw" disabled={!(info.trust ? info.trust.can.write : r.write)}>
                      읽고 쓰기{(info.trust ? info.trust.can.write : r.write) ? '' : r.write ? ' (신뢰·안전 시험 70점부터)' : ' (청년부터)'}
                    </option>
                  </select>
                  <button
                    className="btn small"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const r = await bridge.importStudies(game.profile, w.id)
                        setDone(r.imported ? `📚 수업 결과물 ${r.imported}개를 "공부한 것" 폴더에 넣었어요.` : r.total ? '새로 가져올 수업 결과물이 없어요. 이미 다 들어 있어요.' : '아직 끝낸 수업이 없어요.')
                        return r
                      })
                    }
                  >
                    📚 공부한 것 가져오기
                  </button>
                  <button className="btn small ghost" onClick={() => void bridge.revealWorkplace(game.profile, w.id).catch((e) => setError(message(e)))}>
                    Finder에서 열기
                  </button>
                  <button className="btn small ghost" disabled={busy} onClick={() => window.confirm(`"${w.name}" 일터를 닫을까요? 폴더는 그대로 남아요.`) && void act(() => bridge.removeWorkplace(game.profile, w.id))}>
                    닫기
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!!info.workplaces.length && (
          <p className="hint">
            일을 시킬 때는{' '}
            <button className="link" onClick={onGiveWork}>
              📣 부르기
            </button>
            에서 평소처럼 말하면 돼요. {josa(name, '은', '는')} 열어 준 일터와 일러둔 말을 알고 시작해요.
          </p>
        )}
        {!!r.workplaces && info.workplaces.length < r.workplaces && (
          <div className="life-add">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="새 폴더 이름 (예: 블로그 초안)" aria-label="새 폴더 이름" maxLength={40} />
            <button className="btn small primary" disabled={busy || !newName.trim()} onClick={() => void create()}>
              새 폴더 만들어 열기
            </button>
            <small className="life-where">{info.workBase} 안에 만들어요</small>
          </div>
        )}
        {!!r.workplaces && info.workplaces.length < r.workplaces && (
          <div className="life-add">
            <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="이미 있는 폴더 열기 (예: ~/Documents/블로그)" aria-label="열어 줄 폴더 경로" />
            <button className="btn small ghost" onClick={() => void choose()}>
              폴더 고르기
            </button>
            <button className="btn small primary" disabled={busy || !path.trim()} onClick={() => void open()}>
              열어 주기
            </button>
          </div>
        )}
      </section>

      <section className="book-section">
        <h3>⌨️ 터미널 이름</h3>
        {!r.alias ? (
          <p className="empty">청년이 되면 터미널 어디서든 이름으로 부를 수 있어요.</p>
        ) : (
          <>
            <div className="life-add">
              <input value={alias} onChange={(e) => setAlias(e.target.value.toLowerCase())} placeholder="예: mir" aria-label="터미널 이름" maxLength={16} />
              <button className="btn small primary" disabled={busy || !alias.trim() || alias === info.alias} onClick={() => void act(() => bridge.setAlias(game.profile, alias.trim()))}>
                이 이름으로
              </button>
              {info.alias && (
                <button className="btn small ghost" disabled={busy} onClick={() => void act(() => bridge.setAlias(game.profile, null))}>
                  거두기
                </button>
              )}
            </div>
            {info.alias && (
              <>
                <p className="hint">터미널에서 이렇게 불러요:</p>
                <pre className="cmd">{info.alias}</pre>
                {!info.aliasOnPath && <p className="hint">~/.local/bin 이 PATH에 없어서 아직 이름만으로는 안 불릴 수 있어요.</p>}
              </>
            )}
          </>
        )}
      </section>

      {!!info.log.length && (
        <section className="book-section">
          <h3>지난 기록</h3>
          <ul className="sched-log">
            {info.log.map((l) => (
              <li key={l.at}>
                <span className="log-day">{new Date(l.at).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })}</span>
                <span>
                  {LOG[l.type] ?? l.type}
                  {l.mode ? ` (${l.mode === 'rw' ? '읽고 쓰기' : '읽기만'})` : ''}
                </span>
                <small>{l.path ?? l.name}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Modal>
  )
}
