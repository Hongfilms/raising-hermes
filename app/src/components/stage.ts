import type { GameState, Stage } from '../game/types'

/** 마지막으로 확인한 성장 단계 (스냅샷을 읽기 전 화면에서도 쓰기 위해 저장값 사용) */
export const stageOfGame = (game: GameState): Stage => game.seenStage
