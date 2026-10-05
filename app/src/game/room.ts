/**
 * 🏠 방 꾸미기 — 가구를 사고, 옮기고, 보관한다 (심즈식).
 * 가구는 능력에 영향을 주지 않는다. 기능이 있는 가구를 치우면 그 기능은 "모든 메뉴"에서 연다.
 */
import type { GameState } from './types'
import { GRID, STARTER_ITEMS, drawPos, floorOf, jobItem, roomItem, spanOf, uvAt } from './data/roomItems'
import type { SkillStat } from './types'
import { josa } from './josa'

export const ownedItems = (g: GameState) => g.roomOwned ?? STARTER_ITEMS
export const placedItems = (g: GameState) => g.roomItems ?? STARTER_ITEMS
export const storedItems = (g: GameState) => ownedItems(g).filter((id) => !placedItems(g).includes(id))

/** 가구가 놓인 칸과 방향 (옮기거나 돌린 적 있으면 그대로, 아니면 그 방의 처음 자리) */
export function itemCell(g: GameState, id: string) {
  const item = roomItem(id)
  const moved = g.isoLayout?.[id]
  const flip = moved?.flip ?? item?.flip ?? false
  const turned = moved?.turned ?? false
  const [n, m] = item ? spanOf(item, flip) : [1, 1]
  const first = floorOf(g.wallpaper).cells?.[id] ?? item?.cell ?? [5, 5]
  const fit = (v: number, s: number) => Math.min(GRID - s, Math.max(0, Math.round(v)))
  return { i: fit(moved?.i ?? first[0], n), j: fit(moved?.j ?? first[1], m), flip, turned, n, m }
}

/** 가구 그림을 그릴 자리 (방 그림 기준 %) */
export function itemPos(g: GameState, id: string, at?: { i: number; j: number }) {
  const item = roomItem(id)
  const c = itemCell(g, id)
  if (!item) return { x: 50, y: 80, w: 8, depth: 80, flip: false, turned: false }
  return { ...drawPos(floorOf(g.wallpaper), item, at?.i ?? c.i, at?.j ?? c.j, c.flip, c.turned), flip: c.flip, turned: c.turned }
}

/** 지금 가구들이 차지한 칸 (깔개처럼 납작한 것은 빼고, 옮기는 가구도 뺀다) + 방 그림에 막힌 칸 */
export function occupied(g: GameState, except?: string) {
  const taken = new Set<string>(floorOf(g.wallpaper).blocked ?? [])
  for (const id of placedItems(g)) {
    const it = roomItem(id)
    if (!it || it.flat || id === except) continue
    const c = itemCell(g, id)
    for (let di = 0; di < c.n; di++) for (let dj = 0; dj < c.m; dj++) taken.add(`${c.i + di},${c.j + dj}`)
  }
  return taken
}

/** 원하는 칸에서 가장 가까운 빈 칸 (가구가 차지하는 칸이 모두 비어 있어야 한다) */
export function freeCell(g: GameState, id: string, want: { i: number; j: number }, flip?: boolean) {
  const it = roomItem(id)
  if (!it) return want
  const [n, m] = spanOf(it, flip ?? itemCell(g, id).flip)
  const clamp = { i: Math.min(GRID - n, Math.max(0, want.i)), j: Math.min(GRID - m, Math.max(0, want.j)) }
  if (it.flat) return clamp
  const taken = occupied(g, id)
  const fits = (i: number, j: number) => {
    if (i < 0 || j < 0 || i + n > GRID || j + m > GRID) return false
    for (let di = 0; di < n; di++) for (let dj = 0; dj < m; dj++) if (taken.has(`${i + di},${j + dj}`)) return false
    return true
  }
  for (let r = 0; r < GRID * 2; r++) {
    for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
      if (fits(clamp.i + di, clamp.j + dj)) return { i: clamp.i + di, j: clamp.j + dj }
    }
  }
  return clamp
}

