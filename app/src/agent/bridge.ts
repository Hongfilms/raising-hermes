/**
 * 로컬 브릿지(bridge/server.mjs) 클라이언트.
 * 개발 서버가 /api 를 127.0.0.1:8790 으로 넘겨준다. 주민별 요청에는 Hermes 프로필 이름을 붙인다.
 */
import type {
  BoardItem,
  ChatMessage,
  Curriculum,
  Domain,
  Goal,
  Grade,
  Learned,
  Lesson,
  LessonJob,
  QuestJob,
  QuestStep,
  ResearchDepth,
  ResidentInfo,
  ResidentMeta,
  Snapshot,
  VillageInfo,
  VillageSchedule,
  VillageTime,
} from '../game/types'

/** 쪽지를 어디서 남겼는지 — 폰 창구는 빌드된 화면을 내보내고, 이 컴퓨터는 개발 서버로 본다 */
const VIA = import.meta.env.DEV ? 'screen' : 'phone'

export interface FileEntry {
  name: string
  size: number
  text: boolean
  image?: boolean
  /** 📄 완성본 — 브릿지가 대표 결과물로 만든 문서 */
  final?: 'html' | 'pdf'
}

/** 완성본 문서 주소 (새 창이나 미리보기 틀에서 바로 연다) */
export const lessonDocUrl = (profile: string, lessonId: string, name: string) =>
  `/api/lessons/doc?profile=${encodeURIComponent(profile)}&lesson=${encodeURIComponent(lessonId)}&name=${encodeURIComponent(name)}`

/** 결과물 그림 주소 (img 태그에 바로 쓴다) */
export const lessonImageUrl = (profile: string, lessonId: string, name: string) =>
  `/api/lessons/image?profile=${encodeURIComponent(profile)}&lesson=${encodeURIComponent(lessonId)}&name=${encodeURIComponent(name)}`

/** 작품실의 그림 한 점 */
export interface GalleryItem {
  id: string
  name: string
  source: 'lesson' | 'chat' | 'workspace'
  lessonId: string | null
  size: number
  at: number
  featured: boolean
  featuredAt: number | null
  title: string
}

export const galleryImageUrl = (profile: string, id: string) => `/api/gallery/image?profile=${encodeURIComponent(profile)}&id=${encodeURIComponent(id)}`

/** 주민 백업 파일 하나 */
export interface BackupEntry {
  file: string
  profile: string
  name: string
  createdAt: number
  size: number
  skills: number
  lessonsDone: number
}

/** 🔍 검토함 */
export interface ReviewMemory {
  id: string
  file: string
  kind: 'memory' | 'user'
  text: string
  reviewed: boolean
}
export interface ReviewSkill {
  id: string
  name: string
  description: string
  category: string
  origin: string
  updatedAt: number
  status: 'new' | 'changed' | 'reviewed'
}
export interface ReviewTrash {
  at: number
  kind: 'memory' | 'memory-edit' | 'skill'
  file?: string
  text?: string
  after?: string
  name?: string
  description?: string
}
export interface ReviewData {
  memories: ReviewMemory[]
  skills: ReviewSkill[]
  trash: ReviewTrash[]
  pending: number
}

/** 📊 고정 시험지 */
export interface ExamInfo {
  domain: Domain
  version: number
  title: string
  task: string
}

/** 📱 폰에서 보기 */
export interface RemoteInfo {
  enabled: boolean
  running: boolean
  port: number
  pin: string | null
  locked: boolean
  addresses: { name: string; address: string; url: string; kind: 'tailscale' | 'lan' }[]
  tailscale: { installed: boolean; running: boolean; dnsName: string | null; url: string | null }
  sessions: { id: string; label: string; createdAt: number; lastSeen: number }[]
  builtAt: number | null
}

/** ⚡ 체력 (실제 사용 한도) */
export interface StaminaWindow {
  key: string
  name: string
  hint: string
  usedPercent: number | null
  remainingPercent: number | null
  resetAt: number | null
}
export interface StaminaInfo {
  account: { supported: boolean; available?: boolean; reason?: string; plan?: string | null; windows?: StaminaWindow[]; stamina?: number | null; fetchedAt?: number }
  today: { tokens: number; byKind: Record<string, number> }
  stats: { days: number; byKind: Record<string, { runs: number; tokens: number; avg: number }>; quotaPerMillion: { session: number; weekly: number; samples: number } | null }
  tiredAt: number
  villageReserve: number
}

