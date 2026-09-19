/**
 * 📔 하루 정리 (교사층) — 주민이 아침에 오늘 할 일을 정하고, 밤에 하루를 돌아본다.
 *
 * 스몰빌의 "계획 → 지각 → 성찰" 고리를 우리 구조에 맞게: 매 스텝마다 클라우드를 부르는 대신
 *  - 재료는 전부 "진짜 일어난 일" (수업·시험·맡긴 일·자율 학습 소식 + 마을 사건 기록)
 *  - 문장 만들기는 이 컴퓨터의 로컬 학생 두뇌 (토큰 0)
 *  - 기억으로 남길지는 보호자가 🔍 검토함에서 결정 → 승인된 것만 진짜 Hermes 기억(MEMORY.md)에 들어간다
 *  - 선생님(클라우드)은 보호자가 눌렀을 때만, 하루 한 번, 제안을 다듬고 근거 없는 문장을 걸러낸다
 *
 * 저장: 주민 프로필 omh/diary.json — { days: {날짜: {plan, reflect}}, proposals: [...], teacher: {...} }
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { DOMAINS } from './curriculum.mjs'
import { BUTLER_PROFILE, oneshot, profileDir } from './hermes.mjs'
import { thinkJson } from './localbrain.mjs'
import { readLearning } from './learning.mjs'
import { appendMemory } from './review.mjs'
import { readSave } from './saves.mjs'
import { isResident, josa, news, residentName, residentProfiles } from './village.mjs'
import { NPCS, PLACES, worldEvents } from './world.mjs'

/** 선생님(클라우드) 검토는 체력이 이만큼 남았을 때만 — 보호자 한도를 지킨다 */
export const TEACHER_MIN_STAMINA = 25
const MAX_DAYS = 30
const MAX_PROPOSALS = 40

const fileOf = (profile) => join(profileDir(profile), 'omh', 'diary.json')
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12)
const clean = (text, max = 160) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function todayKey(at = Date.now()) {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function readDiary(profile) {
  let s = {}
  try {
    s = JSON.parse(readFileSync(fileOf(profile), 'utf8'))
  } catch {
    // 아직 하루 정리를 한 적이 없다
  }
  return {
    days: s.days && typeof s.days === 'object' ? s.days : {},
    proposals: Array.isArray(s.proposals) ? s.proposals : [],
    wishes: Array.isArray(s.wishes) ? s.wishes : [],
  }
}

function writeDiary(profile, state) {
  const days = Object.fromEntries(
    Object.entries(state.days)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, MAX_DAYS),
  )
  const file = fileOf(profile)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ ...state, days, proposals: state.proposals.slice(0, MAX_PROPOSALS), wishes: state.wishes.slice(0, 10) }, null, 2))
  renameSync(tmp, file)
}

// ── 오늘의 재료 (전부 실제 기록) ──

const startOfDay = (date) => new Date(`${date}T00:00:00`).getTime()

/** 오늘 이 주민에게 실제로 일어난 일: 마을 소식 + 마을에서 나눈 대화 */
function dayFacts(profile, date) {
  const from = startOfDay(date)
  const to = from + 86_400_000
  const name = residentName(profile)
  const myNews = news(120)
    .filter((n) => n.profile === profile && n.at >= from && n.at < to)
    .slice(0, 6)
    .map((n) => clean(n.text, 120))
  const talks = worldEvents(200)
    .filter((e) => e.at >= from && e.at < to && (e.who ?? []).includes(profile))
    .slice(0, 6)
    .map((e) => ({
      place: PLACES[e.place]?.name ?? '마을',
      with: (e.who ?? [])
        .filter((id) => id !== profile)
        .map((id) => NPCS.find((n) => n.id === id)?.name ?? residentName(id)),
      lines: (e.lines ?? []).slice(0, 3).map((l) => `${l.speaker}: ${clean(l.text, 60)}`),
    }))
  return { name, myNews, talks }
}

