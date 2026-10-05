import { useCallback, useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type BackupEntry } from '../agent/bridge'

const size = (n: number) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(0)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`)
const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

interface Props {
  game: GameState
  /** 백업 직전에 화면의 최신 성장 기록을 컴퓨터에 저장한다 */
  beforeBackup: () => Promise<void>
  onRestored: (profile: string) => void
}

/** 주민을 파일 하나로 백업하고, 백업에서 새 주민으로 되살린다 */
export function BackupSection({ game, beforeBackup, onRestored }: Props) {
  const [list, setList] = useState<BackupEntry[]>()
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setList((await bridge.backups()).backups)
    } catch (e) {
      setError(message(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const backup = async () => {
    setBusy('backup')
    setError('')
    setDone('')
    try {
      await beforeBackup()
      const b = await bridge.createBackup(game.profile)
      setDone(`✅ ${b.name}의 백업을 만들었어요 (${size(b.size)})`)
      await load()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(null)
    }
  }

  const restore = async (b: BackupEntry) => {
    if (
      !window.confirm(
        `${when(b.createdAt)}에 만든 "${b.name}" 백업을 새 주민으로 되살릴까요?\n지금 있는 주민은 그대로 두고 마을에 새 집이 생겨요. 로그인 정보는 백업에 없어서 되살린 뒤 한 번 로그인해야 해요.`,
      )
    )
      return
    setBusy(b.file)
    setError('')
    setDone('')
    try {
      const r = await bridge.restoreBackup(b.file)
      onRestored(r.profile)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="book-section">
      <h3>💾 백업과 되살리기</h3>
      <p>
        {game.name}의 스킬·기억·성격(SOUL)·대화 기록·성장 기록·작품을 파일 하나로 묶어 이 컴퓨터에 보관해요. 로그인 정보와 설정 파일은 담지 않아요.
      </p>
      <div className="backup-actions">
        <button className="btn primary" disabled={!!busy} onClick={() => void backup()}>
          {busy === 'backup' ? '백업 중…' : '지금 백업 만들기'}
        </button>
        <button className="btn small ghost" onClick={() => bridge.revealBackups().catch((e) => setError(message(e)))}>
          📂 백업 폴더 열기
        </button>
        <button
          className="btn small ghost"
          title="다른 컴퓨터에서 만든 꾸러미(.tar.gz)를 골라 넣어요. 넣은 뒤 아래 목록에서 되살려요"
          onClick={() =>
            bridge
              .importBackup()
              .then((r) => {
                setList(r.backups)
                if (r.imported) setDone(`"${r.imported}" 꾸러미를 넣었어요. 아래 목록에서 되살릴 수 있어요. 되살린 뒤 두뇌 로그인과 일터는 이 컴퓨터에서 다시 열어 주세요.`)
              })
              .catch((e) => setError(message(e)))
          }
        >
          📥 다른 컴퓨터의 꾸러미 넣기
        </button>
      </div>
      {done && <p className="hint">{done}</p>}
      {error && <p className="error">{error}</p>}
      {!list ? (
        <p className="hint">백업 목록을 읽는 중…</p>
      ) : list.length === 0 ? (
        <p className="hint">아직 백업이 없어요.</p>
      ) : (
        <ul className="backup-list">
          {list.map((b) => (
            <li key={b.file}>
              <span>
                <strong>{b.name}</strong>
                <small>
                  {when(b.createdAt)} · {size(b.size)} · 스킬 {b.skills}개 · 통과한 수업 {b.lessonsDone}번
                </small>
              </span>
              <button className="btn small" disabled={!!busy} onClick={() => void restore(b)}>
                {busy === b.file ? '되살리는 중…' : '새 주민으로 되살리기'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
