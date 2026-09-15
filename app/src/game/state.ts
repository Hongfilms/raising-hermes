import type { Curriculum, GameState, Lesson, LessonResult, Look, RaceId, Snapshot } from './types'
import { furnitureById, wallpaperById } from './data/furniture'
import type { Growth } from './growth'

export interface NewGameOptions {
  profile: string
  name: string
  guardianTitle: string
  race: RaceId
  look: Look
  hair: string
}

const log = (g: GameState, text: string): GameState => ({ ...g, log: [...g.log, { at: Date.now(), text }].slice(-200) })

export function newGame(o: NewGameOptions): GameState {
  return {
    version: 2,
    ...o,
    gold: 200,
    inventory: [],
    placed: {},
    wallpaper: 'cottage',
    ownedWallpapers: ['cottage'],
    butlerChat: [],
    chat: [],
    seenStage: 0,
    lessonsDone: 0,
    lessonsFailed: 0,
    trophies: [],
    log: [{ at: Date.now(), text: `${o.name}(이)가 태어났다!` }],
  }
}

/** 수업 보상: 채점 80점 이상이면 1.5배 */
export const lessonReward = (difficulty: number, score?: number | null) => Math.round((40 + difficulty * 30) * (score != null && score >= 80 ? 1.5 : 1))
export const QUEST_REWARD = 90

/** 마을 의뢰에 참여한 주민의 저장에 보상과 기록을 남긴다 */
export function applyQuestReward(g: GameState, title: string, role: string, success: boolean): GameState {
  return success
    ? log({ ...g, gold: g.gold + QUEST_REWARD }, `🏘️ 마을 의뢰 "${title}"에서 ${role} 일을 해냈다! +${QUEST_REWARD}C`)
    : log(g, `🏘️ 마을 의뢰 "${title}"의 ${role} 일을 끝내지 못했다`)
}

export function setCurriculum(g: GameState, c: Curriculum): GameState {
  const lessons = c.lessons.map((l) => ({ ...l, source: 'butler' as const, status: 'todo' as const, attempts: 0 }))
  return log({ ...g, curriculum: { goal: c.goal, lessons }, curriculumDraft: undefined }, `집사가 "${c.goal.job}" 커리큘럼을 짰다 (수업 ${lessons.length}개)`)
}

export function addLessons(g: GameState, lessons: Lesson[], source: Lesson['source']): GameState {
  const existing = g.curriculum ?? { goal: { job: '아직 정하지 않음', summary: '', traits: [], principles: [] }, lessons: [] }
  const fresh = lessons
    .filter((l) => !existing.lessons.some((e) => e.skillName === l.skillName && e.status !== 'done'))
    .map((l) => ({ ...l, source, status: 'todo' as const, attempts: 0 }))
  return { ...g, curriculum: { ...existing, lessons: [...existing.lessons, ...fresh] } }
}

export function applyLessonResult(g: GameState, lessonId: string, result: LessonResult): GameState {
  const lesson = g.curriculum?.lessons.find((l) => l.id === lessonId)
  if (!g.curriculum || !lesson) return { ...g, activeJobId: undefined }
  const lessons = g.curriculum.lessons.map((l) =>
    l.id === lessonId
      ? { ...l, status: result.success ? ('done' as const) : ('failed' as const), attempts: (l.attempts ?? 0) + 1, result: { ...result, finishedAt: Date.now() } }
      : l,
  )
  let next: GameState = { ...g, activeJobId: undefined, curriculum: { ...g.curriculum, lessons } }
  const scoreNote = result.grade?.score != null ? ` (집사 채점 ${result.grade.score}점)` : ''
  if (result.success) {
    const reward = lessonReward(lesson.difficulty, result.grade?.score)
    const learned = result.learned
    const detail = learned ? ` · 새 스킬 ${learned.newSkills.length} · 새 기억 ${learned.newMemories.length + learned.newUserMemories.length}` : ''
    next = log({ ...next, gold: next.gold + reward, lessonsDone: next.lessonsDone + 1 }, `수업 "${lesson.title}" 통과${scoreNote}! +${reward}C${detail}`)
  } else {
    next = log({ ...next, lessonsFailed: next.lessonsFailed + 1 }, `수업 "${lesson.title}" 통과 못함${scoreNote} — ${result.reason ?? '이유 모름'}`)
  }
  if (result.guardian) {
    const g = result.guardian
    next = log(next, `${g.verdict === 'good' ? '👍' : '👎'} ${next.guardianTitle}의 평가${g.comment ? `: "${g.comment}"` : ''}${g.trained?.ok ? ' → 스킬에 반영함' : ''}`)
  }
  return next
}

interface Milestone {
  id: string
  title: string
  reached: (growth: Growth, snap: Snapshot) => boolean
  furniture?: string
  gold?: number
}

export const MILESTONES: Milestone[] = [
  { id: 'first-skill', title: '처음으로 스스로 스킬을 만들었다', reached: (gr) => gr.learnedCount >= 1, furniture: 'trophy-first-skill' },
  { id: 'memory-5', title: '기억이 5개 쌓였다', reached: (gr) => gr.memoryCount >= 5, furniture: 'trophy-memory' },
  { id: 'skills-5', title: '스킬 5개를 익혔다', reached: (gr) => gr.learnedCount >= 5, gold: 300 },
  { id: 'knows-guardian', title: '보호자에 대해 기억하기 시작했다', reached: (_gr, snap) => snap.userMemory.length >= 1, gold: 100 },
]

/** 새로 달성한 마일스톤 보상을 지급하고, 달성 목록을 돌려준다 */
export function claimMilestones(g: GameState, growth: Growth, snap: Snapshot): { state: GameState; reached: Milestone[] } {
  const reached = MILESTONES.filter((m) => !g.trophies.includes(m.id) && m.reached(growth, snap))
  let next = g
  for (const m of reached) {
    next = log(
      {
        ...next,
        trophies: [...next.trophies, m.id],
        gold: next.gold + (m.gold ?? 0),
        inventory: m.furniture && !next.inventory.includes(m.furniture) ? [...next.inventory, m.furniture] : next.inventory,
      },
      `🏅 ${m.title}`,
    )
  }
  return { state: next, reached }
}

// ── 방 꾸미기 ──
export function buyFurniture(s: GameState, id: string): GameState {
  const f = furnitureById(id)
  if (!f || s.gold < f.price || s.inventory.includes(id)) return s
  return { ...s, gold: s.gold - f.price, inventory: [...s.inventory, id] }
}

export function placeFurniture(s: GameState, id: string): GameState {
  const f = furnitureById(id)
  if (!f || !s.inventory.includes(id)) return s
  const placed = { ...s.placed }
  if (placed[f.spot] === id) delete placed[f.spot]
  else placed[f.spot] = id
  return { ...s, placed }
}

export function buyWallpaper(s: GameState, id: string): GameState {
  const w = wallpaperById(id)
  if (s.ownedWallpapers.includes(id)) return { ...s, wallpaper: id }
  if (s.gold < w.price) return s
  return { ...s, gold: s.gold - w.price, ownedWallpapers: [...s.ownedWallpapers, id], wallpaper: id }
}
