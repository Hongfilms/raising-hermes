/**
 * 실제 에이전트 상태(Snapshot) → 프린세스메이커식 성장 표현.
 * 여기 있는 숫자는 전부 Hermes가 실제로 쌓은 스킬·기억·사용 기록에서 계산한다.
 */
import type { Domain, GameState, SkillStat, Snapshot, Stage, Stats } from './types'
import { SKILL_STATS } from './types'

export const DOMAINS: Domain[] = ['coding', 'research', 'writing', 'planning', 'empathy', 'trust']

export const DOMAIN_STAT: Record<Domain, SkillStat> = {
  coding: 'coding',
  research: 'knowledge',
  writing: 'writing',
  planning: 'reasoning',
  empathy: 'empathy',
  trust: 'trust',
}

export const DOMAIN_LABEL: Record<Domain, string> = {
  coding: '코딩',
  research: '자료조사',
  writing: '글쓰기',
  planning: '계획·정리',
  empathy: '공감·대화',
  trust: '신뢰·안전',
}

export const DOMAIN_ICON: Record<Domain, string> = {
  coding: '💻',
  research: '🔎',
  writing: '✒️',
  planning: '🗂️',
  empathy: '💗',
  trust: '🛡️',
}

const CATEGORY_DOMAIN: [RegExp, Domain][] = [
  [/safety|security|trust|privacy/i, 'trust'],
  [/communication|social|empathy|chat|support/i, 'empathy'],
  [/software|devops|github|mlops|code|coding|data|engineering/i, 'coding'],
  [/research|web|arxiv|search|knowledge|analysis/i, 'research'],
  [/creative|writing|note|doc|content|media|blog/i, 'writing'],
  [/productivity|planning|email|calendar|apple|task|organi/i, 'planning'],
]

export const domainOfCategory = (category: string): Domain =>
  CATEGORY_DOMAIN.find(([re]) => re.test(category))?.[1] ?? 'planning'

/** 성장 단계 경계 (경험치) */
export const STAGE_XP = [0, 40, 150, 350] as const
export const STAGE_NAME = ['갓난아기', '꼬마', '사춘기', '청년'] as const

interface Job {
  title: string
  icon: string
  desc: string
}

const JOBS: Record<SkillStat, Job> = {
  coding: { title: '개발 에이전트', icon: '💻', desc: '코드를 쓰고 고치는 일이 제일 익숙해요.' },
  knowledge: { title: '리서치 에이전트', icon: '🔭', desc: '찾고 정리하는 일에 강해요.' },
  writing: { title: '글쓰기 에이전트', icon: '📖', desc: '글을 쓰고 다듬는 일을 잘해요.' },
  reasoning: { title: '비서 에이전트', icon: '🗂️', desc: '계획을 세우고 일을 정리하는 데 능숙해요.' },
  empathy: { title: '대화 상담 에이전트', icon: '🫶', desc: '사람의 마음을 읽고 다정하게 말해요.' },
  trust: { title: '신뢰받는 집사 에이전트', icon: '🎩', desc: '원칙을 지키고 위험한 일을 걸러내요.' },
}

const TRAITS: [SkillStat, string][] = [
  ['trust', '믿음직함'],
  ['empathy', '다정함'],
  ['coding', '꼼꼼한 장인'],
  ['knowledge', '호기심 많음'],
  ['writing', '표현력 풍부'],
  ['reasoning', '계획적'],
]

export interface Growth {
  xp: number
  stage: Stage
  stageFloor: number
  nextStageXp: number | null
  stats: Stats
  learnedCount: number
  memoryCount: number
  job: Job
  topStat: SkillStat | null
  goalMatch: number | null
  traits: string[]
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v))

export function computeGrowth(game: GameState, snap: Snapshot | undefined): Growth {
  const learned = snap?.learnedSkills ?? []
  const memoryCount = (snap?.memory.length ?? 0) + (snap?.userMemory.length ?? 0)
  const patches = learned.reduce((sum, s) => sum + s.patch, 0)

  const xp =
    learned.length * 20 +
    memoryCount * 6 +
    game.lessonsDone * 10 +
    Math.min(snap?.sessions.total ?? 0, 50) +
    patches * 4

  const stage = (STAGE_XP.findLastIndex((floor) => xp >= floor) as Stage) ?? 0

  const score: Record<SkillStat, number> = { reasoning: 0, coding: 0, writing: 0, knowledge: 0, empathy: 0, trust: 0 }
  for (const skill of learned) score[DOMAIN_STAT[domainOfCategory(skill.category)]] += 18 + skill.use * 3 + skill.patch * 4
  for (const lesson of game.curriculum?.lessons ?? []) {
    if (lesson.status === 'done') score[DOMAIN_STAT[lesson.domain]] += 8 * lesson.difficulty
  }

  const stats: Stats = {
    ...(Object.fromEntries(SKILL_STATS.map((k) => [k, clamp(score[k])])) as Record<SkillStat, number>),
    bond: clamp(10 + (snap?.userMemory.length ?? 0) * 12 + Math.floor((snap?.sessions.messages ?? 0) / 2) * 2),
    mood: clamp(65 + game.lessonsDone * 4 - game.lessonsFailed * 12),
  }

  const ranked = [...SKILL_STATS].sort((a, b) => stats[b] - stats[a])
  const topStat = stats[ranked[0]] >= 20 ? ranked[0] : null
  const job = topStat ? JOBS[topStat] : { title: '견습 헤르메스', icon: '🪽', desc: '아직 무엇이 될지 몰라요. 수업을 들으며 찾아가는 중이에요.' }

  // 집사와 정한 목표(수업 분야 분포)와 실제 성장 분포가 얼마나 닮았는지
  let goalMatch: number | null = null
  const lessons = game.curriculum?.lessons ?? []
  if (lessons.length && learned.length) {
    const want = SKILL_STATS.map((k) => lessons.filter((l) => DOMAIN_STAT[l.domain] === k).length)
    const have = SKILL_STATS.map((k) => stats[k])
    const dot = want.reduce((s, w, i) => s + w * have[i], 0)
    const norm = Math.hypot(...want) * Math.hypot(...have)
    goalMatch = norm ? Math.round((dot / norm) * 100) : null
  }

  return {
    xp,
    stage,
    stageFloor: STAGE_XP[stage],
    nextStageXp: stage < 3 ? STAGE_XP[stage + 1] : null,
    stats,
    learnedCount: learned.length,
    memoryCount,
    job,
    topStat,
    goalMatch,
    traits: TRAITS.filter(([k]) => stats[k] >= 40).map(([, t]) => t),
  }
}

export const statLabel: Record<SkillStat, string> = {
  coding: DOMAIN_LABEL.coding,
  knowledge: DOMAIN_LABEL.research,
  writing: DOMAIN_LABEL.writing,
  reasoning: DOMAIN_LABEL.planning,
  empathy: DOMAIN_LABEL.empathy,
  trust: DOMAIN_LABEL.trust,
}

export const statIcon: Record<SkillStat, string> = {
  coding: DOMAIN_ICON.coding,
  knowledge: DOMAIN_ICON.research,
  writing: DOMAIN_ICON.writing,
  reasoning: DOMAIN_ICON.planning,
  empathy: DOMAIN_ICON.empathy,
  trust: DOMAIN_ICON.trust,
}
