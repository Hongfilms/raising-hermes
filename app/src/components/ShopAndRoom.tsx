import { useState } from 'react'
import type { GameState } from '../game/types'
import { WALLPAPERS } from '../game/data/furniture'
import { SHOP_ITEMS } from '../game/data/roomItems'
import { buyItem, ownedItems, placedItems } from '../game/room'
import { buyWallpaper } from '../game/state'
import { discountToday, priceOf } from '../game/visits'
import { josa } from '../game/josa'
import { art } from '../assets/art'
import { Modal } from './ui'

type Update = (fn: (g: GameState) => GameState) => void

/**
 * 🛍️ 잡화점 — 수업으로 모은 골드로 가구와 방을 산다.
 * 가구는 꾸미기용이라 능력에 영향을 주지 않는다. 산 가구는 바로 방에 놓이고, "방에서 옮기기"로 자리를 잡는다.
 */
export function Shop({ game, onUpdate, onEditRoom, onClose }: { game: GameState; onUpdate: Update; onEditRoom: () => void; onClose: () => void }) {
  const [tab, setTab] = useState<'furniture' | 'room'>('furniture')
  const [bought, setBought] = useState<string | null>(null)
  const owned = new Set(ownedItems(game))
  const placed = new Set(placedItems(game))
  const off = discountToday(game)

  return (
    <Modal title="🛍️ 잡화점" onClose={onClose} wide>
      <div className="shop-head">
        <div className="tabs">
          <button className={`tab ${tab === 'furniture' ? 'on' : ''}`} onClick={() => setTab('furniture')}>
            가구
          </button>
          <button className={`tab ${tab === 'room' ? 'on' : ''}`} onClick={() => setTab('room')}>
            방
          </button>
        </div>
        <span className="purse">🪙 {game.gold.toLocaleString()}C</span>
        <button className="btn small" onClick={onEditRoom}>
          ✏️ 방에서 옮기기
        </button>
      </div>
      {off > 0 && <p className="hint shop-bought">🛍️ 도토리가 오늘 하루 가구를 {off}% 깎아 줘요.</p>}
      {bought && (
        <p className="hint shop-bought">
          {josa(bought, '을', '를')} 방에 놓았어요.{' '}
          <button className="link" onClick={onEditRoom}>
            자리 잡으러 가기
          </button>
        </p>
      )}

      {tab === 'furniture' ? (
        <div className="shop-grid">
          {SHOP_ITEMS.map((item) => {
            const has = owned.has(item.id)
            const src = art(item.art)
            return (
              <div key={item.id} className={`shop-card ${has ? 'owned' : ''}`}>
                <div className="shop-art">{src ? <img src={src} alt="" /> : <span className="empty">그림 준비 중</span>}</div>
                <strong>{item.name}</strong>
                <small>{item.desc}</small>
                {has ? (
                  <span className="shop-state">{placed.has(item.id) ? '방에 있어요' : '보관 중'}</span>
                ) : (
                  <button
                    className="btn small primary"
                    disabled={game.gold < priceOf(game, item.price ?? 0) || !src}
                    onClick={() => {
                      onUpdate((g) => buyItem(g, item.id))
                      setBought(item.name)
                    }}
                  >
                    🪙 {priceOf(game, item.price ?? 0)}C{off > 0 && <s> {item.price}</s>}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="shop-grid rooms">
          {WALLPAPERS.map((w) => {
            const has = game.ownedWallpapers.includes(w.id)
            const using = game.wallpaper === w.id
            const src = art(`room/${w.id}.png`)
            return (
              <div key={w.id} className={`shop-card ${using ? 'owned' : ''}`}>
                <div className="shop-art room-thumb">{src ? <img src={src} alt="" /> : <span className="swatch" style={{ background: `linear-gradient(${w.wall} 0 60%, ${w.floor} 60%)` }} />}</div>
                <strong>{w.name}</strong>
                {using ? (
                  <span className="shop-state">지금 방</span>
                ) : (
                  <button className={`btn small ${has ? '' : 'primary'}`} disabled={!has && game.gold < w.price} onClick={() => onUpdate((g) => buyWallpaper(g, w.id))}>
                    {has ? '이 방으로' : `🪙 ${w.price}C`}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      <p className="hint">골드는 수업을 통과하면 받아요. 꾸미기는 능력에 영향을 주지 않아요.</p>
    </Modal>
  )
}
