export const SKILL_STATS = ['reasoning', 'coding', 'writing', 'knowledge', 'empathy', 'trust', 'art'] as const
export type SkillStat = (typeof SKILL_STATS)[number]
export type StatKey = SkillStat | 'bond' | 'mood'
export type Stats = Record<StatKey, number>

export type RaceId = 'human' | 'demon' | 'spirit' | 'automata'
export type Look = 'boy' | 'girl'
/** 0 아기 · 1 꼬마 · 2 사춘기 · 3 청년 */
export type Stage = 0 | 1 | 2 | 3

export interface Race {
  id: RaceId
  name: string
  tagline: string
  flavor: string
}

/** 수업 분야 — 집사가 짜는 커리큘럼과 에이전트 스킬 카테고리를 잇는다 */
export type Domain = 'coding' | 'research' | 'writing' | 'planning' | 'empathy' | 'trust' | 'art'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  /** 이 답을 하며 그린 그림 (작품실 id) */
  images?: string[]
  /** 누가 답했는지 — local = 이 컴퓨터의 두뇌(한도 0), hermes = 진짜 에이전트 */
  via?: 'local' | 'hermes'
}

// ── 브릿지가 주는 실제 에이전트 상태 ──
export interface SkillInfo {
  name: string
  description: string
  category: string
  origin: string
  use: number
  view: number
  patch: number
  updatedAt: number
}

export interface Snapshot {
  at: number
  profile: string
  skills: SkillInfo[]
  learnedSkills: SkillInfo[]
  memory: string[]
  userMemory: string[]
  sessions: { total: number; messages: number }
  journey: Record<string, unknown> | null
  /** 🔁 자율 학습에서 발전이 확인돼 남긴 검증 시험 점수 */
  selfExams?: { domain: Domain; score: number; at: number; version: number; folder: string; cycleId: string; outcome: string }[]
}

export interface Learned {
  newSkills: SkillInfo[]
  improvedSkills: SkillInfo[]
  newMemories: string[]
  newUserMemories: string[]
}

// ── 커리큘럼 ──
export interface Goal {
  job: string
  summary: string
  traits: string[]
  principles: string[]
}

export interface Lesson {
  id: string
  title: string
  domain: Domain
  difficulty: number
  task: string
  skillName: string
  why: string
  source?: 'butler' | 'library' | 'retest' | 'work' | 'exam'
  /** 📮 맡긴 일에 붙인 참고 자료 */
  reference?: string
  /** 📊 시험지 버전 (같은 버전끼리만 성장 곡선으로 잇는다) */
  examVersion?: number
  /** 🧠 비교 시험에 쓴 다른 두뇌 (없으면 평소 두뇌) */
  model?: string
  retestOf?: string
  status?: 'todo' | 'done' | 'failed'
  attempts?: number
  result?: LessonResult
}

export interface Curriculum {
  goal: Goal
  lessons: Lesson[]
}

/** 수업 한 번의 실제 사용량 (Hermes 사용량 리포트 요약) */
export interface LessonUsage {
  totalTokens: number | null
  inputTokens: number | null
  outputTokens: number | null
  cacheReadTokens: number | null
  reasoningTokens: number | null
  apiCalls: number | null
  model: string | null
  estimatedCostUsd: number | null
}

export interface LessonSettings {
  model?: string
  toolsets: string[]
  reasoning: string
  sandbox: 'docker' | 'local'
}

export interface GradeCriterion {
  name: string
  score: number | null
  comment: string
}

/** 집사 채점 — 결과물을 기준표로 채점하고, 링크는 브릿지가 실제로 접속해 확인 */
export interface Grade {
  score: number | null
  verdict: string
  criteria?: GradeCriterion[]
  strengths?: string[]
  improvements?: string[]
  summary?: string
  links?: { found: number; checked: number; alive: number; blocked: number; dead: string[] }
  tokens?: number
  gradedAt?: number
  error?: string
}

