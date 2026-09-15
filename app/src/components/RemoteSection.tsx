import { useCallback, useEffect, useState } from 'react'
import { bridge, type RemoteInfo } from '../agent/bridge'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** 📱 밖에서 폰으로 보기 — 설정은 이 컴퓨터에서만 보인다 */
export function RemoteSection() {
  const [info, setInfo] = useState<RemoteInfo>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [onPhone, setOnPhone] = useState(false)

  const load = useCallback(async () => {
    try {
      setInfo(await bridge.remote())
    } catch (e) {
      if (message(e).includes('컴퓨터에서만')) setOnPhone(true)
      else setError(message(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (fn: () => Promise<RemoteInfo>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true)
    setError('')
    try {
      setInfo(await fn())
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  if (onPhone) {
    return (
      <section className="book-section">
        <h3>📱 폰에서 보기</h3>
        <p className="hint">지금 폰으로 접속 중이에요. PIN과 연결된 기기 관리는 컴퓨터에서만 할 수 있어요.</p>
        <a className="btn small ghost" href="/logout">
          이 폰 로그아웃
        </a>
      </section>
    )
  }

  const tailscaleUrl = info?.tailscale.url ?? info?.addresses.find((a) => a.kind === 'tailscale')?.url
  const lanUrls = info?.addresses.filter((a) => a.kind === 'lan') ?? []

  return (
    <section className="book-section remote-section">
      <h3>📱 밖에서 폰으로 보기</h3>
      <p>
        이 컴퓨터에서 도는 오마이헤르메스를 폰에서 열어요. 인터넷 전체에 공개하지 않고, <strong>Tailscale</strong>(내 기기끼리만 잇는 무료 사설망)이나 같은 Wi-Fi로만
        접속해요. 6자리 PIN을 넣은 기기만 들어올 수 있어요.
      </p>
      {error && <p className="error">{error}</p>}
      {!info ? (
        <p className="hint">상태를 확인하는 중…</p>
      ) : (
        <>
          <div className="backup-actions">
            <button
              className={`btn ${info.running ? '' : 'primary'}`}
              disabled={busy}
              onClick={() =>
                void run(
                  () => bridge.setRemote(!info.running),
                  info.running ? undefined : '폰 접속 창구를 열까요?\nPIN을 아는 기기만 들어올 수 있고, 언제든 끌 수 있어요. 처음 켤 때 macOS가 "들어오는 연결 허용"을 물어보면 허용해 주세요.',
                )
              }
            >
              {busy ? '준비 중… (앱 화면을 만드는 중)' : info.running ? '폰 접속 끄기' : '폰 접속 켜기'}
            </button>
            {info.enabled && !info.running && <span className="error">켜 두었지만 창구가 열리지 않았어요. 다시 켜 보세요.</span>}
          </div>

          {info.running && (
            <>
              <div className="remote-pin">
                <span className="hint">PIN</span>
                <strong>{info.pin}</strong>
                <button className="btn small ghost" disabled={busy} onClick={() => void run(() => bridge.rotateRemotePin(), 'PIN을 새로 만들까요? 이미 연결된 기기는 그대로예요.')}>
                  PIN 바꾸기
                </button>
              </div>
              {info.locked && <p className="error">틀린 PIN 시도가 너무 많아 잠겼어요. PIN을 바꾸면 풀려요.</p>}
              <ul className="notes">
                {tailscaleUrl ? (
                  <li>
                    🌍 <strong>밖에서도</strong> (Tailscale): <code>{tailscaleUrl}</code>
                  </li>
                ) : (
                  <li>🌍 밖에서 보려면 Tailscale을 켜 주세요 (아래 안내).</li>
                )}
                {lanUrls.map((a) => (
                  <li key={a.address}>
                    🏠 같은 Wi-Fi에서만: <code>{a.url}</code>
                  </li>
                ))}
              </ul>
            </>
          )}

          <details>
            <summary>처음이라면: 폰에서 밖에서 보는 방법 (Tailscale)</summary>
            <ol className="notes">
              <li>
                이 컴퓨터: Tailscale {info.tailscale.installed ? (info.tailscale.running ? '✅ 설치·연결됨' : '⚠️ 설치됨 — 앱을 열어 로그인해 주세요') : '❌ 없음 — tailscale.com에서 설치하고 로그인해 주세요'}
              </li>
              <li>폰: App Store / Play 스토어에서 Tailscale을 설치하고, 컴퓨터와 같은 계정으로 로그인해요.</li>
              <li>폰에서 Tailscale을 켠 채로 위 "밖에서도" 주소를 열고 PIN을 넣어요.</li>
              <li>공유 버튼 → "홈 화면에 추가"를 하면 앱처럼 열 수 있어요.</li>
            </ol>
            <p className="hint">컴퓨터가 잠자기 상태이거나 오마이헤르메스(./start.sh)가 꺼져 있으면 폰에서 열리지 않아요.</p>
          </details>

          {!!info.sessions.length && (
            <>
              <h4>연결된 기기</h4>
              <ul className="backup-list">
                {info.sessions.map((s) => (
                  <li key={s.id}>
                    <span>
                      <strong>📱 {s.label}</strong>
                      <small>
                        처음 연결 {when(s.createdAt)} · 마지막 접속 {when(s.lastSeen)}
                      </small>
                    </span>
                    <button className="btn small ghost" disabled={busy} onClick={() => void run(() => bridge.revokeRemote(s.id), `${s.label} 연결을 끊을까요?`)}>
                      연결 끊기
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
