#!/usr/bin/env node
/**
 * 오마이헤르메스 브릿지 — 웹 게임과 이 컴퓨터의 Hermes Agent를 잇는 로컬 서버.
 *
 *   node bridge/server.mjs            (기본 127.0.0.1:8790, OMH_BRIDGE_PORT로 바꿀 수 있다)
 *
 * 보안: 127.0.0.1에만 바인드하고, 브라우저 요청은 허용된 로컬 origin에서 온 것만 받는다.
 * (수업은 Hermes가 승인 없이 도구를 실행하는 원샷 모드라, 아무 웹사이트나 호출하면 안 된다)
 * 주민 프로필은 ohmyhermes / omhNN 만 허용한다 — 기본 프로필(사용자의 다른 에이전트 시스템)과 집사는 절대 대상이 아니다.
 * 마을 시간 스케줄러도 이 프로세스 안에서 돈다 — 브릿지가 꺼져 있으면 마을도 잠든다.
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, extname, join, resolve, sep } from 'node:path'
import { AGENT_PROFILE, BUTLER_PROFILE, CONTAINER_LESSONS, cachedImages, haltState, imageCacheDirs, isDockerSandbox, killRunning, lessonsDir, oneshot, profileDir, readText, runningNow, setHalt, setupProfiles, status } from './hermes.mjs'
import { listActivity } from './activity.mjs'
import { diff, snapshot } from './growth.mjs'
import { FINAL_PREFIX, finishDeliverable } from './finish.mjs'
import { applySkill } from './skills.mjs'
import { trustOf } from './trust.mjs'
import { brainFit } from './brainfit.mjs'
import { jevStatus, needsRealBrain, saveJev } from './jev.mjs'
import { DOMAINS, LESSON_TOOLSETS, butlerReply, designCurriculum, lessonPrompt, lessonReasoning, lessonWorkdir, workPrompt } from './curriculum.mjs'
import { reviewAction, reviewInbox, reviewSkillText } from './review.mjs'
import { OR_BRAINS, saveSettings, wallet } from './openrouter.mjs'
import { addWorkplace, chooseFolder, createWorkplace, importStudies, revealWorkplace, setWorkplaceNote, lifeInfo, removeWorkplace, setAlias, setWorkplaceMode, stageOf, workplaceGuide } from './life.mjs'
import { BRAIN_INFO, BRAINS, EXAMS, examLesson, examPrompt, examToolsets } from './exams.mjs'
import { TIRED_AT, VILLAGE_RESERVE, accountStamina, forgetStamina, staminaDelta } from './stamina.mjs'
import { CHAT_TOOLSETS, mergeSkills, skillCleanup } from './costs.mjs'
import { brainStatus, saveBrainSettings } from './localbrain.mjs'
import { chatter, greet, worldState } from './world.mjs'
import { TEACHER_MIN_STAMINA, diaryInfo, proposalAction, runDaily, teacherReview, wishAction } from './diary.mjs'
import { classify, flushPrefix, localReply, pushLocal, routingSettings, saveRouting } from './chatroute.mjs'
import { decideProposal, markProposalDone, proposalList, refreshProposals } from './proposals.mjs'
import { draw, grantKey, mediaGuide, mediaStatus, render, revokeKey, sheet, speak, useKey } from './media.mjs'
import { hobbyBusy, hobbyFile, hobbySettings, hobbyWorks, makeHobby, nextHobbyist, saveHobbySettings } from './hobby.mjs'
import { ACTIVITIES, GIVE_UP_HOUR, doneToday, logToday, nextLesson, readSchedule, restingToday, scheduleInfo, todayDay, updateSchedule as updateWeek } from './schedule.mjs'
import { addToBasket, hangOnWall, lineToQuest, placeItem, removeFromBasket, removeItem, studioInfo, unhang } from './studio.mjs'
import { AUTO_MIN_STAMINA, addDuty, courierInfo, parseSummon, courierSettings, declineRequest, deliver, dropNote, dueDuty, ensureCourier, markRunning, scanInbox, takeDuty, takeRequest, updateDuty, INBOX_DIR, OUTBOX_DIR, notify } from './courier.mjs'
import { LEARNING_ESTIMATE, learningInfo, nextLearner, readLearning, runLearningCycle, shareSkill, updateLearning } from './learning.mjs'
import { remoteInfo, remoteRevoke, remoteRotatePin, setRemoteEnabled, startRemoteIfEnabled } from './remote.mjs'
import { IMAGE_EXT, PASS_SCORE, gradeLesson, listFiles, planRetest, trainFromFeedback } from './grading.mjs'
import { readSave, writeSave } from './saves.mjs'
import { BACKUP_DIR, createBackup, listBackups, restoreBackup, importBackup } from './backup.mjs'
import { addNews, CONTAINER_VILLAGE, createResident, isResident, josa, news, particle, QUEST_ROLES, questDir, readQuestFile, RESEARCH_DEPTHS, residentInfo, residentName, repairBrains, residentProfiles, runQuest, saveMeta, setBrain, setImageTool, SHARED_DIR, VILLAGE_DIR } from './village.mjs'
import {
  STEP_ESTIMATE,
  cancelBoardItem,
  claimBoardItem,
  diaryEstimate,
  estimateQuest,
  getSchedule,
  hhmm,
  lastFired,
  ledgerStats,
  ledgerToday,
  listBoard,
  markFired,
  nextWake,
  postToBoard,
  spend,
  todayKey,
  updateBoardItem,
  updateSchedule,
  writeDiaries,
} from './villageTime.mjs'

const PORT = Number(process.env.OMH_BRIDGE_PORT ?? 8790)
const APP_PORT = Number(process.env.OMH_APP_PORT ?? 5173)
const ALLOWED_ORIGINS = new Set(
  (process.env.OMH_ALLOWED_ORIGINS ?? `http://localhost:${APP_PORT},http://127.0.0.1:${APP_PORT}`).split(','),
)
const CHAT_SESSION_FILE = '.omh-chat-session'
const SOUL_MARK = '<!-- oh-my-hermes:soul -->'

const jobs = new Map()
const JOBS_DIR = join(VILLAGE_DIR, 'jobs')

/** 끝난 수업·의뢰 기록을 파일로 남긴다 — 브릿지를 다시 켜도 결과 화면을 다시 볼 수 있게 */
function persistJob(job) {
  try {
    mkdirSync(JOBS_DIR, { recursive: true })
    const { before: _before, ...rest } = job
    writeFileSync(join(JOBS_DIR, `${job.id}.json`), JSON.stringify(rest))
    const saved = readdirSync(JOBS_DIR).filter((f) => f.endsWith('.json'))
    if (saved.length > 100) {
      saved
        .map((f) => [f, statSync(join(JOBS_DIR, f)).mtimeMs])
        .sort((a, b) => a[1] - b[1])
        .slice(0, saved.length - 100)
        .forEach(([f]) => rmSync(join(JOBS_DIR, f), { force: true }))
    }
  } catch {
    // 기록 저장 실패는 수업 결과에 영향을 주지 않는다
  }
}

function loadJob(id) {
  if (!/^[\w-]+$/.test(id)) return null
  try {
    return JSON.parse(readFileSync(join(JOBS_DIR, `${id}.json`), 'utf8'))
  } catch {
    return null
  }
}

class HttpError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

async function readBody(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 3_000_000) throw new HttpError(413, 'body too large')
  }
  return raw ? JSON.parse(raw) : {}
}

function send(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

function allowed(req) {
  const host = req.headers.host ?? ''
  // 격리된 주민(도커 컨테이너)은 미디어 창구만 부를 수 있다 — 열쇠가 있어야 하고, 결과는 그 작업 폴더에만 쓴다
  if (/^host\.docker\.internal(:\d+)?$/.test(host)) return /^\/api\/media\/(speak|draw|video|sheet)$/.test(String(req.url ?? '').split('?')[0])
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return false
  const origin = req.headers.origin
  return !origin || ALLOWED_ORIGINS.has(origin)
}

/** 요청이 가리키는 주민 프로필 (없으면 첫 주민) — 주민 목록에 없는 프로필은 거부 */
function residentFrom(url, body) {
  const profile = body?.profile ?? url.searchParams.get('profile') ?? AGENT_PROFILE
  if (!isResident(profile)) throw new HttpError(400, `알 수 없는 주민이에요: ${profile}`)
  return profile
}

const SHARED = { dir: SHARED_DIR, container: CONTAINER_VILLAGE }
/** 일터·이름을 바꾸는 일 — 일이 도는 중에는 격리 공간 설정을 건드리지 않는다 */
/** 일터 정보에 🪪 자격과 신용(근거 포함)을 붙인다 */
const withTrust = (profile, info) => (info && Array.isArray(info.workplaces) ? { ...info, trust: trustOf(profile) } : info)

async function lifeChange(profile, change, news) {
  if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 바꿔 주세요')
  try {
    const info = await change(profile)
    const text = news?.(info, profile)
    if (text) addNews([{ icon: '🎓', profile, text }])
    return withTrust(profile, info)
  } catch (error) {
    throw new HttpError(400, error.message)
  }
}

/**
 * ✨ 지금 하는 모습 — 일이 도는 동안 작업 폴더에 실제로 생기고 바뀌는 파일을 본다 (지어내지 않는다).
 * 방 안의 말풍선이 "film-concept.md 쓰는 중"처럼 진짜 진행을 보여 준다.
 */
function liveOf(job) {
  try {
    if (!job.profile || !job.lesson?.id || !/^[\w-]+$/.test(String(job.lesson.id))) return null
    const dir = join(lessonsDir(job.profile), job.lesson.id)
    if (!existsSync(dir)) return { files: [], toolsets: job.settings?.toolsets ?? [] }
    const files = []
    const walk = (d, rel, depth) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name === 'reference.md') continue
        const full = join(d, e.name)
        if (e.isDirectory()) {
          if (depth < 2) walk(full, `${rel}${e.name}/`, depth + 1)
        } else {
          const at = statSync(full).mtimeMs
          if (at >= job.startedAt - 1000) files.push({ name: `${rel}${e.name}`, at: Math.round(at) })
        }
      }
    }
    walk(dir, '', 0)
    files.sort((a, b) => b.at - a.at)
    return { files: files.slice(0, 5), count: files.length, toolsets: job.settings?.toolsets ?? [] }
  } catch {
    return null
  }
}

/** 주민의 지금 두뇌와 고를 수 있는 두뇌 */
async function brainInfo(profile) {
  const info = residentInfo(profile)
  const codexLogin = existsSync(join(profileDir(profile), 'auth.json'))
  return {
    model: info.model,
    provider: info.provider,
    // 두뇌 회사와 요청 주소가 어긋나 있으면 화면에 알린다 (그 두뇌는 실제로는 답하지 못한다)
    ok: info.brainUrlOk,
    // 🧠 두뇌 맞춰 보기 — 같은 시험을 푼 기록으로 견준 추천 (기록이 모자라면 추천하지 않는다)
    fit: brainFit(profile, info.model),
    options: codexLogin ? BRAINS.map((id) => ({ id, ...BRAIN_INFO[id] })) : [],
    openrouter: { brains: OR_BRAINS, wallet: await wallet() },
  }
}

const chatsRunning = new Map()

