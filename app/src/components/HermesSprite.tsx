import type { Look, RaceId, Stage } from '../game/types'
import { art } from '../assets/art'

type Mood = 'happy' | 'normal' | 'tired' | 'upset'

interface Props {
  race: RaceId
  look: Look
  hair: string
  stage: Stage
  mood?: Mood
  size?: number
  className?: string
  /** 👔 직업 옷 — 그 직업 옷을 입은 그림이 있으면 그것 */
  job?: string | null
}

const SKIN: Record<RaceId, string> = { human: '#ffe0c7', demon: '#ecd7f7', spirit: '#fff0e8', automata: '#f3eee6' }
const OUTFIT: Record<RaceId, string> = { human: '#5b8def', demon: '#7a3569', spirit: '#6cc49c', automata: '#c08a3e' }
const EYE: Record<RaceId, string> = { human: '#3a2f5b', demon: '#c0304a', spirit: '#3d7a6a', automata: '#1fb6d6' }

const PROPORTIONS = [
  { headR: 44, bodyH: 40, bodyW: 60, legH: 8 },
  { headR: 40, bodyH: 56, bodyW: 50, legH: 26 },
  { headR: 36, bodyH: 70, bodyW: 50, legH: 40 },
  { headR: 33, bodyH: 80, bodyW: 52, legH: 52 },
]

const WING = 'M0,0 q-20,-12 -30,-3 q12,2 14,6 q-14,0 -19,9 q14,-2 18,2 q-9,7 -9,13 q12,-7 26,-17 Z'

/**
 * 생성 이미지(src/assets/char/*)가 있으면 그것을, 없으면 SVG 치비 캐릭터를 그린다.
 */
export function HermesSprite(props: Props) {
  const { race, look, stage, size = 220, className, job } = props
  const src = (job ? art(`char/${race}-${look}-${stage}-${job}.png`) : undefined) ?? art(`char/${race}-${look}-${stage}.png`)
  if (!src) return <SvgHermes {...props} size={size} className={className} />
  return <img src={src} alt="" width={size} height={size * 1.2} className={`sprite-img ${className ?? ''}`} style={{ objectFit: 'contain' }} />
}

