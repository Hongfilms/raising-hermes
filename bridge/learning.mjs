/**
 * 🔁 자율 학습 — 주민이 스스로 약점을 찾고, 연습하고, 정말 나아졌을 때만 남긴다.
 *
 * 한 번의 순환:
 *   1) 약점 찾기: 실력 시험·수업 채점의 "고칠 점", 보호자 👎, 지난 자율 연습에서 근거를 모은다 (토큰 없음)
 *   2) 연습 과제: 집사가 그 약점 하나만 겨냥한 과제를 낸다 — 실력 시험 문제와 겹치지 않게 (시험 답 외우기 방지)
 *   3) 연습 → 집사 채점 → 채점 돌아보기: 주민이 스킬 하나만 고친다 (기억 도구는 끈다 → 되돌리기가 깔끔)
 *   4) 검증: 고정 실력 시험을 다시 본다. 기준 점수보다 REVERT_MARGIN 넘게 떨어지면 바꾼 스킬을 모두 되돌린다
 *   5) 기록: 발전이 확인된 검증 점수만 성장 곡선·능력치에 들어간다. 확인된 스킬은 다른 주민에게 가르칠 수 있다
 *
 * 기준 시험 점수가 아직 없으면 그 순환은 기준 시험만 본다 (발전을 잴 출발점).
 * 체력(실제 사용 한도)이 모자라면 시작하지 않고, 도중에 모자라면 멈추고 바꾼 스킬을 되돌린다.
 */
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { BUTLER_PROFILE, CONTAINER_LESSONS, isDockerSandbox, oneshot, profileDir } from './hermes.mjs'
import { DOMAINS, LESSON_TOOLSETS, LESSON_WEB_BUDGET, artGuideFor, lessonReasoning, lessonWorkdir } from './curriculum.mjs'
import { EXAMS, examLesson, examPrompt, examToolsets } from './exams.mjs'
import { gradeLesson } from './grading.mjs'
import { learnedSkills, reviewAction } from './review.mjs'
import { applySkill, skillGuide } from './skills.mjs'
import { readSave } from './saves.mjs'
import { VILLAGE_RESERVE, accountStamina, staminaDelta } from './stamina.mjs'
import { isResident, josa, particle, residentInfo, residentName, residentProfiles } from './village.mjs'

/** 한 번의 순환(연습+채점+돌아보기+검증 시험)에 드는 대략의 토큰 */
export const LEARNING_ESTIMATE = 180_000
/** 기준 시험만 보는 순환 */
export const BASELINE_ESTIMATE = 90_000
/** 채점이 흔들리는 폭을 감안해, 이만큼 넘게 떨어졌을 때만 되돌린다 */
export const REVERT_MARGIN = 3

const QUOTA_RE = /usage.?limit|rate.?limit|quota|too many requests|\b429\b|reached your .*limit/i
const WEEK = 7 * 86_400_000

const fileOf = (profile) => join(profileDir(profile), 'omh', 'learning.json')

export function readLearning(profile) {
  let s = {}
  try {
    s = JSON.parse(readFileSync(fileOf(profile), 'utf8'))
  } catch {
    // 처음
  }
  return {
    enabled: s.enabled === true,
    weeklyCycles: [1, 2, 3].includes(s.weeklyCycles) ? s.weeklyCycles : 1,
    minStamina: Number.isFinite(s.minStamina) ? Math.min(90, Math.max(VILLAGE_RESERVE, s.minStamina)) : 40,
    focus: Array.isArray(s.focus) ? s.focus.filter((d) => EXAMS[d]) : [],
    lastRunAt: s.lastRunAt ?? null,
    cycles: Array.isArray(s.cycles) ? s.cycles : [],
  }
}

function writeLearning(profile, state) {
  const file = fileOf(profile)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ ...state, cycles: state.cycles.slice(0, 50) }, null, 2))
  renameSync(tmp, file)
}