/** 시험·자율 학습 점수에서 강점과 가장 약한 분야 */
function scoreFacts(profile) {
  const best = {}
  const game = readSave(profile).game
  for (const e of game?.exams ?? []) {
    const s = e.result?.grade?.score
    if (s != null && !e.model) best[e.domain] = Math.max(best[e.domain] ?? 0, s)
  }
  for (const c of readLearning(profile).cycles) {
    if (c.verify?.counted && c.verify.score != null) best[c.domain] = Math.max(best[c.domain] ?? 0, c.verify.score)
  }
  const sorted = Object.entries(best).sort((a, b) => b[1] - a[1])
  const label = ([d, s]) => `${DOMAINS[d]?.label ?? d} ${s}점`
  return {
    job: game?.curriculum?.goal?.job ?? null,
    strengths: sorted.slice(0, 2).map(label),
    weakest: sorted.length > 1 ? label(sorted.at(-1)) : null,
    untested: Object.keys(DOMAINS)
      .filter((d) => best[d] == null)
      .slice(0, 3)
      .map((d) => DOMAINS[d]?.label ?? d),
  }
}

/** 친구가 발전을 확인한 스킬 (배우고 싶다고 말할 수 있는 것만) */
function friendSkills(profile) {
  return residentProfiles()
    .filter((p) => p !== profile)
    .flatMap((p) =>
      readLearning(p)
        .cycles.filter((c) => c.outcome === 'kept' && c.skillName && !(c.sharedTo ?? []).includes(profile))
        .slice(0, 2)
        .map((c) => ({ from: p, fromName: residentName(p), cycleId: c.id, skillName: c.skillName, why: clean(c.weakness, 80) })),
    )
    .slice(0, 4)
}

// ── 아침 계획 ──

export async function makePlan(profile, { hour }) {
  const date = todayKey()
  const state = readDiary(profile)
  const facts = { ...dayFacts(profile, date), ...scoreFacts(profile) }
  const prompt = `너는 육성 게임 주민의 속마음을 적는 작가야. 아래 JSON 사실만 근거로, ${josa(facts.name, '이', '가')} 오늘 아침 세운 계획을 1~2문장으로 써.
규칙:
- 사실에 없는 사건·점수·이름은 절대 만들지 않는다.
- 한국어, "나는"으로 시작하는 1인칭, 전체 80자 안팎.
- 약한 분야나 아직 안 본 시험이 있으면 그걸 하고 싶다고 말한다.
사실:
${JSON.stringify(facts)}
JSON만 출력: {"plan":"...","focus":"오늘 집중할 것 한 단어"}`
  const out = await thinkJson(prompt, { maxTokens: 160 })
  const text = clean(out?.plan, 140)
  const plan = {
    at: Date.now(),
    hour,
    text: text || `나는 오늘 ${facts.weakest ? `${josa(facts.weakest.split(' ')[0], '을', '를')} 더 해보고 싶다.` : '맡겨진 일을 차근차근 해보려 한다.'}`,
    focus: clean(out?.focus, 20) || null,
    source: text ? 'local' : 'template',
  }
  state.days[date] = { ...(state.days[date] ?? {}), plan }
  writeDiary(profile, state)
  return plan
}

// ── 밤 성찰 ──

