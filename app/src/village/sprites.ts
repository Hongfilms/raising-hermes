/**
 * 도트 그림 — 타일·건물·캐릭터를 코드로 직접 그린다 (외부 에셋 없음 → 라이선스 걱정 없음).
 * 나중에 CC0 타일셋으로 바꿀 때는 drawTile / drawBuilding만 바꾸면 된다.
 */
import { type Building, type Tile, TILE, rand } from './map'

export type Dir = 'down' | 'up' | 'left' | 'right'
export interface Look {
  body: string
  skin: string
  hair: string
  hat?: string
  apron?: string
  accent?: 'horns' | 'glow' | 'antenna'
}

const OUTLINE = '#2b2233'

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

export function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16)
  const c = (v: number) => Math.max(0, Math.min(255, v + amount))
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`
}

const RACE_LOOK: Record<string, Omit<Look, 'hair'>> = {
  human: { body: '#4f7fcf', skin: '#f3d2b0' },
  demon: { body: '#7e4fb0', skin: '#ecc9df', accent: 'horns' },
  spirit: { body: '#39a99a', skin: '#e3f6f1', accent: 'glow' },
  automata: { body: '#7f8a98', skin: '#d9dfe6', accent: 'antenna' },
}

export const residentLook = (race: string | undefined, hair: string | undefined): Look => ({
  ...(RACE_LOOK[race ?? 'human'] ?? RACE_LOOK.human),
  hair: /^#[0-9a-f]{6}$/i.test(hair ?? '') ? hair! : '#8b5a3c',
})

export const GUARDIAN_LOOK: Look = { body: '#d9a441', skin: '#f3d2b0', hair: '#3a2a1a', hat: '#8a3b2e' }

export const NPC_LOOKS: Record<string, Look> = {
  'npc-lumi': { body: '#6b5fb5', skin: '#f3d2b0', hair: '#f2d27a' },
  'npc-felix': { body: '#c0584a', skin: '#e9c09a', hair: '#3b2a20', hat: '#2f4f8a' },
  'npc-mocha': { body: '#8b5e3c', skin: '#f3d2b0', hair: '#5a3a22', apron: '#f5f0e6' },
  'npc-dotori': { body: '#6a8f3a', skin: '#e9c09a', hair: '#a0522d', hat: '#c8a24a' },
  'npc-bolt': { body: '#5a6570', skin: '#d9a77c', hair: '#222222', hat: '#e0a030' },
  'npc-sage': { body: '#b5473b', skin: '#f0cfae', hair: '#e8e8e8' },
}

export function drawTile(ctx: CanvasRenderingContext2D, grid: Tile[][], x: number, y: number) {
  const t = grid[y][x]
  const ox = x * TILE
  const oy = y * TILE
  const grassy = t === 'grass' || t === 'flower' || t === 'tree' || t === 'fence' || t === 'wall'
  const base: Record<Tile, string> = {
    grass: '#7cc35a',
    flower: '#7cc35a',
    tree: '#7cc35a',
    fence: '#7cc35a',
    wall: '#7cc35a',
    path: '#dcc08a',
    door: '#dcc08a',
    stone: '#cfc6b6',
    board: '#cfc6b6',
    field: '#b6d77c',
    water: '#4a9fdc',
  }
  px(ctx, ox, oy, TILE, TILE, base[t])
  if (grassy) {
    for (let i = 0; i < 4; i++) px(ctx, ox + 1 + Math.floor(rand(x, y, i) * 14), oy + 1 + Math.floor(rand(x, y, i + 9) * 13), 1, 2, i % 2 ? '#69b04a' : '#95d470')
  }
  switch (t) {
    case 'flower':
      for (let i = 0; i < 3; i++) {
        const fx = ox + 2 + Math.floor(rand(x, y, 20 + i) * 11)
        const fy = oy + 2 + Math.floor(rand(x, y, 30 + i) * 11)
        px(ctx, fx, fy, 3, 3, ['#f7e26b', '#f59bbd', '#ffffff'][i])
        px(ctx, fx + 1, fy + 1, 1, 1, '#e0823d')
      }
      break
    case 'path':
    case 'door':
      for (let i = 0; i < 3; i++) px(ctx, ox + 1 + Math.floor(rand(x, y, 40 + i) * 14), oy + 1 + Math.floor(rand(x, y, 50 + i) * 14), 2, 1, '#c8a870')
      if (t === 'door') px(ctx, ox + 3, oy + 2, 10, 5, '#a0522d')
      break
    case 'stone':
    case 'board':
      px(ctx, ox, oy + 15, TILE, 1, '#b7ad9c')
      px(ctx, ox + (y % 2 ? 7 : 15), oy, 1, TILE, '#b7ad9c')
      if (t === 'board') {
        px(ctx, ox + 7, oy + 8, 2, 8, '#6b4a2b')
        px(ctx, ox + 1, oy + 1, 14, 9, '#5a3a22')
        px(ctx, ox + 2, oy + 2, 12, 7, '#a8743e')
        px(ctx, ox + 4, oy + 3, 4, 4, '#f3e3c3')
        px(ctx, ox + 9, oy + 4, 3, 3, '#f3e3c3')
      }
      break
    case 'field':
      px(ctx, ox, oy + (x % 2 ? 4 : 11), TILE, 1, '#a6c96c')
      break
    case 'water':
      for (let i = 0; i < 2; i++) px(ctx, ox + 1 + Math.floor(rand(x, y, 60 + i) * 10), oy + 2 + Math.floor(rand(x, y, 70 + i) * 11), 5, 1, '#8cc9f0')
      break
    case 'tree':
      px(ctx, ox + 3, oy + 13, 10, 2, 'rgba(0,0,0,0.2)')
      px(ctx, ox + 7, oy + 10, 3, 5, '#6b4a2b')
      px(ctx, ox + 2, oy + 1, 12, 10, '#2f7a3a')
      px(ctx, ox + 1, oy + 3, 14, 6, '#2f7a3a')
      px(ctx, ox + 4, oy + 2, 6, 4, '#4fa04a')
      px(ctx, ox + 5, oy + 3, 2, 1, '#7cc35a')
      break
    case 'fence':
      px(ctx, ox, oy + 6, TILE, 2, '#9a6a3a')
      px(ctx, ox, oy + 10, TILE, 2, '#9a6a3a')
      px(ctx, ox + 2, oy + 4, 2, 10, '#7a4f28')
      px(ctx, ox + 12, oy + 4, 2, 10, '#7a4f28')
      break
  }
}

export function drawBuilding(ctx: CanvasRenderingContext2D, b: Building) {
  const ox = b.x * TILE
  const oy = b.y * TILE
  const w = b.w * TILE
  const h = b.h * TILE
  const wallH = b.house != null ? 18 : 26
  const roofH = h - wallH
  px(ctx, ox + 4, oy + h - 3, w, 5, 'rgba(0,0,0,0.18)')
  px(ctx, ox + 1, oy + roofH, w - 2, wallH, b.wall)
  px(ctx, ox + 1, oy + h - 2, w - 2, 2, shade(b.wall, -40))
  px(ctx, ox, oy + roofH, 1, wallH, '#4a3828')
  px(ctx, ox + w - 1, oy + roofH, 1, wallH, '#4a3828')
  const doorPx = b.door.x * TILE
  for (let x = ox + 5; x < ox + w - 12; x += 22) {
    if (Math.abs(x + 5 - (doorPx + 8)) < 14) continue
    px(ctx, x, oy + roofH + 5, 10, 8, '#4a3828')
    px(ctx, x + 1, oy + roofH + 6, 8, 6, '#9ed4f0')
    px(ctx, x + 1, oy + roofH + 6, 3, 2, '#d8f1ff')
  }
  px(ctx, doorPx + 3, oy + h - 14, 10, 14, '#4a3828')
  px(ctx, doorPx + 4, oy + h - 13, 8, 13, '#8a5a32')
  px(ctx, doorPx + 10, oy + h - 7, 1, 2, '#f2d27a')
  px(ctx, ox - 2, oy + 1, w + 4, roofH + 1, '#3a2a22')
  px(ctx, ox - 1, oy + 2, w + 2, roofH - 1, b.roof)
  for (let y = oy + 6; y < oy + roofH; y += 4) px(ctx, ox - 1, y, w + 2, 1, shade(b.roof, -28))
  px(ctx, ox - 1, oy + 2, w + 2, 2, shade(b.roof, 30))
  if (b.house != null) {
    px(ctx, ox + w - 12, oy - 3, 6, 8, '#6d4c3d')
    px(ctx, ox + w - 13, oy - 4, 8, 2, '#4a3828')
  }
}

/** 16×16 캐릭터 한 명 (frame 0/1 = 걷기 두 동작) */
export function drawCharacter(ctx: CanvasRenderingContext2D, ox: number, oy: number, look: Look, dir: Dir, frame: number) {
  const step = frame % 2
  px(ctx, ox + 4, oy + 14, 8, 2, 'rgba(0,0,0,0.25)')
  px(ctx, ox + 5, oy + 11, 2, step ? 3 : 4, OUTLINE)
  px(ctx, ox + 9, oy + 11, 2, step ? 4 : 3, OUTLINE)
  px(ctx, ox + 4, oy + 7, 8, 5, OUTLINE)
  px(ctx, ox + 5, oy + 8, 6, 4, look.body)
  if (look.apron) px(ctx, ox + 6, oy + 9, 4, 3, look.apron)
  px(ctx, ox + 3, oy + 8 + step, 1, 3, look.body)
  px(ctx, ox + 12, oy + 9 - step, 1, 3, look.body)
  px(ctx, ox + 4, oy + 1, 8, 7, OUTLINE)
  px(ctx, ox + 5, oy + 2, 6, 5, look.skin)
  px(ctx, ox + 5, oy + 1, 6, 2, look.hair)
  if (dir === 'up') {
    px(ctx, ox + 5, oy + 2, 6, 4, look.hair)
  } else {
    px(ctx, ox + 5, oy + 3, 1, 2, look.hair)
    px(ctx, ox + 10, oy + 3, 1, 2, look.hair)
    const eyes = dir === 'left' ? [6, 8] : dir === 'right' ? [8, 10] : [6, 9]
    px(ctx, ox + eyes[0], oy + 4, 1, 1, OUTLINE)
    px(ctx, ox + eyes[1], oy + 4, 1, 1, OUTLINE)
  }
  if (look.hat) {
    px(ctx, ox + 4, oy, 8, 2, look.hat)
    px(ctx, ox + 3, oy + 2, 10, 1, shade(look.hat, -30))
  }
  if (look.accent === 'horns') {
    px(ctx, ox + 4, oy - 1, 1, 2, '#3a1f3a')
    px(ctx, ox + 11, oy - 1, 1, 2, '#3a1f3a')
  }
  if (look.accent === 'antenna') {
    px(ctx, ox + 8, oy - 2, 1, 3, '#555555')
    px(ctx, ox + 8, oy - 3, 1, 1, '#ff5a5a')
  }
  if (look.accent === 'glow') {
    px(ctx, ox + 2, oy + 3, 1, 1, '#bff7ff')
    px(ctx, ox + 13, oy + 6, 1, 1, '#bff7ff')
  }
}
