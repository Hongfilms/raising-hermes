/**
 * 도트 마을 지도 — 40×26 타일(16px). 건물·광장·훈련장·연못·나무를 코드로 배치하고,
 * 문에서 광장까지 길은 막힌 곳을 피해 자동으로 낸다(모든 건물이 광장과 이어지게).
 * 그림은 sprites.ts가 그린다 → 나중에 CC0 타일(Kenney Tiny Town)로 바꿔도 지도는 그대로.
 */
import type { PlaceId } from '../agent/bridge'

export const COLS = 40
export const ROWS = 26
export const TILE = 16

export type Tile = 'grass' | 'flower' | 'path' | 'door' | 'stone' | 'board' | 'field' | 'water' | 'tree' | 'wall' | 'fence'
export interface Point {
  x: number
  y: number
}
export interface Building {
  id: string
  place: PlaceId
  label: string
  icon: string
  x: number
  y: number
  w: number
  h: number
  roof: string
  wall: string
  house?: number
  door: Point
}

const HOUSE_SLOTS: Point[] = [
  { x: 13, y: 2 },
  { x: 18, y: 2 },
  { x: 23, y: 2 },
  { x: 13, y: 6 },
  { x: 18, y: 6 },
  { x: 23, y: 6 },
]
const HOUSE_ROOFS = ['#d9784f', '#6f8fd8', '#9c6bc4', '#5fae7b', '#d6a13a', '#c95f8a']

const building = (b: Omit<Building, 'door'>): Building => ({ ...b, door: { x: b.x + Math.floor(b.w / 2), y: b.y + b.h } })

export const BUILDINGS: Building[] = [
  building({ id: 'library', place: 'library', label: '도서관', icon: '📚', x: 3, y: 3, w: 8, h: 5, roof: '#5b6fb5', wall: '#eadfc6' }),
  building({ id: 'workshop', place: 'workshop', label: '작업실', icon: '📮', x: 29, y: 3, w: 8, h: 5, roof: '#8a5a3c', wall: '#ddcdaa' }),
  building({ id: 'cafe', place: 'cafe', label: '카페', icon: '☕', x: 3, y: 17, w: 7, h: 4, roof: '#c46a6a', wall: '#f0e2cc' }),
  building({ id: 'shop', place: 'shop', label: '잡화점', icon: '🛍️', x: 30, y: 17, w: 7, h: 4, roof: '#4f9a6a', wall: '#efe3c8' }),
  ...HOUSE_SLOTS.map((p, i) => building({ id: `house-${i}`, place: 'home', label: '집', icon: '🏠', x: p.x, y: p.y, w: 4, h: 3, roof: HOUSE_ROOFS[i], wall: '#f3e6cf', house: i })),
]

export const PLAZA = { x: 16, y: 11, w: 9, h: 5 }
export const BOARD: Point = { x: 20, y: 11 }
export const FIELD = { x: 14, y: 20, w: 12, h: 4 }
const POND = { cx: 34, cy: 12, rx: 3.2, ry: 2.2 }

/** 좌표마다 늘 같은 값이 나오는 0~1 난수 (지도가 매번 같게) */
export function rand(x: number, y: number, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt + 1, 1442695041)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const walkable = (t: Tile | undefined) => !!t && t !== 'water' && t !== 'tree' && t !== 'wall' && t !== 'fence' && t !== 'board'

const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS

/** 4방향 최단 경로 (출발점 제외, 도착점 포함). 못 가면 null */
export function findPath(grid: Tile[][], from: Point, to: Point, canUse: (t: Tile) => boolean = walkable): Point[] | null {
  if (!inside(from.x, from.y) || !inside(to.x, to.y)) return null
  if (from.x === to.x && from.y === to.y) return []
  const prev = new Int32Array(COLS * ROWS).fill(-2)
  const start = from.y * COLS + from.x
  const goal = to.y * COLS + to.x
  const queue = [start]
  prev[start] = -1
  for (let head = 0; head < queue.length; head++) {
    const k = queue[head]
    if (k === goal) {
      const path: Point[] = []
      for (let c = k; c !== start; c = prev[c]) path.push({ x: c % COLS, y: Math.floor(c / COLS) })
      return path.reverse()
    }
    const x = k % COLS
    const y = Math.floor(k / COLS)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx
      const ny = y + dy
      if (!inside(nx, ny)) continue
      const nk = ny * COLS + nx
      if (prev[nk] !== -2 || !canUse(grid[ny][nx])) continue
      prev[nk] = k
      queue.push(nk)
    }
  }
  return null
}

