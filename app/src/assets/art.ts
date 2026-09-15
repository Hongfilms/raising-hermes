/**
 * scripts/gen-assets.mjs 로 생성한 이미지 목록.
 * 빌드 시점에 실제로 있는 파일만 잡히므로, 없는 이미지는 요청하지 않고 곧바로 SVG로 대체된다.
 * 게임에는 optimize-assets.py가 만든 .webp가 들어가고, 갓 생성된 .png도 그대로 쓸 수 있다.
 */
const files = import.meta.glob<string>('./**/*.{png,webp,jpg}', { eager: true, query: '?url', import: 'default' })

export const art = (path: string): string | undefined =>
  files[`./${path.replace(/\.png$/, '.webp')}`] ?? files[`./${path}`]
