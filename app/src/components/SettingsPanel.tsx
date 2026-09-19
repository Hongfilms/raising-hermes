import { josa } from '../game/josa'
import type { ReactNode } from 'react'
import type { HermesStatus } from '../agent/bridge'
import { Modal } from './ui'

export function SettingsPanel({
  status,
  residentName,
  imageEnabled,
  onToggleImage,
  onReset,
  onClose,
  children,
}: {
  status?: HermesStatus
  residentName?: string
  imageEnabled?: boolean
  onToggleImage?: (enable: boolean) => void
  onReset: () => void
  onClose: () => void
  children?: ReactNode
}) {
  const agent = status?.agent?.profile ?? 'ohmyhermes'
  return (
    <Modal title="⚙️ 설정" onClose={onClose}>
      <section className="book-section">
        <h3>연결된 헤르메스</h3>
        <ul className="notes">
          <li>Hermes Agent {status?.version ?? '확인 전'}</li>
          <li>
            자라는 에이전트: <code>{agent}</code> · 두뇌(모델) <strong>{status?.agent?.model ?? '?'}</strong>
          </li>
          <li>
            집사: <code>{status?.butler?.profile ?? 'omhbutler'}</code> · <strong>{status?.butler?.model ?? '?'}</strong>
          </li>
        </ul>
        <p className="hint">기본 헤르메스 프로필(다른 에이전트 시스템)은 건드리지 않아요.</p>
        <p className="hint">성장 기록(점수·평가·코인·방)은 이 컴퓨터의 주민 프로필 폴더에 저장돼요. 브라우저를 바꾸거나 브라우저 데이터를 지워도 이어서 키울 수 있어요.</p>
      </section>

      {onToggleImage && (
        <section className="book-section">
          <h3>🎨 AI 그림 도구</h3>
          <p>
            {josa(residentName, '이', '가')} AI로 그림을 그릴 수 있게 해요. ChatGPT 로그인으로 그리고(키 불필요), 그림 한 장마다 사용량이 들어요. 이 주민에게만 적용돼요. 꺼져 있어도 그림 수업은 코드(SVG)로 할 수 있어요.
          </p>
          <button className={`btn ${imageEnabled ? '' : 'primary'}`} onClick={() => onToggleImage(!imageEnabled)}>
            {imageEnabled ? '그림 도구 끄기' : '그림 도구 켜기'}
          </button>
        </section>
      )}

      {children}

      <section className="book-section">
        <h3>두뇌(모델) 바꾸기</h3>
        <p>수업에서 실제로 스킬·기억을 만들려면 도구를 제대로 쓰는 모델이 필요해요. 터미널에서 전용 프로필의 모델만 바꿀 수 있어요 (ChatGPT 로그인 등 선택 가능).</p>
        <pre className="cmd">hermes -p {agent} model</pre>
      </section>

      <section className="book-section danger">
        <h3>처음부터 다시</h3>
        <p className="hint">게임 기록(방·커리큘럼·대화 화면)만 지워요. 지운 기록도 컴퓨터에 사본이 남아요. 헤르메스가 실제로 배운 스킬·기억은 전용 프로필에 그대로 남아요.</p>
        <button
          className="btn ghost"
          onClick={() => {
            if (window.confirm('게임 기록을 지우고 처음부터 시작할까요?')) onReset()
          }}
        >
          새로 시작하기
        </button>
      </section>
    </Modal>
  )
}
