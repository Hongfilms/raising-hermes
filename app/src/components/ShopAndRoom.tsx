import { josa } from '../game/josa'
import { useState } from 'react'
import type { GameState } from '../game/types'
import { FURNITURE, SPOT_LABEL, WALLPAPERS, furnitureById } from '../game/data/furniture'
import { buyFurniture, buyWallpaper, placeFurniture } from '../game/state'
import { Modal } from './ui'

type Update = (fn: (g: GameState) => GameState) => void

export function Shop({ game, onUpdate, onClose }: { game: GameState; onUpdate: Update; onClose: () => void }) {
  const [tab, setTab] = useState<'furniture' | 'wallpaper'>('furniture')
  return (
    <Modal title="🛍️ 헤르메스 잡화점" onClose={onClose} wide>
      <div className="shop-head">
        <div className="tabs">
          <button className={`tab ${tab === 'furniture' ? 'on' : ''}`} onClick={() => setTab('furniture')}>가구</button>
          <button className={`tab ${tab === 'wallpaper' ? 'on' : ''}`} onClick={() => setTab('wallpaper')}>방 테마</button>
        </div>
        <span className="purse">🪙 {game.gold}C</span>
      </div>

      {tab === 'furniture' ? (
        <div className="shop-grid">
          {FURNITURE.filter((f) => !f.shopHidden).map((f) => {
            const owned = game.inventory.includes(f.id)
            return (
              <div key={f.id} className="shop-item">
                <span className="shop-icon">{f.icon}</span>
                <strong>{f.name}</strong>
                <small>{SPOT_LABEL[f.spot]} · {f.desc}</small>
                <button
                  className="btn small"
                  disabled={owned || game.gold < f.price}
                  onClick={() => onUpdate((g) => placeFurniture(buyFurniture(g, f.id), f.id))}
                >
                  {owned ? '보유 중' : `${f.price}C 구매`}
                </button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="shop-grid">
          {WALLPAPERS.map((w) => {
            const owned = game.ownedWallpapers.includes(w.id)
            return (
              <div key={w.id} className="shop-item">
                <span className="swatch" style={{ background: `linear-gradient(${w.wall} 0 60%, ${w.floor} 60%)` }} />
                <strong>{w.name}</strong>
                <button
                  className="btn small"
                  disabled={(!owned && game.gold < w.price) || game.wallpaper === w.id}
                  onClick={() => onUpdate((g) => buyWallpaper(g, w.id))}
                >
                  {game.wallpaper === w.id ? '사용 중' : owned ? '적용' : `${w.price}C 구매`}
                </button>
              </div>
            )
          })}
        </div>
      )}
      <p className="hint">크레딧은 수업을 통과하면 받아요. 가구는 꾸미기용이고, 한 자리에는 하나만 놓을 수 있어요.</p>
    </Modal>
  )
}

export function RoomEditor({ game, onUpdate, onClose }: { game: GameState; onUpdate: Update; onClose: () => void }) {
  const owned = game.inventory.map(furnitureById).filter((f) => f !== undefined)
  return (
    <Modal title="🏠 방 꾸미기" onClose={onClose}>
      {owned.length === 0 ? (
        <p className="empty">아직 가구가 없어요. 잡화점에서 사 오세요!</p>
      ) : (
        <ul className="inventory">
          {owned.map((f) => {
            const placed = game.placed[f.spot] === f.id
            const occupant = game.placed[f.spot] && !placed ? furnitureById(game.placed[f.spot]!) : undefined
            return (
              <li key={f.id} className={placed ? 'placed' : ''}>
                <span className="shop-icon">{f.icon}</span>
                <span>
                  <strong>{f.name}</strong>
                  <small>
                    {SPOT_LABEL[f.spot]} · {f.desc}
                    {occupant ? ` · 지금은 ${josa(occupant.name, '이', '가')} 놓여 있음` : ''}
                  </small>
                </span>
                <button className="btn small" onClick={() => onUpdate((g) => placeFurniture(g, f.id))}>
                  {placed ? '치우기' : occupant ? '바꿔 놓기' : '놓기'}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