/** 🧹 비용 · 스킬 정리 */
export interface CleanupSkill {
  name: string
  description: string
  category: string
  use: number
  view: number
  patch: number
  lastActivity: string
  updatedAt: number
  indexBytes: number
  skillMdBytes: number
  idleDays: number
  suggestion: 'idle' | null
}
export interface CostInfo {
  weight: {
    model: string | null
    systemPrompt: number
    skillsIndex: number
    memory: number
    userProfile: number
    tools: { count: number; bytes: number }
    toolsets: { toolset: string; tools: number; bytes: number }[]
    modes: { key: string; label: string; bytes: number; tokens: number }[]
    measuredAt: number
  }
  skills: CleanupSkill[]
  similar: { keep: string; drop: string; score: number }[]
}

/** 🔁 자율 학습 */
export interface LearningCycle {
  id: string
  jobId?: string
  domain?: Domain
  startedAt: number
  finishedAt?: number
  outcome?: 'kept' | 'reverted' | 'baseline' | 'paused' | 'failed'
  reason?: string | null
  weakness?: string
  why?: string
  skillName?: string
  practice?: { task: string; score: number | null; improvements: string[]; folder: string }
  reflected?: boolean
  changedSkills?: string[]
  baseline?: { score: number; from: string; at: number }
  verify?: { score: number | null; counted: boolean; version: number; folder: string; verdict?: string | null }
  delta?: number
  reverted?: string[]
  tokens: number
  quota?: { session?: number; weekly?: number }
  sharedTo?: string[]
}
export interface LearningCandidate {
  domain: Domain
  label: string
  examTitle: string
  baseline: { score: number; at: number; from: string } | null
  evidence: { source: string; text: string; at: number }[]
  evidenceCount: number
  goal: number
  cooling: boolean
  priority: number
}
export interface LearningInfo {
  settings: { enabled: boolean; weeklyCycles: number; minStamina: number; focus: Domain[] }
  weekly: { done: number; limit: number }
  estimate: { cycle: number; baseline: number; revertMargin: number }
  candidates: LearningCandidate[]
  cycles: LearningCycle[]
  lastRunAt: number | null
  residents: { profile: string; name: string }[]
  village?: { enabled: boolean; wakeTimes: string[] }
  running?: { id: string; phase: string; startedAt: number } | null
}

/** 🏘️ 살아 있는 마을 (온톨로지 + 로컬 두뇌) */
export type PlaceId = 'home' | 'plaza' | 'library' | 'workshop' | 'training' | 'cafe' | 'shop'
export interface WorldActor {
  id: string
  kind: 'resident' | 'npc'
  name: string
  role: string
  place: PlaceId
  activity: string
  label: string
  busy?: boolean
  race?: string
  look?: string
  hair?: string
  house?: number
  loggedIn?: boolean
}
export interface WorldLine {
  speaker: string
  text: string
  id?: string
}
export interface WorldEvent {
  at: number
  type: string
  place?: string
  who: string[]
  lines?: WorldLine[]
  source?: string
}
export interface BrainStatus {
  enabled: boolean
  model: string
  ollama: boolean
  installed: { name: string; size: number }[]
  ready: boolean
  stats: { calls: number; ok: number; fallback: number; lastMs: number | null; lastError: string | null }
}
export interface WorldInfo {
  at: number
  hour: number
  period: 'dawn' | 'day' | 'evening' | 'night'
  tired: boolean
  stamina: number | null
  residents: WorldActor[]
  npcs: WorldActor[]
  events: WorldEvent[]
  brain: BrainStatus
}

/** 📔 하루 정리 — 아침 계획 · 밤 성찰 · 기억 후보 (승인해야 진짜 기억이 된다) */
export interface DiaryEntry {
  at: number
  hour: number
  text: string
  focus?: string | null
  /** local = 이 컴퓨터의 두뇌가 씀 · empty = 적을 일이 없었음 · template = 두뇌를 못 써서 기본 문장 */
  source: 'local' | 'empty' | 'template' | 'teacher'
}
export interface DiaryProposal {
  id: string
  at: number
  date: string
  text: string
  draft?: string
  source: 'local' | 'teacher'
  status: 'pending' | 'kept' | 'dropped'
  teacherWhy?: string
}
export interface DiaryWish {
  from: string
  fromName: string
  cycleId: string
  skillName: string
  why: string
  at: number
  status: 'pending' | 'approved' | 'declined'
}
export interface DiaryInfo {
  today: { date: string; plan?: DiaryEntry; reflect?: DiaryEntry; teacher?: { at: number; tokens: number; dropped: number; polished: number } }
  days: { date: string; plan: string | null; reflect: string | null }[]
  proposals: DiaryProposal[]
  wishes: DiaryWish[]
  pending: number
}

