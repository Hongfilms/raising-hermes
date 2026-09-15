import type { GameState } from './types'
import { activeProfile, loadGame, saveGame } from './save'

type Update = (fn: (g: GameState) => GameState) => void

/**
 * 오래 걸리는 요청(집사 상담·대화·커리큘럼)의 결과를 "요청한 주민"에게만 넣는다.
 * 기다리는 사이 보호자가 다른 주민으로 바꿨으면, 화면이 아니라 그 주민의 저장 데이터에 직접 넣는다.
 */
export function updateResident(profile: string, onUpdate: Update, fn: (g: GameState) => GameState) {
  if (activeProfile() === profile) {
    onUpdate((g) => (g.profile === profile ? fn(g) : g))
    return
  }
  const saved = loadGame(profile)
  if (saved) saveGame(profile, fn(saved))
}