export function updateLearning(profile, body) {
  const state = readLearning(profile)
  if (typeof body.enabled === 'boolean') state.enabled = body.enabled
  if ([1, 2, 3].includes(body.weeklyCycles)) state.weeklyCycles = body.weeklyCycles
  if (Number.isFinite(body.minStamina)) state.minStamina = Math.min(90, Math.max(VILLAGE_RESERVE, Math.round(body.minStamina)))
  if (Array.isArray(body.focus)) state.focus = body.focus.filter((d) => EXAMS[d])
  writeLearning(profile, state)
  return learningInfo(profile)
}

const weeklyDone = (state) => state.cycles.filter((c) => Date.now() - (c.startedAt ?? 0) < WEEK && c.outcome !== 'failed').length

// ── 근거 모으기 (토큰 없음) ──

/** 가장 최근의 기준 점수: 평소 두뇌로 본 실력 시험, 또는 발전이 확인돼 남긴 자율 학습 검증 시험 */
function baselineFor(game, state, domain) {
  const version = EXAMS[domain].version
  const runs = []
  for (const e of game?.exams ?? []) {
    if (e.domain === domain && !e.model && e.examVersion === version && e.result?.grade?.score != null) runs.push({ score: e.result.grade.score, at: e.result.finishedAt ?? 0, from: 'exam' })
  }
  for (const c of state.cycles) {
    if (c.domain === domain && c.verify?.counted && c.verify.version === version && c.verify.score != null) runs.push({ score: c.verify.score, at: c.finishedAt ?? 0, from: 'learning' })
  }
  return runs.sort((a, b) => b.at - a.at)[0] ?? null
}

function evidenceFor(game, state, domain) {
  const out = []
  const push = (source, text, at) => text && out.push({ source, text: String(text).slice(0, 220), at: at ?? 0 })
  for (const e of game?.exams ?? []) {
    if (e.domain !== domain || e.model || !e.result?.grade) continue
    for (const i of e.result.grade.improvements ?? []) push('실력 시험', i, e.result.finishedAt)
    for (const c of e.result.grade.criteria ?? []) if ((c.score ?? 100) < 70) push('실력 시험 기준', `${c.name} ${c.score}점 — ${c.comment ?? ''}`, e.result.finishedAt)
  }
  for (const l of game?.curriculum?.lessons ?? []) {
    if (l.domain !== domain || !l.result) continue
    for (const i of l.result.grade?.improvements ?? []) push('수업 채점', i, l.result.finishedAt)
    if (l.result.guardian?.verdict === 'bad') push('보호자 👎', l.result.guardian.comment || `수업 "${l.title}" 결과가 아쉬움`, l.result.finishedAt)
  }
  for (const w of game?.works ?? []) {
    if (w.domain === domain && w.result?.guardian?.verdict === 'bad') push('맡긴 일 👎', w.result.guardian.comment || `맡긴 일 "${w.title}" 결과가 아쉬움`, w.result.finishedAt)
  }
  for (const c of state.cycles) {
    if (c.domain === domain) for (const i of c.practice?.improvements ?? []) push('지난 자율 연습', i, c.finishedAt)
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 12)
}

function candidatesFor(game, state) {
  const lessons = game?.curriculum?.lessons ?? []
  return Object.keys(EXAMS)
    .filter((d) => !state.focus.length || state.focus.includes(d))
    .map((domain) => {
      const baseline = baselineFor(game, state, domain)
      const evidence = evidenceFor(game, state, domain)
      const goal = lessons.filter((l) => l.domain === domain).length + (game?.works ?? []).filter((w) => w.domain === domain).length
      const recent = state.cycles.filter((c) => c.domain === domain && ['kept', 'reverted'].includes(c.outcome)).slice(0, 2)
      const cooling = recent.length === 2 && recent.every((c) => c.outcome === 'reverted')
      const priority = baseline ? 100 - baseline.score + evidence.length * 4 + goal * 3 - (cooling ? 40 : 0) : goal * 3 - 10
      return { domain, label: DOMAINS[domain].label, examTitle: EXAMS[domain].title, baseline, evidence: evidence.slice(0, 5), evidenceCount: evidence.length, goal, cooling, priority }
    })
    .sort((a, b) => b.priority - a.priority)
}

