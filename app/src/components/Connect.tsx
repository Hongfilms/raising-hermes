import { useCallback, useEffect, useState } from 'react'
import { bridge, type HermesStatus } from '../agent/bridge'
import { Modal } from './ui'

const ready = (s?: HermesStatus) => !!(s?.installed && s.agent?.exists && s.butler?.exists)

export function Connect({ onReady }: { onReady: (s: HermesStatus) => void }) {
  const [status, setStatus] = useState<HermesStatus>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const check = useCallback(async () => {
    setError('')
    try {
      const s = await bridge.status()
      setStatus(s)
      if (ready(s)) onReady(s)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [onReady])

  useEffect(() => {
    void check()
  }, [check])

  const setup = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await bridge.setup()
      setStatus(res.status)
      if (ready(res.status)) onReady(res.status)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="🔌 내 헤르메스와 연결하기">
      {error ? (
        <section className="book-section">
          <p className="error">{error}</p>
          <p>오마이헤르메스는 이 컴퓨터에 설치된 Hermes Agent와 로컬 브릿지로 연결돼요. 프로젝트 폴더에서 아래 명령을 실행해 주세요.</p>
          <pre className="cmd">node bridge/server.mjs</pre>
          <button className="btn primary" onClick={() => void check()}>
            다시 확인
          </button>
        </section>
      ) : !status ? (
        <p className="empty">헤르메스를 찾는 중…</p>
      ) : !status.installed ? (
        <section className="book-section">
          <p>이 컴퓨터에서 Hermes Agent를 찾지 못했어요. 먼저 설치해 주세요.</p>
          <pre className="cmd">curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash</pre>
          <button className="btn primary" onClick={() => void check()}>
            설치했어요
          </button>
        </section>
      ) : (
        <section className="book-section">
          <p>
            ✅ Hermes Agent 발견 <small>({status.version})</small>
          </p>
          <p>
            오마이헤르메스는 <strong>전용 프로필</strong>에서만 키워요. 이미 쓰고 있는 기본 헤르메스(다른 에이전트 시스템)의 기억·스킬·대화와 섞이지 않아요.
          </p>
          <ul className="notes">
            <li>
              <code>{status.agent?.profile}</code> — 자라나는 에이전트 {status.agent?.exists ? '✅' : '(아직 없음)'}
            </li>
            <li>
              <code>{status.butler?.profile}</code> — 커리큘럼을 짜는 집사, 기억 저장 안 함 {status.butler?.exists ? '✅' : '(아직 없음)'}
            </li>
          </ul>
          <button className="btn primary" disabled={busy} onClick={() => void setup()}>
            {busy ? '만드는 중…' : '전용 프로필 만들기'}
          </button>
        </section>
      )}
    </Modal>
  )
}
