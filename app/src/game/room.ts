/**
 * 🏠 방 꾸미기 — 가구를 사고, 옮기고, 보관한다 (심즈식).
 * 가구는 능력에 영향을 주지 않는다. 기능이 있는 가구를 치우면 그 기능은 "모든 메뉴"에서 연다.
 */
import type { GameState } from './types'
import { STARTER_ITEMS, clampToFloor, jobItem, roomItem } from './data/roomItems'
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

export function buyItem(g: GameState, id: string): GameState {
  const item = roomItem(id)
  if (!item?.price || ownedItems(g).includes(id)) return g
  // 도토리가 다녀간 날은 깎아 준 값으로
  const pct = g.visits?.discount?.day === new Date().toLocaleDateString('sv-SE') ? g.visits.discount.percent : 0
  const price = Math.round((item.price * (100 - pct)) / 100)
  if (g.gold < price) return g
  return {
    ...g,
    gold: g.gold - price,
    roomOwned: [...ownedItems(g), id],
    roomItems: [...placedItems(g), id],
    log: [...g.log, { at: Date.now(), text: `🛍️ ${josa(item.name, '을', '를')} 들였어요 (-${price}C)` }].slice(-200),
  }
}

export const storeItem = (g: GameState, id: string): GameState => ({ ...g, roomOwned: ownedItems(g), roomItems: placedItems(g).filter((x) => x !== id) })

export const placeItem = (g: GameState, id: string): GameState =>
  ownedItems(g).includes(id) && !placedItems(g).includes(id) ? { ...g, roomOwned: ownedItems(g), roomItems: [...placedItems(g), id] } : g

export function moveItem(g: GameState, id: string, x: number, y: number): GameState {
  return { ...g, isoLayout: { ...(g.isoLayout ?? {}), [id]: { ...(g.isoLayout?.[id] ?? {}), ...clampToFloor(x, y) } } }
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
  return {
    ...g,
    roomOwned: [...ownedItems(g), item.id],
    roomItems: [...placedItems(g), item.id],
    log: [...g.log, { at: Date.now(), text: `🎁 ${josa(jobTitle, '이', '가')} 된 기념으로 ${josa(item.name, '을', '를')} 받았다` }].slice(-200),
  }
}