export async function makeReflect(profile, { hour }) {
  const date = todayKey()
  const state = readDiary(profile)
  const day = state.days[date] ?? {}
  const facts = { ...dayFacts(profile, date), ...scoreFacts(profile), morning_plan: day.plan?.text ?? null }
  const nothing = !facts.myNews.length && !facts.talks.length
  const prompt = `너는 육성 게임 주민의 일기를 적는 작가야. 아래 JSON 사실만 근거로 ${facts.name}의 하루를 정리해.
규칙:
- 사실에 없는 사건·점수·이름은 절대 만들지 않는다. 사실이 적으면 짧게 쓴다.
- diary: 오늘 일기 1~2문장, 한국어 1인칭, 100자 안팎.
- memories: 앞으로도 기억해 둘 만한 문장 0~2개. 오늘 사실에서 실제로 배운 것만. 없으면 빈 배열.
  각 문장은 60자 안팎, "무엇을 해서 무엇을 알게 됐다" 형태로, 날짜나 점수 같은 구체적 근거를 포함한다.
사실:
${JSON.stringify(facts)}
JSON만 출력: {"diary":"...","memories":["..."]}`
  const out = nothing ? null : await thinkJson(prompt, { maxTokens: 320 })
  const diary = clean(out?.diary, 200)
  const reflect = {
    at: Date.now(),
    hour,
    text: diary || (nothing ? '오늘은 별일 없이 지나갔다.' : `오늘은 ${facts.myNews[0] ?? '마을에서 시간을 보냈다'}.`),
    // empty = 오늘 적을 일이 없어서 두뇌를 부르지도 않음 / template = 두뇌를 못 써서 기본 문장
    source: diary ? 'local' : nothing ? 'empty' : 'template',
  }
  state.days[date] = { ...day, reflect }

  // 기억 후보 — 바로 기억이 되지 않는다. 보호자가 검토함에서 승인해야 진짜 기억이 된다.
  const drafts = (Array.isArray(out?.memories) ? out.memories : [])
    .map((m) => clean(m, 200))
    .filter((m) => m.length >= 8)
    .slice(0, 2)
  for (const text of drafts) {
    const id = `${date}:${hash(text)}`
    if (!state.proposals.some((p) => p.id === id)) {
      state.proposals.unshift({ id, at: Date.now(), date, text, source: 'local', status: 'pending' })
    }
  }

  // 마을에서 친구의 스킬을 알게 됐다면 "배우고 싶다" 소원 (보호자 승인 → 🎓 가르치기)
  const talkedWith = new Set(facts.talks.flatMap((t) => t.with))
  state.wishes = friendSkills(profile)
    .filter((s) => talkedWith.has(s.fromName))
    .map((s) => ({ ...s, at: Date.now(), status: 'pending' }))
    .concat(state.wishes.filter((w) => w.status !== 'pending'))
    .slice(0, 10)

  writeDiary(profile, state)
  return { reflect, proposed: drafts.length, wishes: state.wishes.filter((w) => w.status === 'pending').length }
}

// ── 언제 할지 (하루 한 번씩, 로컬이라 공짜) ──

const WINDOWS = { plan: [7, 12], reflect: [21, 24] }
const inWindow = (kind, hour) => hour >= WINDOWS[kind][0] && hour < WINDOWS[kind][1]

/** 지금 하루 정리가 필요한 주민 한 명 (한 번에 하나만 — 로컬 모델을 독점하지 않게) */
export function nextDaily(hour = new Date().getHours()) {
  const date = todayKey()
  for (const kind of ['reflect', 'plan']) {
    if (!inWindow(kind, hour)) continue
    for (const profile of residentProfiles()) {
      if (!readDiary(profile).days[date]?.[kind]) return { profile, kind, date }
    }
  }
  return null
}

export async function runDaily({ profile, kind } = {}) {
  const job = profile && kind ? { profile, kind } : nextDaily()
  if (!job) return { ran: null }
  if (!isResident(job.profile)) throw new Error('주민이 올바르지 않아요')
  const hour = new Date().getHours()
  const result = job.kind === 'plan' ? await makePlan(job.profile, { hour }) : await makeReflect(job.profile, { hour })
  return { ran: { ...job, name: residentName(job.profile) }, result }
}

// ── 보호자의 결정 ──

export function diaryInfo(profile) {
  const state = readDiary(profile)
  const date = todayKey()
  return {
    today: { date, ...(state.days[date] ?? {}) },
    days: Object.entries(state.days)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 14)
      .map(([d, v]) => ({ date: d, plan: v.plan?.text ?? null, reflect: v.reflect?.text ?? null })),
    proposals: state.proposals.filter((p) => p.status === 'pending'),
    wishes: state.wishes.filter((w) => w.status === 'pending'),
    pending: state.proposals.filter((p) => p.status === 'pending').length,
  }
}

/** 기억 후보를 진짜 기억으로 남기거나(keep) 버린다(drop). 고쳐서 남길 수도 있다. */
export function proposalAction(profile, { id, action, text }) {
  const state = readDiary(profile)
  const p = state.proposals.find((x) => x.id === id && x.status === 'pending')
  if (!p) throw new Error('그 기억 후보를 찾을 수 없어요')
  if (action === 'drop') {
    p.status = 'dropped'
    p.decidedAt = Date.now()
  } else if (action === 'keep') {
    const final = clean(text || p.text, 400)
    if (!final) throw new Error('남길 내용이 비어 있어요')
    appendMemory(profile, `${p.date} ${final}`)
    p.status = 'kept'
    p.kept = final
    p.decidedAt = Date.now()
  } else {
    throw new Error('알 수 없는 동작이에요')
  }
  writeDiary(profile, state)
  return diaryInfo(profile)
}

