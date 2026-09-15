import type { GameState } from './types'

/** 주민(Hermes 프로필)마다 게임 저장을 따로 둔다 */
export const FIRST_RESIDENT = 'ohmyhermes'
const LEGACY_KEY = 'omh.save.v2'
const ACTIVE_KEY = 'omh.active'
const QUEST_KEY = 'omh.quest'
const key = (profile: string) => `${LEGACY_KEY}.${profile}`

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
    // 저장소를 쓸 수 없는 환경에서는 저장 없이 진행
  }
}

export function loadGame(profile: string): GameState | undefined {
  let raw = get(key(profile))
  // 주민이 한 명뿐이던 시절의 저장을 첫 주민으로 옮긴다
  if (!raw && profile === FIRST_RESIDENT && get(LEGACY_KEY)) {
    raw = get(LEGACY_KEY)
    set(key(profile), raw)
    set(LEGACY_KEY, null)
  }
  try {
    const g = raw ? (JSON.parse(raw) as GameState) : undefined
    return g?.version === 2 ? { ...g, profile } : undefined
  } catch {
    return undefined
  }
}

export const saveGame = (profile: string, g: GameState | undefined) => set(key(profile), g ? JSON.stringify(g) : null)

export const activeProfile = () => get(ACTIVE_KEY) ?? FIRST_RESIDENT
export const setActiveProfile = (profile: string) => set(ACTIVE_KEY, profile)

export const savedQuestJob = () => get(QUEST_KEY)
export const saveQuestJob = (id: string | null) => set(QUEST_KEY, id)
