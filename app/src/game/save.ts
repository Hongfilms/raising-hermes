import type { GameState } from './types'

/**
 * 게임(성장 기록) 저장.
 * 원본은 브릿지가 주민 프로필 폴더(omh/game.json)에 둔다 — 브라우저를 바꾸거나 저장소를 지워도 기록이 남는다.
 * 브라우저 저장소는 화면을 바로 열기 위한 사본이다. 창마다 마지막으로 맞춘 버전(rev)을 따로 기억해서,
 * 다른 창·브라우저가 먼저 바꾼 기록을 오래된 화면이 덮어쓰지 못하게 한다.
 */
export const FIRST_RESIDENT = 'ohmyhermes'
const LEGACY_KEY = 'omh.save.v2'
const ACTIVE_KEY = 'omh.active'
const QUEST_KEY = 'omh.quest'
const key = (profile: string) => `${LEGACY_KEY}.${profile}`
const revKey = (profile: string) => `omh.rev.${profile}`
const dirtyKey = (profile: string) => `omh.dirty.${profile}`

function get(k: string) {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}

function set(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 브릿지 저장만 한다
  }
}

function parse(raw: string | null, profile: string): GameState | undefined {
  try {
    const g = raw ? (JSON.parse(raw) as GameState) : undefined
    return g?.version === 2 ? { ...g, profile } : undefined
  } catch {
    return undefined
  }
}

/** 이 창이 마지막으로 브릿지와 맞춘 버전 — 창마다 따로 기억해야 오래된 창을 알아챈다 */
const revs = new Map<string, number>()
const revOf = (profile: string) => revs.get(profile) ?? (Number(get(revKey(profile))) || 0)
function setRev(profile: string, rev: number) {
  revs.set(profile, rev)
  set(revKey(profile), String(rev))
}

export function loadGame(profile: string): GameState | undefined {
  // 주민이 한 명뿐이던 시절의 저장을 첫 주민으로 옮긴다
  if (!get(key(profile)) && profile === FIRST_RESIDENT && get(LEGACY_KEY)) {
    set(key(profile), get(LEGACY_KEY))
    set(LEGACY_KEY, null)
  }
  if (!revs.has(profile)) revs.set(profile, Number(get(revKey(profile))) || 0)
  return parse(get(key(profile)), profile)
}

// ── 브릿지(내 컴퓨터)와 맞추기 ──
/** remote.reason — sync: 다른 창·브라우저의 새 기록을 받아옴 / conflict: 이 창의 마지막 변경이 늦어서 반영되지 않음 */
export type SaveEvent =
  | { type: 'remote'; profile: string; game: GameState | undefined; reason: 'sync' | 'conflict' }
  | { type: 'error'; profile: string; message: string }
