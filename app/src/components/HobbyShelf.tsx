import { josa } from '../game/josa'
import { useCallback, useEffect, useState } from 'react'
import { bridge, type HobbyInfo, type HobbyWork } from '../agent/bridge'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const FORMAT = { clip: '🎬 짧은 영상', picture: '🖼️ 그림', poem: '📜 시화' } as const

/**
 * 🌱 취미 작품 — 주민이 매일 스스로 만드는 작은 작품.
 * 이 컴퓨터의 두뇌·그림·목소리·영상만 써서 ChatGPT 사용 한도를 전혀 쓰지 않는다.
 */
export function HobbyShelf({ profile, name }: { profile: string; name: string }) {
  const [data, setData] = useState<HobbyInfo>()
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [open, setOpen] = useState<HobbyWork | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await bridge.hobby())
      setError('')
    } catch (e) {
      setError(message(e).includes('not found') ? '브릿지를 새로 켜야 취미 작품이 보여요 (./start.sh --restart)' : message(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // 만드는 중이면 5초마다 다시 본다
  useEffect(() => {
    if (!data?.busy) return
    const timer = window.setInterval(() => void load(), 5000)
    return () => window.clearInterval(timer)
  }, [data?.busy, load])

  const save = async (change: Partial<HobbyInfo['settings']>) => {
    try {
      const r = await bridge.saveHobby(change)
      setData((d) => (d ? { ...d, settings: r.settings } : d))
    } catch (e) {
      setError(message(e))
    }
  }

  const makeNow = async () => {
    setError('')
    try {
      await bridge.runHobby(profile)
      setNote(`${josa(name, '이', '가')} 작품을 구상하고 있어요… (이 컴퓨터에서 몇 분 걸려요, 한도 0)`)
      setData((d) => (d ? { ...d, busy: true } : d))
    } catch (e) {
      setError(message(e))
    }
  }

  const url = (w: HobbyWork, file: string) => bridge.hobbyFileUrl(w.profile, w.folder, file)

  if (!data) return <p className="empty">{error || '취미 작품을 읽는 중…'}</p>
  const ready = data.media.image.ready

  return (
    <div className="hobby">
      <p className="hint">
        주민들이 <b>매일 스스로</b> 만드는 작은 작품이에요. 소재는 마을에서 실제로 있었던 일에서 가져오고, 이 컴퓨터의 두뇌·그림·목소리만 써서 <b>ChatGPT 한도를 전혀 쓰지 않아요</b>.
        (보호자가 맡기는 진짜 일은 Hermes가 해요.)
      </p>
      {error && <p className="error">{error}</p>}
      {note && data.busy && <p className="hint">⏳ {note}</p>}

      <div className="hobby-bar">
        <label className="via-toggle">
          <input type="checkbox" checked={data.settings.enabled} onChange={(e) => void save({ enabled: e.target.checked })} /> 매일 스스로 만들기
        </label>
        <select aria-label="만드는 시각" className="courier-pick" value={data.settings.hour} onChange={(e) => void save({ hour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {h}시부터
            </option>
          ))}
        </select>
        <select aria-label="하루에 몇 작품" className="courier-pick" value={data.settings.perDay} onChange={(e) => void save({ perDay: Number(e.target.value) })}>
          {[1, 2, 3].map((n) => (
            <option key={n} value={n}>
              하루 {n}작품
            </option>
          ))}
        </select>
        <button className="btn small primary" disabled={data.busy || !ready} onClick={() => void makeNow()} title={ready ? '' : '로컬 그림 모델이 준비되지 않았어요'}>
          {data.busy ? '만드는 중…' : `🌱 ${name}에게 지금 하나 부탁하기`}
        </button>
      </div>

      {data.works.length === 0 ? (
        <p className="empty">아직 작품이 없어요. 오후가 되면 주민이 하나씩 만들어요.</p>
      ) : (
        <div className="hobby-grid">
          {data.works.map((w) => (
            <button key={`${w.profile}-${w.folder}`} className="hobby-card" onClick={() => setOpen(w)}>
              {w.cover && <img src={url(w, w.cover)} alt={w.title} loading="lazy" />}
              <span className="hobby-meta">
                <b>{w.title}</b>
                <small>
                  {FORMAT[w.format]} · {w.name} · {when(w.at)}
                </small>
              </span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className="hobby-open">
          <div className="hobby-open-head">
            <b>
              {FORMAT[open.format]} 「{open.title}」 — {open.name}
            </b>
            <button className="btn small ghost" onClick={() => setOpen(null)}>
              닫기
            </button>
          </div>
          {open.format === 'clip' ? (
            <video className="basket-video" src={url(open, 'clip.mp4')} controls autoPlay />
          ) : (
            open.cover && <img className="hobby-big" src={url(open, open.cover)} alt={open.title} />
          )}
          {open.text && <p className="hobby-text">{open.text}</p>}
          <small className="review-kind">
            {when(open.at)}
            {open.took ? ` · ${Math.round(open.took / 60)}분쯤 걸림` : ''} · 이 컴퓨터에서 만듦 (한도 0)
          </small>
        </div>
      )}
    </div>
  )
}
