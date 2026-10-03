/**
 * scripts/gen-assets.mjs 로 생성한 이미지 목록.
 * 빌드 시점에 실제로 있는 파일만 잡히므로, 없는 이미지는 요청하지 않고 곧바로 SVG로 대체된다.
 * 게임에는 optimize-assets.py가 만든 .webp가 들어가고, 갓 생성된 .png도 그대로 쓸 수 있다.
 */
const files = import.meta.glob<string>('./**/*.{png,webp,jpg}', { eager: true, query: '?url', import: 'default' })

export const art = (path: string): string | undefined =>
  files[`./${path.replace(/\.png$/, '.webp')}`] ?? files[`./${path}`]

/** 🎞️ 움직임 프레임 (scripts/sprite-split.sh가 만든다) — 0 기본 · 1 눈 깜빡임 · 2 날개 올림 · 3 날개 내림. scale = 한 장짜리 그림과 같은 키로 보이게 하는 폭 배율 */
const animMeta = import.meta.glob<Record<string, { frames: number; scale: number }>>('./iso/anim/frames.json', { eager: true, import: 'default' })
export function animOf(name: string): { frames: string[]; scale: number } | undefined {
  const meta = Object.values(animMeta)[0]?.[name]
  if (!meta) return undefined
  const frames = Array.from({ length: meta.frames }, (_, k) => art(`iso/anim/${name}-${k}.png`))
  return frames.every(Boolean) ? { frames: frames as string[], scale: meta.scale } : undefined
}