function SvgHermes({ race, look, hair, stage, mood = 'normal', size = 220, className }: Props) {
  const p = PROPORTIONS[stage]
  const ground = 228
  const cx = 100
  const bodyTop = ground - p.legH - p.bodyH
  const hy = bodyTop - p.headR * 0.78
  const r = p.headR
  const skin = SKIN[race]
  const outfit = OUTFIT[race]
  const ws = r / 40
  const isBaby = stage === 0

  return (
    <svg viewBox="0 0 200 240" width={size} height={size * 1.2} className={className} role="img" aria-label="헤르메스">
      <ellipse cx={cx} cy={ground + 4} rx={p.bodyW * 0.75} ry={6} fill="rgba(0,0,0,.15)" />

      {race === 'spirit' && (
        <g opacity={0.7}>
          <ellipse cx={cx - 34} cy={bodyTop + 14} rx={30} ry={16} fill="#bff3ff" transform={`rotate(-30 ${cx - 34} ${bodyTop + 14})`} />
          <ellipse cx={cx + 34} cy={bodyTop + 14} rx={30} ry={16} fill="#bff3ff" transform={`rotate(30 ${cx + 34} ${bodyTop + 14})`} />
          <ellipse cx={cx - 26} cy={bodyTop + 36} rx={18} ry={10} fill="#e0c8ff" transform={`rotate(20 ${cx - 26} ${bodyTop + 36})`} />
          <ellipse cx={cx + 26} cy={bodyTop + 36} rx={18} ry={10} fill="#e0c8ff" transform={`rotate(-20 ${cx + 26} ${bodyTop + 36})`} />
        </g>
      )}
      {race === 'demon' && (
        <path d={`M${cx + p.bodyW * 0.4},${ground - p.legH - 10} q30,6 26,-22 q-2,-8 6,-12 l-2,10 l9,-4 q-8,8 -6,12 q4,30 -33,26`} fill="#3b2140" />
      )}
      {look === 'girl' && !isBaby && (
        <rect x={cx - r * 1.02} y={hy - r * 0.3} width={r * 2.04} height={r * 1.2 + p.bodyH * 0.45} rx={r * 0.7} fill={hair} />
      )}

      {/* 다리 + 날개 샌들 */}
      {!isBaby && (
        <g>
          <rect x={cx - 15} y={ground - p.legH - 4} width={11} height={p.legH + 2} rx={5} fill={skin} />
          <rect x={cx + 4} y={ground - p.legH - 4} width={11} height={p.legH + 2} rx={5} fill={skin} />
          <rect x={cx - 18} y={ground - 6} width={15} height={7} rx={3} fill="#a0703c" />
          <rect x={cx + 3} y={ground - 6} width={15} height={7} rx={3} fill="#a0703c" />
          <path d={WING} fill="#fff" stroke="#d7d0e8" strokeWidth={1} transform={`translate(${cx - 17},${ground - 4}) scale(.45)`} />
          <path d={WING} fill="#fff" stroke="#d7d0e8" strokeWidth={1} transform={`translate(${cx + 17},${ground - 4}) scale(-.45,.45)`} />
        </g>
      )}

      {/* 몸통 */}
      {isBaby ? (
        <ellipse cx={cx} cy={bodyTop + p.bodyH * 0.55} rx={p.bodyW / 2} ry={p.bodyH * 0.6} fill={outfit} />
      ) : look === 'girl' ? (
        <path d={`M${cx - p.bodyW * 0.32},${bodyTop} L${cx + p.bodyW * 0.32},${bodyTop} L${cx + p.bodyW * 0.62},${bodyTop + p.bodyH} Q${cx},${bodyTop + p.bodyH + 8} ${cx - p.bodyW * 0.62},${bodyTop + p.bodyH} Z`} fill={outfit} />
      ) : (
        <rect x={cx - p.bodyW / 2} y={bodyTop} width={p.bodyW} height={p.bodyH} rx={14} fill={outfit} />
      )}
      {!isBaby && <rect x={cx - p.bodyW * 0.45} y={bodyTop + p.bodyH * 0.42} width={p.bodyW * 0.9} height={5} rx={2} fill="#f2c14e" />}
      {race === 'automata' && !isBaby && <circle cx={cx} cy={bodyTop + p.bodyH * 0.22} r={6} fill="#f2c14e" stroke="#8a5a1e" strokeWidth={2} />}

      {/* 팔 */}
      <rect x={cx - p.bodyW / 2 - 9} y={bodyTop + 4} width={11} height={p.bodyH * 0.55} rx={5.5} fill={skin} transform={`rotate(12 ${cx - p.bodyW / 2} ${bodyTop})`} />
      <rect x={cx + p.bodyW / 2 - 2} y={bodyTop + 4} width={11} height={p.bodyH * 0.55} rx={5.5} fill={skin} transform={`rotate(-12 ${cx + p.bodyW / 2} ${bodyTop})`} />

      {/* 귀 */}
      {race === 'spirit' && (
        <>
          <path d={`M${cx - r * 0.9},${hy} l-18,-16 l10,24 Z`} fill={skin} />
          <path d={`M${cx + r * 0.9},${hy} l18,-16 l-10,24 Z`} fill={skin} />
        </>
      )}
      {race === 'automata' && (
        <>
          <circle cx={cx - r} cy={hy + 4} r={8} fill="#c9a36a" stroke="#8a5a1e" strokeWidth={2} />
          <circle cx={cx + r} cy={hy + 4} r={8} fill="#c9a36a" stroke="#8a5a1e" strokeWidth={2} />
        </>
      )}

      {/* 얼굴 */}
      <circle cx={cx} cy={hy} r={r} fill={skin} />
      <Face cx={cx} cy={hy + r * 0.18} r={r} eye={EYE[race]} mood={mood} />
      {race === 'automata' && <path d={`M${cx - r * 0.75},${hy + r * 0.45} l8,0`} stroke="#b9ab96" strokeWidth={1.5} />}

      {/* 앞머리 */}
      <path
        d={`M${cx - r * 1.02},${hy + 4} Q${cx - r * 1.05},${hy - r * 1.15} ${cx},${hy - r * 1.08} Q${cx + r * 1.05},${hy - r * 1.15} ${cx + r * 1.02},${hy + 4}
            L${cx + r * 0.72},${hy - r * 0.32} L${cx + r * 0.38},${hy - r * 0.12} L${cx + r * 0.1},${hy - r * 0.42} L${cx - r * 0.22},${hy - r * 0.14} L${cx - r * 0.55},${hy - r * 0.4} L${cx - r * 0.8},${hy - r * 0.1} Z`}
        fill={hair}
      />
      {isBaby && <circle cx={cx} cy={hy - r * 1.08} r={5} fill={hair} />}

      {/* 머리 장식: 날개 모자 · 뿔 · 안테나 */}
      {race === 'demon' && (
        <>
          <path d={`M${cx - r * 0.55},${hy - r * 0.85} q-14,-18 -6,-34 q4,18 16,26 Z`} fill="#2b1c2e" />
          <path d={`M${cx + r * 0.55},${hy - r * 0.85} q14,-18 6,-34 q-4,18 -16,26 Z`} fill="#2b1c2e" />
        </>
      )}
      {race === 'automata' && (
        <>
          <line x1={cx} y1={hy - r * 1.05} x2={cx} y2={hy - r * 1.05 - 16} stroke="#8a5a1e" strokeWidth={3} />
          <circle cx={cx} cy={hy - r * 1.05 - 19} r={5} fill="#7df0ff" className="blink" />
        </>
      )}
      <path d={WING} fill="#fff" stroke="#cfc6e6" strokeWidth={1.2} transform={`translate(${cx - r * 0.82},${hy - r * 0.62}) scale(${ws})`} />
      <path d={WING} fill="#fff" stroke="#cfc6e6" strokeWidth={1.2} transform={`translate(${cx + r * 0.82},${hy - r * 0.62}) scale(${-ws},${ws})`} />
    </svg>
  )
}