/** 화면 자리(%) → 그 가구의 뒤 모서리 칸 (끄는 점은 가구가 차지한 칸들의 가운데) */
export function cellUnder(g: GameState, id: string, x: number, y: number) {
  const { n, m } = itemCell(g, id)
  const { u, v } = uvAt(floorOf(g.wallpaper), x, y)
  return { i: Math.min(GRID - n, Math.max(0, Math.round(u * GRID - n / 2))), j: Math.min(GRID - m, Math.max(0, Math.round(v * GRID - m / 2))) }
}

export function buyItem(g: GameState, id: string): GameState {
  const item = roomItem(id)
  if (!item?.price || ownedItems(g).includes(id)) return g
  // 도토리가 다녀간 날은 깎아 준 값으로
  const pct = g.visits?.discount?.day === new Date().toLocaleDateString('sv-SE') ? g.visits.discount.percent : 0
  const price = Math.round((item.price * (100 - pct)) / 100)
  if (g.gold < price) return g
  // 산 가구는 바로 방의 빈 칸에 놓인다
  return placeItem({
    ...g,
    gold: g.gold - price,
    roomOwned: [...ownedItems(g), id],
    roomItems: placedItems(g),
    log: [...g.log, { at: Date.now(), text: `🛍️ ${josa(item.name, '을', '를')} 들였어요 (-${price}C)` }].slice(-200),
  }, id)
}

export const storeItem = (g: GameState, id: string): GameState => ({ ...g, roomOwned: ownedItems(g), roomItems: placedItems(g).filter((x) => x !== id) })

/** 보관함에서 꺼내 놓기 — 처음 자리가 차 있으면 가까운 빈 칸으로 */
export function placeItem(g: GameState, id: string): GameState {
  if (!ownedItems(g).includes(id) || placedItems(g).includes(id)) return g
  const next = { ...g, roomOwned: ownedItems(g), roomItems: [...placedItems(g), id] }
  const c = itemCell(next, id)
  return moveItem(next, id, c.i, c.j)
}

/** 끌어다 놓으면 그 칸에 딱 맞춰 놓인다 (다른 가구가 있으면 옆 빈 칸으로) */
export function moveItem(g: GameState, id: string, i: number, j: number): GameState {
  const c = freeCell(g, id, { i, j })
  const cur = itemCell(g, id)
  return { ...g, isoLayout: { ...(g.isoLayout ?? {}), [id]: { flip: cur.flip, turned: cur.turned, i: c.i, j: c.j } } }
}

/**
 * 🔄 가구를 돌려 놓는다 — 차지하는 칸의 가로세로가 바뀌므로, 겹치면 옆 빈 칸으로 옮긴다.
 * 뒷모습 그림이 있는 가구(hasBack)는 네 방향으로 돈다: 앞(오른쪽 아래) → 앞(왼쪽 아래) → 뒤(왼쪽 위) → 뒤(오른쪽 위).
 * 뒷모습 그림이 없으면 지금처럼 좌우 두 방향만.
 */
export function flipItem(g: GameState, id: string, hasBack = false): GameState {
  const cur = itemCell(g, id)
  // (flip, turned): (F,F) → (T,F) → (F,T) → (T,T) → 처음으로
  const flip = !cur.flip
  const turned = hasBack ? (cur.flip ? !cur.turned : cur.turned) : false
  const c = freeCell(g, id, { i: cur.i, j: cur.j }, flip)
  return { ...g, isoLayout: { ...(g.isoLayout ?? {}), [id]: { flip, turned, i: c.i, j: c.j } } }
}

/** 처음 자리로 */
export function resetLayout(g: GameState): GameState {
  return { ...g, isoLayout: {} }
}

/** 🎁 직업을 얻으면 그 직업의 물건이 방에 놓인다 (한 번만, 직업이 바뀌어도 받은 물건은 남는다) */
export function awardJobItem(g: GameState, stat: SkillStat, jobTitle: string): GameState {
  const item = jobItem(stat)
  if (!item || ownedItems(g).includes(item.id)) return g
  return placeItem({
    ...g,
    roomOwned: [...ownedItems(g), item.id],
    roomItems: placedItems(g),
    log: [...g.log, { at: Date.now(), text: `🎁 ${josa(jobTitle, '이', '가')} 된 기념으로 ${josa(item.name, '을', '를')} 받았다` }].slice(-200),
  }, item.id)
}