/** 보호자의 평가 — 에이전트가 이걸로 직접 훈련된다 */
export interface GuardianReview {
  verdict: 'good' | 'bad'
  comment: string
  at: number
  trained?: { ok: boolean; learned?: Learned; tokens: number }
}

export interface LessonResult {
  /** 🌐 웹을 얼마나 썼는지 주민이 적은 한 줄 (웹이 허용된 수업·일에서만) */
  web?: string | null
  /** 📄 브릿지가 만든 완성본 문서 */
  final?: { source: string; html: string; pdf: string | null; title: string } | null
  /** 실행 전후 실제 체력(사용 한도 %) 차이 */
  quota?: { session?: number; weekly?: number }
  success: boolean
  reason: string | null
  grade?: Grade | null
  guardian?: GuardianReview
  text?: string
  files?: string[]
  workdir?: string
  learned?: Learned
  usage?: LessonUsage | null
  settings?: LessonSettings
  finishedAt?: number
}

export interface LessonJob {
  id: string
  lesson: Lesson
  status: 'running' | 'done' | 'failed'
  phase: string
  startedAt: number
  finishedAt?: number
  elapsedMs: number
  result?: LessonResult & { after?: Snapshot }
  /** ✨ 도는 동안 작업 폴더에 실제로 생긴 파일 (최근 것부터) */
  live?: { files: { name: string; at: number }[]; count?: number; toolsets: string[] } | null
}

// ── 방 꾸미기 ──
export type FurnitureSpot = 'wall' | 'shelf' | 'desk' | 'bed' | 'floorL' | 'floorR'

export interface Furniture {
  id: string
  name: string
  icon: string
  spot: FurnitureSpot
  price: number
  desc: string
  shopHidden?: boolean
}

export interface Wallpaper {
  id: string
  name: string
  price: number
  wall: string
  floor: string
}

export interface LogEntry {
  at: number
  text: string
}

// ── 마을 ──
export interface ResidentMeta {
  name: string
  race: RaceId
  look: Look
  hair: string
  guardianTitle: string
}

export interface ResidentInfo {
  profile: string
  model: string | null
  provider: string | null
  loggedIn: boolean
  /** AI 그림 도구(ChatGPT 로그인 gpt-image-2)가 켜져 있는지 */
  imageEnabled: boolean
  meta: Partial<ResidentMeta>
}

export interface NewsEntry {
  at: number
  icon: string
  text: string
  profile?: string
  questId?: string
}

export type QuestRole = 'research' | 'writing' | 'planning'

export interface QuestStep {
  profile: string
  role: QuestRole
  instruction?: string
}

export interface QuestStepView extends QuestStep {
  name: string
  label: string
  status: 'waiting' | 'running' | 'done' | 'failed'
  files?: string[]
  learned?: Learned
  usage?: { totalTokens: number | null; apiCalls: number | null } | null
  reason?: string | null
  text?: string
}

export type ResearchDepth = 'quick' | 'deep'

export interface VillageSchedule {
  enabled: boolean
  wakeTimes: string[]
  dailyTokenBudget: number
  diary: boolean
}

export interface BoardItem {
  id: string
  title: string
  request: string
  depth: ResearchDepth
  steps: QuestStep[]
  status: 'pending' | 'running' | 'done' | 'failed'
  postedAt: number
  finishedAt?: number
  rewarded: boolean
  estimate?: number
  tokens?: number
  jobId?: string
  summary?: { profile: string; label: string; status: QuestStepView['status']; files?: string[] }[]
}

export interface VillageTime {
  schedule: VillageSchedule
  today: { tokens: number; runs: { at: number; kind: string; tokens: number; label: string }[] }
  nextWake: { day: 'today' | 'tomorrow'; time: string } | null
  board: BoardItem[]
  estimates: { research: Record<ResearchDepth, number>; other: number }
  diaryEstimate: number
}

/** 끝난 의뢰의 보상 계산에 필요한 것 */
export interface QuestOutcome {
  title: string
  status: 'done' | 'failed'
  steps: { profile: string; label: string; status: QuestStepView['status'] }[]
}

