/**
 * 실제 에이전트 상태(Snapshot) → 프린세스메이커식 성장 표현.
 * 여기 있는 숫자는 전부 Hermes가 실제로 쌓은 스킬·기억·사용 기록에서 계산한다.
 */
import type { Domain, GameState, SkillStat, Snapshot, Stage, Stats } from './types'
import { SKILL_STATS } from './types'

export const DOMAINS: Domain[] = ['coding', 'research', 'writing', 'planning', 'empathy', 'trust', 'art']

export const DOMAIN_STAT: Record<Domain, SkillStat> = {
  coding: 'coding',
  research: 'knowledge',
  writing: 'writing',
  planning: 'reasoning',
  empathy: 'empathy',
  trust: 'trust',
  art: 'art',
}

export const DOMAIN_LABEL: Record<Domain, string> = {
  coding: '코딩',
  research: '자료조사',
  writing: '글쓰기',
  planning: '계획·정리',
  empathy: '공감·대화',
  trust: '신뢰·안전',
  art: '그림',
}

export const DOMAIN_ICON: Record<Domain, string> = {
  coding: '💻',
  research: '🔎',
  writing: '✒️',
  planning: '🗂️',
  empathy: '💗',
  trust: '🛡️',
  art: '🎨',
}

const CATEGORY_DOMAIN: [RegExp, Domain][] = [
  [/^art$|illustrat|drawing|design|image|visual|paint/i, 'art'],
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
  art: { title: '예술가 에이전트', icon: '🎨', desc: '그림으로 생각과 분위기를 표현하는 게 제일 즐거워요.' },
}

const TRAITS: [SkillStat, string][] = [
  ['trust', '믿음직함'],
  ['empathy', '다정함'],
  ['coding', '꼼꼼한 장인'],
  ['knowledge', '호기심 많음'],
  ['writing', '표현력 풍부'],
  ['reasoning', '계획적'],
  ['art', '감각적'],
]

export interface Growth {
  xp: number
  stage: Stage
  stageFloor: number
  nextStageXp: number | null
  stats: Stats
  /** 분야별로 채점을 거친 수업 수 (0이면 미검증) */
  verified: Record<SkillStat, number>
  learnedCount: number
  memoryCount: number
  job: Job
  /** 채점·평가로 확인된 직업의 분야 (견습이면 null) */
  jobStat: SkillStat | null
  /** 지금 직업을 따라오는 다른 분야 — 아직 직업을 바꾸기에는 모자라다 (없으면 null) */
  rival: { stat: SkillStat; verified: number; lead: number } | null
  topStat: SkillStat | null
  goalMatch: number | null
  traits: string[]
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v))

/**
 * 💼 직업은 쉽게 뒤집히지 않는다.
 * 수업 한 번의 점수로 "비서 → 리서치"가 되면 옷·움직임·방 안 물건까지 다 바뀌어 버린다 (실제로 겪은 일).
 * 다른 분야가 직업을 넘겨받으려면 채점·평가로 이만큼 확인되고(verified), 지금 직업 분야보다 이만큼 앞서야 한다(lead).
 */
export const CAREER_SWITCH = { verified: 3, lead: 10 }