/** 대화 한 번 (가벼운 말은 이 컴퓨터 두뇌, 나머지는 주민의 두뇌) */
async function chatOnce(profile, body) {
  // 💬 가벼운 수다는 이 컴퓨터의 두뇌가 답한다 (한도 0). 도구가 필요한 말과 "진짜로 물어보기"는 그대로 Hermes로.
  if (routingSettings().enabled && body.via !== 'hermes') {
    let route = classify(body.message)
    // 🧭 Jev가 켜져 있으면 Jev에게 묻는다 (규칙은 낱말만 보지만 Jev는 뜻을 본다). 답이 없으면 규칙의 판단 그대로
    const need = route.why === '빈 메시지' ? null : await needsRealBrain(body.message)
    if (need != null) route = need >= 0.5 ? { where: 'hermes', why: `Jev: 진짜 일이 필요한 말 (${Math.round(need * 100)}%)` } : { where: 'local', why: `Jev: 가벼운 말 (${Math.round((1 - need) * 100)}%)` }
    if (route.where === 'local') {
      const text = await localReply(profile, body.message, Array.isArray(body.history) ? body.history : []).catch(() => null)
      if (text) {
        pushLocal(profile, body.message, text)
        return { text, images: [], via: 'local', why: route.why, usage: { total_tokens: 0 } }
      }
    }
  }

  const sessionFile = join(profileDir(profile), 'workspace', CHAT_SESSION_FILE)
  // 이어가던 대화는 시작할 때의 두뇌에 묶여 있다 → 두뇌가 바뀌었으면 이어가지 않고 새 대화로 시작한다
  // (안 그러면 화면에는 새 두뇌인데 실제로는 예전 두뇌가 계속 답한다. 기억과 스킬은 그대로 남는다)
  const brainNow = (({ provider, model }) => `${provider}/${model}`)(residentInfo(profile))
  const brainFile = `${sessionFile}-brain`
  const brainThen = readText(brainFile).trim() || (brainNow.startsWith('openai-codex/') ? brainNow : '')
  const resume = brainThen === brainNow ? readText(sessionFile).trim() || undefined : undefined
  const imagesBefore = new Set(galleryItems(profile).map((i) => i.id))
  // 대화는 가벼운 도구만 켠다 (도구 설명서가 매 호출 비용의 대부분) — 파일을 만드는 큰 일은 📮 일 맡기기로
  const toolsets = [...CHAT_TOOLSETS, ...(residentInfo(profile).imageEnabled ? ['image_gen'] : [])]
  // 그사이 로컬 두뇌가 대신 답한 가벼운 대화가 있으면 한 번만 앞에 붙여 흐름을 잇는다
  const message = `${flushPrefix(profile)}${body.message}`
  const note = `대화 · ${String(body.message).replace(/\s+/g, ' ').slice(0, 40)}`
  let res = await oneshot(profile, message, { resume, toolsets, timeoutMs: 300_000, note })
  if (res.failed && resume && !res.halted) res = await oneshot(profile, message, { toolsets, timeoutMs: 300_000, note }) // 세션이 사라졌으면 새로 시작
  spend('chat', res.usage?.total_tokens, residentName(profile))
  if (res.failed) {
    // 한도가 바닥났거나 두뇌가 응답하지 않으면, 이 컴퓨터의 두뇌가 대신 말상대가 된다 (일은 하지 못한다고 분명히 알린다)
    const text = await localReply(profile, body.message, Array.isArray(body.history) ? body.history : []).catch(() => null)
    if (text) return { text: `${text}\n\n(지금은 진짜 두뇌를 쓸 수 없어서 이 컴퓨터의 두뇌로 답했어요. 일은 아직 못 해요 — ${friendlyError(res)})`, images: [], via: 'local', why: 'fallback', usage: { total_tokens: 0 } }
    throw new HttpError(502, friendlyError(res))
  }
  if (res.usage?.session_id) {
    writeFileSync(sessionFile, res.usage.session_id)
    writeFileSync(brainFile, brainNow)
  }
  // 대화 중에 그린 그림은 답과 함께 돌려준다 (작품실에도 자동으로 모인다)
  const images = galleryItems(profile).filter((i) => !imagesBefore.has(i.id)).map((i) => i.id).slice(0, 6)
  // 그림을 답에 붙여 보여 주므로, 글 속의 컴퓨터 파일 경로(…/cache/…/그림.png)와 "파일 경로:" 줄은 뺀다
  const text = images.length
    ? res.text
        .replace(/^[ \t]*(파일(\s*경로)?|File(\s*path)?)[ \t]*:[ \t]*\n(?=[ \t]*\S*\/cache\/)/gim, '')
        .replace(/^[ \t]*((파일(\s*경로)?|File(\s*path)?)[ \t]*:[ \t]*)?\S*\/cache\/\S+\.(png|jpe?g|webp|gif)[ \t]*\n?/gim, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : res.text
  return { text, images, via: 'hermes', usage: summarizeUsage(res.usage) }
}

const runningJob = () => [...jobs.values()].find((j) => j.status === 'running')

/** 주민의 수업 폴더 (수업 id는 영문·숫자·-_ 만 허용) */
function lessonFolder(url, body) {
  const profile = residentFrom(url, body)
  const id = String(body?.lesson ?? url.searchParams.get('lesson') ?? '')
  if (!/^[\w-]+$/.test(id)) throw new HttpError(400, '수업 정보가 올바르지 않아요')
  const dir = join(lessonsDir(profile), id)
  if (!existsSync(dir)) throw new HttpError(404, '수업 폴더를 찾을 수 없어요')
  return dir
}

/** 폴더를 Finder에서 연다 (macOS) */
function reveal(dir) {
  if (process.platform !== 'darwin') throw new HttpError(501, '폴더 열기는 macOS에서만 지원해요')
  spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref()
  return { ok: true }
}
// ── 작품실: 주민이 그린 그림 모아 보기 (수업 결과물 · 대화 중에 그린 그림) ──
const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' }
const GALLERY_FILE = join(VILLAGE_DIR, 'gallery.json')

/** base 폴더 안의 그림만 내보낸다 (SVG는 브라우저가 스크립트를 못 돌리게 응답 헤더로 막는다) */
function serveImage(full, base) {
  const type = IMAGE_TYPES[extname(full).toLowerCase()]
  if (!full.startsWith(base + sep) || !type || !existsSync(full) || !statSync(full).isFile()) throw new HttpError(404, '그림을 찾을 수 없어요')
  if (statSync(full).size > 15_000_000) throw new HttpError(413, '그림 파일이 너무 커요')
  return { __raw: { type, buffer: readFileSync(full) } }
}

function readGallery() {
  try {
    return JSON.parse(readFileSync(GALLERY_FILE, 'utf8'))
  } catch {
    return {}
  }
}

function writeGallery(all) {
  mkdirSync(VILLAGE_DIR, { recursive: true })
  writeFileSync(GALLERY_FILE, JSON.stringify(all, null, 2))
}

/** 작품 id — "lessons/<수업 폴더>/<파일>" 또는 "cache/<파일>" → 실제 경로 */
function artworkPath(profile, id) {
  const m = /^(lessons|cache)\/(.+)$/.exec(String(id ?? ''))
  if (!m) throw new HttpError(400, '작품 정보가 올바르지 않아요')
  // 그림 도구의 그림은 새 폴더(cache/generated/images)와 예전 폴더(cache/images) 가운데 있는 곳에서 찾는다
  for (const base of m[1] === 'cache' ? imageCacheDirs(profile) : [lessonsDir(profile)]) {
    const full = resolve(base, m[2])
    if (full.startsWith(base + sep) && IMAGE_TYPES[extname(full).toLowerCase()] && existsSync(full)) return { base, full }
  }
  throw new HttpError(404, '그림을 찾을 수 없어요')
}

/** 수업 폴더의 그림 + 그림 도구 캐시의 그림(수업 폴더로 복사된 것은 한 번만) */
function galleryItems(profile) {
  const items = []
  const seen = new Set()
  const lessons = lessonsDir(profile)
  for (const f of listFiles(lessons, 4)) {
    if (!f.image) continue
    const parts = f.name.split('/')
    items.push({
      id: `lessons/${f.name}`,
      name: parts.at(-1),
      source: parts.length > 1 ? 'lesson' : 'workspace',
      lessonId: parts.length > 1 ? parts[0] : null,
      size: f.size,
      at: statSync(join(lessons, f.name)).mtimeMs,
    })
    seen.add(parts.at(-1))
  }
  for (const { name, full } of cachedImages(profile)) {
    if (seen.has(name) || !statSync(full).isFile()) continue
    items.push({ id: `cache/${name}`, name, source: 'chat', lessonId: null, size: statSync(full).size, at: statSync(full).mtimeMs })
  }
  return items.sort((a, b) => b.at - a.at)
}

const man = (n) => `${Math.round(n / 1000) / 10}만`

/** Hermes 사용량 리포트 → 게임에 보여줄 요약 */
const summarizeUsage = (u) =>
  u
    ? {
        totalTokens: u.total_tokens ?? null,
        inputTokens: u.input_tokens ?? null,
        outputTokens: u.output_tokens ?? null,
        cacheReadTokens: u.cache_read_tokens ?? null,
        reasoningTokens: u.reasoning_tokens ?? null,
        apiCalls: u.api_calls ?? null,
        model: u.model ?? null,
        estimatedCostUsd: u.estimated_cost_usd ?? null,
      }
    : null

/** 실패 이유를 보호자가 이해할 수 있는 말로 */
/** ChatGPT 요금제 사용 한도에 닿았을 때의 오류 문장 */
const QUOTA_RE = /usage.?limit|rate.?limit|quota|too many requests|\b429\b|reached your .*limit/i

const friendlyError = (res) =>
  QUOTA_RE.test(res.error ?? '')
    ? `지쳐서 쉬어야 해요 — ChatGPT 사용 한도에 닿았어요. ⚡ 체력이 회복된 뒤 다시 해 주세요. (원문: ${res.error})`
    : res.transient
    ? `ChatGPT의 응답이 중간에 멈춰서 수업이 끊겼어요. 잠시 뒤 "다시 도전"을 눌러 주세요. (원문: ${res.error})`
    : res.error

const learnedNothing = (l) => !l.newSkills.length && !l.improvedSkills.length && !l.newMemories.length && !l.newUserMemories.length

async function runLesson(job) {
  const { lesson, goal, profile } = job
  const isWork = lesson.source === 'work'
  const isExam = lesson.source === 'exam'
  try {
    const cwd = lessonWorkdir(lesson, profile)
    const docker = isDockerSandbox(profile)
    const toolCwd = docker ? `${CONTAINER_LESSONS}/${basename(cwd)}` : cwd
    job.sandbox = docker ? 'docker' : 'local'
    // 그림 수업: AI 그림 도구가 켜진 주민이면 image_gen을 더한다 (꺼져 있으면 코드로 그림)
    const imageEnabled = lesson.domain === 'art' && residentInfo(profile).imageEnabled
    const toolsets = [...(isExam ? examToolsets(lesson.domain) : (LESSON_TOOLSETS[lesson.domain] ?? LESSON_TOOLSETS.planning)), ...(imageEnabled ? ['image_gen'] : [])]
    const reasoning = lessonReasoning(lesson.difficulty)
    // 같은 커리큘럼에서 앞서 한 수업의 결과물 위치 (이어지는 과제가 자료를 찾을 수 있게)
    const previous = (!isWork && !isExam && Array.isArray(job.previousLessons) ? job.previousLessons : [])
      .filter((p) => p && /^[\w-]+$/.test(String(p.id)) && p.id !== lesson.id)
      .map((p) => ({ id: p.id, title: String(p.title ?? '').slice(0, 60), dir: join(lessonsDir(profile), p.id) }))
      .filter((p) => existsSync(p.dir))
      .slice(-8)
      .map((p) => ({ title: p.title, folder: docker ? `${CONTAINER_LESSONS}/${p.id}` : p.dir, files: listFiles(p.dir).filter((f) => f.text && !f.final).map((f) => f.name).slice(0, 6) }))
      .filter((p) => p.files.length)
    job.settings = { toolsets, reasoning, sandbox: job.sandbox, previousLessons: previous.length }
    if (isExam && BRAINS.includes(lesson.model)) job.settings.model = lesson.model
    // 실제 체력(사용 한도)을 실행 전후로 재서, 이 일이 체력을 얼마나 썼는지 남긴다
    job.staminaBefore = await accountStamina(profile, { fresh: true }).catch(() => null)
    job.before = await snapshot(profile)
    job.phase = isExam ? '시험 보는 중' : isWork ? '맡긴 일을 하는 중' : docker ? '격리된 수업 방에서 수업 중' : '수업 중'
    if (!isExam && lesson.reference) {
      mkdirSync(cwd, { recursive: true })
      writeFileSync(join(cwd, 'reference.md'), String(lesson.reference).slice(0, 20_000))
    }
    const imagesBefore = new Set(cachedImages(profile).map((i) => i.name))
    // 맡긴 일·그림 수업에는 이 컴퓨터의 무료 그림·목소리 창구를 빌려 준다 (시험은 실력을 재는 거라 빼 둔다)
    const mediaKey = !isExam && (isWork || lesson.domain === 'art') ? (mkdirSync(cwd, { recursive: true }), grantKey(cwd, { ttlMs: 25 * 60_000, uses: 24 })) : null
    const media = mediaKey ? mediaGuide(mediaKey, toolCwd) : ''
    const res = await oneshot(profile, (isExam
        ? examPrompt(lesson, toolCwd, { imageEnabled })
        : isWork
        ? workPrompt(lesson, goal, toolCwd, { imageEnabled, hasReference: !!lesson.reference, guardianTitle: residentInfo(profile).meta.guardianTitle })
        : lessonPrompt(lesson, goal, toolCwd, previous, { imageEnabled, hasReference: !!lesson.reference })) + media + (isWork ? workplaceGuide(profile) : ''), { cwd, toolCwd, toolsets, reasoning, model: job.settings.model, timeoutMs: 20 * 60_000, note: `${isExam ? '시험' : isWork ? '맡긴 일' : '수업'} · ${lesson.title}` })
    if (mediaKey) revokeKey(mediaKey)
    // 📚 주민이 보고에 적은 스킬을 책장에 꽂는다 (Hermes가 한 번 실행에서는 skill_manage를 숨겨서 브릿지가 대신 한다). 시험은 스킬을 만들지 않는다
    if (!isExam && !res.failed) {
      const sk = applySkill(profile, res.text, { name: lesson.skillName, category: (DOMAINS[lesson.domain] ?? DOMAINS.planning).category })
      res.text = sk.text
      job.settings.skill = sk.saved ? (sk.created ? '새로 만듦' : '고침') : sk.reason
    }
    // 그림 도구가 캐시에 저장한 그림을 수업 폴더 images/ 로 가져온다 (에이전트가 복사를 못 했어도 결과물로 보이게)
    if (imageEnabled) {
      const fresh = cachedImages(profile).filter((i) => !imagesBefore.has(i.name))
      if (fresh.length) mkdirSync(join(cwd, 'images'), { recursive: true })
      for (const i of fresh) if (!existsSync(join(cwd, 'images', i.name))) copyFileSync(i.full, join(cwd, 'images', i.name))
      job.settings.imagesCollected = fresh.length
    }
    job.phase = '배운 것 정리 중'
    const after = await snapshot(profile)
    const learned = diff(job.before, after)
    const resultLine = res.text.split('\n').reverse().find((l) => l.includes('RESULT:')) ?? ''
    const reported = !res.failed && /RESULT:\s*성공/.test(resultLine)
    // 진짜 실력 측정: 에이전트의 "성공" 보고만 믿지 않고 집사가 결과물을 채점한다
    let grade = null
    // 맡긴 일은 집사 대신 보호자의 👍/👎가 채점한다 (채점 비용도 아낀다)
    if (!res.failed && !isWork) {
      job.phase = '집사가 채점하는 중'
      try {
        grade = await gradeLesson({ lesson, goal, workdir: cwd, report: res.text, agentName: residentName(profile) })
      } catch (error) {
        grade = { score: null, verdict: '채점 못함', error: String(error?.message ?? error) }
      }
      spend('grade', grade.tokens, `채점 · ${lesson.title}`)
    }
    const gradePassed = grade?.score == null || grade.score >= PASS_SCORE
    const success = reported && gradePassed
    // 📄 글 조각(.md)으로 끝내지 않고, 보호자가 바로 쓸 수 있는 문서(HTML·PDF)로 만들어 둔다 — 모델 호출 없이 브릿지가 한다
    let final = null
    if (!res.failed) {
      job.phase = '완성본으로 만드는 중'
      final = await finishDeliverable(cwd, { report: res.text, author: residentName(profile), kind: isExam ? '실력 시험 답안' : isWork ? '맡긴 일 결과물' : '수업 결과물', fallbackTitle: lesson.title }).catch((error) => {
        console.error('완성본 만들기 실패:', error?.message ?? error)
        return null
      })
    }
    job.result = {
      success,
      grade,
      reason: success
        ? null
        : (res.failed ? friendlyError(res) : '') ||
          (reported && !gradePassed ? `집사 채점 ${grade.score}점 — 보완이 필요해요${grade.improvements?.[0] ? `: ${grade.improvements[0]}` : ''}` : '') ||
          resultLine.replace(/.*RESULT:\s*/, '').trim() ||
          (learnedNothing(learned) ? '과제를 실제로 수행하지 못했어요 (도구 사용·스킬 저장 없음). 도구를 잘 쓰는 두뇌(모델)가 필요할 수 있어요.' : '결과 보고(RESULT)가 없어요'),
      text: res.text.slice(-4000),
      files: existsSync(cwd) ? readdirSync(cwd) : [],
      final,
      // 🌐 웹을 얼마나 썼는지 주민이 스스로 적은 한 줄 (WEB: …) — 결과 창에 그대로 보여 준다
      web: toolsets.includes('web') ? (res.text.split('\n').reverse().find((l) => /^\s*[-*]?\s*WEB\s*:/.test(l))?.replace(/^\s*[-*]?\s*WEB\s*:\s*/, '').trim().slice(0, 200) ?? '적지 않음') : null,
      workdir: cwd,
      learned,
      usage: summarizeUsage(res.usage),
      settings: job.settings,
      after,
    }
    if (success) {
      addNews([
        {
          icon: '📚',
          profile,
          text: `${josa(residentName(profile), '이', '가')} ${isExam ? `실력 시험 "${lesson.title}"에서 ${grade?.score ?? '?'}점을 받았어요` : isWork ? `맡긴 일 "${lesson.title}"${particle(lesson.title, '을', '를')} 끝냈어요` : `수업 "${lesson.title}" 통과했어요${grade?.score != null ? ` (집사 채점 ${grade.score}점)` : ''}`}${learned.newSkills.length ? ` · 새 스킬 ${learned.newSkills.length}개` : ''}.`,
        },
      ])
    }
    job.status = 'done'
  } catch (error) {
    job.status = 'failed'
    job.result = { success: false, reason: String(error?.message ?? error) }
  } finally {
    job.finishedAt = Date.now()
    const quota = staminaDelta(job.staminaBefore, await accountStamina(profile, { fresh: true }).catch(() => null))
    delete job.staminaBefore
    if (job.result && quota) job.result.quota = quota
    spend('lesson', job.result?.usage?.totalTokens, `${residentName(profile)} · ${isExam ? '📊 ' : isWork ? '📮 ' : ''}${lesson.title}`, quota ? { quota } : {})
    persistJob(job)
    // 🔔 화면에서 시킨 일도 끝나면 맥 알림으로 알린다 (전령 일은 아래 배달이 알린다). 1분 넘게 걸린 일만 — 지켜보고 있었을 짧은 일은 조용히
    if (!job.courierId && job.finishedAt - job.startedAt > 60_000) {
      const who = residentName(profile)
      const kind = isExam ? '시험' : isWork ? '맡긴 일' : '수업'
      const ok = job.result?.success
      notify(ok ? `${josa(who, '이', '가')} ${kind}${particle(kind, '을', '를')} 끝냈어요` : `${josa(who, '이', '가')} ${kind}${particle(kind, '을', '를')} 끝내지 못했어요`, `${lesson.title}${job.result?.final?.title ? ` · 완성본: ${job.result.final.title}` : ''}${!ok && job.result?.reason ? ` · ${String(job.result.reason).slice(0, 80)}` : ''}`)
    }
    // 🕊️ 전령으로 들어온 일이면 결과함에 배달하고 맥 알림을 띄운다
    if (job.courierId) {
      try {
        deliver(job.courierId, job)
      } catch (error) {
        console.error('전령 배달 실패:', error?.message ?? error)
      }
    }
  }
}

async function runQuestJob(job) {
  try {
    await runQuest(job)
  } catch (error) {
    job.status = 'failed'
    job.error = String(error?.message ?? error)
  } finally {
    job.finishedAt = Date.now()
    persistJob(job)
    const tokens = (job.steps ?? []).reduce((sum, s) => sum + (s.usage?.totalTokens ?? 0), 0)
    spend('quest', tokens, job.quest.title)
    // 🧺 끝난 일은 공방 결과 바구니에 물건으로 담긴다 (실패해도 만든 것까지는 담는다)
    try {
      addToBasket(job)
    } catch (error) {
      console.error('결과 바구니 담기 실패:', error?.message ?? error)
    }
    if (job.boardId) {
      updateBoardItem(job.boardId, {
        status: job.status === 'done' ? 'done' : 'failed',
        finishedAt: job.finishedAt,
        jobId: job.id,
        tokens,
        summary: (job.steps ?? []).map((s) => ({ profile: s.profile, label: s.label, status: s.status, files: s.files ?? [] })),
      })
    }
  }
}

function startJob(job, runner) {
  const running = runningJob()
  if (running) throw new HttpError(409, running.type === 'quest' ? '마을 의뢰가 진행 중이에요' : running.type === 'learning' ? `${residentName(running.profile)}의 자율 학습이 진행 중이에요` : '이미 수업 중이에요')
  jobs.set(job.id, job)
  void runner(job)
  return { jobId: job.id }
}

/** 의뢰 요청 검증 → 의뢰 객체 */
function buildQuest(body) {
  const title = String(body.title ?? '').trim().slice(0, 60)
  const request = String(body.request ?? '').trim().slice(0, 1000)
  const steps = Array.isArray(body.steps) ? body.steps : []
  if (!title || !request) throw new HttpError(400, '의뢰 제목과 내용을 적어 주세요')
  if (steps.length < 1 || steps.length > 6) throw new HttpError(400, '의뢰 단계는 1~6개예요')
  for (const s of steps) {
    if (!isResident(s.profile)) throw new HttpError(400, `알 수 없는 주민이에요: ${s.profile}`)
    if (!QUEST_ROLES[s.role]) throw new HttpError(400, `알 수 없는 역할이에요: ${s.role}`)
    if (!residentInfo(s.profile).loggedIn) throw new HttpError(400, `${josa(residentName(s.profile), '은', '는')} 아직 두뇌 로그인이 안 됐어요`)
  }
  return {
    id: `q${Date.now().toString(36)}`,
    title,
    request,
    depth: body.depth === 'deep' ? 'deep' : 'quick',
    steps: steps.map((s) => ({ profile: s.profile, role: s.role, instruction: String(s.instruction ?? '').slice(0, 500) })),
  }
}

const depthNote = (quest) => (quest.steps.some((s) => QUEST_ROLES[s.role].domain === 'research') ? ` (${RESEARCH_DEPTHS[quest.depth].label})` : '')

const startQuestJob = (quest, boardId) =>
  startJob({ id: randomUUID(), type: 'quest', quest, boardId, status: 'running', phase: '준비 중', startedAt: Date.now() }, runQuestJob)

// ── 마을 시간 ──
let ticking = false

/** 실제 체력이 마을 예비분보다 적으면 그 체력 정보를 돌려준다 (주민들이 같은 요금제를 쓰므로 한 명만 재면 된다) */
/** 🔁 자율 학습 한 순환을 작업으로 실행하고 기록을 남긴다 */
async function runLearningJob(job) {
  try {
    await runLearningCycle(job, { spend, addNews, josa })
  } catch (error) {
    job.status = 'failed'
    job.result = { outcome: 'failed', reason: String(error?.message ?? error) }
  } finally {
    job.finishedAt = Date.now()
    persistJob(job)
  }
}

async function startLearning(profile, domain = null) {
  const s = await accountStamina(profile, { fresh: true }).catch(() => null)
  const need = Math.max(readLearning(profile).minStamina, VILLAGE_RESERVE)
  if (s?.available && s.stamina != null && s.stamina < need) {
    return { skipped: `체력이 ${s.stamina}%라 스스로 연습하기엔 부족해요 (${need}% 이상 필요). ⚡ 체력이 회복된 뒤 해 주세요.` }
  }
  return startJob({ id: randomUUID(), type: 'learning', profile, domain, status: 'running', phase: '준비 중', startedAt: Date.now() }, runLearningJob)
}

/** 마을 지금 상태 (체력은 주민들이 같은 요금제를 쓰므로 로그인된 주민 한 명으로 잰다, 1분 캐시) */
async function currentWorld() {
  const first = residentProfiles().find((p) => residentInfo(p).loggedIn)
  const stamina = first ? await accountStamina(first).catch(() => null) : null
  return worldState({ running: runningJob(), stamina })
}

async function villageTired() {
  for (const p of residentProfiles()) {
    const s = await accountStamina(p, { fresh: true }).catch(() => null)
    if (s?.available && s.stamina != null) return s.stamina < VILLAGE_RESERVE ? s : null
  }
  return null
}

async function villageTick(reason, timeLabel) {
  if (ticking) return { result: 'skipped', reason: '이미 마을 시간이 진행 중이에요' }
  ticking = true
  try {
    const schedule = getSchedule()
    addNews([{ icon: '🌅', text: `마을 시간 (${timeLabel}${reason === 'manual' ? ', 보호자가 깨움' : ''}) — 주민들이 깨어났어요.` }])
    if (runningJob()) {
      addNews([{ icon: '💤', text: '다른 일이 진행 중이라 이번 마을 시간은 쉬어요.' }])
      return { result: 'busy' }
    }
    // 실제 체력(ChatGPT 사용 한도)이 바닥이면 보호자가 쓸 몫을 남기고 쉰다
    const tired = await villageTired()
    if (tired) {
      addNews([{ icon: '🪫', text: `체력(ChatGPT 사용 한도)이 ${tired.stamina}%밖에 남지 않아 이번 마을 시간은 쉬어요. 보호자가 쓸 몫을 남겨 둘게요.` }])
      return { result: 'tired', stamina: tired.stamina }
    }
    const used = ledgerToday().tokens
    const budget = schedule.dailyTokenBudget
    const pending = listBoard().find((b) => b.status === 'pending')
    if (pending) {
      const estimate = estimateQuest(pending)
      if (used + estimate > budget) {
        addNews([{ icon: '🪫', questId: pending.id, text: `오늘 체력이 부족해서 "${pending.title}" 의뢰는 다음으로 미뤄요 (예상 ${man(estimate)} · 남은 체력 ${man(Math.max(0, budget - used))}).` }])
        return { result: 'deferred', id: pending.id, estimate, remaining: budget - used }
      }
      const { jobId } = startQuestJob(pending, pending.id)
      updateBoardItem(pending.id, { status: 'running', jobId, startedAt: Date.now() })
      addNews([{ icon: '📜', questId: pending.id, text: `주민들이 게시판에서 "${pending.title}" 의뢰${depthNote(pending)}를 떼어 갔어요.` }])
      return { result: 'quest', id: pending.id, jobId }
    }
    // 🔁 자율 학습: 켜 둔 주민 중 이번 주 연습 횟수가 남은 주민 하나 (하루 체력 예산 안에서)
    const learner = used + LEARNING_ESTIMATE <= budget ? nextLearner(residentProfiles()) : null
    if (learner) {
      const started = await startLearning(learner)
      if (started.jobId) {
        addNews([{ icon: '🔁', profile: learner, text: `${josa(residentName(learner), '이', '가')} 스스로 연습하러 갔어요.` }])
        return { result: 'learning', profile: learner, jobId: started.jobId }
      }
    }
    if (schedule.diary) {
      const estimate = diaryEstimate()
      if (used + estimate > budget) {
        addNews([{ icon: '🪫', text: '오늘 체력이 부족해서 일기는 쉬어요.' }])
        return { result: 'deferred-diary' }
      }
      const count = await writeDiaries(timeLabel)
      return { result: 'diary', residents: count }
    }
    addNews([{ icon: '🌙', text: '게시판이 비어 있어 주민들이 다시 잠들었어요.' }])
    return { result: 'idle' }
  } finally {
    ticking = false
  }
}

/** 화면 시험용 브릿지는 OMH_NO_TIMERS=1로 켠다 — 주민이 알아서 움직이는 타이머를 모두 끈다 */
const every = (fn, ms) => (process.env.OMH_NO_TIMERS === '1' ? null : setInterval(() => (haltState().halted ? undefined : fn()), ms))

every(() => {
  const schedule = getSchedule()
  if (!schedule.enabled) return
  const now = new Date()
  const hm = hhmm(now)
  const day = todayKey(now)
  if (!schedule.wakeTimes.includes(hm) || lastFired()[hm] === day) return
  markFired(hm, day)
  void villageTick('scheduled', hm).catch((error) => addNews([{ icon: '⚠️', text: `마을 시간 오류: ${error?.message ?? error}` }]))
}, 20_000)

/** 🌱 취미 창작 — 10분마다 오늘 차례인지 본다 (로컬이라 한도는 0, 진짜 일이 돌아가는 중이면 비켜 준다) */
every(() => {
  if (hobbyBusy() || runningJob()) return
  const profile = nextHobbyist()
  if (!profile) return
  void makeHobby(profile).catch((error) => console.error('취미 창작 실패:', error?.message ?? error))
}, 10 * 60_000)

// ── 📅 일과표: 5분마다 오늘 할 일을 본다 ──

/** 게임 기록에 "수업 결과 확인 기다림"을 남긴다 (보호자가 👍/👎로 확인해야 결과가 저장된다) */
function markActiveJob(profile, jobId, change = (g) => g) {
  for (let i = 0; i < 3; i++) {
    const save = readSave(profile)
    if (!save.game) return false
    const r = writeSave(profile, save.rev, { ...change(save.game), activeJobId: jobId })
    if (!r.conflict) return true
  }
  return false
}

// ── 🏆 대회 — 주민들이 같은 실력 시험으로 겨룬다 (진짜 시험 · 진짜 채점, 순위에 따라 상금) ──
const CONTEST_FILE = join(VILLAGE_DIR, 'contest.json')
const PRIZES = [300, 150, 50]
const readContest = () => {
  try {
    const d = JSON.parse(readFileSync(CONTEST_FILE, 'utf8'))
    return { current: d.current ?? null, history: Array.isArray(d.history) ? d.history : [] }
  } catch {
    return { current: null, history: [] }
  }
}
const writeContest = (state) => (mkdirSync(VILLAGE_DIR, { recursive: true }), writeFileSync(CONTEST_FILE, JSON.stringify(state, null, 2)))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let contestLive = false

function contestInfo() {
  const state = readContest()
  // 브릿지가 꺼졌다 켜지면 진행 중이던 대회는 멈춘 것으로 친다
  if (state.current?.status === 'running' && !contestLive) {
    state.current = { ...state.current, status: 'stopped', note: '브릿지가 다시 켜져서 대회가 멈췄어요' }
    writeContest(state)
  }
  return {
    current: state.current,
    history: state.history.slice(0, 6),
    prizes: PRIZES,
    domains: Object.entries(EXAMS).map(([domain, e]) => ({ domain, label: DOMAINS[domain].label, title: e.title })),
    entrants: residentProfiles().map((p) => {
      const info = residentInfo(p)
      return { profile: p, name: residentName(p), loggedIn: info.loggedIn, model: info.model, meta: info.meta, stage: stageOf(p), pending: !!readSave(p).game?.activeJobId }
    }),
    busy: !!runningJob(),
  }
}

/** 상금과 기록을 그 주민의 게임 기록에 직접 적는다 (화면이 켜져 있으면 다음 동기화 때 받아 간다) */
function awardPrize(profile, gold, text) {
  for (let i = 0; i < 3; i++) {
    const save = readSave(profile)
    if (!save.game) return
    const g = save.game
    const r = writeSave(profile, save.rev, { ...g, gold: (g.gold ?? 0) + gold, log: [...(g.log ?? []), { at: Date.now(), text }].slice(-200) })
    if (!r.conflict) return
  }
}

/** 점수 순으로 등수와 상금을 매긴다 — 같은 점수는 같은 등수 (상금도 같다) */
export function rankEntrants(entrants, prizes) {
  const ranked = entrants.filter((e) => e.status === 'done' && e.score != null).sort((a, b) => b.score - a.score)
  const rankOf = new Map()
  ranked.forEach((e, i) => rankOf.set(e.profile, i > 0 && ranked[i - 1].score === e.score ? rankOf.get(ranked[i - 1].profile) : i + 1))
  return entrants.map((e) => (rankOf.has(e.profile) ? { ...e, rank: rankOf.get(e.profile), prize: prizes[rankOf.get(e.profile) - 1] ?? 0 } : e))
}

async function runContest(id) {
  contestLive = true
  const update = (fn) => {
    const s = readContest()
    if (s.current?.id !== id) return null
    s.current = fn(s.current)
    writeContest(s)
    return s.current
  }
  try {
    const order = readContest().current.entrants.map((e) => e.profile)
    for (const profile of order) {
      const set = (patch) => update((c) => ({ ...c, entrants: c.entrants.map((e) => (e.profile === profile ? { ...e, ...patch } : e)) }))
      for (let i = 0; i < 60 && runningJob(); i++) await sleep(2000)
      if (runningJob()) {
        set({ status: 'skipped', note: '다른 일이 끝나지 않아 나가지 못했어요' })
        continue
      }
      if (readSave(profile).game?.activeJobId) {
        set({ status: 'skipped', note: '확인하지 않은 지난 결과가 있어 나가지 못했어요' })
        continue
      }
      const lesson = examLesson(readContest().current.domain, null)
      let started
      try {
        started = startJob({ id: randomUUID(), type: 'lesson', profile, lesson, goal: null, previousLessons: [], status: 'running', phase: '준비 중', startedAt: Date.now() }, runLesson)
      } catch (error) {
        set({ status: 'skipped', note: error.message })
        continue
      }
      // 평소 시험과 똑같이 기록에 넣는다 — 성장 곡선에도 점이 찍히고, 보호자가 결과를 확인한다
      try {
        markActiveJob(profile, started.jobId, (g) => (g.exams?.some((e) => e.id === lesson.id) ? g : { ...g, exams: [{ ...lesson, source: 'exam', status: 'todo', attempts: 0 }, ...(g.exams ?? [])].slice(0, 100) }))
      } catch {
        // 기록에 못 적어도 시험은 치른다 (점수는 대회 결과에 남는다)
      }
      set({ status: 'running', jobId: started.jobId, startedAt: Date.now() })
      for (let i = 0; i < 900 && jobs.get(started.jobId)?.status === 'running'; i++) await sleep(2000)
      const job = jobs.get(started.jobId)
      const score = job?.result?.grade?.score ?? null
      set({ status: score != null ? 'done' : 'failed', score, tokens: (job?.result?.usage?.totalTokens ?? 0) + (job?.result?.grade?.tokens ?? 0), note: score != null ? (job.result.grade.verdict ?? '') : (job?.result?.reason ?? '시험을 끝내지 못했어요') })
    }
    const done = update((c) => {
      return { ...c, status: 'done', finishedAt: Date.now(), entrants: rankEntrants(c.entrants, PRIZES) }
    })
    if (done) {
      const label = DOMAINS[done.domain].label
      for (const e of done.entrants) if (e.prize) awardPrize(e.profile, e.prize, `🏆 ${label} 대회 ${e.rank}등! +${e.prize}C`)
      const winners = done.entrants.filter((e) => e.rank === 1).map((e) => residentName(e.profile))
      addNews([{ icon: '🏆', text: winners.length ? `${label} 대회가 끝났어요. 1등은 ${winners.join(', ')}!` : `${label} 대회가 끝났지만 끝까지 치른 주민이 없어요.` }])
      const s = readContest()
      writeContest({ current: s.current, history: [done, ...s.history].slice(0, 20) })
    }
  } catch (error) {
    update((c) => ({ ...c, status: 'stopped', note: error?.message ?? String(error) }))
  } finally {
    contestLive = false
  }
}

function startContest(body) {
  if (contestLive || runningJob()) throw new HttpError(409, '지금 돌고 있는 일이 끝난 뒤에 열 수 있어요')
  const domain = String(body?.domain ?? '')
  if (!EXAMS[domain]) throw new HttpError(400, '그런 종목은 없어요')
  const want = Array.isArray(body?.profiles) && body.profiles.length ? body.profiles : residentProfiles()
  const entrants = want.filter((p) => isResident(p) && residentInfo(p).loggedIn)
  if (entrants.length < 2) throw new HttpError(400, '두 명 이상 나가야 대회가 돼요')
  const current = { id: `c${Date.now().toString(36)}`, domain, label: DOMAINS[domain].label, title: EXAMS[domain].title, status: 'running', startedAt: Date.now(), entrants: entrants.map((p) => ({ profile: p, name: residentName(p), status: 'waiting' })) }
  writeContest({ ...readContest(), current })
  addNews([{ icon: '🏆', text: `${current.label} 대회가 열렸어요! ${current.entrants.map((e) => e.name).join(', ')}${particle(current.entrants.at(-1).name, '이', '가')} 나가요.` }])
  void runContest(current.id)
  return contestInfo()
}

/** 📊 볼 시험 — 아직 안 본 분야부터, 다 봤으면 가장 약한 분야 */
function examDomainFor(profile) {
  const game = readSave(profile).game
  const best = {}
  for (const e of game?.exams ?? []) {
    const s = e.result?.grade?.score
    if (s != null && !e.model) best[e.domain] = Math.max(best[e.domain] ?? 0, s)
  }
  const untested = Object.keys(EXAMS).find((d) => best[d] == null)
  if (untested) return untested
  return Object.entries(best).sort((a, b) => a[1] - b[1])[0]?.[0] ?? Object.keys(EXAMS)[0]
}

async function runScheduledCloud(profile, activity) {
  const name = residentName(profile)
  const pending = readSave(profile).game?.activeJobId
  if ((activity === 'lesson' || activity === 'exam') && pending) {
    logToday(profile, { activity, status: 'skipped', note: '지난 수업 결과를 먼저 확인해 주세요 (결과 창에서 👍/👎)' })
    return
  }
  if (activity === 'lesson') {
    const n = nextLesson(profile)
    if (!n) return logToday(profile, { activity, status: 'skipped', note: '남은 수업이 없어요 — 집사와 새 수업을 짜 보세요' })
    const started = startJob({ id: randomUUID(), type: 'lesson', profile, lesson: n.lesson, goal: n.goal, previousLessons: n.previous, status: 'running', phase: '준비 중', startedAt: Date.now() }, runLesson)
    markActiveJob(profile, started.jobId)
    logToday(profile, { activity, status: 'started', jobId: started.jobId, note: n.lesson.title })
    addNews([{ icon: '📅', profile, text: `${josa(name, '이', '가')} 일과대로 수업 「${n.lesson.title}」${particle(n.lesson.title, '을', '를')} 시작했어요.` }])
  } else if (activity === 'exam') {
    const lesson = examLesson(examDomainFor(profile), null)
    const started = startJob({ id: randomUUID(), type: 'lesson', profile, lesson, goal: null, previousLessons: [], status: 'running', phase: '준비 중', startedAt: Date.now() }, runLesson)
    // 화면의 addExam과 같게: 시험 기록에 넣고 결과 확인을 기다린다
    markActiveJob(profile, started.jobId, (g) =>
      g.exams?.some((e) => e.id === lesson.id) ? g : { ...g, exams: [{ ...lesson, source: 'exam', status: 'todo', attempts: 0 }, ...(g.exams ?? [])].slice(0, 100) },
    )
    logToday(profile, { activity, status: 'started', jobId: started.jobId, note: lesson.title })
    addNews([{ icon: '📅', profile, text: `${josa(name, '이', '가')} 일과대로 ${lesson.title}${particle(lesson.title, '을', '를')} 보러 갔어요.` }])
  } else if (activity === 'practice') {
    const started = await startLearning(profile)
    if (started.skipped) return logToday(profile, { activity, status: 'rested', note: started.skipped })
    logToday(profile, { activity, status: 'started', jobId: started.jobId })
    addNews([{ icon: '📅', profile, text: `${josa(name, '이', '가')} 일과대로 스스로 연습하러 갔어요.` }])
  } else if (activity === 'work') {
    const req = courierInfo().requests.find((r) => r.status === 'pending' && r.profile === profile)
    if (!req) return logToday(profile, { activity, status: 'done', note: '밀린 일이 없어서 푹 쉬었어요' })
    const taken = takeRequest(req.id)
    const started = startJob(
      { id: randomUUID(), type: 'lesson', profile, lesson: taken.lesson, courierId: taken.req.id, status: 'running', phase: '준비 중', startedAt: Date.now() },
      runLesson,
    )
    markRunning(taken.req.id, started.jobId)
    logToday(profile, { activity, status: 'started', jobId: started.jobId, note: taken.lesson.title })
    addNews([{ icon: '📅', profile, text: `${josa(name, '이', '가')} 일과대로 밀린 일 「${taken.lesson.title}」${particle(taken.lesson.title, '을', '를')} 맡았어요.` }])
  }
}

async function runScheduledLocal(profile, activity) {
  const name = residentName(profile)
  if (activity === 'rest') {
    logToday(profile, { activity, status: 'done', note: '푹 쉬었어요' })
    addNews([{ icon: '😴', profile, text: `${josa(name, '은', '는')} 오늘 쉬는 날이에요. 자동으로 도는 일도 오늘은 쉬어요.` }])
  } else if (activity === 'hobby') {
    if (hobbyBusy()) return // 다른 주민이 만드는 중 — 다음 차례에
    logToday(profile, { activity, status: 'started' })
    try {
      const w = await makeHobby(profile)
      logToday(profile, { activity, status: 'done', note: `「${w.title}」` })
    } catch (error) {
      logToday(profile, { activity, status: 'failed', note: error.message })
    }
  } else if (activity === 'village') {
    const r = await runDaily({ profile, kind: 'plan' }).catch(() => null)
    logToday(profile, { activity, status: 'done', note: r?.result?.text ? `오늘 계획: ${r.result.text}` : '마을을 한 바퀴 돌았어요' })
  }
}

let scheduleBusy = false
async function scheduleTick() {
  if (scheduleBusy) return
  scheduleBusy = true
  try {
    const hour = new Date().getHours()
    for (const profile of residentProfiles()) {
      const s = readSchedule(profile)
      if (!s.enabled || hour < s.hour || doneToday(profile)) continue
      const activity = s.week[todayDay()]
      if (hour >= GIVE_UP_HOUR) {
        logToday(profile, { activity, status: 'skipped', note: '오늘은 할 틈이 없었어요' })
        continue
      }
      if (!ACTIVITIES[activity].cloud) {
        await runScheduledLocal(profile, activity)
        continue
      }
      if (runningJob()) continue // 다른 일이 끝나면 이어서
      if (!residentInfo(profile).loggedIn) {
        logToday(profile, { activity, status: 'skipped', note: '두뇌 로그인이 안 돼 있어요' })
        continue
      }
      // 승인 없이 한도를 쓰는 길 — 체력을 확인했고 넉넉할 때만 (모르면 쉰다)
      const st = await accountStamina(profile, { fresh: true }).catch(() => null)
      const known = st?.available && st.stamina != null
      if (!known || st.stamina < AUTO_MIN_STAMINA) {
        logToday(profile, { activity, status: 'rested', note: known ? `체력이 ${st.stamina}%라 오늘은 쉬었어요` : '체력을 확인하지 못해 오늘은 쉬었어요' })
        continue
      }
      await runScheduledCloud(profile, activity)
      break // 한도를 쓰는 일은 한 번에 하나
    }
  } catch (error) {
    console.error('일과표 실행 실패:', error?.message ?? error)
  } finally {
    scheduleBusy = false
  }
}
// 시험할 때만 OMH_SCHEDULE_TICK_MS로 짧게 (평소 5분)
every(() => void scheduleTick(), Number(process.env.OMH_SCHEDULE_TICK_MS) || 5 * 60_000)

/**
 * 🕊️ 전령 — 받는곳 폴더를 1분마다 살펴본다 (파일 읽기 + 로컬 두뇌라 한도를 쓰지 않는다).
 * "알아서 하기"를 켠 경우에만, 체력이 넉넉하고 다른 일이 없을 때 스스로 시작한다.
 */
let courierBusy = false
let lastProposalCheck = 0
every(async () => {
  if (courierBusy) return
  courierBusy = true
  try {
    const { added, settings } = await scanInbox()
    for (const req of added) {
      addNews([{ icon: '🕊️', profile: req.profile ?? undefined, text: `전령이 새 일을 가져왔어요: "${req.title}"${req.profileName ? ` → ${req.profileName}` : ''}` }])
    }
    if (runningJob()) return

    // 정기 업무가 할 때가 됐으면 먼저 (보호자가 직접 정해 둔 일이라 승인 없이 시작한다)
    const duty = dueDuty()
    if (duty && restingToday(duty.profile)) {
      // 😴 일과표에서 쉬는 날 — 정기 업무도 오늘은 쉰다 (내일 다시 때가 된다)
    } else if (duty) {
      // 승인 없이 한도를 쓰는 길이라, 체력을 "확인했고 넉넉할 때"만 움직인다 (모르면 쉰다)
      const s = await accountStamina(duty.profile, { fresh: false }).catch(() => null)
      const known = s?.available && s.stamina != null
      if (!known || s.stamina < AUTO_MIN_STAMINA) {
        addNews([{ icon: '🪫', profile: duty.profile, text: known ? `체력이 ${s.stamina}%라 정기 업무 "${duty.title}"${particle(duty.title, '은', '는')} 쉬어 가요.` : `체력을 확인하지 못해 정기 업무 "${duty.title}"${particle(duty.title, '은', '는')} 쉬어 가요.` }])
        return
      }
      const taken = takeDuty(duty.id)
      const started = startJob(
        { id: randomUUID(), type: 'lesson', profile: taken.profile, lesson: taken.lesson, courierId: taken.req.id, status: 'running', phase: '준비 중', startedAt: Date.now() },
        runLesson,
      )
      markRunning(taken.req.id, started.jobId)
      addNews([{ icon: '🕊️', profile: taken.profile, text: `${josa(residentName(taken.profile), '이', '가')} 정기 업무 "${taken.lesson.title}"${particle(taken.lesson.title, '을', '를')} 시작했어요.` }])
      return
    }

    // 🙋 주민이 먼저 제안할 거리가 생겼는지 (30분에 한 번, 규칙 + 로컬 두뇌라 토큰 0)
    if (Date.now() - lastProposalCheck > 30 * 60_000) {
      lastProposalCheck = Date.now()
      const { added } = await refreshProposals().catch(() => ({ added: [] }))
      for (const p of added) addNews([{ icon: '🙋', profile: p.profile, text: `${josa(p.name, '이', '가')} 보호자에게 뭔가 하고 싶다고 해요.` }])
    }

    if (!settings.autoRun) return
    const info = courierInfo()
    // 🪪 "승인 없이 일 받기" 자격(시험 + 보호자의 👍 기록)이 있는 주민의 일만 알아서 시작한다. 없으면 승인을 기다린다
    const next = info.requests.find((r) => r.status === 'pending' && r.profile && !restingToday(r.profile) && !(r.risk >= 0.5) && trustOf(r.profile).can.auto)
    if (!next) return
    // 마찬가지로, 체력을 확인하지 못하면 알아서 시작하지 않는다
    const s = await accountStamina(next.profile, { fresh: false }).catch(() => null)
    if (!(s?.available && s.stamina != null) || s.stamina < AUTO_MIN_STAMINA) return
    const taken = takeRequest(next.id)
    const started = startJob(
      { id: randomUUID(), type: 'lesson', profile: taken.profile, lesson: taken.lesson, courierId: taken.req.id, status: 'running', phase: '준비 중', startedAt: Date.now() },
      runLesson,
    )
    markRunning(taken.req.id, started.jobId)
    addNews([{ icon: '🕊️', profile: taken.profile, text: `${josa(residentName(taken.profile), '이', '가')} 전령 일 "${taken.lesson.title}"${particle(taken.lesson.title, '을', '를')} 알아서 맡았어요.` }])
  } catch (error) {
    console.error('전령 살펴보기 실패:', error?.message ?? error)
  } finally {
    courierBusy = false
  }
}, 60_000)

const routes = {
  'GET /api/status': async () => status(),

  'POST /api/setup': async () => ({ log: await setupProfiles(), status: await status() }),

  'GET /api/growth': async ({ url }) => snapshot(residentFrom(url)),

  /** 성장 기록(점수·평가·코인·방) — 원본은 주민 프로필 폴더에. 오래된 창의 저장은 409로 돌려보낸다 */
  'GET /api/save': async ({ url }) => readSave(residentFrom(url)),

  'POST /api/save': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    try {
      const r = writeSave(profile, Number(body.baseRev) || 0, body.game ?? null)
      if (r.conflict) return [409, { error: '다른 창에서 먼저 바뀐 기록이 있어요', rev: r.rev, savedAt: r.savedAt, game: r.game }]
      return { rev: r.rev, savedAt: r.savedAt }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 주민 백업 목록 · 만들기 · 새 주민으로 되살리기 */
  'GET /api/backups': async () => ({ dir: BACKUP_DIR, backups: await listBackups() }),

  'POST /api/backups': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 백업해 주세요')
    try {
      return await createBackup(profile, { gallery: readGallery()[profile] ?? {} })
    } catch (error) {
      throw new HttpError(500, `백업하지 못했어요: ${error.message}`)
    }
  },

  'POST /api/backups/restore': async ({ body }) => {
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 되살려 주세요')
    try {
      const r = await restoreBackup(String(body.file ?? ''))
      if (Object.keys(r.gallery).length) writeGallery({ ...readGallery(), [r.profile]: r.gallery })
      addNews([{ icon: '💾', profile: r.profile, text: `${josa(r.name, '이', '가')} 백업에서 되살아나 마을에 새 집을 얻었어요.` }])
      return { profile: r.profile, name: r.name }
    } catch (error) {
      throw new HttpError(400, `되살리지 못했어요: ${error.message}`)
    }
  },

  /** 📥 다른 컴퓨터에서 가져온 꾸러미 넣기 (이 컴퓨터 앞에서만 — 파일 고르는 창이 뜬다) */
  'POST /api/backups/import': async () => {
    try {
      const r = await importBackup()
      return { ...r, dir: BACKUP_DIR, backups: await listBackups() }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/backups/reveal': async () => {
    mkdirSync(BACKUP_DIR, { recursive: true })
    return reveal(BACKUP_DIR)
  },

  'POST /api/chat': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (!body.message?.trim()) throw new HttpError(400, '메시지가 비어 있어요')
    // 같은 말을 다시 보내면(답을 기다리다 또 누름) 새로 일하지 않고, 하고 있던 답을 같이 기다린다
    const key = `${profile}\n${String(body.message).trim()}`
    if (chatsRunning.has(key)) return chatsRunning.get(key)
    const answer = chatOnce(profile, body).finally(() => chatsRunning.delete(key))
    chatsRunning.set(key, answer)
    return answer
  },

  'POST /api/butler': async ({ body }) => {
    const res = await butlerReply(body)
    spend('butler', res.usage?.total_tokens, '집사 상담')
    if (res.failed) throw new HttpError(502, res.error)
    return { text: res.text }
  },

  'POST /api/curriculum': async ({ body }) => {
    const res = await designCurriculum(body)
    spend('butler', res.usage?.total_tokens, '커리큘럼 설계')
    if (res.failed) throw new HttpError(502, res.error)
    if (!res.curriculum) return [422, { error: '집사가 커리큘럼을 정리하지 못했어요. 다시 시도해 주세요.', raw: res.text.slice(0, 2000) }]
    return res.curriculum
  },

  'POST /api/lessons': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    const { lesson, goal } = body
    if (!lesson?.id || !lesson?.task || !/^[\w-]+$/.test(lesson.id)) throw new HttpError(400, '수업 정보가 없어요')
    if (lesson.source === 'work') {
      if (!DOMAINS[lesson.domain] || lesson.skillName !== `omh-guardian-${lesson.domain}`) throw new HttpError(400, '맡길 일의 분야가 올바르지 않아요')
      lesson.task = String(lesson.task).slice(0, 4000)
    }
    // 보호자가 붙인 자료 (맡긴 일·수업 모두) — 수업 폴더의 reference.md로 들어간다
    if (lesson.reference) lesson.reference = String(lesson.reference).slice(0, 20_000)
    if (lesson.source === 'exam') delete lesson.reference
    const previousLessons = (Array.isArray(body.previousLessons) ? body.previousLessons : []).slice(-20).map((p) => ({ id: String(p?.id ?? ''), title: String(p?.title ?? '') }))
    return startJob({ id: randomUUID(), type: 'lesson', profile, lesson, goal, previousLessons, status: 'running', phase: '준비 중', startedAt: Date.now() }, runLesson)
  },

  /** 보호자가 👍/👎와 한마디로 직접 훈련 — 에이전트가 스킬을 고치고 보호자 기준을 기억한다 */
  'POST /api/lessons/feedback': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    const { lesson, grade, verdict, comment, guardianTitle } = body
    if (!lesson?.title || !['good', 'bad'].includes(verdict)) throw new HttpError(400, '평가(👍/👎)와 수업 정보가 필요해요')
    if (!/^omh-[a-z0-9-]+$/.test(String(lesson.skillName ?? ''))) throw new HttpError(400, '스킬 이름이 올바르지 않아요')
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 가르쳐 주세요')
    const out = await trainFromFeedback({ profile, lesson, grade, verdict, comment, guardianTitle })
    spend('feedback', out.tokens, `보호자 피드백 · ${lesson.title}`)
    if (out.ok) addNews([{ icon: '🧑‍🏫', profile, text: `${josa(residentName(profile), '이', '가')} 보호자 피드백을 반영해 "${lesson.title}" 스킬을 다듬었어요.` }])
    return out
  },

  /** ⚡ 체력: 실제 사용 한도 + 오늘 쓴 양 + 일의 종류별 평균 */
  'GET /api/stamina': async ({ url }) => {
    const profile = residentFrom(url)
    const account = await accountStamina(profile, { fresh: url.searchParams.get('fresh') === '1' })
    const today = ledgerToday()
    const byKind = {}
    for (const r of today.runs ?? []) {
      const label = String(r.label ?? '')
      const kind = r.kind === 'lesson' ? (label.includes('📮') ? 'work' : label.includes('📊') ? 'exam' : 'lesson') : r.kind
      byKind[kind] = (byKind[kind] ?? 0) + r.tokens
    }
    return { account, today: { tokens: today.tokens, byKind }, stats: ledgerStats(14), tiredAt: TIRED_AT, villageReserve: VILLAGE_RESERVE }
  },

  /** 🏘️ 살아 있는 마을: 온톨로지(장소·주민·NPC·사건) + 로컬 학생 두뇌 (ChatGPT 한도를 쓰지 않는다) */
  'GET /api/world': async () => ({ ...(await currentWorld()), brain: await brainStatus() }),

  'POST /api/world/chatter': async ({ body }) => {
    try {
      return await chatter(String(body.a ?? ''), String(body.b ?? ''), await currentWorld())
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/world/talk': async ({ body }) => {
    try {
      return await greet(String(body.target ?? ''), await currentWorld(), String(body.guardianTitle ?? '보호자'))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/world/brain': async ({ body }) => {
    saveBrainSettings(body)
    return brainStatus()
  },

  /** 🕊️ 전령 — 받는곳 폴더에 떨어뜨린 일을 가장 잘하는 주민이 맡고, 결과함으로 배달한다 */
  'GET /api/courier': async () => {
    await scanInbox().catch(() => null)
    return courierInfo()
  },

  'POST /api/courier/scan': async () => {
    await scanInbox().catch((error) => {
      throw new HttpError(500, `받는곳을 살펴보지 못했어요: ${error.message}`)
    })
    return courierInfo()
  },

  /** 🎨🔊 로컬 미디어 — 이 컴퓨터의 그림·목소리 모델 (사용 한도를 쓰지 않는다) */
  'GET /api/media': async () => mediaStatus(),

  /** 주민(격리된 컨테이너)이 열쇠로 부르는 창구 — 결과는 그 작업 폴더에만 쓴다 */
  'POST /api/media/speak': async ({ body }) => {
    let key
    try {
      key = useKey(body.key)
      const r = await speak({ text: body.text, voice: body.voice, dir: key.dir, name: String(body.name ?? 'voice.wav'), speed: body.speed, lang: body.lang })
      return { ok: true, file: basename(r.file), seconds: r.seconds, took: r.took, voice: r.voice }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/media/draw': async ({ body }) => {
    let key
    try {
      key = useKey(body.key)
      const r = await draw({ prompt: body.prompt, dir: key.dir, name: String(body.name ?? 'image.png'), steps: body.steps, size: body.size, shape: body.shape, seed: body.seed })
      return { ok: true, file: basename(r.file), took: r.took, seed: r.seed, size: `${r.width}x${r.height}`, prompt: r.prompt, ...(r.notes.length ? { notes: r.notes } : {}) }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 🎬 컷 그림들을 스토리보드 한 장으로 묶기 (로컬 Pillow, 몇 초) */
  'POST /api/media/sheet': async ({ body }) => {
    try {
      const key = useKey(body.key)
      const r = await sheet({ shots: body.shots, title: body.title, columns: body.columns, dir: key.dir, name: String(body.name ?? 'storyboard.png') })
      return { ok: true, file: basename(r.file), shots: r.shots, took: r.took }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/media/video': async ({ body }) => {
    try {
      const key = useKey(body.key)
      const r = await render({ scenes: body.scenes, dir: key.dir, name: String(body.name ?? 'video.mp4') })
      return { ok: true, file: basename(r.file), seconds: r.seconds, scenes: r.scenes, took: r.took }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 📅 일과표 — 한 주를 짜면 주민이 요일마다 알아서 지낸다 */
  'GET /api/schedule': async ({ url }) => scheduleInfo(residentFrom(url)),
  'POST /api/schedule': async ({ url, body }) => updateWeek(residentFrom(url, body), body),

  /** 🌱 취미 창작 — 주민이 매일 스스로 만드는 작은 작품 (로컬 두뇌·그림·목소리·영상, 한도 0) */
  'GET /api/hobby': async () => ({
    settings: hobbySettings(),
    busy: hobbyBusy(),
    media: mediaStatus(),
    works: residentProfiles()
      .flatMap((p) => hobbyWorks(p, 12))
      .sort((a, b) => b.at - a.at)
      .slice(0, 30),
  }),

  'POST /api/hobby/settings': async ({ body }) => ({ settings: saveHobbySettings(body) }),

  /** 지금 하나 만들어 보기 — 몇 분 걸려서 바로 돌려주고 뒤에서 만든다 */
  'POST /api/hobby/run': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (hobbyBusy()) throw new HttpError(409, '다른 취미 작품을 만드는 중이에요')
    void makeHobby(profile, { format: body.format }).catch((error) => addNews([{ icon: '🌱', profile, text: `${josa(residentName(profile), '이', '가')} 취미 작품을 끝내지 못했어요: ${error.message}` }]))
    return { started: true }
  },

  'GET /api/hobby/file': async ({ url }) => {
    const profile = residentFrom(url)
    let full
    try {
      full = hobbyFile(profile, String(url.searchParams.get('folder') ?? ''), String(url.searchParams.get('name') ?? ''))
    } catch (error) {
      throw new HttpError(404, error.message)
    }
    const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4' }[extname(full).toLowerCase()]
    if (!type) throw new HttpError(400, '열 수 없는 파일이에요')
    return { __raw: { type, buffer: readFileSync(full) } }
  },

  /** 🏭 공방 — 작업대를 놓는 순서가 곧 작업 순서 (꾸미기는 공짜, 돌릴 때만 한도를 쓴다) */
  'GET /api/studio': async () => studioInfo(),

  'POST /api/studio/place': async ({ body }) => {
    try {
      return placeItem({
        id: body.id ? String(body.id) : undefined,
        type: body.type ? String(body.type) : undefined,
        x: body.x != null ? Number(body.x) : undefined,
        y: body.y != null ? Number(body.y) : undefined,
        profile: body.profile === undefined ? undefined : body.profile ? String(body.profile) : null,
      })
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/studio/remove': async ({ body }) => {
    try {
      return removeItem(String(body.id ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/studio/hang': async ({ body }) => {
    try {
      return body.frameId ? unhang(String(body.frameId)) : hangOnWall(String(body.basketId ?? ''), String(body.file ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/studio/basket/remove': async ({ body }) => {
    try {
      return removeFromBasket(String(body.basketId ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 의뢰 폴더 안의 그림 (결과 바구니·벽 액자에서 쓴다) */
  'GET /api/village/image': async ({ url }) => {
    const quest = String(url.searchParams.get('quest') ?? '')
    const name = String(url.searchParams.get('name') ?? '')
    if (!/^[\w-]+$/.test(quest) || !/^[\w.-]+$/.test(name)) throw new HttpError(400, '잘못된 파일 경로예요')
    const base = questDir(quest)
    return serveImage(resolve(base, name), base)
  },

  /** 의뢰 폴더 안의 목소리·영상 (결과 바구니에서 바로 듣고 본다) */
  'GET /api/village/media': async ({ url }) => {
    const quest = String(url.searchParams.get('quest') ?? '')
    const name = String(url.searchParams.get('name') ?? '')
    if (!/^[\w-]+$/.test(quest) || !/^[\w.-]+$/.test(name)) throw new HttpError(400, '잘못된 파일 경로예요')
    const type = { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4' }[extname(name).toLowerCase()]
    const base = questDir(quest)
    const full = resolve(base, name)
    if (!type || !full.startsWith(base + sep) || !existsSync(full) || !statSync(full).isFile()) throw new HttpError(404, '파일을 찾을 수 없어요')
    if (statSync(full).size > 150_000_000) throw new HttpError(413, '파일이 너무 커요')
    return { __raw: { type, buffer: readFileSync(full) } }
  },

  'POST /api/studio/run': async ({ body }) => {
    let quest
    try {
      quest = buildQuest(lineToQuest(body))
    } catch (error) {
      throw error instanceof HttpError ? error : new HttpError(400, error.message)
    }
    const started = startQuestJob(quest)
    addNews([{ icon: '🏭', questId: quest.id, text: `공방에서 "${quest.title}" 작업이 시작됐어요 (${quest.steps.length}단계).` }])
    return { ...started, quest, ...studioInfo() }
  },

  /** 🙋 주민이 먼저 제안한 일 — 무엇을 제안할지는 진짜 상태가 정하고, 실행은 보호자 승인으로만 */
  'GET /api/proposals': async () => proposalList(),

  'POST /api/proposals/refresh': async () => {
    await refreshProposals().catch(() => null)
    return proposalList()
  },

  'POST /api/proposals/decide': async ({ body }) => {
    let p
    try {
      p = decideProposal(String(body.id ?? ''), String(body.action ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
    if (p.status !== 'approved') return { ...proposalList(), started: null }
    try {
      if (p.kind === 'exam') {
        const lesson = examLesson(p.domain, null)
        if (!lesson) throw new HttpError(400, '알 수 없는 시험 분야예요')
        const started = startJob({ id: randomUUID(), type: 'lesson', profile: p.profile, lesson, goal: null, previousLessons: [], status: 'running', phase: '준비 중', startedAt: Date.now() }, runLesson)
        addNews([{ icon: '🙋', profile: p.profile, text: `${josa(residentName(p.profile), '이', '가')} 스스로 청해서 ${josa(lesson.title, '을', '를')} 시작했어요.` }])
        return { ...proposalList(), started: { kind: 'exam', jobId: started.jobId, title: lesson.title } }
      }
      if (p.kind === 'learning') {
        const started = await startLearning(p.profile, p.domain)
        if (started.skipped) throw new HttpError(409, started.skipped)
        addNews([{ icon: '🙋', profile: p.profile, text: `${josa(residentName(p.profile), '이', '가')} 스스로 청해서 연습을 시작했어요.` }])
        return { ...proposalList(), started: { kind: 'learning', jobId: started.jobId } }
      }
      if (p.kind === 'share') {
        const r = await shareSkill(p.from, p.cycleId, p.profile)
        markProposalDone(p.id, `${josa(r.skillName, '을', '를')} 배웠어요`)
        addNews([{ icon: '🎓', profile: p.profile, text: `${josa(residentName(p.profile), '이', '가')} ${residentName(p.from)}에게 ${josa(r.skillName, '을', '를')} 배웠어요.` }])
        return { ...proposalList(), started: { kind: 'share', skillName: r.skillName } }
      }
      if (p.kind === 'courier') {
        const taken = takeRequest(p.requestId)
        const started = startJob(
          { id: randomUUID(), type: 'lesson', profile: taken.profile, lesson: taken.lesson, courierId: taken.req.id, status: 'running', phase: '준비 중', startedAt: Date.now() },
          runLesson,
        )
        markRunning(taken.req.id, started.jobId)
        addNews([{ icon: '🙋', profile: taken.profile, text: `${josa(residentName(taken.profile), '이', '가')} 먼저 나서서 "${taken.lesson.title}"${particle(taken.lesson.title, '을', '를')} 맡았어요.` }])
        return { ...proposalList(), started: { kind: 'courier', jobId: started.jobId, title: taken.lesson.title } }
      }
      throw new HttpError(400, '알 수 없는 제안이에요')
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(400, error.message)
    }
  },

  /**
   * 📣 부르기 — "@미르 포스터 하나 그려줘". 이름을 찍어 부른 것 자체가 보호자의 승인이라 바로 시작한다
   * (다른 일이 돌아가는 중이면 전령 받는곳에서 기다린다). 폰에서도 같은 길.
   */
  'POST /api/summon': async ({ body }) => {
    const s = parseSummon(body.text)
    if (!s) throw new HttpError(400, '누구를 부를지 "@이름 할 일" 모양으로 적어 주세요. 예: @미르 포스터 하나 그려줘')
    if (!s.profile) throw new HttpError(400, `"${s.name}"${josa(s.name, '이라는', '라는').slice(s.name.length)} 주민은 없어요`)
    if (!residentInfo(s.profile).loggedIn) throw new HttpError(400, `${josa(s.name, '은', '는')} 아직 두뇌 로그인이 안 됐어요`)
    if (s.rest.length < 2) throw new HttpError(400, '무슨 일을 시킬지 적어 주세요')
    const info = await dropNote(s.rest, { from: body.from === 'phone' ? '폰' : '화면', profile: s.profile })
    const req = info.request
    if (!req) throw new HttpError(500, '부탁을 받는곳에 올리지 못했어요')
    if (runningJob()) {
      addNews([{ icon: '📣', profile: s.profile, text: `${josa(s.name, '이', '가')} 부름을 받았어요: "${req.title}" (다른 일이 끝나면 시작해요).` }])
      return { queued: true, request: req, name: s.name }
    }
    const taken = takeRequest(req.id)
    const started = startJob(
      { id: randomUUID(), type: 'lesson', profile: taken.profile, lesson: taken.lesson, courierId: taken.req.id, status: 'running', phase: '준비 중', startedAt: Date.now() },
      runLesson,
    )
    markRunning(taken.req.id, started.jobId)
    addNews([{ icon: '📣', profile: s.profile, text: `${josa(s.name, '이', '가')} 부름을 받고 "${taken.lesson.title}"${particle(taken.lesson.title, '을', '를')} 시작했어요.` }])
    return { started: true, jobId: started.jobId, request: req, name: s.name }
  },

  /** 폴더를 거치지 않고 화면·폰에서 바로 던지기 */
  'POST /api/courier/drop': async ({ body }) => {
    try {
      return await dropNote(String(body.text ?? ''), { from: body.from === 'phone' ? '폰' : '화면' })
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/courier/approve': async ({ body }) => {
    let taken
    try {
      taken = takeRequest(String(body.id ?? ''), { profile: body.profile && isResident(body.profile) ? String(body.profile) : undefined })
    } catch (error) {
      throw new HttpError(400, error.message)
    }
    const started = startJob(
      { id: randomUUID(), type: 'lesson', profile: taken.profile, lesson: taken.lesson, courierId: taken.req.id, status: 'running', phase: '준비 중', startedAt: Date.now() },
      runLesson,
    )
    markRunning(taken.req.id, started.jobId)
    addNews([{ icon: '🕊️', profile: taken.profile, text: `${josa(residentName(taken.profile), '이', '가')} 전령으로 온 일 "${taken.lesson.title}"${particle(taken.lesson.title, '을', '를')} 맡았어요.` }])
    return { ...started, ...courierInfo() }
  },

  /** 정기적으로 맡기는 일 — 정해 둔 시간이 되면 스스로 시작한다 (체력이 넉넉할 때만) */
  'POST /api/courier/duty': async ({ body }) => {
    try {
      if (body.id) return updateDuty(String(body.id), { enabled: body.enabled, remove: body.remove === true })
      return await addDuty({
        task: String(body.task ?? ''),
        everyDays: Number(body.everyDays) === 7 ? 7 : 1,
        hour: Number(body.hour),
        profile: body.profile && isResident(body.profile) ? String(body.profile) : undefined,
      })
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/courier/decline': async ({ body }) => {
    try {
      return declineRequest(String(body.id ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/courier/settings': async ({ body }) => {
    courierSettings(body)
    return courierInfo()
  },

  'POST /api/courier/reveal': async ({ body }) => {
    ensureCourier()
    return reveal(body?.which === 'outbox' ? OUTBOX_DIR : INBOX_DIR)
  },

  /** 💬 대화 라우팅 — 가벼운 수다를 이 컴퓨터의 두뇌가 받을지 */
  'GET /api/chat/routing': async () => ({ ...routingSettings(), brain: await brainStatus() }),
  'POST /api/chat/routing': async ({ body }) => ({ ...saveRouting(body), brain: await brainStatus() }),

  /** 📔 하루 정리: 아침 계획·밤 성찰(로컬, 토큰 0) → 기억 후보 → 보호자 승인 → 진짜 기억 */
  'GET /api/diary': async ({ url }) => diaryInfo(residentFrom(url)),

  /** 마을 화면이 주기적으로 부른다. 필요한 주민이 없으면 아무것도 하지 않는다 */
  'POST /api/diary/tick': async ({ body }) => {
    try {
      return await runDaily(body?.profile && body?.kind ? { profile: String(body.profile), kind: String(body.kind) } : {})
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/diary/decide': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    try {
      return proposalAction(profile, { id: String(body.id ?? ''), action: String(body.action ?? ''), text: body.text })
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 마을에서 친구 스킬을 알게 된 "배우고 싶어요" — 보호자가 승인하면 🎓 가르치기로 이어진다 */
  'POST /api/diary/wish': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    let wish
    try {
      wish = wishAction(profile, { cycleId: String(body.cycleId ?? ''), action: String(body.action ?? '') })
    } catch (error) {
      throw new HttpError(400, error.message)
    }
    if (wish.status !== 'approved') return { ...diaryInfo(profile), taught: null }
    try {
      const r = await shareSkill(wish.from, wish.cycleId, profile)
      addNews([{ icon: '🎓', profile, text: `${josa(residentName(profile), '이', '가')} ${residentName(wish.from)}에게 ${josa(r.skillName, '을', '를')} 배웠어요.` }])
      return { ...diaryInfo(profile), taught: r }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 선생님(클라우드 집사)이 오늘 기억 후보를 사실과 대조해 다듬는다 — 보호자가 누를 때만, 체력이 있을 때만 */
  'POST /api/diary/teacher': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    const s = await accountStamina(profile, { fresh: true }).catch(() => null)
    if (s?.available && s.stamina != null && s.stamina < TEACHER_MIN_STAMINA) {
      throw new HttpError(409, `체력이 ${s.stamina}%라 선생님 검토는 쉬어 가요 (${TEACHER_MIN_STAMINA}% 이상일 때만).`)
    }
    try {
      return await teacherReview(profile)
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 🔁 자율 학습: 스스로 약점 찾기 → 연습 → 채점 돌아보기 → 같은 시험으로 검증 → 발전만 남기기 */
  'GET /api/learning': async ({ url }) => {
    const profile = residentFrom(url)
    const running = runningJob()
    const schedule = getSchedule()
    return {
      ...learningInfo(profile),
      village: { enabled: schedule.enabled, wakeTimes: schedule.wakeTimes },
      running: running?.type === 'learning' && running.profile === profile ? { id: running.id, phase: running.phase, startedAt: running.startedAt } : null,
    }
  },

  'POST /api/learning/settings': async ({ url, body }) => updateLearning(residentFrom(url, body), body),

  'POST /api/learning/run': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (!residentInfo(profile).loggedIn) throw new HttpError(400, `${josa(residentName(profile), '은', '는')} 아직 두뇌 로그인이 안 됐어요`)
    const domain = body.domain && EXAMS[body.domain] ? String(body.domain) : null
    const started = await startLearning(profile, domain)
    if (started.skipped) throw new HttpError(409, started.skipped)
    addNews([{ icon: '🔁', profile, text: `${josa(residentName(profile), '이', '가')} 스스로 연습을 시작했어요.` }])
    return started
  },

  'POST /api/learning/share': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    try {
      const r = await shareSkill(profile, String(body.cycleId ?? ''), String(body.to ?? ''))
      addNews([{ icon: '🎓', profile: r.to, text: `${josa(residentName(profile), '이', '가')} 발전이 확인된 스킬 "${r.skillName}"${particle(r.skillName, '을', '를')} ${r.toName}에게 가르쳤어요.` }])
      return r
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 🧹 스킬 정리 · 📐 호출 무게 */
  'GET /api/costs': async ({ url }) => {
    try {
      return await skillCleanup(residentFrom(url))
    } catch (error) {
      throw new HttpError(500, error.message)
    }
  },

  'POST /api/costs/merge': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 정리해 주세요')
    try {
      const out = await mergeSkills(profile, String(body.keep ?? ''), String(body.drop ?? ''))
      spend('skills', out.tokens, `${residentName(profile)} · 스킬 합치기`)
      if (out.ok) addNews([{ icon: '🧹', profile, text: `${josa(residentName(profile), '이', '가')} 비슷한 스킬 "${body.drop}"${particle(body.drop, '을', '를')} "${body.keep}"에 합쳤어요.` }])
      return { ...out, cleanup: await skillCleanup(profile) }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 📊 분야별 고정 시험지 — 문제는 브릿지가 정한다 (화면에서 바꿀 수 없다) */
  'GET /api/exams': async () => ({ brains: BRAINS, exams: Object.entries(EXAMS).map(([domain, e]) => ({ domain, version: e.version, title: e.title, task: e.task })) }),

  'POST /api/exams': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    const model = body.model ? String(body.model) : null
    if (model && (!BRAINS.includes(model) || residentInfo(profile).provider !== 'openai-codex')) throw new HttpError(400, '비교할 수 없는 두뇌예요')
    const lesson = examLesson(String(body.domain ?? ''), model && model !== residentInfo(profile).model ? model : null)
    if (!lesson) throw new HttpError(400, '알 수 없는 시험 분야예요')
    if (!residentInfo(profile).loggedIn) throw new HttpError(400, `${josa(residentName(profile), '은', '는')} 아직 두뇌 로그인이 안 됐어요`)
    const started = startJob({ id: randomUUID(), type: 'lesson', profile, lesson, goal: null, previousLessons: [], status: 'running', phase: '준비 중', startedAt: Date.now() }, runLesson)
    return { ...started, lesson }
  },

  /** 📱 폰에서 보기 — 설정은 이 컴퓨터(로컬 창구)에서만 (폰 창구에서는 막힌다) */
  'GET /api/remote': async () => remoteInfo(),

  'POST /api/remote': async ({ body }) => {
    try {
      return await setRemoteEnabled(body.enable === true, handleApi)
    } catch (error) {
      throw new HttpError(500, error.message)
    }
  },

  'POST /api/remote/pin': async () => remoteRotatePin(),

  'POST /api/remote/revoke': async ({ body }) => remoteRevoke(body.id === 'all' ? 'all' : String(body.id ?? '')),

  /** 🔍 검토함: 에이전트가 스스로 남긴 기억·스킬 확인 · 고치기 · 지우기 · 보관 · 되돌리기 */
  'GET /api/review': async ({ url }) => reviewInbox(residentFrom(url)),

  'GET /api/review/skill': async ({ url }) => {
    try {
      return { text: await reviewSkillText(residentFrom(url), String(url.searchParams.get('name') ?? '')) }
    } catch (error) {
      throw new HttpError(404, error.message)
    }
  },

  'POST /api/review': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 검토해 주세요')
    try {
      await reviewAction(profile, body)
    } catch (error) {
      throw new HttpError(400, error.message)
    }
    return reviewInbox(profile)
  },

  /** 통과한 수업의 재시험 문제 (같은 스킬, 다른 주제) */
  'POST /api/lessons/retest': async ({ body }) => {
    const { lesson, goal } = body
    if (!lesson?.task || !lesson?.domain || !/^omh-[a-z0-9-]+$/.test(String(lesson.skillName ?? ''))) throw new HttpError(400, '재시험할 수업 정보가 없어요')
    const out = await planRetest({ lesson, goal })
    spend('butler', out.tokens, `재시험 출제 · ${lesson.title}`)
    if (!out.lesson) throw new HttpError(502, out.error)
    return out.lesson
  },

  /** 수업 결과물 — 경로를 찾아가지 않고 화면에서 바로 본다 */
  'GET /api/lessons/files': async ({ url }) => {
    const dir = lessonFolder(url)
    return { folder: dir, files: listFiles(dir) }
  },

  'GET /api/lessons/file': async ({ url }) => {
    const dir = lessonFolder(url)
    const name = url.searchParams.get('name') ?? ''
    const full = resolve(dir, name)
    if (!full.startsWith(dir + sep) || !existsSync(full) || !statSync(full).isFile()) throw new HttpError(404, '파일을 찾을 수 없어요')
    if (statSync(full).size > 300_000) throw new HttpError(413, '파일이 커서 화면에 다 보여줄 수 없어요. 폴더에서 열어 주세요.')
    return { name, text: readFileSync(full, 'utf8') }
  },

  'POST /api/lessons/reveal': async ({ url, body }) => reveal(lessonFolder(url, body)),

  /** 📄 완성본 문서(HTML·PDF) 그대로 보기 — 스크립트는 실행되지 않고, 문서 안에 품은 그림만 보인다 */
  'GET /api/lessons/doc': async ({ url }) => {
    const dir = lessonFolder(url)
    const name = url.searchParams.get('name') ?? ''
    const full = resolve(dir, name)
    const type = { '.html': 'text/html; charset=utf-8', '.pdf': 'application/pdf' }[extname(full).toLowerCase()]
    if (!full.startsWith(dir + sep) || !type || !basename(full).startsWith(FINAL_PREFIX) || !existsSync(full) || !statSync(full).isFile()) throw new HttpError(404, '완성본을 찾을 수 없어요')
    if (statSync(full).size > 40_000_000) throw new HttpError(413, '문서가 너무 커요. 폴더에서 열어 주세요.')
    // PDF는 브라우저의 PDF 보기가 열어야 해서 내용 보안 머리말을 붙이지 않는다 (PDF 안에서는 스크립트가 돌지 않는다)
    return { __raw: { type, buffer: readFileSync(full), csp: type.startsWith('text/html') ? "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:" : false } }
  },

  /** 완성본을 이 맥의 기본 앱으로 연다 (PDF는 미리보기, HTML은 브라우저) */
  'POST /api/lessons/open': async ({ url, body }) => {
    const dir = lessonFolder(url, body)
    const full = resolve(dir, String(body?.name ?? ''))
    if (!full.startsWith(dir + sep) || !basename(full).startsWith(FINAL_PREFIX) || !existsSync(full)) throw new HttpError(404, '완성본을 찾을 수 없어요')
    return reveal(full)
  },

  /** 📄 예전 결과물도 완성본으로 — 이미 있는 글을 문서로 만들 뿐이라 한도를 쓰지 않는다 */
  'POST /api/lessons/finish': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    const dir = lessonFolder(url, body)
    const final = await finishDeliverable(dir, { author: residentName(profile), kind: '결과물', fallbackTitle: String(body?.title ?? '').slice(0, 80) })
    if (!final) throw new HttpError(422, '문서로 만들 글(.md)이 없어요')
    return { final, files: listFiles(dir) }
  },

  /** 결과물 그림 보기 (SVG는 스크립트 실행 금지 헤더와 함께) */
  'GET /api/lessons/image': async ({ url }) => {
    const dir = lessonFolder(url)
    return serveImage(resolve(dir, url.searchParams.get('name') ?? ''), dir)
  },

  /** 작품실: 주민이 그린 모든 그림 + 전시 여부 */
  'GET /api/gallery': async ({ url }) => {
    const profile = residentFrom(url)
    const featured = readGallery()[profile] ?? {}
    return {
      items: galleryItems(profile).map((i) => ({ ...i, featured: !!featured[i.id], featuredAt: featured[i.id]?.at ?? null, title: featured[i.id]?.title ?? '' })),
    }
  },

  'GET /api/gallery/image': async ({ url }) => {
    const { base, full } = artworkPath(residentFrom(url), url.searchParams.get('id'))
    return serveImage(full, base)
  },

  /** 작품 전시하기/내리기 (전시 기록만 남기고 그림 파일은 건드리지 않는다) */
  'POST /api/gallery/feature': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    artworkPath(profile, body.id)
    const all = readGallery()
    const mine = { ...(all[profile] ?? {}) }
    if (body.featured === false) delete mine[body.id]
    else mine[body.id] = { title: String(body.title ?? '').slice(0, 40), at: mine[body.id]?.at ?? Date.now() }
    all[profile] = mine
    writeGallery(all)
    return { ok: true }
  },

  'POST /api/gallery/reveal': async ({ url, body }) => {
    const { full } = artworkPath(residentFrom(url, body), body.id)
    if (process.platform !== 'darwin') throw new HttpError(501, 'Finder 열기는 macOS에서만 지원해요')
    spawn('open', ['-R', full], { detached: true, stdio: 'ignore' }).unref()
    return { ok: true }
  },

  /** 주민 한 명에게만 AI 그림 도구 켜기/끄기 (보호자 확인 후 화면에서 호출) */
  'POST /api/residents/image': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 바꿔 주세요')
    try {
      const info = await setImageTool(profile, body.enable === true)
      addNews([{ icon: '🎨', profile, text: `${josa(residentName(profile), '이', '가')} ${info.imageEnabled ? 'AI 그림 도구를 쓸 수 있게 됐어요' : 'AI 그림 도구를 내려놓았어요'}.` }])
      return info
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 🧭 Jev 길잡이 — 켜짐 여부와 오늘 물어본 횟수·비용 */
  'GET /api/jev': async () => jevStatus(),
  'POST /api/jev': async ({ body }) => saveJev(body),

  /** 🧾 활동 기록과 지금 하는 일 · 🛑 비상 정지 상태 */
  'GET /api/activity': async ({ url }) => {
    const profile = url.searchParams.get('profile')
    const names = Object.fromEntries([...residentProfiles(), BUTLER_PROFILE].map((p) => [p, p === BUTLER_PROFILE ? '집사' : residentName(p)]))
    return {
      halt: haltState(),
      now: runningNow().map((r) => ({ ...r, name: names[r.profile] ?? r.profile })),
      items: listActivity({ profile: profile && isResident(profile) ? profile : undefined, limit: Math.min(200, Number(url.searchParams.get('limit')) || 60) }).map((e) => ({ ...e, name: names[e.profile] ?? e.profile })),
    }
  },

  /** 🛑 비상 정지 — 하던 일을 모두 끄고, 다시 시작을 누를 때까지 아무 일도 시작하지 않는다 (폰에서도 누를 수 있다) */
  'POST /api/halt': async ({ body }) => {
    const on = body?.on !== false
    const before = haltState()
    const state = setHalt(on, [...residentProfiles(), BUTLER_PROFILE])
    if (on && !before.halted) addNews([{ icon: '🛑', text: `보호자가 비상 정지를 눌렀어요. 하던 일 ${state.stopped}개를 멈췄고, 다시 시작을 누를 때까지 아무 일도 하지 않아요.` }])
    if (!on && before.halted) addNews([{ icon: '▶️', text: '보호자가 다시 시작을 눌렀어요. 주민들이 다시 일할 수 있어요.' }])
    return { halt: state, now: runningNow() }
  },

  /** 한 주민이 하던 일만 멈춘다 (정지 표시는 켜지 않는다) */
  'POST /api/halt/one': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    return { stopped: killRunning(profile), now: runningNow() }
  },

  /** 🧠 두뇌 바꾸기 — 고를 수 있는 두뇌와 지금 두뇌 (ChatGPT 로그인 · OpenRouter 크레딧) */
  'GET /api/residents/brain': async ({ url }) => brainInfo(residentFrom(url, {})),
  'POST /api/residents/brain': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 바꿔 주세요')
    try {
      const before = residentInfo(profile)
      const info = await setBrain(profile, String(body?.model ?? ''), BRAINS)
      forgetStamina(profile)
      const label = BRAIN_INFO[info.model]?.label ?? OR_BRAINS.find((o) => o.id === info.model)?.label ?? info.model
      if (before.model !== info.model || before.provider !== info.provider) addNews([{ icon: '🧠', profile, text: `${josa(residentName(profile), '이', '가')} 새 두뇌 ${josa(label, '으로', '로')} 생각하기 시작했어요.` }])
      return brainInfo(profile)
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 🏆 대회 — 주민들이 같은 실력 시험으로 겨룬다 */
  'GET /api/contest': async () => contestInfo(),
  'POST /api/contest/start': async ({ body }) => startContest(body),

  /** 🎓 독립 — 다 큰 주민에게 이 컴퓨터의 진짜 폴더(일터)와 터미널 이름을 준다. 바꾸는 건 이 컴퓨터에서만 */
  'GET /api/life': async ({ url }) => withTrust(residentFrom(url, {}), lifeInfo(residentFrom(url, {}))),
  'POST /api/life/choose': async ({ url, body }) => chooseFolder(residentName(residentFrom(url, body))),
  'POST /api/life/workplace': async ({ url, body }) => lifeChange(residentFrom(url, body), (p) => addWorkplace(p, SHARED, { path: body?.path, mode: body?.mode, canWrite: trustOf(p).can.write }), (i, p) => `${josa(residentName(p), '이', '가')} 새 일터를 얻었어요: "${i.workplaces.at(-1)?.name}"`),
  'POST /api/life/workplace/create': async ({ url, body }) => lifeChange(residentFrom(url, body), (p) => createWorkplace(p, SHARED, { name: body?.name, owner: residentName(p), canWrite: trustOf(p).can.write }), (i, p) => `${josa(residentName(p), '이', '가')} 새 일터를 얻었어요: "${i.workplaces.at(-1)?.name}"`),
  'POST /api/life/workplace/note': async ({ url, body }) => {
    try {
      return setWorkplaceNote(residentFrom(url, body), String(body?.id ?? ''), body?.note)
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },
  'POST /api/life/workplace/import': async ({ url, body }) => {
    try {
      return importStudies(residentFrom(url, body), String(body?.id ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },
  'POST /api/life/workplace/reveal': async ({ url, body }) => {
    try {
      return await revealWorkplace(residentFrom(url, body), String(body?.id ?? ''))
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },
  'POST /api/life/workplace/remove': async ({ url, body }) => lifeChange(residentFrom(url, body), (p) => removeWorkplace(p, SHARED, String(body?.id ?? ''))),
  'POST /api/life/workplace/mode': async ({ url, body }) => lifeChange(residentFrom(url, body), (p) => setWorkplaceMode(p, SHARED, String(body?.id ?? ''), body?.mode, { canWrite: trustOf(p).can.write })),
  'POST /api/life/alias': async ({ url, body }) => lifeChange(residentFrom(url, body), (p) => setAlias(p, body?.name ? String(body.name) : null), (i, p) => (i.alias ? `${josa(residentName(p), '은', '는')} 이제 터미널에서 "${i.alias}"${particle(i.alias, '이라고', '라고')} 부르면 와요.` : null)),

  /** 🌐 OpenRouter 지갑 — 열쇠 상태(값은 주지 않는다) · 오늘 쓴 돈 · 하루 예산 */
  'GET /api/openrouter': async ({ url }) => wallet({ fresh: url.searchParams.get('fresh') === '1' }),
  'POST /api/openrouter': async ({ body }) => {
    saveSettings({ dailyBudget: body?.dailyBudget })
    return wallet({ fresh: true })
  },

  'POST /api/village/reveal': async ({ body }) => {
    const id = String(body?.quest ?? '')
    if (!/^[\w-]+$/.test(id) || !existsSync(questDir(id))) throw new HttpError(404, '의뢰 폴더를 찾을 수 없어요')
    return reveal(questDir(id))
  },

  'GET /api/jobs': async ({ url }) => {
    const id = url.searchParams.get('id') ?? ''
    const job = jobs.get(id) ?? loadJob(id)
    if (!job) throw new HttpError(404, '기록을 찾을 수 없어요')
    const { before: _before, ...rest } = job
    return { ...rest, elapsedMs: (job.finishedAt ?? Date.now()) - job.startedAt, ...(job.status === 'running' ? { live: liveOf(job) } : {}) }
  },

  /** 성장 상태로 만든 성격·말투를 SOUL.md에 반영 (기억·스킬은 에이전트가 스스로 쌓는다) */
  'POST /api/soul': async ({ url, body }) => {
    const profile = residentFrom(url, body)
    if (typeof body.content !== 'string' || body.content.length > 8000) throw new HttpError(400, 'SOUL 내용이 올바르지 않아요')
    const file = join(profileDir(profile), 'SOUL.md')
    const current = readText(file)
    const base = current.includes(SOUL_MARK) ? current.slice(0, current.indexOf(SOUL_MARK)).trimEnd() : current.trimEnd()
    writeFileSync(file, `${base}\n\n${SOUL_MARK}\n${body.content.trim()}\n`)
    return { ok: true }
  },

  // ── 마을 ──
  'GET /api/village': async () => ({
    residents: residentProfiles().map(residentInfo),
    news: news(),
    roles: Object.fromEntries(Object.entries(QUEST_ROLES).map(([k, r]) => [k, { label: r.label, icon: r.icon }])),
    depths: Object.fromEntries(Object.entries(RESEARCH_DEPTHS).map(([k, d]) => [k, { label: d.label, icon: d.icon, estimate: d.estimate }])),
    running: runningJob() ? { id: runningJob().id, type: runningJob().type } : null,
  }),

  'POST /api/residents': async () => {
    if (runningJob()) throw new HttpError(409, '수업이나 의뢰가 끝난 뒤에 새 주민을 맞이해 주세요')
    return createResident()
  },

  'POST /api/residents/meta': async ({ url, body }) => saveMeta(residentFrom(url, body), body),

  /** 지금 바로 맡기기 */
  'POST /api/village/quests': async ({ body }) => {
    const quest = buildQuest(body)
    const started = startQuestJob(quest)
    addNews([{ icon: '📜', questId: quest.id, text: `마을 게시판에 새 의뢰 "${quest.title}"${depthNote(quest)}가 붙었어요.` }])
    return started
  },

  'GET /api/village/file': async ({ url }) => {
    try {
      return { text: readQuestFile(url.searchParams.get('quest') ?? '', url.searchParams.get('name') ?? '') }
    } catch (error) {
      throw new HttpError(404, error.message)
    }
  },

  // ── 마을 시간 ──
  'GET /api/village/time': async () => {
    const today = ledgerToday()
    return {
      schedule: getSchedule(),
      today: { tokens: today.tokens, runs: today.runs.slice(-20) },
      nextWake: nextWake(),
      board: listBoard(),
      estimates: STEP_ESTIMATE,
      diaryEstimate: diaryEstimate(),
    }
  },

  'POST /api/village/time': async ({ body }) => {
    try {
      return { schedule: updateSchedule(body) }
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  /** 보호자가 마을을 지금 깨우기 */
  'POST /api/village/tick': async () => villageTick('manual', hhmm()),

  /** 게시판에 붙이기 — 다음 마을 시간에 주민들이 처리 */
  'POST /api/village/board': async ({ body }) => {
    const quest = buildQuest(body)
    const item = postToBoard({ ...quest, estimate: estimateQuest(quest) })
    addNews([{ icon: '📌', questId: quest.id, text: `게시판에 "${quest.title}"${depthNote(quest)} 의뢰를 붙였어요. 다음 마을 시간에 주민들이 맡아요.` }])
    return item
  },

  'POST /api/village/board/cancel': async ({ body }) => {
    try {
      const item = cancelBoardItem(String(body.id ?? ''))
      addNews([{ icon: '🗑️', questId: item.id, text: `게시판에서 "${item.title}" 의뢰를 뗐어요.` }])
      return item
    } catch (error) {
      throw new HttpError(400, error.message)
    }
  },

  'POST /api/village/board/claim': async ({ body }) => {
    const item = claimBoardItem(String(body.id ?? ''))
    if (!item) throw new HttpError(409, '이미 보상을 받았거나 아직 끝나지 않은 의뢰예요')
    return item
  },
}

/**
 * ⏳ 오래 걸리는 요청 (그림 그리는 대화, 집사 상담, 두뇌 바꾸기…)
 * 폰 브라우저는 60초쯤 답이 없으면 연결을 끊는다 → 브릿지는 일을 끝냈는데 화면에는 "브릿지에 연결할 수 없어요"가 뜨고,
 * 다시 보내면 같은 일을 두 번 한다 (실제로 겪은 일: 미르가 그림을 두 장 그리고 폰에는 아무것도 안 보임).
 * 그래서 화면은 POST에 ?async=1 을 붙여 보내고, 4초 안에 안 끝나면 번호표만 받아 가서 /api/async 로 결과를 물어본다.
 */
const SLOW_AFTER_MS = Number(process.env.OMH_SLOW_AFTER_MS ?? 4000)
const slowJobs = new Map() // id → { at, done: null | { code, data } }
const outcome = (out) => (Array.isArray(out) ? { code: out[0], data: out[1] } : { code: 200, data: out })
const failure = (error) => ({ code: error instanceof HttpError ? error.code : 500, data: { error: String(error?.message ?? error) } })

/** 요청 하나를 routes로 처리한다 — 로컬 창구와 📱 폰 창구(PIN 로그인 후)가 함께 쓴다 */
async function handleApi(req, res, url) {
  // 번호표로 결과 묻기
  if (req.method === 'GET' && url.pathname === '/api/async') {
    for (const [id, j] of slowJobs) if (Date.now() - j.at > 30 * 60_000) slowJobs.delete(id)
    const job = slowJobs.get(url.searchParams.get('id') ?? '')
    if (!job) return send(res, 404, { error: '기다리던 요청을 찾지 못했어요. 다시 시도해 주세요.' })
    return send(res, 200, job.done ? { done: true, ...job.done } : { done: false })
  }
  const handler = routes[`${req.method} ${url.pathname}`]
  if (!handler) return send(res, 404, { error: 'not found' })
  try {
    const body = req.method === 'POST' ? await readBody(req) : undefined
    if (req.method === 'POST' && url.searchParams.get('async') === '1') {
      const settled = Promise.resolve()
        .then(() => handler({ req, url, body }))
        .then(outcome, failure)
      const quick = await Promise.race([settled, new Promise((r) => setTimeout(() => r(null), SLOW_AFTER_MS))])
      if (quick && !quick.data?.__raw) return send(res, quick.code, quick.data)
      const id = randomUUID()
      const job = { at: Date.now(), done: null }
      slowJobs.set(id, job)
      void settled.then((r) => (job.done = r.data?.__raw ? { code: 500, data: { error: '이 요청은 기다렸다 받을 수 없어요' } } : r))
      return send(res, 202, { asyncId: id })
    }
    const out = await handler({ req, url, body })
    if (out?.__raw) {
      res.writeHead(200, {
        'Content-Type': out.__raw.type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(out.__raw.csp === false ? {} : { 'Content-Security-Policy': out.__raw.csp ?? "default-src 'none'; style-src 'unsafe-inline'" }),
      })
      return res.end(out.__raw.buffer)
    }
    Array.isArray(out) ? send(res, out[0], out[1]) : send(res, 200, out)
  } catch (error) {
    send(res, error instanceof HttpError ? error.code : 500, { error: String(error?.message ?? error) })
  }
}

createServer(async (req, res) => {
  if (!allowed(req)) return send(res, 403, { error: 'forbidden' })
  await handleApi(req, res, new URL(req.url, 'http://x'))
}).listen(PORT, '127.0.0.1', () => {
  void startRemoteIfEnabled(handleApi).catch((error) => console.error(`📱 폰 접속 창구를 열지 못했어요: ${error.message}`))
  // 🩹 두뇌 회사와 주소가 어긋난 주민을 켤 때 한 번 바로잡는다 (시험용 브리지는 건드리지 않는다)
  if (process.env.OMH_NO_TIMERS !== '1') {
    void repairBrains()
      .then((fixed) => {
        if (!fixed.length) return
        console.log(`🩹 두뇌 주소를 바로잡았어요: ${fixed.join(', ')}`)
        addNews(fixed.map((profile) => ({ icon: '🩹', profile, text: `${residentName(profile)}의 두뇌 주소가 어긋나 있어서 바로잡았어요. 이제 고른 두뇌가 실제로 답해요.` })))
      })
      .catch((error) => console.error('두뇌 주소 점검 실패:', error?.message ?? error))
  }
  const schedule = getSchedule()
  console.log(
    `오마이헤르메스 브릿지: http://127.0.0.1:${PORT}  (주민: ${residentProfiles().join(', ')} · 마을 시간 ${schedule.enabled ? schedule.wakeTimes.join('/') : '꺼짐'})`,
  )
})
