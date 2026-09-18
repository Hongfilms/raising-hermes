/**
 * 도트 그림 — 땅·나무·건물은 CC0 타일셋(Kenney "Tiny Town", public/village/tiny-town.png)으로 그리고,
 * 주민·NPC 캐릭터는 코드로 그린다(타일셋에 걷는 캐릭터가 없어서, 종족별 색·뿔·빛도 살릴 겸).
 * 타일셋을 아직 못 읽었을 때는 예전처럼 코드로 그린 그림으로 버틴다 → 마을이 비어 보이지 않게.
 */
import { type Building, type Tile, TILE, rand } from './map'

// ── CC0 타일셋 (16px 타일 12×11, 여백 없음) ──
const SHEET_SRC = '/village/tiny-town.png'
const SHEET_COLS = 12
let sheet: HTMLImageElement | null = null
let ready = false

const CHAR_SRC = '/village/tiny-dungeon.png'
let chars: HTMLImageElement | null = null
let charsReady = false

export function loadSheet(onReady?: () => void) {
  if (sheet) return
  const img = new Image()
  img.src = SHEET_SRC
  img.onload = () => {
    ready = true
    onReady?.()
  }
  img.onerror = () => {
    ready = false // 코드로 그린 그림으로 버틴다
  }
  sheet = img
  // 캐릭터도 같은 시리즈의 CC0 타일(Tiny Dungeon)에서 가져온다
  const c = new Image()
  c.src = CHAR_SRC
  c.onload = () => {
    charsReady = true
    onReady?.()
  }
  c.onerror = () => {
    charsReady = false
  }
  chars = c
}
export const sheetReady = () => ready

/** 다른 화면(공방)에서도 같은 타일을 쓸 수 있게 */
export function drawFrom(ctx: CanvasRenderingContext2D, which: 'town' | 'chars', index: number, x: number, y: number, size = TILE) {
  const img = which === 'town' ? sheet : chars
  const ok = which === 'town' ? ready : charsReady
  if (!img || !ok) return false
  ctx.drawImage(img, (index % SHEET_COLS) * 16, Math.floor(index / SHEET_COLS) * 16, 16, 16, x, y, size, size)
  return true
}
export const charTileOf = (look: Look) => look.tile ?? null

/** 타일 한 장 (index = 0~131) */
function tile(ctx: CanvasRenderingContext2D, index: number, x: number, y: number) {
  if (!sheet) return
  ctx.drawImage(sheet, (index % SHEET_COLS) * 16, Math.floor(index / SHEET_COLS) * 16, 16, 16, x, y, TILE, TILE)
}

/** 무엇을 어떤 타일로 그릴지 — 타일셋을 바꾸면 이 표만 손보면 된다 */
const T = {
  grass: [0, 0, 0, 1],
  // 17(새싹)은 멀리서 보면 검은 낙서처럼 보여서 뺐다
  flower: [2],
  dirt: [39, 40, 41],
  // 한 칸에 딱 들어가는 나무만 (6·19 같은 것은 여러 칸짜리 나무의 조각이라 안 쓴다)
  tree: [4, 28, 3, 27],
  mushroom: 29,
  board: 57,
  fenceH: 45,
  fenceV: 56,
  roof: { a: [48, 49, 50], b: [60, 61, 62], red: { a: [52, 53, 54], b: [64, 65, 66] } },
  wall: { top: [72, 73, 74], bottom: [84, 85, 86], door: 87 },
}
const pick = (list: number[], x: number, y: number, salt: number) => list[Math.floor(rand(x, y, salt) * list.length) % list.length]