export function computeGrowth(game: GameState, snap: Snapshot | undefined): Growth {
  const learned = snap?.learnedSkills ?? []
  const memoryCount = (snap?.memory.length ?? 0) + (snap?.userMemory.length ?? 0)
  const patches = learned.reduce((sum, s) => sum + s.patch, 0)

  const lessonsList = game.curriculum?.lessons ?? []
  // 통과한 수업의 경험치는 채점 점수만큼 더 준다
  const lessonXp = lessonsList
    .filter((l) => l.status === 'done')
    .reduce((sum, l) => sum + 10 + Math.round((l.result?.grade?.score ?? 0) / 10), 0)
  // 맡긴 일은 끝내면 경험치, 보호자가 👍하면 더 준다
  const works = game.works ?? []
  const workXp = works.filter((w) => w.status === 'done').reduce((sum, w) => sum + 12 + (w.result?.guardian?.verdict === 'good' ? 8 : 0), 0)
  const xp = learned.length * 20 + memoryCount * 6 + Math.max(lessonXp + workXp, game.lessonsDone * 10) + Math.min(snap?.sessions.total ?? 0, 50) + patches * 4

  const stage = (STAGE_XP.findLastIndex((floor) => xp >= floor) as Stage) ?? 0

  // ① 미검증 점수: 스킬 개수·사용량 기반 (최대 25로 묶음)
  const unverified: Record<SkillStat, number> = { reasoning: 0, coding: 0, writing: 0, knowledge: 0, empathy: 0, trust: 0, art: 0 }
  for (const skill of learned) unverified[DOMAIN_STAT[domainOfCategory(skill.category)]] += 12 + skill.use * 2 + skill.patch * 3

  // ② 검증 점수: 집사 채점(보호자 평가 가산·감산)과 보호자가 평가한 맡긴 일의 최근 5회 평균 × 검증 횟수 신뢰도
  const graded: Record<SkillStat, number[]> = { reasoning: [], coding: [], writing: [], knowledge: [], empathy: [], trust: [], art: [] }
  const scored: { stat: SkillStat; score: number; at: number }[] = []
  for (const lesson of lessonsList) {
    const s = lesson.result?.grade?.score
    if (s == null) continue
    const adjust = lesson.result?.guardian ? (lesson.result.guardian.verdict === 'good' ? 5 : -15) : 0
    scored.push({ stat: DOMAIN_STAT[lesson.domain], score: clamp(s + adjust), at: lesson.result?.finishedAt ?? 0 })
  }
  // 맡긴 일: 보호자의 👍/👎가 곧 점수 (평가 전이면 반영하지 않는다)
  for (const work of works) {
    const verdict = work.result?.guardian?.verdict
    if (!verdict || work.status !== 'done') continue
    scored.push({ stat: DOMAIN_STAT[work.domain], score: verdict === 'good' ? 88 : 40, at: work.result?.finishedAt ?? 0 })
  }
  // 실력 시험: 같은 문제·같은 기준의 집사 채점 (가장 정직한 측정)
  for (const exam of game.exams ?? []) {
    const s = exam.result?.grade?.score
    // 다른 두뇌로 본 비교 시험은 이 주민의 실력이 아니므로 넣지 않는다
    if (s != null && !exam.model) scored.push({ stat: DOMAIN_STAT[exam.domain], score: s, at: exam.result?.finishedAt ?? 0 })
  }
  // 🔁 자율 학습에서 발전이 확인돼 남긴 검증 시험 (같은 문제·같은 기준)
  for (const e of snap?.selfExams ?? []) scored.push({ stat: DOMAIN_STAT[e.domain], score: e.score, at: e.at })
  for (const s of scored.sort((a, b) => a.at - b.at)) graded[s.stat].push(s.score)
  const verified = Object.fromEntries(SKILL_STATS.map((k) => [k, graded[k].length])) as Record<SkillStat, number>
  const statFor = (k: SkillStat) => {
    const scores = graded[k].slice(-5)
    if (!scores.length) return Math.min(25, clamp(unverified[k]))
    const quality = scores.reduce((a, b) => a + b, 0) / scores.length
    return clamp(Math.round(quality * Math.min(1, 0.4 + 0.15 * graded[k].length)))
  }

  const stats: Stats = {
    ...(Object.fromEntries(SKILL_STATS.map((k) => [k, statFor(k)])) as Record<SkillStat, number>),
    bond: clamp(10 + (snap?.userMemory.length ?? 0) * 12 + Math.floor((snap?.sessions.messages ?? 0) / 2) * 2),
    mood: clamp(65 + game.lessonsDone * 4 - game.lessonsFailed * 12),
  }

  const ranked = [...SKILL_STATS].sort((a, b) => stats[b] - stats[a])
  const topStat = stats[ranked[0]] >= 20 ? ranked[0] : null
  // 지금 직업: 저장된 직업 → (예전 저장이면) 처음 받은 직업 물건의 분야. 그 분야가 여전히 확인된 실력이어야 한다
  const proven = (k: SkillStat) => stats[k] >= 20 && verified[k] > 0
  const firstItem = (game.roomOwned ?? []).map((id) => SKILL_STATS.find((k) => id === `job-${k}`)).find((k) => !!k)
  const held = [game.career, firstItem].find((k): k is SkillStat => !!k && proven(k)) ?? null
  const challenger = topStat && verified[topStat] ? topStat : null
  const takesOver = !!held && !!challenger && challenger !== held && verified[challenger] >= CAREER_SWITCH.verified && stats[challenger] >= stats[held] + CAREER_SWITCH.lead
  const jobStat = held ? (takesOver ? challenger : held) : challenger
  const rival = held && challenger && challenger !== held && !takesOver ? { stat: challenger, verified: verified[challenger], lead: stats[challenger] - stats[held] } : null
  const job = jobStat
    ? JOBS[jobStat]
    : !topStat
      ? { title: '견습 헤르메스', icon: '🪽', desc: '아직 무엇이 될지 몰라요. 수업을 들으며 찾아가는 중이에요.' }
      : { ...JOBS[topStat], title: `견습 ${JOBS[topStat].title}`, desc: `${JOBS[topStat].desc} 채점을 거친 수업이나 보호자가 평가한 맡긴 일이 있으면 견습을 뗄 수 있어요.` }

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
    verified,
    jobStat,
    rival,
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
  art: DOMAIN_LABEL.art,
}

export const statIcon: Record<SkillStat, string> = {
  coding: DOMAIN_ICON.coding,
  knowledge: DOMAIN_ICON.research,
  writing: DOMAIN_ICON.writing,
  reasoning: DOMAIN_ICON.planning,
  empathy: DOMAIN_ICON.empathy,
  trust: DOMAIN_ICON.trust,
  art: DOMAIN_ICON.art,
}