/** 📅 일과표 */
export type Activity = 'lesson' | 'practice' | 'exam' | 'work' | 'hobby' | 'village' | 'rest'
export type DayId = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'
export interface ScheduleLog {
  date: string
  day: DayId
  at: number
  activity: Activity
  status: 'started' | 'done' | 'rested' | 'skipped' | 'failed'
  note?: string
  jobId?: string
}
export interface ScheduleInfo {
  enabled: boolean
  hour: number
  week: Record<DayId, Activity>
  log: ScheduleLog[]
  today: { day: DayId; date: string; activity: Activity; done: ScheduleLog | null }
  estimate: { tokens: number; per: Partial<Record<Activity, number>>; counts: Partial<Record<Activity, number>>; usualWeek: number | null; share: number | null; basedOnDays: number }
  activities: Record<Activity, { label: string; icon: string; cloud: boolean }>
  days: DayId[]
  dayLabel: Record<DayId, string>
}

/** 🌱 취미 창작 — 주민이 매일 스스로 만드는 작은 작품 (로컬, 한도 0) */
export interface HobbyWork {
  folder: string
  profile: string
  name: string
  title: string
  format: 'clip' | 'picture' | 'poem'
  mood: string
  at: number
  files: string[]
  cover: string | null
  text: string
  took?: number
}
export interface HobbyInfo {
  settings: { enabled: boolean; hour: number; perDay: number }
  busy: boolean
  media: { tts: { ready: boolean }; image: { ready: boolean } }
  works: HobbyWork[]
}

/** 🏭 공방 — 작업대 배치가 곧 작업 순서 */
export interface StudioItem {
  id: string
  type: string
  x: number
  y: number
  profile?: string | null
}
export interface StudioCatalogEntry {
  kind: 'desk' | 'basket' | 'mailbox' | 'shelf' | 'plant' | 'rug'
  role?: string
  label: string
  icon: string
  about: string
}
export interface StudioStep {
  id: string
  role: string
  label: string
  icon: string
  domain: Domain
  domainLabel: string
  profile: string | null
  name: string | null
  score: number | null
  ready: boolean
}
export interface BasketEntry {
  id: string
  questId: string
  title: string
  at: number
  by: string[]
  files: { name: string; by: string; role: string }[]
  images: string[]
}
export interface WallFrame {
  id: string
  questId: string
  title: string
  file: string
  image: boolean
  x: number
  y: number
}
export interface StudioInfo {
  size: { cols: number; rows: number; wallRows: number }
  basket: BasketEntry[]
  frames: WallFrame[]
  catalog: Record<string, StudioCatalogEntry>
  items: StudioItem[]
  line: StudioStep[]
  residents: { profile: string; name: string; loggedIn: boolean; race: string; look: string; hair: string }[]
  problems: string[]
  canRun: boolean
}

/** 🙋 주민이 먼저 제안한 일 */
export interface Proposal {
  id: string
  at: number
  profile: string
  name: string
  kind: 'exam' | 'learning' | 'share' | 'courier'
  domain?: Domain
  from?: string
  skillName?: string
  requestId?: string
  title?: string
  why: string
  text: string
  source: 'local' | 'template'
  status: 'pending' | 'approved' | 'declined'
  note?: string
}
export interface ProposalList {
  pending: Proposal[]
  recent: Proposal[]
  count: number
}

/** 🕊️ 전령 — 받는곳에 떨어뜨린 일을 주민이 맡아 결과함으로 배달한다 */
export interface CourierRequest {
  id: string
  at: number
  file: string
  size: number
  domain: Domain
  title: string
  task: string
  source: 'rule' | 'local' | 'jev'
  /** 🧭 Jev가 본 "조심할 일"일 가능성 (0~1) — 0.5 넘으면 알아서 시작하지 않는다 */
  risk?: number
  profile: string | null
  profileName: string | null
  why: string
  status: 'pending' | 'running' | 'done' | 'failed' | 'declined'
  /** 어디서 들어왔는지 (폴더에 떨어뜨린 것이면 없음) */
  from?: string
  jobId?: string
  startedAt?: number
  finishedAt?: number
  folder?: string
  files?: string[]
  reason?: string | null
}
export interface CourierDuty {
  id: string
  createdAt: number
  task: string
  title: string
  domain: Domain
  everyDays: 1 | 7
  hour: number
  profile: string | null
  profileName: string | null
  enabled: boolean
  lastRunAt: number | null
}
export interface CourierInfo {
  inbox: string
  outbox: string
  duties: CourierDuty[]
  settings: { autoRun: boolean }
  autoMinStamina: number
  requests: CourierRequest[]
  pending: number
}