function Face({ cx, cy, r, eye, mood }: { cx: number; cy: number; r: number; eye: string; mood: Mood }) {
  const ex = r * 0.4
  const ey = cy - 2
  const eyes =
    mood === 'happy' ? (
      <>
        <path d={`M${cx - ex - 6},${ey} q6,-8 12,0`} stroke={eye} strokeWidth={3} fill="none" strokeLinecap="round" />
        <path d={`M${cx + ex - 6},${ey} q6,-8 12,0`} stroke={eye} strokeWidth={3} fill="none" strokeLinecap="round" />
      </>
    ) : mood === 'tired' ? (
      <>
        <line x1={cx - ex - 6} y1={ey} x2={cx - ex + 6} y2={ey} stroke={eye} strokeWidth={3} strokeLinecap="round" />
        <line x1={cx + ex - 6} y1={ey} x2={cx + ex + 6} y2={ey} stroke={eye} strokeWidth={3} strokeLinecap="round" />
      </>
    ) : (
      <>
        <ellipse cx={cx - ex} cy={ey} rx={5.5} ry={7.5} fill={eye} />
        <ellipse cx={cx + ex} cy={ey} rx={5.5} ry={7.5} fill={eye} />
        <circle cx={cx - ex + 2} cy={ey - 3} r={2} fill="#fff" />
        <circle cx={cx + ex + 2} cy={ey - 3} r={2} fill="#fff" />
        {mood === 'upset' && (
          <>
            <line x1={cx - ex - 8} y1={ey - 14} x2={cx - ex + 5} y2={ey - 10} stroke="#5a3b3b" strokeWidth={2.5} strokeLinecap="round" />
            <line x1={cx + ex + 8} y1={ey - 14} x2={cx + ex - 5} y2={ey - 10} stroke="#5a3b3b" strokeWidth={2.5} strokeLinecap="round" />
          </>
        )}
      </>
    )
  const mouth =
    mood === 'upset' ? `M${cx - 5},${cy + 14} q5,-5 10,0` : mood === 'tired' ? `M${cx - 4},${cy + 13} l8,0` : `M${cx - 6},${cy + 11} q6,7 12,0`
  return (
    <g>
      {eyes}
      <ellipse cx={cx - ex - 8} cy={cy + 8} rx={6} ry={3.5} fill="#ff9bb0" opacity={0.55} />
      <ellipse cx={cx + ex + 8} cy={cy + 8} rx={6} ry={3.5} fill="#ff9bb0" opacity={0.55} />
      <path d={mouth} stroke="#7a3b3b" strokeWidth={2.5} fill="none" strokeLinecap="round" />
    </g>
  )
}
