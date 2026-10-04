import { useEffect, useState } from 'react'
import { animOf } from '../assets/art'

/**
 * 🎞️ 2등신 그림의 움직임 — 프레임 넷(0 기본 · 1 눈 깜빡임 · 2·3 날개나 몸의 작은 움직임)을 돌린다.
 * 기본 → 2 → 기본 → 3을 천천히 되풀이하고, 몇 초에 한 번 깜빡인다. 움직임 줄이기 설정이면 멈춘다.
 */
export function useChibiFrame(animKey: string | undefined) {
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (!animKey || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const seq = [0, 2, 0, 3]
    let k = Math.floor(Math.random() * seq.length) // 여럿이 같이 서 있어도 박자가 겹치지 않게
    let blinking = false
    const flap = window.setInterval(() => {
      k = (k + 1) % seq.length
      if (!blinking) setFrame(seq[k])
    }, 440)
    let wait = 0
    let open = 0
    const blink = () => {
      wait = window.setTimeout(() => {
        blinking = true
        setFrame(1)
        open = window.setTimeout(() => {
          blinking = false
          setFrame(seq[k])
        }, 170)
        blink()
      }, 2600 + Math.random() * 3400)
    }
    blink()
    return () => {
      window.clearInterval(flap)
      window.clearTimeout(wait)
      window.clearTimeout(open)
    }
  }, [animKey])
  return frame
}

/** 움직임 프레임이 있으면 그것으로, 없으면 한 장짜리 그림으로 (마을·장소의 사람들) */
export function Chibi({ name, src, flip }: { name: string; src?: string; flip?: boolean }) {
  const anim = animOf(name)
  const frame = useChibiFrame(anim?.frames[0])
  const style = flip ? { transform: 'scaleX(-1)' } : undefined
  if (!anim) return src ? <img src={src} alt="" draggable={false} style={style} /> : null
  return (
    <span className="chibi-anim" style={style}>
      {anim.frames.map((f, k) => (
        <img key={f} src={f} alt="" draggable={false} className={k === frame ? 'on' : undefined} />
      ))}
    </span>
  )
}
