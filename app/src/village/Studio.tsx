import { josa } from '../game/josa'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState, QuestJob } from '../game/types'
import { bridge, type BasketEntry, type StudioInfo, type StudioItem } from '../agent/bridge'
import { Markdown } from '../components/Markdown'
import { Modal } from '../components/ui'
import { drawFrom, loadSheet, residentLook, sheetReady } from './sprites'

/**
 * 🏭 공방 — 작업대를 놓는 순서가 곧 작업 순서.
 * 꾸미기·배치·주민 앉히기는 공짜. "이 라인으로 일 시키기"를 눌러 실제로 돌릴 때만 사용 한도를 쓴다.
 * 주민은 문으로 들어와 자기 책상까지 걸어가고, 끝난 일은 🧺 결과 바구니에 물건으로 쌓인다.
 */
const CELL = 32
/** 물건 → 도트 타일 (town = Tiny Town, chars = Tiny Dungeon) */
const ART: Record<string, { sheet: 'town' | 'chars'; tile: number }> = {
  'desk-research': { sheet: 'chars', tile: 79 },
  'desk-writing': { sheet: 'chars', tile: 72 },
  'desk-planning': { sheet: 'chars', tile: 80 },
  'desk-art': { sheet: 'chars', tile: 66 },
  'desk-voice': { sheet: 'chars', tile: 54 },
  'desk-video': { sheet: 'chars', tile: 55 },
  basket: { sheet: 'chars', tile: 89 },
  mailbox: { sheet: 'chars', tile: 65 },
  shelf: { sheet: 'chars', tile: 63 },
  plant: { sheet: 'town', tile: 5 },
  rug: { sheet: 'chars', tile: 42 },
  lamp: { sheet: 'chars', tile: 41 },
  table: { sheet: 'chars', tile: 73 },
}
// 0만 깔끔한 나무 바닥이다 (1·2·3에는 돌덩이가 그려져 있다)
const FLOOR = [0]
const WALL = 57
const WINDOW = 43
const DOOR = 45
const WALK = 3.2 // 칸/초

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const when = (ms: number) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const hash = (x: number, y: number) => (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0

interface Walker {
  profile: string
  x: number
  y: number
  tx: number
  ty: number
  tile: number | null
  moving: boolean
  flip: boolean
}

export function Studio({ game, running, onClose }: { game: GameState; running: boolean; onClose: () => void }) {
  const [data, setData] = useState<StudioInfo>()
  const [picked, setPicked] = useState<string | null>(null)
  const [selected, setSelected] = useState<StudioItem | null>(null)
  const [openBasket, setOpenBasket] = useState(false)
  const [viewing, setViewing] = useState<{ title: string; text: string } | null>(null)
  const [request, setRequest] = useState('')
  const [depth, setDepth] = useState<'quick' | 'deep'>('quick')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [tiles, setTiles] = useState(sheetReady())
  const [job, setJob] = useState<QuestJob | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const walkers = useRef(new Map<string, Walker>())
  const dataRef = useRef<StudioInfo | undefined>(undefined)
  dataRef.current = data
  const jobRef = useRef<QuestJob | null>(null)
  jobRef.current = job

  const load = useCallback(async () => {
    try {
      setData(await bridge.studio())
      setError('')
    } catch (e) {
      setError(message(e))
    }
  }, [])

  useEffect(() => {
    loadSheet(() => setTiles(true))
    void load()
    const timer = window.setInterval(() => void load(), 20_000)
    return () => window.clearInterval(timer)
  }, [load])

  // 지금 돌아가는 공방 작업을 따라간다 (단계마다 책상이 살아난다)
  useEffect(() => {
    let alive = true
    let lastId = ''
    const tick = async () => {
      if (!alive) return
      try {
        const v = await bridge.village()
        if (!v.running || v.running.type !== 'quest') {
          if (jobRef.current?.status === 'running') void load() // 방금 끝났으면 바구니를 새로 읽는다
          if (alive && !v.running) setJob((j) => (j?.status === 'running' ? { ...j, status: 'done' } : j))
          return
        }
        const j = (await bridge.job(v.running.id)) as unknown as QuestJob
        if (!alive) return
        setJob(j)
        if (j.status !== 'running' && lastId !== j.id) {
          lastId = j.id
          void load()
        }
      } catch {
        // 브릿지가 잠깐 안 되면 다음 차례에 다시 본다
      }
    }
    void tick()
    const timer = window.setInterval(tick, 3000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [load])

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

  // 주민은 문으로 들어와 자기 책상까지 걸어간다
  useEffect(() => {
    if (!data) return
    const doorX = Math.floor(data.size.cols / 2)
    const doorY = data.size.rows - 1
    const seats = new Map<string, { x: number; y: number }>()
    for (const item of data.items) if (item.profile) seats.set(item.profile, { x: item.x, y: item.y - 0.55 })
    for (const [profile, seat] of seats) {
      const look = data.residents.find((r) => r.profile === profile)
      const tile = look ? residentLook(look.race, look.hair, look.look).tile ?? null : null
      const w = walkers.current.get(profile)
      if (!w) walkers.current.set(profile, { profile, x: doorX, y: doorY, tx: seat.x, ty: seat.y, tile, moving: true, flip: false })
      else Object.assign(w, { tx: seat.x, ty: seat.y, tile, moving: w.x !== seat.x || w.y !== seat.y })
    }
    for (const id of [...walkers.current.keys()]) if (!seats.has(id)) walkers.current.delete(id)
  }, [data])

  // 방 그리기 + 걷기 (한 화면에서 계속 돈다)
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const c = canvasRef.current
      const d = dataRef.current
      if (!c || !d) return
      const ctx = c.getContext('2d')!
      ctx.imageSmoothingEnabled = false
      const { cols, rows, wallRows } = d.size

      // 벽
      for (let y = 0; y < wallRows; y++) {
        for (let x = 0; x < cols; x++) {
          if (!drawFrom(ctx, 'chars', WALL, x * CELL, y * CELL, CELL)) {
            ctx.fillStyle = y === 0 ? '#6a6f7a' : '#7c828e'
            ctx.fillRect(x * CELL, y * CELL, CELL, CELL)
          }
        }
      }
      for (const x of [2, cols - 3]) drawFrom(ctx, 'chars', WINDOW, x * CELL, 0, CELL)
      // 바닥
      for (let y = wallRows; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (!drawFrom(ctx, 'chars', FLOOR[hash(x, y) % FLOOR.length], x * CELL, y * CELL, CELL)) {
            ctx.fillStyle = (x + y) % 2 ? '#6b4a33' : '#61432e'
            ctx.fillRect(x * CELL, y * CELL, CELL, CELL)
          }
        }
      }
      // 벽 그림자와 문
      ctx.fillStyle = 'rgba(0,0,0,0.22)'
      ctx.fillRect(0, wallRows * CELL, cols * CELL, 5)
      const doorX = Math.floor(cols / 2)
      drawFrom(ctx, 'chars', DOOR, doorX * CELL, (rows - 1) * CELL, CELL)

      // 벽에 걸린 작품
      for (const f of d.frames) {
        const ox = f.x * CELL
        const oy = f.y * CELL
        ctx.fillStyle = '#c9a227'
        ctx.fillRect(ox + 2, oy + 3, CELL - 4, CELL - 8)
        ctx.fillStyle = '#fdf6e3'
        ctx.fillRect(ox + 5, oy + 6, CELL - 10, CELL - 14)
        if (f.image) {
          const img = frameImages.current.get(f.id)
          if (img?.complete) ctx.drawImage(img, ox + 5, oy + 6, CELL - 10, CELL - 14)
        } else {
          ctx.fillStyle = '#9a8c6a'
          for (let i = 0; i < 3; i++) ctx.fillRect(ox + 7, oy + 9 + i * 4, CELL - 14, 2)
        }
      }

      // 작업 순서 점선
      const desks = d.items.filter((i) => d.catalog[i.type]?.kind === 'desk').sort((a, b) => a.x - b.x || a.y - b.y)
      ctx.strokeStyle = 'rgba(255,225,170,0.5)'
      ctx.lineWidth = 3
      ctx.setLineDash([6, 4])
      for (let i = 1; i < desks.length; i++) {
        ctx.beginPath()
        ctx.moveTo(desks[i - 1].x * CELL + CELL, desks[i - 1].y * CELL + CELL / 2)
        ctx.lineTo(desks[i].x * CELL, desks[i].y * CELL + CELL / 2)
        ctx.stroke()
      }
      ctx.setLineDash([])

      // 물건 (책상은 지금 돌아가는 단계에 따라 살아난다)
      const j = jobRef.current
      const deskStatus = new Map<string, 'waiting' | 'running' | 'done' | 'failed'>()
      if (j?.steps) desks.forEach((deskItem, i) => deskStatus.set(deskItem.id, j.steps![i]?.status ?? 'waiting'))
      for (const item of d.items) {
        const art = ART[item.type]
        const ox = item.x * CELL
        const oy = item.y * CELL
        const st = deskStatus.get(item.id)
        if (st === 'running') {
          const pulse = 0.35 + 0.25 * Math.sin(now / 250)
          ctx.fillStyle = `rgba(255,214,102,${pulse.toFixed(2)})`
          ctx.fillRect(ox - 3, oy - 3, CELL + 6, CELL + 6)
        }
        ctx.fillStyle = 'rgba(0,0,0,0.25)'
        ctx.fillRect(ox + 5, oy + CELL - 6, CELL - 10, 4)
        if (!art || !drawFrom(ctx, art.sheet, art.tile, ox, oy, CELL)) {
          ctx.fillStyle = '#b98b52'
          ctx.fillRect(ox + 4, oy + 8, CELL - 8, CELL - 14)
        }
        // 끝난 단계는 결과물 종이가 책상에 놓인다
        if (st === 'done') {
          ctx.fillStyle = '#fdf6e3'
          ctx.fillRect(ox + 8, oy + 6, 12, 14)
          ctx.fillStyle = '#9a8c6a'
          for (let i = 0; i < 3; i++) ctx.fillRect(ox + 10, oy + 9 + i * 4, 8, 1)
        }
        if (st === 'failed') {
          ctx.fillStyle = 'rgba(208,68,92,0.45)'
          ctx.fillRect(ox - 2, oy - 2, CELL + 4, CELL + 4)
        }
        if (selected?.id === item.id) {
          ctx.strokeStyle = '#ffd166'
          ctx.lineWidth = 2
          ctx.strokeRect(ox + 1, oy + 1, CELL - 2, CELL - 2)
        }
      }

      // 걸어 다니는 주민
      for (const w of walkers.current.values()) {
        const dx = w.tx - w.x
        const dy = w.ty - w.y
        const dist = Math.hypot(dx, dy)
        if (dist > 0.02) {
          const step = Math.min(dist, WALK * dt)
          w.x += (dx / dist) * step
          w.y += (dy / dist) * step
          w.moving = true
          if (Math.abs(dx) > 0.05) w.flip = dx < 0
        } else {
          w.x = w.tx
          w.y = w.ty
          w.moving = false
        }
        const ox = w.x * CELL
        const oy = w.y * CELL + (w.moving && Math.floor(now / 200) % 2 ? -2 : 0)
        ctx.fillStyle = 'rgba(0,0,0,0.25)'
        ctx.fillRect(ox + 8, oy + CELL - 4, CELL - 16, 3)
        if (w.tile != null) {
          if (w.flip) {
            ctx.save()
            ctx.translate(ox + CELL, oy)
            ctx.scale(-1, 1)
            drawFrom(ctx, 'chars', w.tile, 0, 0, CELL)
            ctx.restore()
          } else {
            drawFrom(ctx, 'chars', w.tile, ox, oy, CELL)
          }
        }
        const busyNow = jobRef.current?.steps?.some((s) => s.status === 'running' && s.profile === w.profile)
        if (busyNow && !w.moving) {
          ctx.fillStyle = 'rgba(255,255,255,0.92)'
          ctx.fillRect(ox + CELL - 14, oy - 8, 18, 12)
          ctx.fillStyle = '#3b2d4f'
          ctx.font = '10px sans-serif'
          ctx.fillText('✎', ox + CELL - 10, oy + 1)
        } else if (running && !w.moving) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)'
          ctx.fillRect(ox + CELL - 12, oy - 6, 14, 10)
          ctx.fillStyle = '#3b2d4f'
          ctx.fillText('…', ox + CELL - 9, oy + 2)
        }
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [selected, tiles, running])

  // 벽에 건 그림 미리 읽어 두기
  const frameImages = useRef(new Map<string, HTMLImageElement>())
  useEffect(() => {
    if (!data) return
    for (const f of data.frames) {
      if (!f.image || frameImages.current.has(f.id)) continue
      const img = new Image()
      img.src = bridge.questImageUrl(f.questId, f.file)
      frameImages.current.set(f.id, img)
    }
  }, [data])

  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!data || busy) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * data.size.cols)
    const y = Math.floor(((e.clientY - r.top) / r.height) * data.size.rows)
    const frame = data.frames.find((f) => f.x === x && f.y === y)
    if (frame) return void openFile(frame.questId, frame.file, frame.title)
    const hit = data.items.find((i) => i.x === x && i.y === y)
    if (hit) {
      if (data.catalog[hit.type]?.kind === 'basket') setOpenBasket(true)
      setSelected(hit)
      setPicked(null)
      return
    }
    if (y < data.size.wallRows) return
    if (picked) return void act(() => bridge.studioPlace({ type: picked, x, y }))
    if (selected) return void act(() => bridge.studioPlace({ id: selected.id, x, y }))
  }

  const openFile = async (questId: string, name: string, title: string) => {
    setError('')
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(name)) {
      window.open(bridge.questImageUrl(questId, name), '_blank', 'noopener')
      return
    }
    try {
      const r = await bridge.questFile(questId, name)
      setViewing({ title: `${title} · ${name}`, text: r.text })
    } catch (e) {
      setError(message(e))
    }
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
        setNote(`🏭 "${r.quest.title}" 작업이 시작됐어요. 끝나면 🧺 결과 바구니에 담겨요.`)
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
        작업대를 <b>왼쪽부터 놓는 순서가 곧 작업 순서</b>예요. 책상에 주민을 앉히면 문으로 들어와 자기 자리로 걸어가요. 꾸미기·배치는 공짜고, "시작하기"를 누를 때만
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
              <span key={s.id} className={`studio-step ${s.ready ? 'ready' : ''} ${job?.steps?.[i]?.status === 'running' ? 'busy' : ''}`}>
                {i > 0 && <b className="arrow">→</b>}
                {job?.steps?.[i]?.status === 'done' ? '✅' : job?.steps?.[i]?.status === 'running' ? '⏳' : s.icon} {s.label}
                <small>
                  {s.name ?? '빈자리'}
                  {s.score != null ? ` · ${s.domainLabel} ${s.score}점` : ''}
                </small>
              </span>
            ))}
            {!!data.line.length && (
              <span className="studio-step">
                → 🧺 결과 <small>{data.basket.length}개 보관 중</small>
              </span>
            )}
          </div>

          {job?.status === 'running' && (
            <p className="studio-running">
              ⏳ <b>{job.quest.title}</b> · {job.phase}
              {job.steps?.length ? ` · ${job.steps.filter((s) => s.status === 'done').length}/${job.steps.length}단계` : ''}
            </p>
          )}
          {job?.status === 'failed' && <p className="hint warn">· 작업이 끝나지 못했어요: {job.steps?.find((s) => s.status === 'failed')?.reason ?? job.error}</p>}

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
                <button
                  key={type}
                  className={`btn small ${picked === type ? 'primary' : 'ghost'}`}
                  disabled={busy}
                  onClick={() => {
                    setPicked(picked === type ? null : type)
                    setSelected(null)
                  }}
                  title={c.about}
                >
                  {c.icon} {c.label}
                </button>
              ))}
              <button className="btn small ghost" disabled={busy} onClick={() => setOpenBasket(true)}>
                🧺 결과 바구니 ({data.basket.length})
              </button>
            </div>
            {picked && <p className="hint">👉 방 안 빈 자리를 누르면 {josa(cat[picked].label, '을', '를')} 놓아요.</p>}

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

      {openBasket && data && (
        <Modal title="🧺 결과 바구니" onClose={() => setOpenBasket(false)} wide>
          <p className="hint">공방에서 끝난 일이 여기 쌓여요. 마음에 드는 건 벽에 걸어 두면 공방에 액자로 걸려요.</p>
          {data.basket.length === 0 ? (
            <p className="empty">아직 비어 있어요.</p>
          ) : (
            <ul className="review-list">
              {data.basket.map((b: BasketEntry) => (
                <li key={b.id}>
                  <small className="review-kind">
                    {when(b.at)} · {b.by.join(' → ')}
                  </small>
                  <p>
                    <b>{b.title}</b>
                  </p>
                  {b.files
                    .filter((f) => /\.mp4$/i.test(f.name))
                    .map((f) => (
                      <video key={f.name} className="basket-video" src={bridge.questMediaUrl(b.questId, f.name)} controls preload="metadata" />
                    ))}
                  {b.files
                    .filter((f) => /\.(wav|mp3|m4a)$/i.test(f.name))
                    .slice(0, 6)
                    .map((f) => (
                      <label key={f.name} className="basket-audio">
                        🎙️ {f.name}
                        <audio src={bridge.questMediaUrl(b.questId, f.name)} controls preload="none" />
                      </label>
                    ))}
                  <div className="review-actions">
                    {b.files
                      .filter((f) => !/\.(mp4|wav|mp3|m4a)$/i.test(f.name))
                      .map((f) => (
                        <button key={f.name} className="btn small ghost" onClick={() => void openFile(b.questId, f.name, b.title)}>
                          {/\.(png|jpe?g|webp|gif|svg)$/i.test(f.name) ? '🖼️' : '📄'} {f.name}
                        </button>
                      ))}
                  </div>
                  <div className="review-actions">
                    <button className="btn small" disabled={busy} onClick={() => void act(() => bridge.studioHang(b.id, b.images[0] ?? b.files[0].name))}>
                      🖼️ 벽에 걸기
                    </button>
                    <button className="btn small ghost" disabled={busy} onClick={() => void act(() => bridge.studioBasketRemove(b.id))}>
                      🗑 바구니에서 빼기
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!!data.frames.length && (
            <section className="book-section">
              <h3>🖼️ 벽에 걸린 것 ({data.frames.length}/6)</h3>
              <ul className="review-list">
                {data.frames.map((f) => (
                  <li key={f.id} className="reviewed">
                    <p>
                      {f.image ? '🖼️' : '📄'} {f.title} · {f.file}
                    </p>
                    <div className="review-actions">
                      <button className="btn small ghost" disabled={busy} onClick={() => void act(() => bridge.studioUnhang(f.id))}>
                        내리기
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </Modal>
      )}

      {viewing && (
        <Modal title={`📄 ${viewing.title}`} onClose={() => setViewing(null)} wide>
          <div className="file-body">
            <Markdown text={viewing.text} />
          </div>
        </Modal>
      )}
    </Modal>
  )
}
