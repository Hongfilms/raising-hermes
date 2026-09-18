import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type StudioInfo, type StudioItem } from '../agent/bridge'
import { Modal } from '../components/ui'
import { drawFrom, loadSheet, residentLook, sheetReady } from './sprites'

/**
 * 🏭 공방 — 작업대를 놓는 순서가 곧 작업 순서.
 * 꾸미기·배치는 공짜이고, "이 라인으로 일 시키기"를 눌러 실제로 돌릴 때만 사용 한도를 쓴다.
 */
const CELL = 32
/** 물건 → 도트 타일 (town = Tiny Town, chars = Tiny Dungeon) */
const ART: Record<string, { sheet: 'town' | 'chars'; tile: number }> = {
  'desk-research': { sheet: 'chars', tile: 72 },
  'desk-writing': { sheet: 'chars', tile: 72 },
  'desk-planning': { sheet: 'chars', tile: 72 },
  basket: { sheet: 'chars', tile: 89 },
  mailbox: { sheet: 'chars', tile: 65 },
  shelf: { sheet: 'chars', tile: 63 },
  plant: { sheet: 'town', tile: 5 },
  rug: { sheet: 'chars', tile: 60 },
}
const FLOOR = [48, 49, 50]
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const hash = (x: number, y: number) => (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0

export function Studio({ game, running, onClose }: { game: GameState; running: boolean; onClose: () => void }) {
  const [data, setData] = useState<StudioInfo>()
  const [picked, setPicked] = useState<string | null>(null) // 팔레트에서 고른 물건
  const [selected, setSelected] = useState<StudioItem | null>(null) // 방에서 고른 물건
  const [request, setRequest] = useState('')
  const [depth, setDepth] = useState<'quick' | 'deep'>('quick')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [tiles, setTiles] = useState(sheetReady())
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    loadSheet(() => setTiles(true))
    bridge.studio().then(setData).catch((e) => setError(message(e)))
  }, [])

  const apply = useCallback((d: StudioInfo) => {
    setData(d)
    setSelected((s) => (s ? d.items.find((i) => i.id === s.id) ?? null : null))
  }, [])

  const act = async (fn: () => Promise<StudioInfo>) => {
    setBusy(true)
    setError('')
    try {
      apply(await fn())
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  // 방 그리기
  useEffect(() => {
    const c = canvasRef.current
    if (!c || !data) return
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, c.width, c.height)
    for (let y = 0; y < data.size.rows; y++) {
      for (let x = 0; x < data.size.cols; x++) {
        const ok = drawFrom(ctx, 'chars', FLOOR[hash(x, y) % FLOOR.length], x * CELL, y * CELL, CELL)
        if (!ok) {
          ctx.fillStyle = (x + y) % 2 ? '#e8d9b8' : '#e2d2ae'
          ctx.fillRect(x * CELL, y * CELL, CELL, CELL)
        }
      }
    }
    // 작업 순서 화살표 (왼쪽 → 오른쪽)
    const desks = data.items.filter((i) => data.catalog[i.type]?.kind === 'desk').sort((a, b) => a.x - b.x || a.y - b.y)
    ctx.strokeStyle = 'rgba(90,60,30,0.45)'
    ctx.lineWidth = 3
    ctx.setLineDash([6, 4])
    for (let i = 1; i < desks.length; i++) {
      ctx.beginPath()
      ctx.moveTo(desks[i - 1].x * CELL + CELL, desks[i - 1].y * CELL + CELL / 2)
      ctx.lineTo(desks[i].x * CELL, desks[i].y * CELL + CELL / 2)
      ctx.stroke()
    }
    ctx.setLineDash([])
    for (const item of data.items) {
      const art = ART[item.type]
      const ox = item.x * CELL
      const oy = item.y * CELL
      if (!art || !drawFrom(ctx, art.sheet, art.tile, ox, oy, CELL)) {
        ctx.fillStyle = '#b98b52'
        ctx.fillRect(ox + 4, oy + 8, CELL - 8, CELL - 14)
      }
      // 앉은 주민
      const who = data.residents.find((r) => r.profile === item.profile)
      if (who) {
        const look = residentLook(who.race, who.hair, who.look)
        if (look.tile != null) drawFrom(ctx, 'chars', look.tile, ox, oy - CELL * 0.55, CELL)
      }
      if (selected?.id === item.id) {
        ctx.strokeStyle = '#d9534f'
        ctx.lineWidth = 2
        ctx.setLineDash([])
        ctx.strokeRect(ox + 1, oy + 1, CELL - 2, CELL - 2)
      }
    }
  }, [data, selected, tiles])

  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!data || busy) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * data.size.cols)
    const y = Math.floor(((e.clientY - r.top) / r.height) * data.size.rows)
    const hit = data.items.find((i) => i.x === x && i.y === y)
    if (hit) {
      setSelected(hit)
      setPicked(null)
      return
    }
    if (picked) return void act(() => bridge.studioPlace({ type: picked, x, y }))
    if (selected) return void act(() => bridge.studioPlace({ id: selected.id, x, y }))
  }

  const run = () =>
    void (async () => {
      if (!request.trim()) return setError('무슨 일을 시킬지 적어 주세요')
      setBusy(true)
      setError('')
      try {
        const r = await bridge.studioRun({ request: request.trim(), depth })
        apply(r)
        setRequest('')
        setNote(`🏭 "${r.quest.title}" 작업이 시작됐어요. 끝나면 🏘️ 마을 게시판에서 결과를 볼 수 있어요.`)
      } catch (e) {
        setError(message(e))
      } finally {
        setBusy(false)
      }
    })()

  const cat = data?.catalog ?? {}
  const seatedElsewhere = (profile: string) => data?.items.some((i) => i.profile === profile && i.id !== selected?.id)

  return (
    <Modal title="🏭 공방" onClose={onClose} wide>
      <p className="hint">
        작업대를 <b>왼쪽부터 놓는 순서가 곧 작업 순서</b>예요. 책상에 주민을 앉히면 그 순서대로 이어서 일해요. 꾸미고 배치하는 건 공짜고, "이 라인으로 일 시키기"를 누를 때만
        {game.guardianTitle}의 사용 한도를 써요.
      </p>
      {error && <p className="error">{error}</p>}
      {note && <p className="hint">{note}</p>}

      {!data ? (
        <p className="empty">공방을 여는 중…</p>
      ) : (
        <>
          <div className="studio-line">
            {data.line.length === 0 && <span className="empty">작업대가 없어요</span>}
            {data.line.map((s, i) => (
              <span key={s.id} className={`studio-step ${s.ready ? 'ready' : ''}`}>
                {i > 0 && <b className="arrow">→</b>}
                {s.icon} {s.label}
                <small>
                  {s.name ?? '빈자리'}
                  {s.score != null ? ` · ${s.domainLabel} ${s.score}점` : ''}
                </small>
              </span>
            ))}
            {!!data.line.length && <span className="studio-step">→ 🧺 결과</span>}
          </div>

          <canvas
            ref={canvasRef}
            className="studio-canvas"
            width={data.size.cols * CELL}
            height={data.size.rows * CELL}
            onClick={onCanvasClick}
            style={{ aspectRatio: `${data.size.cols} / ${data.size.rows}` }}
          />

          <div className="studio-tools">
            <div className="studio-palette">
              {Object.entries(cat).map(([type, c]) => (
                <button key={type} className={`btn small ${picked === type ? 'primary' : 'ghost'}`} disabled={busy} onClick={() => (setPicked(picked === type ? null : type), setSelected(null))} title={c.about}>
                  {c.icon} {c.label}
                </button>
              ))}
            </div>
            {picked && <p className="hint">👉 방 안 빈 자리를 누르면 {cat[picked].label}을(를) 놓아요.</p>}

            {selected && (
              <div className="studio-selected">
                <b>
                  {cat[selected.type]?.icon} {cat[selected.type]?.label}
                </b>
                {cat[selected.type]?.kind === 'desk' && (
                  <select
                    aria-label="앉힐 주민"
                    value={selected.profile ?? ''}
                    disabled={busy}
                    onChange={(e) => void act(() => bridge.studioPlace({ id: selected.id, profile: e.target.value || null }))}
                  >
                    <option value="">빈자리</option>
                    {data.residents.map((r) => (
                      <option key={r.profile} value={r.profile} disabled={!r.loggedIn || seatedElsewhere(r.profile)}>
                        {r.name}
                        {r.loggedIn ? '' : ' (두뇌 로그인 필요)'}
                        {seatedElsewhere(r.profile) ? ' (다른 책상에 앉음)' : ''}
                      </option>
                    ))}
                  </select>
                )}
                <span className="hint">빈 자리를 누르면 그리로 옮겨요.</span>
                <button className="btn small ghost" disabled={busy} onClick={() => void act(() => bridge.studioRemove(selected.id))}>
                  🗑 치우기
                </button>
              </div>
            )}
          </div>

          <section className="book-section work-form">
            <h3>▶️ 이 라인으로 일 시키기</h3>
            {data.problems.map((p) => (
              <p key={p} className="hint warn">
                · {p}
              </p>
            ))}
            <textarea
              rows={3}
              maxLength={1000}
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              placeholder="예: 요즘 중고 전기차 살 때 확인할 점을 정리해서 블로그 글로 써줘"
              aria-label="공방에 맡길 일"
            />
            <div className="review-actions">
              {data.line.some((s) => s.role === 'research') && (
                <select aria-label="조사 깊이" value={depth} onChange={(e) => setDepth(e.target.value === 'deep' ? 'deep' : 'quick')} className="courier-pick">
                  <option value="quick">⚡ 빠른 조사 (아껴 써요)</option>
                  <option value="deep">🔬 깊은 조사 (한도를 많이 써요)</option>
                </select>
              )}
              <button className="btn small primary" disabled={busy || running || !data.canRun || !request.trim()} onClick={run} title={running ? '다른 일이 진행 중이에요' : ''}>
                {busy ? '준비 중…' : '▶️ 시작하기'}
              </button>
            </div>
          </section>
        </>
      )}
    </Modal>
  )
}