export function buildMap(): Tile[][] {
  const g: Tile[][] = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => 'grass' as Tile))
  const set = (x: number, y: number, t: Tile) => {
    if (inside(x, y)) g[y][x] = t
  }
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) if (((x - POND.cx) / POND.rx) ** 2 + ((y - POND.cy) / POND.ry) ** 2 <= 1) set(x, y, 'water')
  for (let y = PLAZA.y; y < PLAZA.y + PLAZA.h; y++) for (let x = PLAZA.x; x < PLAZA.x + PLAZA.w; x++) set(x, y, 'stone')
  for (let y = FIELD.y; y < FIELD.y + FIELD.h; y++) for (let x = FIELD.x; x < FIELD.x + FIELD.w; x++) set(x, y, 'field')
  const gapX = FIELD.x + 5
  for (let x = FIELD.x - 1; x <= FIELD.x + FIELD.w; x++) {
    set(x, FIELD.y + FIELD.h, 'fence')
    if (x !== gapX && x !== gapX + 1) set(x, FIELD.y - 1, 'fence')
  }
  for (let y = FIELD.y - 1; y <= FIELD.y + FIELD.h; y++) {
    set(FIELD.x - 1, y, 'fence')
    set(FIELD.x + FIELD.w, y, 'fence')
  }
  for (const b of BUILDINGS) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) set(x, y, 'wall')
  for (let x = 0; x < COLS; x++) {
    set(x, 0, 'tree')
    set(x, ROWS - 1, 'tree')
  }
  for (let y = 0; y < ROWS; y++) {
    set(0, y, 'tree')
    set(COLS - 1, y, 'tree')
  }

  // 문 → 광장 가운데로 길 내기
  const center = { x: PLAZA.x + 4, y: PLAZA.y + 2 }
  const carve = (from: Point) => {
    const route = findPath(g, from, center, (t) => t !== 'wall' && t !== 'water' && t !== 'fence' && t !== 'tree')
    for (const p of route ?? []) if (g[p.y][p.x] === 'grass') g[p.y][p.x] = 'path'
  }
  for (const b of BUILDINGS) {
    carve(b.door)
    set(b.door.x, b.door.y, 'door')
  }
  carve({ x: gapX, y: FIELD.y - 1 })
  set(gapX, FIELD.y - 1, 'path')
  set(gapX + 1, FIELD.y - 1, 'path')
  set(BOARD.x, BOARD.y, 'board')

  // 나무·꽃 (길·문·건물·광장·훈련장 바로 옆은 비워 둔다 → 막히지 않게)
  const busy = new Set<Tile>(['path', 'door', 'stone', 'field', 'wall', 'fence', 'board', 'water'])
  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      if (g[y][x] !== 'grass') continue
      let near = false
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (busy.has(g[y + dy][x + dx])) near = true
      const r = rand(x, y)
      if (!near && r < 0.08) g[y][x] = 'tree'
      else if (r > 0.93) g[y][x] = 'flower'
    }
  }
  return g
}

/** 장소마다 주민이 서 있을 만한 칸 */
export function placeSpots(grid: Tile[][], place: PlaceId, house = 0): Point[] {
  const out: Point[] = []
  const add = (x: number, y: number) => {
    if (inside(x, y) && walkable(grid[y][x])) out.push({ x, y })
  }
  if (place === 'plaza') {
    for (let y = PLAZA.y; y < PLAZA.y + PLAZA.h; y++) for (let x = PLAZA.x; x < PLAZA.x + PLAZA.w; x++) add(x, y)
    return out
  }
  if (place === 'training') {
    for (let y = FIELD.y; y < FIELD.y + FIELD.h; y++) for (let x = FIELD.x; x < FIELD.x + FIELD.w; x++) add(x, y)
    return out
  }
  const b = place === 'home' ? BUILDINGS.find((x) => x.house === house % 6) : BUILDINGS.find((x) => x.place === place)
  if (!b) return out
  for (let dy = 0; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + dy <= (place === 'home' ? 1 : 2)) add(b.door.x + dx, b.door.y + dy)
  return out
}