export function learningInfo(profile) {
  const state = readLearning(profile)
  const game = readSave(profile).game
  return {
    settings: { enabled: state.enabled, weeklyCycles: state.weeklyCycles, minStamina: state.minStamina, focus: state.focus },
    weekly: { done: weeklyDone(state), limit: state.weeklyCycles },
    estimate: { cycle: LEARNING_ESTIMATE, baseline: BASELINE_ESTIMATE, revertMargin: REVERT_MARGIN },
    candidates: candidatesFor(game, state),
    cycles: state.cycles.slice(0, 20),
    lastRunAt: state.lastRunAt,
    residents: residentProfiles()
      .filter((p) => p !== profile)
      .map((p) => ({ profile: p, name: residentName(p) })),
  }
}

/** 마을 시간에 스스로 연습할 주민 (켜 둠 · 로그인 · 이번 주 횟수 남음 · 최근 20시간 안에 안 함) */
export function nextLearner(profiles) {
  return (
    profiles.find((p) => {
      const s = readLearning(p)
      return s.enabled && residentInfo(p).loggedIn && weeklyDone(s) < s.weeklyCycles && Date.now() - (s.lastRunAt ?? 0) > 20 * 3_600_000
    }) ?? null
  )
}

// ── 실행 도우미 ──

const cacheDir = (profile) => join(profileDir(profile), 'cache', 'images')
const listCache = (profile) => new Set(existsSync(cacheDir(profile)) ? readdirSync(cacheDir(profile)) : [])
function collectImages(profile, cwd, before) {
  if (!existsSync(cacheDir(profile))) return
  const fresh = readdirSync(cacheDir(profile)).filter((f) => !before.has(f) && /\.(png|jpe?g|webp|gif)$/i.test(f))
  if (fresh.length) mkdirSync(join(cwd, 'images'), { recursive: true })
  for (const f of fresh) if (!existsSync(join(cwd, 'images', f))) cpSync(join(cacheDir(profile), f), join(cwd, 'images', f))
}

class PauseError extends Error {
  constructor(message) {
    super(message)
    this.pause = true
  }
}

async function ensureStamina(profile) {
  const s = await accountStamina(profile, { fresh: true }).catch(() => null)
  if (s?.available && s.stamina != null && s.stamina < VILLAGE_RESERVE) throw new PauseError(`체력이 ${s.stamina}%로 내려가서 연습을 멈췄어요`)
}

function failIfQuota(res) {
  if (res.failed && QUOTA_RE.test(res.error ?? '')) throw new PauseError('ChatGPT 사용 한도에 닿아서 연습을 멈췄어요')
}

function toolContext(profile, lesson) {
  const cwd = lessonWorkdir(lesson, profile)
  const toolCwd = isDockerSandbox(profile) ? `${CONTAINER_LESSONS}/${basename(cwd)}` : cwd
  const imageEnabled = lesson.domain === 'art' && residentInfo(profile).imageEnabled
  return { cwd, toolCwd, imageEnabled }
}

async function runExam(profile, domain, cycleId, agentName) {
  const lesson = { ...examLesson(domain), id: `learn-${cycleId}-exam` }
  const { cwd, toolCwd, imageEnabled } = toolContext(profile, lesson)
  const before = listCache(profile)
  const res = await oneshot(profile, examPrompt(lesson, toolCwd, { imageEnabled }), {
    cwd,
    toolCwd,
    toolsets: [...examToolsets(domain), ...(imageEnabled ? ['image_gen'] : [])],
    reasoning: lessonReasoning(lesson.difficulty),
    timeoutMs: 20 * 60_000,
  })
  failIfQuota(res)
  collectImages(profile, cwd, before)
  const runTokens = res.usage?.total_tokens ?? 0
  if (res.failed) return { score: null, error: res.error, tokens: runTokens, folder: lesson.id }
  const grade = await gradeLesson({ lesson, goal: null, workdir: cwd, report: res.text, agentName })
  return { score: grade.score ?? null, verdict: grade.verdict ?? null, summary: grade.summary ?? '', tokens: runTokens + (grade.tokens ?? 0), folder: lesson.id }
}

