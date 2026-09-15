import { useEffect, type ReactNode } from 'react'

export function Modal({ title, onClose, children, wide }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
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