export function wishAction(profile, { cycleId, action }) {
  const state = readDiary(profile)
  const w = state.wishes.find((x) => x.cycleId === cycleId && x.status === 'pending')
  if (!w) throw new Error('그 소원을 찾을 수 없어요')
  w.status = action === 'approve' ? 'approved' : 'declined'
  w.decidedAt = Date.now()
  writeDiary(profile, state)
  return w
}

// ── 선생님(클라우드) 검토 — 보호자가 누를 때만, 하루 한 번 ──

function parseJson(text) {
  const start = String(text ?? '').indexOf('{')
  const end = String(text ?? '').lastIndexOf('}')
  try {
    return JSON.parse(String(text).slice(start, end + 1))
  } catch {
    return null
  }
}

/**
 * 학생(로컬)이 쓴 오늘의 기억 후보를, 선생님(클라우드 집사)이 오늘의 사실과 대조해 다듬는다.
 * 근거 없는 문장은 버리고, 남길 문장은 더 쓸모 있게 고쳐 쓴다. 승인은 여전히 보호자 몫.
 */
export async function teacherReview(profile) {
  const date = todayKey()
  const state = readDiary(profile)
  const pending = state.proposals.filter((p) => p.status === 'pending' && p.date === date)
  if (!pending.length) throw new Error('오늘 다듬을 기억 후보가 없어요')
  if (state.days[date]?.teacher) throw new Error('오늘은 이미 선생님 검토를 받았어요')

  const facts = { ...dayFacts(profile, date), ...scoreFacts(profile) }
  const prompt = `너는 에이전트를 가르치는 선생님이야. 학생이 오늘 하루를 돌아보고 "기억해 둘 문장"을 적었다.
아래 [오늘의 사실]에 근거가 없는 문장은 버리고, 남길 문장은 나중에 실제로 도움이 되도록 고쳐 써.

[오늘의 사실]
${JSON.stringify(facts)}

[학생이 적은 문장]
${pending.map((p, i) => `${i + 1}. ${p.text}`).join('\n')}

[고쳐 쓰는 기준]
- 사실에 근거가 없으면 keep=false. 애매하면 버린다.
- 남길 문장은 "무엇을 할 때 어떻게 하면 잘 됐는지"처럼 다음에 써먹을 수 있게, 한국어 80자 안팎.
- 오늘의 사실에 없는 내용을 새로 만들지 않는다.

JSON만 출력: {"items":[{"index":1,"keep":true,"text":"고쳐 쓴 문장","why":"판단 이유 한 줄"}]}`
  const res = await oneshot(BUTLER_PROFILE, prompt, { toolsets: ['todo'], reasoning: 'low', timeoutMs: 180_000 })
  const data = res.failed ? null : parseJson(res.text)
  if (!Array.isArray(data?.items)) throw new Error(`선생님이 검토하지 못했어요${res.failed ? `: ${res.error}` : ''}`)

  let dropped = 0
  let polished = 0
  for (const item of data.items) {
    const p = pending[Number(item?.index) - 1]
    if (!p) continue
    if (item.keep === false) {
      p.status = 'dropped'
      p.decidedAt = Date.now()
      p.teacherWhy = clean(item.why, 120)
      dropped += 1
    } else {
      const better = clean(item.text, 200)
      if (better && better !== p.text) {
        p.draft = p.text
        p.text = better
        p.source = 'teacher'
        polished += 1
      }
      p.teacherWhy = clean(item.why, 120)
    }
  }
  const tokens = res.usage?.total_tokens ?? 0
  state.days[date] = { ...(state.days[date] ?? {}), teacher: { at: Date.now(), tokens, dropped, polished } }
  writeDiary(profile, state)
  return { dropped, polished, tokens, ...diaryInfo(profile) }
}
