import { josa } from '../game/josa'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, galleryImageUrl, type GalleryItem } from '../agent/bridge'
import { HobbyShelf } from './HobbyShelf'
import { Modal } from './ui'

const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** 작품실 — 수업 결과물이든 대화 중에 그린 그림이든, 주민이 그린 그림을 한곳에 모아 전시한다 */
export function Gallery({ game, onClose }: { game: GameState; onClose: () => void }) {
  const profile = game.profile
  const [items, setItems] = useState<GalleryItem[]>()
  const [tab, setTab] = useState<'featured' | 'all' | 'hobby'>('all')
  const [open, setOpen] = useState<GalleryItem | null>(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lessonTitle = useMemo(() => new Map([...(game.curriculum?.lessons ?? []), ...(game.works ?? [])].map((l) => [l.id, l.title])), [game.curriculum, game.works])

  const load = useCallback(
    async (first = false) => {
      try {
        const r = await bridge.gallery(profile)
        setItems(r.items)
        if (first && r.items.some((i) => i.featured)) setTab('featured')
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    },
    [profile],
  )

  useEffect(() => {
    void load(true)
  }, [load])

  const fromLesson = (i: GalleryItem) => i.source === 'lesson' && !!i.lessonId && lessonTitle.has(i.lessonId)
  const label = (i: GalleryItem) => i.title || (fromLesson(i) ? lessonTitle.get(i.lessonId!)! : i.source === 'chat' ? '대화 중에 그린 그림' : i.name)
  const origin = (i: GalleryItem) => (fromLesson(i) ? '📚 수업 결과물' : i.source === 'chat' ? '💬 대화에서' : '🗂️ 작업실')
  const featuredCount = (items ?? []).filter((i) => i.featured).length
  const shown = (items ?? []).filter((i) => tab === 'all' || i.featured)

  const show = (item: GalleryItem) => {
    setOpen(item)
    setTitle(item.title)
  }

  const feature = async (item: GalleryItem, featured: boolean) => {
    setBusy(true)
    setError('')
    try {
      await bridge.featureArtwork(profile, item.id, featured, title.trim())
      setOpen({ ...item, featured, title: featured ? title.trim() : '' })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`🖼️ ${game.name}의 작품실`} onClose={onClose} wide>
      <div className="shop-head">
        <div className="tabs">
          <button className={`tab ${tab === 'featured' ? 'on' : ''}`} onClick={() => setTab('featured')}>
            ⭐ 전시 중 ({featuredCount})
          </button>
          <button className={`tab ${tab === 'all' ? 'on' : ''}`} onClick={() => setTab('all')}>
            🖼️ 모든 그림 ({items?.length ?? 0})
          </button>
          <button className={`tab ${tab === 'hobby' ? 'on' : ''}`} onClick={() => setTab('hobby')}>
            🌱 취미 작품
          </button>
        </div>
      </div>
      {tab === 'hobby' ? (
        <HobbyShelf profile={profile} name={game.name} />
      ) : (
        <>
      <p className="hint">
        수업 결과물이든 💬 대화하기에서 부탁한 그림이든 {josa(game.name, '이', '가')} 그린 그림은 여기에 자동으로 모여요. 마음에 드는 그림을 ⭐ 전시하면 가장 최근 작품이 방 벽에 걸려요.
      </p>
      {error && <p className="error">{error}</p>}

      {!items ? (
        <p className="empty">작품을 모으는 중…</p>
      ) : shown.length === 0 ? (
        <p className="empty">
          {tab === 'featured'
            ? '전시 중인 작품이 없어요. 모든 그림에서 마음에 드는 그림을 골라 ⭐ 전시해 보세요.'
            : `아직 그린 그림이 없어요. 그림 수업을 하거나 대화하기에서 ${game.name}에게 그림을 부탁해 보세요.`}
        </p>
      ) : (
        <div className="art-grid">
          {shown.map((i) => (
            <button key={i.id} className={`art-card ${i.featured ? 'featured' : ''}`} onClick={() => show(i)} title="눌러서 크게 보기">
              <img src={galleryImageUrl(profile, i.id)} alt={label(i)} loading="lazy" />
              <span className="art-caption">
                {i.featured ? '⭐ ' : ''}
                {label(i)}
              </span>
              <small>
                {origin(i)} · {when(i.at)}
              </small>
            </button>
          ))}
        </div>
      )}

        </>
      )}

      {open && (
        <Modal title={`🖼️ ${label(open)}`} onClose={() => setOpen(null)} wide>
          <div className="artwork-view">
            <img src={galleryImageUrl(profile, open.id)} alt={label(open)} />
          </div>
          <p className="hint">
            {origin(open)} · {when(open.at)} · {open.name}
          </p>
          <div className="artwork-actions">
            <input value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="작품 이름 (전시할 때 붙어요)" aria-label="작품 이름" />
            {open.featured ? (
              <>
                <button className="btn" disabled={busy || title.trim() === open.title} onClick={() => void feature(open, true)}>
                  이름 저장
                </button>
                <button className="btn ghost" disabled={busy} onClick={() => void feature(open, false)}>
                  전시 내리기
                </button>
              </>
            ) : (
              <button className="btn primary" disabled={busy} onClick={() => void feature(open, true)}>
                ⭐ 전시하기
              </button>
            )}
          </div>
          <footer className="modal-foot">
            <a className="btn small ghost" href={galleryImageUrl(profile, open.id)} target="_blank" rel="noopener noreferrer">
              🔍 원본 크게 보기
            </a>
            <button className="btn small ghost" onClick={() => bridge.revealArtwork(profile, open.id).catch((e) => setError(e instanceof Error ? e.message : String(e)))}>
              📂 Finder에서 보기
            </button>
          </footer>
        </Modal>
      )}
    </Modal>
  )
}