export type Dir = 'down' | 'up' | 'left' | 'right'
export interface Look {
  body: string
  skin: string
  hair: string
  hat?: string
  apron?: string
  accent?: 'horns' | 'glow' | 'antenna'
  /** CC0 캐릭터 타일 번호 (Tiny Dungeon) — 없으면 코드로 그린다 */
  tile?: number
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

/** 종족 → CC0 캐릭터 타일 (남/여 두 가지씩) */
const RACE_TILES: Record<string, [number, number]> = {
  human: [98, 99], // 마을 청년 / 긴 머리 마을 처녀
  demon: [110, 84], // 붉은 마족 / 보라 마법사
  spirit: [108, 108], // 초록 정령
  automata: [96, 97], // 갑옷 기사 (금속 몸)
}

const RACE_LOOK: Record<string, Omit<Look, 'hair'>> = {
  human: { body: '#4f7fcf', skin: '#f3d2b0' },
  demon: { body: '#7e4fb0', skin: '#ecc9df', accent: 'horns' },
  spirit: { body: '#39a99a', skin: '#e3f6f1', accent: 'glow' },
  automata: { body: '#7f8a98', skin: '#d9dfe6', accent: 'antenna' },
}

export const residentLook = (race: string | undefined, hair: string | undefined, look?: string): Look => ({
  ...(RACE_LOOK[race ?? 'human'] ?? RACE_LOOK.human),
  hair: /^#[0-9a-f]{6}$/i.test(hair ?? '') ? hair! : '#8b5a3c',
  tile: (RACE_TILES[race ?? 'human'] ?? RACE_TILES.human)[look === 'girl' ? 1 : 0],
})

export const GUARDIAN_LOOK: Look = { body: '#d9a441', skin: '#f3d2b0', hair: '#3a2a1a', hat: '#8a3b2e', tile: 85 }

export const NPC_LOOKS: Record<string, Look> = {
  'npc-lumi': { body: '#6b5fb5', skin: '#f3d2b0', hair: '#f2d27a', tile: 100 }, // 백발 사서
  'npc-felix': { body: '#c0584a', skin: '#e9c09a', hair: '#3b2a20', hat: '#2f4f8a', tile: 112 }, // 두건 쓴 소식통
  'npc-mocha': { body: '#8b5e3c', skin: '#f3d2b0', hair: '#5a3a22', apron: '#f5f0e6', tile: 88 }, // 카페 주인
  'npc-dotori': { body: '#6a8f3a', skin: '#e9c09a', hair: '#a0522d', hat: '#c8a24a', tile: 86 }, // 잡화점 아저씨
  'npc-bolt': { body: '#5a6570', skin: '#d9a77c', hair: '#222222', hat: '#e0a030', tile: 87 }, // 작업반장
  'npc-sage': { body: '#b5473b', skin: '#f0cfae', hair: '#e8e8e8', tile: 84 }, // 훈련 교관
}

/** 땅 한 칸 — 타일셋이 준비됐으면 CC0 타일로, 아니면 코드 그림으로 */
export function drawTile(ctx: CanvasRenderingContext2D, grid: Tile[][], x: number, y: number) {
  if (!ready) return drawTileByCode(ctx, grid, x, y)
  const t = grid[y][x]
  const ox = x * TILE
  const oy = y * TILE
  // 땅은 언제나 먼저 깔고, 그 위에 물건을 얹는다 (나무·표지판은 배경이 비어 있다)
  const ground = t === 'path' || t === 'door' || t === 'stone' || t === 'board' ? T.dirt : T.grass
  tile(ctx, pick(ground, x, y, 1), ox, oy)
  switch (t) {
    case 'flower':
      tile(ctx, pick(T.flower, x, y, 2), ox, oy)
      if (rand(x, y, 3) > 0.85) tile(ctx, T.mushroom, ox, oy)
      break
    case 'tree':
      tile(ctx, pick(T.tree, x, y, 4), ox, oy)
      break
    case 'board':
      tile(ctx, T.board, ox, oy)
      break
    case 'fence':
      tile(ctx, T.fenceH, ox, oy)
      break
    case 'wall':
      tile(ctx, T.fenceV, ox, oy)
      break
    case 'water':
      drawWater(ctx, x, y)
      break
    case 'field':
      tile(ctx, 1, ox, oy)
      break
    default:
      break
  }
}

/** 타일셋에 물이 없어서 연못만 코드로 그린다 */
function drawWater(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const ox = x * TILE
  const oy = y * TILE
  px(ctx, ox, oy, TILE, TILE, '#4a9fdc')
  px(ctx, ox, oy, TILE, 2, '#3f8cc4')
  for (let i = 0; i < 2; i++) px(ctx, ox + 1 + Math.floor(rand(x, y, 60 + i) * 10), oy + 3 + Math.floor(rand(x, y, 70 + i) * 10), 5, 1, '#8cc9f0')
}

function drawTileByCode(ctx: CanvasRenderingContext2D, grid: Tile[][], x: number, y: number) {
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

/** 건물 — 지붕 줄 + 벽 줄로 쌓아 올린다 (문은 아래 줄 가운데) */
export function drawBuilding(ctx: CanvasRenderingContext2D, b: Building) {
  if (!ready) return drawBuildingByCode(ctx, b)
  const red = b.house != null ? b.house % 2 === 1 : b.id === 'cafe' || b.id === 'workshop'
  const roof = red ? T.roof.red : T.roof
  const roofRows = b.h >= 4 ? 2 : 1
  const edge = (row: number[], i: number) => (i === 0 ? row[0] : i === b.w - 1 ? row[2] : row[1])
  for (let i = 0; i < b.w; i++) {
    let r = 0
    if (roofRows === 2) tile(ctx, edge(roof.a, i), (b.x + i) * TILE, (b.y + r++) * TILE)
    tile(ctx, edge(roof.b, i), (b.x + i) * TILE, (b.y + r++) * TILE)
    for (let row = r; row < b.h; row++) {
      const last = row === b.h - 1
      const isDoor = last && b.x + i === b.door.x
      tile(ctx, isDoor ? T.wall.door : edge(last ? T.wall.bottom : T.wall.top, i), (b.x + i) * TILE, (b.y + row) * TILE)
    }
  }
  px(ctx, b.x * TILE + 2, (b.y + b.h) * TILE - 2, b.w * TILE, 4, 'rgba(0,0,0,0.18)')
}

function drawBuildingByCode(ctx: CanvasRenderingContext2D, b: Building) {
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

/** 16×16 캐릭터 한 명 — CC0 타일이 있으면 그걸로, 없으면 코드로 그린다 */
export function drawCharacter(ctx: CanvasRenderingContext2D, ox: number, oy: number, look: Look, dir: Dir, frame: number) {
  if (!charsReady || !chars || look.tile == null) return drawCharacterByCode(ctx, ox, oy, look, dir, frame)
  const sx = (look.tile % SHEET_COLS) * 16
  const sy = Math.floor(look.tile / SHEET_COLS) * 16
  // 걷기 그림이 없어서: 한 걸음마다 1px 들썩이고, 왼쪽으로 갈 때는 좌우를 뒤집는다
  const bob = frame % 2 ? -1 : 0
  px(ctx, ox + 4, oy + 14, 8, 2, 'rgba(0,0,0,0.25)')
  if (dir === 'left') {
    ctx.save()
    ctx.translate(ox + TILE, oy + bob)
    ctx.scale(-1, 1)
    ctx.drawImage(chars, sx, sy, 16, 16, 0, 0, TILE, TILE)
    ctx.restore()
    return
  }
  ctx.drawImage(chars, sx, sy, 16, 16, ox, oy + bob, TILE, TILE)
}

function drawCharacterByCode(ctx: CanvasRenderingContext2D, ox: number, oy: number, look: Look, dir: Dir, frame: number) {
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