export interface QuestJob {
  id: string
  type: 'quest'
  boardId?: string
  quest: { id: string; title: string; request: string; depth?: ResearchDepth; steps: QuestStep[] }
  status: 'running' | 'done' | 'failed'
  phase: string
  steps?: QuestStepView[]
  error?: string
  elapsedMs: number
}

export interface VillageInfo {
  residents: ResidentInfo[]
  news: NewsEntry[]
  roles: Record<QuestRole, { label: string; icon: string }>
  depths: Record<ResearchDepth, { label: string; icon: string; estimate: string }>
  running: { id: string; type: 'lesson' | 'quest' } | null
}

/** 브라우저에 저장하는 게임 쪽 상태 (학습 자체는 Hermes 프로필에 있다) — 주민(프로필)마다 하나 */
export interface GameState {
  version: 2
  profile: string
  name: string
  guardianTitle: string
  race: RaceId
  look: Look
  hair: string
  gold: number
  inventory: string[]
  placed: Partial<Record<FurnitureSpot, string>>
  /** 🏠 방에 둔 가구 (방이 곧 화면 — 누르면 기능이 열린다). 없으면 기본 가구 */
  roomItems?: string[]
  /** 가진 가구 (방에 두지 않고 보관 중인 것 포함). 없으면 기본 가구 */
  roomOwned?: string[]
  /** 꾸미기에서 옮긴 자리 (방 그림 기준 %) */
  roomLayout?: Record<string, { x: number; y: number }>
  /** 🧊 아이소메트릭 방에서 옮긴 칸(i, j)과 좌우 뒤집기 (예전 방의 roomLayout, 예전의 x·y는 쓰지 않는다) */
  isoLayout?: Record<string, { i?: number; j?: number; flip?: boolean; /** 🔄 돌려서 뒷모습이 보이게 놓았다 (뒷모습 그림이 있는 가구만) */ turned?: boolean; x?: number; y?: number }>
  /** 배치 규칙의 판 번호 — 규칙이 바뀌면 그 전에 옮긴 자리는 한 번 처음 자리로 (2: 가구가 차지하는 칸 수를 다시 잼) */
  isoGrid?: number
  /** 💼 지금 직업의 분야 — 한 번 정해지면 다른 분야가 충분히 앞서기 전에는 바뀌지 않는다 (growth.ts CAREER_SWITCH) */
  career?: SkillStat
  wallpaper: string
  ownedWallpapers: string[]
  butlerChat: ChatMessage[]
  curriculum?: Curriculum
  /** 📮 보호자가 맡긴 진짜 일 (최근 것이 앞) */
  works?: Lesson[]
  /** 📊 실력 시험 기록 (최근 것이 앞) */
  exams?: Lesson[]
  /** 집사가 짜 준 커리큘럼 초안 — 상담 창을 닫아도 남는다 */
  curriculumDraft?: Curriculum
  /** 집사에게 보낸 요청이 진행 중인지 (창을 닫았다 다시 열어도 보이게) */
  butlerPending?: { kind: 'reply' | 'plan'; at: number }
  chat: ChatMessage[]
  lastSnapshot?: Snapshot
  seenStage: Stage
  /** 태어난 날 (게임을 시작한 때) */
  bornAt?: number
  /** 주가 시작할 때 재 둔 능력 (월요일 0시 → 그때의 능력) — 주간 결산의 "이번 주에 얼마나 자랐나" */
  weekBases?: Record<string, { stats: Record<SkillStat, number>; xp: number }>
  /** 마지막으로 결산을 본 주 */
  seenRecap?: number
  /** 🚪 방문 — 오늘 손님을 맞았는지, 다녀간 일들, 도토리가 준 오늘의 할인 */
  visits?: { day: string; seen: string[]; discount?: { day: string; percent: number } }
  lessonsDone: number
  lessonsFailed: number
  activeJobId?: string
  trophies: string[]
  log: LogEntry[]
}