/** 💬 대화 라우팅 — 가벼운 수다는 이 컴퓨터의 두뇌가 받는다 */
export interface ChatRouting {
  enabled: boolean
  brain: BrainStatus
}

export interface HermesStatus {
  installed: boolean
  version?: string
  agent?: { profile: string; exists: boolean; model: string | null }
  butler?: { profile: string; exists: boolean; model: string | null }
}

/** 🧠 주민의 두뇌(모델) — 화면·폰에서 바꿀 수 있는 것 */
export interface BrainInfo {
  model: string | null
  provider: string | null
  /** 두뇌 회사와 요청 주소가 맞는가 — false면 그 두뇌는 실제로는 답하지 못한다 */
  ok?: boolean
  /** 🧠 두뇌 맞춰 보기 — 같은 시험 문제를 푼 기록으로 견준 것 */
  fit?: {
    rows: { model: string; label: string; kind: 'chatgpt' | 'openrouter'; current: boolean; domains: Record<string, number>; exams: number; tokens: number | null; usd: number | null; quotaX: number | null }[]
    shared: string[]
    pick: { model: string; label: string; mean: number; why: string; already: boolean } | null
    need: string | null
  }
  /** ChatGPT 로그인으로 쓰는 두뇌 (구독 한도) */
  options: { id: string; label: string; cost: number; note: string }[]
  /** OpenRouter로 쓰는 두뇌 (쓴 만큼 크레딧) */
  openrouter?: { brains: { id: string; label: string; maker: string; in: number; out: number; note: string; free?: boolean }[]; wallet: Wallet }
}

/** 🏆 대회 — 주민들이 같은 실력 시험으로 겨룬다 */
export interface ContestEntrant {
  profile: string
  name: string
  status: 'waiting' | 'running' | 'done' | 'failed' | 'skipped'
  score?: number | null
  rank?: number
  prize?: number
  note?: string
  tokens?: number
}
export interface Contest {
  id: string
  domain: string
  label: string
  title: string
  status: 'running' | 'done' | 'stopped'
  startedAt: number
  finishedAt?: number
  note?: string
  entrants: ContestEntrant[]
}
export interface ContestInfo {
  current: Contest | null
  history: Contest[]
  prizes: number[]
  domains: { domain: string; label: string; title: string }[]
  entrants: { profile: string; name: string; loggedIn: boolean; model: string | null; stage: number; pending: boolean; meta?: { race?: string; look?: string; hair?: string } }[]
  busy: boolean
}

/** 🎓 독립 — 다 큰 주민이 이 컴퓨터에서 손댈 수 있는 곳 */
export interface LifeRule {
  stage: number
  workplaces: number
  write: boolean
  alias: boolean
}
export interface LifeInfo {
  stage: number
  rules: LifeRule
  ladder: LifeRule[]
  workplaces: { id: string; path: string; name: string; mode: 'ro' | 'rw'; addedAt: number; missing: boolean; inside: string; note?: string }[]
  workBase: string
  alias: string | null
  aliasOnPath: boolean
  log: { at: number; type: string; path?: string; mode?: string; name?: string }[]
  /** 🪪 자격과 신용 — 무엇이 열렸고 그 근거가 무엇인지 (시험 점수 · 보호자의 👍/👎) */
  trust?: {
    stage: number
    exams: Record<string, number>
    works: { good: number; bad: number; total: number; recentBad: boolean }
    can: { read: boolean; write: boolean; alias: boolean; auto: boolean }
    licenses: { id: string; name: string; ok: boolean; need: string; have: string }[]
  }
}

/** 🌐 OpenRouter 지갑 — 열쇠 값은 절대 오지 않는다 */
export interface Wallet {
  hasKey: boolean
  known: boolean
  dailyBudget: number
  spentToday?: number | null
  spentTotal?: number | null
  creditLeft?: number | null
  remainingPercent?: number | null
  error?: string
  key: { file: string; state: 'missing' | 'invalid' | 'ready'; loose?: boolean }
}

/** 🧾 활동 기록 한 줄 — 한 번의 실행에서 주민이 실제로 한 일 */
export interface ActivityEntry {
  at: number
  ms: number
  profile: string
  name: string
  note: string
  ok: boolean
  error?: string
  tokens: number | null
  tools: Record<string, number>
  wrote: string[]
  read: number
  commands: string[]
  web: string[]
  drew: number
}
/** 🧭 Jev 길잡이 — OpenRouter의 결정 모델에게 "어디로 보낼까 · 위험한가"를 묻는다 */
export interface JevStatus {
  enabled: boolean
  hasKey: boolean
  ready: boolean
  calls: number
  usd: number
  misses: number
  lastError: string | null
}
export interface HaltState {
  halted: boolean
  at: number | null
  stopped: number
}
export interface ActivityInfo {
  halt: HaltState
  now: { profile: string; name: string; note: string; startedAt: number }[]
  items: ActivityEntry[]
}