const listeners = new Set<(e: SaveEvent) => void>()
export function onSaveEvent(fn: (e: SaveEvent) => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const emit = (e: SaveEvent) => listeners.forEach((fn) => fn(e))

interface Remote {
  rev: number
  savedAt: number | null
  game: GameState | null
  error?: string
}

async function api(path: string, body?: unknown): Promise<{ status: number; data: Remote }> {
  const res = await fetch(
    `/api/${path}`,
    body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  )
  const text = await res.text()
  if (res.status === 401) window.location.assign('/') // 📱 폰 접속이 만료됨 → PIN 화면
  if (!text.startsWith('{')) throw new Error('브릿지가 꺼져 있어요')
  return { status: res.status, data: JSON.parse(text) as Remote }
}

/** 컴퓨터에 있는 기록이 더 새것이면 그것으로 바꾸고 화면에 알린다 */
function adopt(profile: string, remote: Remote, reason: 'sync' | 'conflict' = 'sync') {
  const game = remote.game ? parse(JSON.stringify(remote.game), profile) : undefined
  set(key(profile), game ? JSON.stringify(game) : null)
  setRev(profile, remote.rev)
  set(dirtyKey(profile), null)
  emit({ type: 'remote', profile, game, reason })
  return game
}

const timers = new Map<string, number>()
const inFlight = new Set<string>()
const again = new Set<string>()

function schedulePush(profile: string, delay: number) {
  window.clearTimeout(timers.get(profile))
  timers.set(profile, window.setTimeout(() => void push(profile), delay))
}

async function push(profile: string): Promise<void> {
  if (inFlight.has(profile)) {
    again.add(profile)
    return
  }
  if (!get(dirtyKey(profile))) return
  inFlight.add(profile)
  const raw = get(key(profile))
  try {
    const { status, data } = await api('save', { profile, baseRev: revOf(profile), game: raw ? JSON.parse(raw) : null })
    if (status === 409) adopt(profile, data, get(key(profile)) === raw ? 'conflict' : 'sync')
    else if (status >= 400) emit({ type: 'error', profile, message: `성장 기록을 컴퓨터에 저장하지 못했어요: ${data.error ?? status}` })
    else {
      setRev(profile, data.rev)
      if (get(key(profile)) === raw) set(dirtyKey(profile), null)
    }
  } catch {
    schedulePush(profile, 10_000) // 브릿지가 잠시 꺼져 있으면 조금 뒤에 다시
  } finally {
    inFlight.delete(profile)
    if (again.delete(profile)) schedulePush(profile, 0)
  }
}

export function saveGame(profile: string, g: GameState | undefined) {
  const raw = g ? JSON.stringify(g) : null
  if (raw === get(key(profile))) return
  set(key(profile), raw)
  set(dirtyKey(profile), '1')
  schedulePush(profile, 700)
}

/** 백업처럼 "지금 바로" 컴퓨터에 있어야 할 때 */
export async function flushSave(profile: string) {
  window.clearTimeout(timers.get(profile))
  await push(profile)
}

/** 브릿지의 기록과 맞춘다. 브릿지에 아직 없으면 이 브라우저의 기록을 올린다(처음 옮기기). */
export async function syncGame(profile: string): Promise<GameState | undefined> {
  const local = loadGame(profile)
  const { data: remote } = await api(`save?profile=${encodeURIComponent(profile)}`)
  if (remote.error) throw new Error(remote.error)
  if (remote.rev === 0) {
    if (local) {
      setRev(profile, 0)
      set(dirtyKey(profile), '1')
      await push(profile)
    }
    return loadGame(profile)
  }
  if (get(dirtyKey(profile)) && revOf(profile) === remote.rev) {
    await push(profile)
    return loadGame(profile)
  }
  if (revOf(profile) === remote.rev) return local
  return adopt(profile, remote)
}

export const syncAll = (profiles: string[]) => Promise.allSettled(profiles.map((p) => syncGame(p)))

/**
 * 오래된 창이 생기지 않게 지켜본다.
 * 같은 브라우저의 다른 창이 저장하면 바로 받아오고, 다른 브라우저에서 바뀌었을 수 있으니 창으로 돌아올 때 확인한다.
 */
export function startSaveWatch() {
  const onStorage = (e: StorageEvent) => {
    const m = e.key ? /^omh\.rev\.(.+)$/.exec(e.key) : null
    if (m && Number(e.newValue) !== revs.get(m[1])) void syncGame(m[1]).catch(() => undefined)
  }
  const onFocus = () => void syncGame(activeProfile()).catch(() => undefined)
  window.addEventListener('storage', onStorage)
  window.addEventListener('focus', onFocus)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('focus', onFocus)
  }
}

export const activeProfile = () => get(ACTIVE_KEY) ?? FIRST_RESIDENT
export const setActiveProfile = (profile: string) => set(ACTIVE_KEY, profile)

export const savedQuestJob = () => get(QUEST_KEY)
export const saveQuestJob = (id: string | null) => set(QUEST_KEY, id)
