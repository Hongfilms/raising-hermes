import { useEffect, type ReactNode } from 'react'

/**
 * 창 바깥을 눌러도 닫히지 않는다 (진행 중인 상담·작업이 실수로 사라지지 않게). ✕ 버튼이나 Esc로만 닫힌다.
 * 가벼운 창만 closeOnBackdrop으로 바깥 클릭 닫기를 허용한다.
 */
export function Modal({
  title,
  onClose,
  children,
  wide,
  closeOnBackdrop = false,
}: {
  title: string
  onClose?: () => void
  children: ReactNode
  wide?: boolean
  closeOnBackdrop?: boolean
}) {
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => closeOnBackdrop && e.target === e.currentTarget && onClose?.()}>
      <section className={`modal frame ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="닫기">
              ✕
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  )
}

export function Bar({ value, max, tone }: { value: number; max: number; tone: string }) {
  return (
    <span className="bar" aria-hidden>
      <span className={`bar-fill ${tone}`} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </span>
  )
}
