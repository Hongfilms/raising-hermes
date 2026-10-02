/**
 * 🏠 방 꾸미기 — 가구를 사고, 옮기고, 보관한다 (심즈식).
 * 가구는 능력에 영향을 주지 않는다. 기능이 있는 가구를 치우면 그 기능은 "모든 메뉴"에서 연다.
 */
import type { GameState } from './types'
import { STARTER_ITEMS, roomItem } from './data/roomItems'
import { josa } from './josa'

export const ownedItems = (g: GameState) => g.roomOwned ?? STARTER_ITEMS
export const placedItems = (g: GameState) => g.roomItems ?? STARTER_ITEMS
export const storedItems = (g: GameState) => ownedItems(g).filter((id) => !placedItems(g).includes(id))

/** 가구의 지금 자리 (옮긴 적 있으면 그 자리) */
export function itemPos(g: GameState, id: string) {
  const item = roomItem(id)
  const moved = g.roomLayout?.[id]
  return { x: moved?.x ?? item?.x ?? 50, y: moved?.y ?? item?.y ?? 90 }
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
  const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10
  return { ...g, roomLayout: { ...(g.roomLayout ?? {}), [id]: { x: clamp(x), y: clamp(y) } } }
}

/** 처음 자리로 */
export function resetLayout(g: GameState): GameState {
  return { ...g, roomLayout: {} }
}
