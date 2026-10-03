/**
 * 🏠 방 꾸미기 — 가구를 사고, 옮기고, 보관한다 (심즈식).
 * 가구는 능력에 영향을 주지 않는다. 기능이 있는 가구를 치우면 그 기능은 "모든 메뉴"에서 연다.
 */
import type { GameState } from './types'
import { GRID, STARTER_ITEMS, cellOf, cellPos, jobItem, roomItem } from './data/roomItems'
import type { SkillStat } from './types'
import { josa } from './josa'

export const ownedItems = (g: GameState) => g.roomOwned ?? STARTER_ITEMS
export const placedItems = (g: GameState) => g.roomItems ?? STARTER_ITEMS
export const storedItems = (g: GameState) => ownedItems(g).filter((id) => !placedItems(g).includes(id))

/** 가구의 지금 자리와 방향 (옮기거나 돌린 적 있으면 그대로) */
export function itemPos(g: GameState, id: string) {
  const item = roomItem(id)
  const moved = g.isoLayout?.[id]
  return { x: moved?.x ?? item?.x ?? 50, y: moved?.y ?? item?.y ?? 80, flip: moved?.flip ?? item?.flip ?? false }
}

/** 지금 가구들이 차지한 칸 (깔개처럼 납작한 것은 빼고, 옮기는 가구도 뺀다) */
function occupied(g: GameState, except: string) {
  const taken = new Set<string>()
  for (const id of placedItems(g)) {
    const it = roomItem(id)
    if (!it || it.flat || id === except) continue
    const s = it.size ?? 1
    const p = itemPos(g, id)
    const c = cellOf(p.x, p.y, s)
    for (let di = 0; di < s; di++) for (let dj = 0; dj < s; dj++) taken.add(`${c.i + di},${c.j + dj}`)
  }
  return taken
}

/** 원하는 칸에서 가장 가까운 빈 칸 (가구 크기만큼 비어 있어야 한다) */
export function freeCell(g: GameState, id: string, want: { i: number; j: number }) {
  const it = roomItem(id)
  const s = it?.size ?? 1
  if (it?.flat) return want
  const taken = occupied(g, id)
  const fits = (i: number, j: number) => {
    if (i < 0 || j < 0 || i + s > GRID || j + s > GRID) return false
    for (let di = 0; di < s; di++) for (let dj = 0; dj < s; dj++) if (taken.has(`${i + di},${j + dj}`)) return false
    return true
  }
  for (let r = 0; r < GRID * 2; r++) {
    for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
      if (fits(want.i + di, want.j + dj)) return { i: want.i + di, j: want.j + dj }
    }
  }
  return want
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
  const p = itemPos(next, id)
  return moveItem(next, id, p.x, p.y)
}

/** 끌어다 놓으면 가장 가까운 칸에 딱 맞춰 놓인다 (다른 가구가 있으면 옆 빈 칸으로) */
export function moveItem(g: GameState, id: string, x: number, y: number): GameState {
  const s = roomItem(id)?.size ?? 1
  const c = freeCell(g, id, cellOf(x, y, s))
  return { ...g, isoLayout: { ...(g.isoLayout ?? {}), [id]: { ...(g.isoLayout?.[id] ?? {}), ...cellPos(c.i, c.j, s) } } }
}

/** ↔ 가구를 좌우로 돌려 놓는다 */
export function flipItem(g: GameState, id: string): GameState {
  return { ...g, isoLayout: { ...(g.isoLayout ?? {}), [id]: { ...(g.isoLayout?.[id] ?? {}), flip: !itemPos(g, id).flip } } }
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