function parseJson(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

async function designPractice({ name, domain, evidence, previous, skills }) {
  const exam = EXAMS[domain]
  const prompt = `[오마이헤르메스 자율 학습 설계 — 집사]
주민 "${name}"${particle(name, '이', '가')} ${DOMAINS[domain].label} 분야에서 스스로 연습하려고 해. 아래 근거로 가장 먼저 고칠 약점 하나를 고르고, 그 약점만 겨냥한 연습 과제를 하나 만들어.

[최근 근거 — 채점관·보호자가 짚은 점]
${evidence.length ? evidence.map((e) => `- (${e.source}) ${e.text}`).join('\n') : '- 짚힌 점이 아직 적어. 이 분야에서 흔히 부족한 기본기 하나를 골라.'}

[지난 자율 학습 — 같은 방법을 그대로 반복하지 마]
${previous.length ? previous.map((c) => `- 약점 "${c.weakness}" → ${c.outcome === 'kept' ? '발전 확인' : c.outcome === 'reverted' ? '점수 하락으로 되돌림' : c.outcome}`).join('\n') : '- 없음'}

[주민이 가진 스킬]
${skills.length ? skills.map((s) => `- ${s.name}: ${s.description}`).join('\n') : '- 없음'}

[연습 과제 규칙]
- 아래 실력 시험 문제와 주제·소재가 겹치지 않는 새 과제로 만든다 (시험 답을 외우는 연습 금지).
  실력 시험 문제: ${exam.task}
- 한 번에 끝낼 수 있는 크기로, 결과물 파일 이름(예: practice.md)을 과제에 적는다.
- 보호자의 실제 개인정보·계정·결제·메시지 발송이 필요한 과제는 만들지 않는다.
- skill_name: 약점과 가장 관련 있는 기존 스킬 이름을 고르고, 맞는 게 없으면 omh-로 시작하는 새 영문 kebab-case 이름.

JSON만 출력: {"weakness":"고칠 약점 한 문장","task":"연습 과제","skill_name":"omh-...","why":"이 연습을 고른 이유 한 문장"}`
  const res = await oneshot(BUTLER_PROFILE, prompt, { toolsets: ['todo'], reasoning: 'low', timeoutMs: 300_000 })
  failIfQuota(res)
  const plan = res.failed ? null : parseJson(res.text)
  const tokens = res.usage?.total_tokens ?? 0
  if (!plan?.weakness || !plan?.task || !/^omh-[a-z0-9-]{3,60}$/.test(String(plan.skill_name ?? ''))) {
    throw new Error(`집사가 연습 과제를 만들지 못했어요${res.failed ? `: ${res.error}` : ''}`)
  }
  return { weakness: String(plan.weakness).slice(0, 200), task: String(plan.task).slice(0, 2000), skillName: plan.skill_name, why: String(plan.why ?? '').slice(0, 200), tokens }
}

function practicePrompt({ domain, task, weakness, skillName, workdir, imageEnabled }) {
  const d = DOMAINS[domain]
  return `[오마이헤르메스 스스로 연습] (분야: ${d.label})
연습 폴더: ${workdir}
모든 결과물 파일은 반드시 이 연습 폴더 안에 절대 경로로 저장해. 홈 폴더나 다른 곳에 만들지 마.
${artGuideFor(domain, imageEnabled, '연습')}
이번 연습으로 고치려는 약점: ${weakness}

연습 과제:
${task}

${LESSON_TOOLSETS[domain]?.includes('web') ? LESSON_WEB_BUDGET : ''}
규칙:
- 연습 폴더 밖의 파일은 만들거나 수정하지 마. 다른 수업·시험 폴더를 찾아보거나 읽지 마.
- 결과물이 길면 두세 번에 나눠 저장해.
- 패키지 전역 설치, 시스템 설정 변경, 로그인, 결제, 메시지 발송은 하지 마.

마무리 (반드시 모두 수행):
1) 먼저 skill_view로 ${skillName} 스킬이 있으면 읽고, 그 절차를 따라 과제를 해.
2) 끝나면 약점 "${weakness}"${particle(weakness, '이', '가')} 다시 생기지 않게 하는 구체적인 절차·점검 항목을 ${skillName} 스킬에 반영해. 다른 스킬은 고치지 마.
${skillGuide(skillName)}
3) 만든 결과물 파일 이름을 알려주고, 마지막 줄에 RESULT: 성공 또는 RESULT: 실패 - 이유 를 출력해.`
}

function reflectPrompt({ skillName, score, improvements, weakCriteria }) {
  return `[스스로 연습 — 채점 돌아보기]
방금 연습 과제에서 집사 채점 ${score}점을 받았어.
짚힌 고칠 점: ${improvements.length ? improvements.join(' / ') : '없음'}
낮은 기준: ${weakCriteria.length ? weakCriteria.join(' / ') : '없음'}

할 일 (반드시 모두):
1) skill_view로 ${skillName} 스킬을 읽어.
2) 위 고칠 점이 다음에는 생기지 않도록 ${josa(skillName, '을', '를')} 고쳐. 막연한 다짐이 아니라 따라 할 수 있는 점검 항목으로 써. 다른 스킬은 고치지 마.
${skillGuide(skillName)}
3) 마지막 줄에 RESULT: 반영 완료 를 출력해.

비용 예산: 파일 검색 금지, skill_view 한 번.`
}

/** 순환 전 스킬 전부의 사본 (작아서 통째로) */
function backupSkills(skills, dir) {
  mkdirSync(dir, { recursive: true })
  const map = {}
  for (const s of skills) {
    const src = dirname(s.file)
    const dest = join(dir, s.name)
    cpSync(src, dest, { recursive: true, filter: (p) => !lstatSync(p).isSymbolicLink() })
    map[s.name] = { dir: src, hash: s.hash }
  }
  return map
}

/** 순환 중에 바뀐 스킬을 되돌린다: 고친 것은 사본으로, 새로 생긴 것은 보관함으로, 지워진 것은 다시 놓는다 */
async function revertSkills(profile, before, backupDir) {
  const now = await learnedSkills(profile)
  const reverted = []
  for (const s of now) {
    const old = before[s.name]
    if (!old) {
      await reviewAction(profile, { action: 'archive', id: s.name }).catch(() => undefined)
      reverted.push(`${s.name} (새로 생긴 스킬 → 보관함)`)
    } else if (old.hash !== s.hash) {
      rmSync(dirname(s.file), { recursive: true, force: true })
      cpSync(join(backupDir, s.name), old.dir, { recursive: true })
      reverted.push(`${s.name} (연습 전으로)`)
    }
  }
  for (const [name, old] of Object.entries(before)) {
    if (!now.some((s) => s.name === name) && existsSync(join(backupDir, name)) && !existsSync(old.dir)) {
      cpSync(join(backupDir, name), old.dir, { recursive: true })
      reverted.push(`${name} (다시 놓음)`)
    }
  }
  return reverted
}

const changedSkills = async (profile, before) => (await learnedSkills(profile)).filter((s) => before[s.name]?.hash !== s.hash).map((s) => s.name)

/** 순환 한 번. job.phase로 진행 상황을 알리고, 끝나면 job.result에 기록을 남긴다 */
export async function runLearningCycle(job, { spend, addNews, josa }) {
  const { profile } = job
  const name = residentName(profile)
  const state = readLearning(profile)
  const game = readSave(profile).game
  const cycle = { id: job.id.slice(0, 8), jobId: job.id, startedAt: Date.now(), tokens: 0 }
  const add = (n) => (cycle.tokens += n || 0)
  const staminaBefore = await accountStamina(profile, { fresh: true }).catch(() => null)
  let before = null
  let backupDir = null
  try {
    job.phase = '약점 찾는 중'
    const candidates = candidatesFor(game, state)
    const target = (job.domain && candidates.find((c) => c.domain === job.domain)) || candidates[0]
    if (!target) throw new Error('연습할 분야가 없어요 (집중 분야 설정을 확인해 주세요)')
    cycle.domain = target.domain
    const version = EXAMS[target.domain].version

    if (!target.baseline) {
      job.phase = `${target.label} 기준 시험 보는 중 (첫 점수가 있어야 발전을 잴 수 있어요)`
      const v = await runExam(profile, target.domain, cycle.id, name)
      add(v.tokens)
      cycle.verify = { ...v, version, counted: v.score != null }
      cycle.outcome = v.score != null ? 'baseline' : 'failed'
      cycle.reason = v.score != null ? null : `기준 시험을 채점하지 못했어요${v.error ? `: ${v.error}` : ''}`
      if (v.score != null) addNews([{ icon: '🧪', profile, text: `${josa(name, '이', '가')} 스스로 ${target.label} 기준 시험을 봤어요 (${v.score}점). 다음부터 이 점수를 넘는지 연습해요.` }])
      return
    }
    cycle.baseline = { score: target.baseline.score, from: target.baseline.from, at: target.baseline.at }

    await ensureStamina(profile)
    job.phase = '집사가 약점과 연습 과제를 고르는 중'
    const skills = await learnedSkills(profile)
    const plan = await designPractice({
      name,
      domain: target.domain,
      evidence: evidenceFor(game, state, target.domain),
      previous: state.cycles.filter((c) => c.domain === target.domain && c.weakness).slice(0, 5),
      skills,
    })
    add(plan.tokens)
    Object.assign(cycle, { weakness: plan.weakness, why: plan.why, skillName: plan.skillName })

    backupDir = join(profileDir(profile), 'omh', 'learning-backups', cycle.id)
    before = backupSkills(skills, backupDir)

    await ensureStamina(profile)
    job.phase = `스스로 연습하는 중 — ${plan.weakness}`
    const lesson = { id: `learn-${cycle.id}-practice`, title: `자율 연습 · ${plan.weakness}`, domain: target.domain, difficulty: 2, task: plan.task, skillName: plan.skillName }
    const { cwd, toolCwd, imageEnabled } = toolContext(profile, lesson)
    const cache = listCache(profile)
    const res = await oneshot(profile, practicePrompt({ domain: target.domain, task: plan.task, weakness: plan.weakness, skillName: plan.skillName, workdir: toolCwd, imageEnabled }), {
      cwd,
      toolCwd,
      toolsets: [...(LESSON_TOOLSETS[target.domain] ?? LESSON_TOOLSETS.planning).filter((t) => t !== 'memory'), ...(imageEnabled ? ['image_gen'] : [])],
      reasoning: 'medium',
      timeoutMs: 20 * 60_000,
    })
    failIfQuota(res)
    collectImages(profile, cwd, cache)
    add(res.usage?.total_tokens)
    if (res.failed) throw new Error(`연습을 끝내지 못했어요: ${res.error}`)
    // 📚 보고에 적은 스킬을 책장에 꽂는다 (한 번 실행에서는 skill_manage가 없다)
    res.text = applySkill(profile, res.text, { name: plan.skillName, category: (DOMAINS[target.domain] ?? DOMAINS.planning).category }).text

    job.phase = '집사가 연습을 채점하는 중'
    const grade = await gradeLesson({ lesson, goal: null, workdir: cwd, report: res.text, agentName: name })
    add(grade.tokens)
    cycle.practice = { task: plan.task, score: grade.score ?? null, improvements: grade.improvements ?? [], folder: lesson.id }

    const weakCriteria = (grade.criteria ?? []).filter((c) => (c.score ?? 100) < 70).map((c) => `${c.name} ${c.score}점: ${c.comment ?? ''}`)
    if ((grade.improvements?.length || weakCriteria.length) && (grade.score ?? 0) < 95) {
      await ensureStamina(profile)
      job.phase = '채점을 돌아보며 스킬을 고치는 중'
      const r = await oneshot(profile, reflectPrompt({ skillName: plan.skillName, score: grade.score, improvements: grade.improvements ?? [], weakCriteria }), {
        toolsets: ['skills'],
        reasoning: 'low',
        timeoutMs: 300_000,
      })
      failIfQuota(r)
      add(r.usage?.total_tokens)
      if (!r.failed) r.text = applySkill(profile, r.text, { name: plan.skillName, category: (DOMAINS[target.domain] ?? DOMAINS.planning).category }).text
      cycle.reflected = !r.failed && /RESULT:\s*반영 완료/.test(r.text)
    }
    cycle.changedSkills = await changedSkills(profile, before)

    await ensureStamina(profile)
    job.phase = `같은 ${target.label} 시험으로 정말 나아졌는지 확인하는 중`
    const v = await runExam(profile, target.domain, cycle.id, name)
    add(v.tokens)
    cycle.verify = { ...v, version, counted: false }

    if (v.score == null) {
      cycle.reverted = await revertSkills(profile, before, backupDir)
      cycle.outcome = 'reverted'
      cycle.reason = '검증 시험을 채점하지 못해, 확인되지 않은 변화는 되돌렸어요'
    } else {
      cycle.delta = v.score - cycle.baseline.score
      if (cycle.delta < -REVERT_MARGIN) {
        cycle.reverted = await revertSkills(profile, before, backupDir)
        cycle.outcome = 'reverted'
        cycle.reason = `검증 시험이 ${cycle.baseline.score}점 → ${v.score}점으로 떨어져서 바꾼 스킬을 되돌렸어요`
        addNews([{ icon: '↩️', profile, text: `${josa(name, '이', '가')} "${plan.weakness}"${particle(plan.weakness, '을', '를')} 연습했지만 ${target.label} 시험이 ${cycle.baseline.score}→${v.score}점이라 스킬을 되돌렸어요.` }])
      } else {
        cycle.verify.counted = true
        cycle.outcome = 'kept'
        addNews([
          {
            icon: '📈',
            profile,
            text: `${josa(name, '이', '가')} 스스로 "${plan.weakness}"${particle(plan.weakness, '을', '를')} 연습했어요. ${target.label} 시험 ${cycle.baseline.score}→${v.score}점 (${cycle.delta >= 0 ? '+' : ''}${cycle.delta}) · 스킬 ${plan.skillName} 남김.`,
          },
        ])
      }
    }
  } catch (error) {
    cycle.outcome = error.pause ? 'paused' : 'failed'
    cycle.reason = String(error?.message ?? error)
    if (before && backupDir) cycle.reverted = await revertSkills(profile, before, backupDir).catch(() => [])
  } finally {
    cycle.finishedAt = Date.now()
    const quota = staminaDelta(staminaBefore, await accountStamina(profile, { fresh: true }).catch(() => null))
    if (quota) cycle.quota = quota
    const fresh = readLearning(profile)
    fresh.cycles = [cycle, ...fresh.cycles.filter((c) => c.id !== cycle.id)]
    fresh.lastRunAt = cycle.startedAt
    writeLearning(profile, fresh)
    spend('learning', cycle.tokens, `${name} · 🔁 자율 학습`, quota ? { quota } : {})
    if (cycle.outcome === 'paused') addNews([{ icon: '⏸', profile, text: `${josa(name, '이', '가')} 스스로 연습하다 멈췄어요 — ${cycle.reason}` }])
    job.result = cycle
    job.status = cycle.outcome === 'failed' ? 'failed' : 'done'
  }
}

/** 발전이 확인된 스킬을 다른 주민에게 가르친다 (받은 주민의 🔍 검토함에서 치울 수 있다) */
export async function shareSkill(from, cycleId, to) {
  const state = readLearning(from)
  const cycle = state.cycles.find((c) => c.id === cycleId)
  if (!cycle || cycle.outcome !== 'kept' || !cycle.skillName) throw new Error('발전이 확인된 연습의 스킬만 가르칠 수 있어요')
  if (!isResident(to) || to === from) throw new Error('가르칠 주민이 올바르지 않아요')
  const skill = (await learnedSkills(from)).find((s) => s.name === cycle.skillName)
  if (!skill) throw new Error('그 스킬이 지금은 없어요 (치웠거나 이름이 바뀌었을 수 있어요)')
  if ((await learnedSkills(to)).some((s) => s.name === cycle.skillName)) throw new Error(`${residentName(to)}에게 이미 같은 이름의 스킬이 있어요`)
  const rel = relative(join(profileDir(from), 'skills'), dirname(skill.file))
  const dest = join(profileDir(to), 'skills', rel)
  if (rel.startsWith('..') || existsSync(dest)) throw new Error('스킬을 놓을 자리가 올바르지 않아요')
  cpSync(dirname(skill.file), dest, { recursive: true, filter: (p) => !lstatSync(p).isSymbolicLink() })
  cycle.sharedTo = [...new Set([...(cycle.sharedTo ?? []), to])]
  writeLearning(from, state)
  return { skillName: cycle.skillName, to, toName: residentName(to) }
}