const OFFLINE = '브릿지에 연결할 수 없어요. 터미널에서 `node bridge/server.mjs`가 실행 중인지 확인해 주세요.'
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

/**
 * 브릿지 부르기.
 * 일을 시키는 요청(POST)은 ?async=1 로 보낸다 — 4초 안에 끝나면 바로 답이 오고, 더 걸리면 번호표(asyncId)를 받아 결과를 물어본다.
 * (폰 브라우저는 60초쯤 답이 없으면 연결을 끊는다. 그림 그리는 대화처럼 오래 걸리는 일도 끊기지 않고, 잠깐 신호가 끊겨도 이어서 기다린다)
 */
async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const method = init?.method ?? (init?.body ? 'POST' : 'GET')
  let res: Response
  try {
    res = await fetch(`/api/${path}${method === 'POST' ? (path.includes('?') ? '&' : '?') + 'async=1' : ''}`, {
      method,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new Error(OFFLINE)
  }
  let text = await res.text()
  if (!text.startsWith('{')) throw new Error('브릿지가 꺼져 있어요. `node bridge/server.mjs`를 실행해 주세요.')
  let data = JSON.parse(text)
  let status = res.status
  if (status === 202 && data.asyncId) {
    // 번호표를 받았다 → 끝날 때까지 물어본다 (최대 20분, 연결이 잠깐 끊기는 것은 참는다)
    const started = Date.now()
    let misses = 0
    for (;;) {
      await wait(1500)
      if (Date.now() - started > 20 * 60_000) throw new Error('너무 오래 걸려서 기다리기를 멈췄어요. 잠시 뒤에 결과를 확인해 주세요.')
      try {
        const r = await fetch(`/api/async?id=${encodeURIComponent(data.asyncId)}`)
        text = await r.text()
        if (!text.startsWith('{')) throw new Error('not json')
        const j = JSON.parse(text)
        if (r.status === 401 && j.remoteLogin) window.location.assign('/')
        if (r.status === 404) throw new Error(j.error ?? '기다리던 요청을 찾지 못했어요')
        misses = 0
        if (!j.done) continue
        status = j.code
        data = j.data
        break
      } catch (e) {
        if (e instanceof Error && e.message.includes('기다리던 요청')) throw e
        if (++misses > 40) throw new Error(OFFLINE)
      }
    }
  }
  // 📱 폰 접속이 만료되면 PIN 화면으로
  if (status === 401 && data.remoteLogin) window.location.assign('/')
  if (status < 200 || status >= 300) throw new Error(data.error ?? `오류 ${status}`)
  return data as T
}

const q = (profile: string) => `profile=${encodeURIComponent(profile)}`

export const bridge = {
  status: () => call<HermesStatus>('status'),
  setup: () => call<{ log: string[]; status: HermesStatus }>('setup', { method: 'POST', body: {} }),
  growth: (profile: string) => call<Snapshot>(`growth?${q(profile)}`),
  chat: (profile: string, message: string, options?: { history?: { role: string; content: string }[]; via?: 'hermes' }) =>
    call<{ text: string; images?: string[]; via?: 'local' | 'hermes'; why?: string }>('chat', {
      body: { profile, message, history: options?.history, via: options?.via },
    }),
  courier: () => call<CourierInfo>('courier'),
  courierScan: () => call<CourierInfo>('courier/scan', { body: {} }),
  summon: (text: string) =>
    call<{ started?: boolean; queued?: boolean; jobId?: string; name: string; request: CourierRequest }>('summon', {
      body: { text, from: VIA },
    }),
  schedule: (profile: string) => call<ScheduleInfo>(`schedule?${q(profile)}`),
  saveSchedule: (profile: string, change: { enabled?: boolean; hour?: number; week?: Partial<Record<DayId, Activity>> }) =>
    call<ScheduleInfo>('schedule', { body: { profile, ...change } }),
  hobby: () => call<HobbyInfo>('hobby'),
  saveHobby: (settings: Partial<HobbyInfo['settings']>) => call<{ settings: HobbyInfo['settings'] }>('hobby/settings', { body: settings }),
  runHobby: (profile: string, format?: HobbyWork['format']) => call<{ started: boolean }>('hobby/run', { body: { profile, format } }),
  hobbyFileUrl: (profile: string, folder: string, name: string) =>
    `/api/hobby/file?profile=${encodeURIComponent(profile)}&folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(name)}`,
  studio: () => call<StudioInfo>('studio'),
  studioPlace: (body: { id?: string; type?: string; x?: number; y?: number; profile?: string | null }) => call<StudioInfo>('studio/place', { body }),
  studioRemove: (id: string) => call<StudioInfo>('studio/remove', { body: { id } }),
  studioHang: (basketId: string, file: string) => call<StudioInfo>('studio/hang', { body: { basketId, file } }),
  studioUnhang: (frameId: string) => call<StudioInfo>('studio/hang', { body: { frameId } }),
  studioBasketRemove: (basketId: string) => call<StudioInfo>('studio/basket/remove', { body: { basketId } }),
  studioRun: (body: { title?: string; request: string; depth?: 'quick' | 'deep' }) =>
    call<StudioInfo & { jobId: string; quest: { id: string; title: string } }>('studio/run', { body }),
  proposals: () => call<ProposalList>('proposals'),
  refreshProposals: () => call<ProposalList>('proposals/refresh', { body: {} }),
  decideProposal: (id: string, action: 'approve' | 'decline') =>
    call<ProposalList & { started: { kind: string; jobId?: string; title?: string; skillName?: string } | null }>('proposals/decide', { body: { id, action } }),
  courierDrop: (text: string) => call<CourierInfo>('courier/drop', { body: { text, from: VIA } }),
  courierApprove: (id: string, profile?: string) => call<CourierInfo & { jobId: string }>('courier/approve', { body: { id, profile } }),
  courierDecline: (id: string) => call<CourierInfo>('courier/decline', { body: { id } }),
  courierSettings: (autoRun: boolean) => call<CourierInfo>('courier/settings', { body: { autoRun } }),
  courierAddDuty: (task: string, everyDays: 1 | 7, hour: number) => call<CourierInfo>('courier/duty', { body: { task, everyDays, hour } }),
  courierDuty: (id: string, change: { enabled?: boolean; remove?: boolean }) => call<CourierInfo>('courier/duty', { body: { id, ...change } }),
  courierReveal: (which: 'inbox' | 'outbox') => call<{ ok: boolean }>('courier/reveal', { body: { which } }),
  chatRouting: () => call<ChatRouting>('chat/routing'),
  saveChatRouting: (enabled: boolean) => call<ChatRouting>('chat/routing', { body: { enabled } }),
  butler: (messages: ChatMessage[], guardianTitle: string, agentName: string) =>
    call<{ text: string }>('butler', { body: { messages, guardianTitle, agentName } }),
  curriculum: (messages: ChatMessage[], guardianTitle: string, agentName: string, existing: Lesson[] = [], count = 6) =>
    call<Curriculum>('curriculum', { body: { messages, guardianTitle, agentName, existing, count } }),
  startLesson: (profile: string, lesson: Lesson, goal: Goal | undefined, previousLessons: { id: string; title: string }[] = []) =>
    call<{ jobId: string }>('lessons', { body: { profile, lesson, goal, previousLessons } }),
  job: (id: string) => call<LessonJob>(`jobs?id=${encodeURIComponent(id)}`),
  feedback: (profile: string, lesson: Lesson, grade: Grade | null | undefined, verdict: 'good' | 'bad', comment: string, guardianTitle: string) =>
    call<{ ok: boolean; error: string | null; learned: Learned; tokens: number; text: string; after: Snapshot }>('lessons/feedback', {
      body: { profile, lesson, grade, verdict, comment, guardianTitle },
    }),
  retest: (lesson: Lesson, goal: Goal | undefined) => call<Lesson>('lessons/retest', { body: { lesson, goal } }),
  lessonFiles: (profile: string, lessonId: string) =>
    call<{ folder: string; files: FileEntry[] }>(`lessons/files?${q(profile)}&lesson=${encodeURIComponent(lessonId)}`),
  lessonFile: (profile: string, lessonId: string, name: string) =>
    call<{ name: string; text: string }>(`lessons/file?${q(profile)}&lesson=${encodeURIComponent(lessonId)}&name=${encodeURIComponent(name)}`),
  revealLesson: (profile: string, lessonId: string) => call<{ ok: boolean }>('lessons/reveal', { body: { profile, lesson: lessonId } }),
  /** 📄 이미 있는 글을 완성본 문서로 만든다 (한도를 쓰지 않는다) */
  finishLesson: (profile: string, lessonId: string, title?: string) =>
    call<{ final: { html: string; pdf: string | null; title: string }; files: FileEntry[] }>('lessons/finish', { body: { profile, lesson: lessonId, title } }),
  openLessonDoc: (profile: string, lessonId: string, name: string) => call<{ ok: boolean }>('lessons/open', { body: { profile, lesson: lessonId, name } }),
  /** 🧭 Jev 길잡이 상태 · 켜고 끄기 */
  jev: () => call<JevStatus>('jev'),
  setJev: (enabled: boolean) => call<JevStatus>('jev', { body: { enabled } }),
  /** 🧾 활동 기록과 지금 하는 일 (limit 0이면 상태만) */
  activity: (profile?: string, limit = 60) => call<ActivityInfo>(`activity?limit=${limit}${profile ? `&${q(profile)}` : ''}`),
  /** 🛑 비상 정지 켜기·끄기 */
  halt: (on: boolean) => call<{ halt: HaltState }>('halt', { body: { on } }),
  exams: () => call<{ brains: string[]; exams: ExamInfo[] }>('exams'),
  brain: (profile: string) => call<BrainInfo>(`residents/brain?${q(profile)}`),
  setBrain: (profile: string, model: string) => call<BrainInfo>('residents/brain', { body: { profile, model } }),
  setBudget: (dailyBudget: number) => call<Wallet>('openrouter', { body: { dailyBudget } }),
  contest: () => call<ContestInfo>('contest'),
  startContest: (domain: string) => call<ContestInfo>('contest/start', { body: { domain } }),
  life: (profile: string) => call<LifeInfo>(`life?${q(profile)}`),
  chooseFolder: (profile: string) => call<{ path: string | null }>('life/choose', { body: { profile } }),
  addWorkplace: (profile: string, path: string, mode: 'ro' | 'rw') => call<LifeInfo>('life/workplace', { body: { profile, path, mode } }),
  createWorkplace: (profile: string, name: string) => call<LifeInfo>('life/workplace/create', { body: { profile, name } }),
  setWorkplaceNote: (profile: string, id: string, note: string) => call<LifeInfo>('life/workplace/note', { body: { profile, id, note } }),
  importStudies: (profile: string, id: string) => call<LifeInfo & { imported: number; total: number }>('life/workplace/import', { body: { profile, id } }),
  revealWorkplace: (profile: string, id: string) => call<{ ok: boolean }>('life/workplace/reveal', { body: { profile, id } }),
  removeWorkplace: (profile: string, id: string) => call<LifeInfo>('life/workplace/remove', { body: { profile, id } }),
  setWorkplaceMode: (profile: string, id: string, mode: 'ro' | 'rw') => call<LifeInfo>('life/workplace/mode', { body: { profile, id, mode } }),
  setAlias: (profile: string, name: string | null) => call<LifeInfo>('life/alias', { body: { profile, name } }),
  startExam: (profile: string, domain: Domain, model?: string) => call<{ jobId: string; lesson: Lesson }>('exams', { body: { profile, domain, model } }),
  world: () => call<WorldInfo>('world'),
  worldChatter: (a: string, b: string) => call<{ lines: WorldLine[]; source: string }>('world/chatter', { body: { a, b } }),
  worldTalk: (target: string, guardianTitle: string) => call<{ text: string; source: string }>('world/talk', { body: { target, guardianTitle } }),
  worldBrain: (settings: { enabled?: boolean; model?: string }) => call<BrainStatus>('world/brain', { body: settings }),
  diary: (profile: string) => call<DiaryInfo>(`diary?${q(profile)}`),
  diaryTick: (job?: { profile: string; kind: 'plan' | 'reflect' }) =>
    call<{ ran: { profile: string; kind: string; name: string } | null }>('diary/tick', { body: job ?? {} }),
  diaryDecide: (profile: string, id: string, action: 'keep' | 'drop', text?: string) =>
    call<DiaryInfo>('diary/decide', { body: { profile, id, action, text } }),
  diaryWish: (profile: string, cycleId: string, action: 'approve' | 'decline') =>
    call<DiaryInfo & { taught: { skillName: string; toName: string } | null }>('diary/wish', { body: { profile, cycleId, action } }),
  diaryTeacher: (profile: string) => call<DiaryInfo & { dropped: number; polished: number; tokens: number }>('diary/teacher', { body: { profile } }),
  learning: (profile: string) => call<LearningInfo>(`learning?${q(profile)}`),
  saveLearning: (profile: string, settings: Partial<LearningInfo['settings']>) => call<LearningInfo>('learning/settings', { body: { profile, ...settings } }),
  runLearning: (profile: string, domain?: Domain) => call<{ jobId: string }>('learning/run', { body: { profile, domain } }),
  shareLearning: (profile: string, cycleId: string, to: string) =>
    call<{ skillName: string; to: string; toName: string }>('learning/share', { body: { profile, cycleId, to } }),
  stamina: (profile: string, fresh = false) => call<StaminaInfo>(`stamina?${q(profile)}${fresh ? '&fresh=1' : ''}`),
  costs: (profile: string) => call<CostInfo>(`costs?${q(profile)}`),
  mergeSkills: (profile: string, keep: string, drop: string) =>
    call<{ ok: boolean; error: string | null; tokens: number; cleanup: CostInfo }>('costs/merge', { body: { profile, keep, drop } }),
  remote: () => call<RemoteInfo>('remote'),
  setRemote: (enable: boolean) => call<RemoteInfo>('remote', { body: { enable } }),
  rotateRemotePin: () => call<RemoteInfo>('remote/pin', { body: {} }),
  revokeRemote: (id: string) => call<RemoteInfo>('remote/revoke', { body: { id } }),
  review: (profile: string) => call<ReviewData>(`review?${q(profile)}`),
  reviewAction: (profile: string, action: string, id?: string, text?: string) => call<ReviewData>('review', { body: { profile, action, id, text } }),
  reviewSkill: (profile: string, name: string) => call<{ text: string }>(`review/skill?${q(profile)}&name=${encodeURIComponent(name)}`),
  backups: () => call<{ dir: string; backups: BackupEntry[] }>('backups'),
  createBackup: (profile: string) => call<BackupEntry>('backups', { body: { profile } }),
  restoreBackup: (file: string) => call<{ profile: string; name: string }>('backups/restore', { body: { file } }),
  revealBackups: () => call<{ ok: boolean }>('backups/reveal', { body: {} }),
  /** 📥 다른 컴퓨터에서 가져온 꾸러미를 골라 넣는다 (파일 고르는 창이 이 맥에 뜬다) */
  importBackup: () => call<{ imported: string | null; backups: BackupEntry[] }>('backups/import', { body: {} }),
  gallery: (profile: string) => call<{ items: GalleryItem[] }>(`gallery?${q(profile)}`),
  featureArtwork: (profile: string, id: string, featured: boolean, title = '') => call<{ ok: boolean }>('gallery/feature', { body: { profile, id, featured, title } }),
  revealArtwork: (profile: string, id: string) => call<{ ok: boolean }>('gallery/reveal', { body: { profile, id } }),
  setImageTool: (profile: string, enable: boolean) => call<ResidentInfo>('residents/image', { body: { profile, enable } }),
  revealQuest: (questId: string) => call<{ ok: boolean }>('village/reveal', { body: { quest: questId } }),
  soul: (profile: string, content: string) => call<{ ok: true }>('soul', { body: { profile, content } }),

  village: () => call<VillageInfo>('village'),
  createResident: () => call<ResidentInfo>('residents', { method: 'POST', body: {} }),
  saveMeta: (profile: string, meta: ResidentMeta) => call<ResidentMeta>('residents/meta', { body: { profile, ...meta } }),
  startQuest: (title: string, request: string, steps: QuestStep[], depth: ResearchDepth) =>
    call<{ jobId: string }>('village/quests', { body: { title, request, steps, depth } }),
  questJob: (id: string) => call<QuestJob>(`jobs?id=${encodeURIComponent(id)}`),
  villageTime: () => call<VillageTime>('village/time'),
  saveVillageTime: (patch: Partial<VillageSchedule>) => call<{ schedule: VillageSchedule }>('village/time', { body: patch }),
  tick: () => call<{ result: string }>('village/tick', { method: 'POST', body: {} }),
  postBoard: (title: string, request: string, steps: QuestStep[], depth: ResearchDepth) =>
    call<BoardItem>('village/board', { body: { title, request, steps, depth } }),
  cancelBoard: (id: string) => call<BoardItem>('village/board/cancel', { body: { id } }),
  claimBoard: (id: string) => call<BoardItem>('village/board/claim', { body: { id } }),
  questImageUrl: (quest: string, name: string) => `/api/village/image?quest=${encodeURIComponent(quest)}&name=${encodeURIComponent(name)}`,
  questMediaUrl: (quest: string, name: string) => `/api/village/media?quest=${encodeURIComponent(quest)}&name=${encodeURIComponent(name)}`,
  questFile: (quest: string, name: string) => call<{ text: string }>(`village/file?quest=${encodeURIComponent(quest)}&name=${encodeURIComponent(name)}`),
}
