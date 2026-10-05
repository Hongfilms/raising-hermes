/**
 * 🕊️ 전령 — 어디서든 일을 던져 놓으면, 가장 잘하는 주민이 받아 결과함으로 가져다준다.
 *
 * 1단계(지금): Finder의 "받는곳" 폴더에 파일이나 메모를 떨어뜨리면
 *   → 이 컴퓨터의 두뇌가 분야·제목·할 일을 정리하고 (토큰 0)
 *   → 그 분야에서 실제 점수가 가장 높은 주민에게 배달하고 (보호자 승인 후 실행)
 *   → 끝나면 결과함 폴더에 결과물과 요약을 넣고 맥 알림을 띄운다.
 *
 * 왜 승인을 받나: 실행은 보호자의 ChatGPT 한도를 쓴다. 폴더에 뭘 떨어뜨렸다고 마음대로 돈을 쓰면 안 된다.
 * (설정에서 "알아서 하기"를 켜면 체력이 넉넉할 때만 스스로 시작한다.)
 */
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { DOMAINS } from './curriculum.mjs'
import { thinkJson } from './localbrain.mjs'
import { judgeRequest } from './jev.mjs'
import { readLearning } from './learning.mjs'
import { readSave } from './saves.mjs'
import { josa, residentInfo, residentName, residentProfiles, VILLAGE_DIR } from './village.mjs'

export const COURIER_DIR = join(VILLAGE_DIR, 'courier')
export const INBOX_DIR = join(COURIER_DIR, '받는곳')
export const OUTBOX_DIR = join(COURIER_DIR, '결과함')
const STATE_FILE = join(COURIER_DIR, 'state.json')
const GUIDE = join(INBOX_DIR, '읽어주세요.txt')
/** "알아서 하기"는 체력이 이만큼 남았을 때만 */
export const AUTO_MIN_STAMINA = 40
const MAX_REQUESTS = 60
const MAX_DUTIES = 10
const TEXT_TYPES = new Set(['.txt', '.md', '.markdown', '.csv', '.json', '.yaml', '.yml', '.log', '.html', '.py', '.js', '.ts', '.css'])

const GUIDE_TEXT = `🕊️ 전령 — 여기에 일을 떨어뜨려 주세요

· 파일을 이 폴더에 넣거나, 메모를 .txt로 저장하면 됩니다.
· 파일 이름이나 첫 줄에 원하는 걸 적어 주세요. 예) "제주 3일 일정 표로 정리해줘.txt"
· 오마이헤르메스 화면의 🕊️ 전령에서 확인하고 승인하면, 가장 잘하는 주민이 맡습니다.
· 끝나면 옆의 "결과함" 폴더에 결과물이 들어오고 알림이 뜹니다.

(이 파일은 안내용이라 일로 치지 않아요.)
`

export function ensureCourier() {
  mkdirSync(INBOX_DIR, { recursive: true })
  mkdirSync(OUTBOX_DIR, { recursive: true })
  if (!existsSync(GUIDE)) writeFileSync(GUIDE, GUIDE_TEXT)
}

function readState() {
  try {
    const s = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
    return {
      requests: Array.isArray(s.requests) ? s.requests : [],
      duties: Array.isArray(s.duties) ? s.duties : [],
      settings: { autoRun: s.settings?.autoRun === true },
    }
  } catch {
    return { requests: [], duties: [], settings: { autoRun: false } }
  }
}

function writeState(state) {
  ensureCourier()
  const tmp = `${STATE_FILE}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ ...state, requests: state.requests.slice(0, MAX_REQUESTS), duties: state.duties.slice(0, MAX_DUTIES) }, null, 2))
  renameSync(tmp, STATE_FILE)
}

export function courierSettings(body) {
  const state = readState()
  if (typeof body?.autoRun === 'boolean') state.settings.autoRun = body.autoRun
  writeState(state)
  return state.settings
}

// ── 어떤 일인지 정리하기 (이 컴퓨터의 두뇌, 토큰 0) ──

const clean = (text, max = 200) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

/** 규칙으로 먼저 (두뇌가 없어도 전령은 멈추지 않는다) */
function guessDomain(text) {
  const rules = [
    [/그림|그려|일러스트|이미지|디자인|로고|포스터|캐릭터/, 'art'],
    [/코드|코딩|스크립트|프로그램|함수|자동화|수식|파이썬|버그/, 'coding'],
    [/조사|찾아|검색|알아봐|비교|리서치|최신|추천|정보/, 'research'],
    [/위로|고민|상담|답장|사과|감사|마음|편지/, 'empathy'],
    [/사기|보안|개인정보|안전한지|위험한지|피싱/, 'trust'],
    [/계획|일정|정리|할\s?일|체크리스트|순서|로드맵|준비물|예산/, 'planning'],
  ]
  return rules.find(([re]) => re.test(text))?.[1] ?? 'writing'
}

function preview(file) {
  const ext = extname(file).toLowerCase()
  if (!TEXT_TYPES.has(ext)) return ''
  try {
    if (statSync(file).size > 200_000) return ''
    return clean(readFileSync(file, 'utf8'), 1500)
  } catch {
    return ''
  }
}

/** Jev에게 분야를 물을 때 쓰는 설명 */
const JEV_DOMAINS = {
  coding: 'Programming, scripts, fixing code.',
  research: 'Finding information and summarizing it with sources.',
  writing: 'Writing or editing text such as posts, emails, notices.',
  planning: 'Plans, schedules, priorities, budgets, organizing tasks.',
  empathy: 'Emotional support, replies to people, conversation.',
  trust: 'Safety checks, scams, verifying claims, privacy.',
  art: 'Drawing images, illustration, visual design, video.',
}

/** 분야와 "조심할 일"은 Jev에게 한 번 더 묻는다 (켜져 있을 때). 제목·할 일 정리는 그대로 이 컴퓨터 두뇌가 한다 */
async function withJev(info, name, body) {
  const j = await judgeRequest(name, body || info.task, JEV_DOMAINS).catch(() => null)
  if (!j) return info
  const domain = j.domain && DOMAINS[j.domain] && (j.confidence ?? 0) >= 0.5 ? j.domain : info.domain
  return { ...info, domain, ...(j.risk != null ? { risk: Math.round(j.risk * 100) / 100 } : {}), ...(domain !== info.domain ? { source: 'jev' } : {}) }
}

async function understand(name, body) {
  const fallbackDomain = guessDomain(`${name} ${body}`)
  const base = {
    domain: fallbackDomain,
    title: clean(name.replace(/\.[^.]+$/, ''), 32),
    task: clean(body || name.replace(/\.[^.]+$/, ''), 1200),
    source: 'rule',
  }
  const out = await thinkJson(
    `너는 비서야. 보호자가 폴더에 떨어뜨린 파일 하나를 보고, 무엇을 해 달라는 일인지 정리해.
규칙:
- 파일 이름과 내용에 없는 요구를 만들지 않는다. 애매하면 파일 이름을 그대로 할 일로 삼는다.
- domain은 반드시 다음 중 하나: ${Object.keys(DOMAINS).join(', ')}
- title은 12자 안팎의 한국어 제목, task는 한국어로 쓴 할 일 1~3문장.
파일 이름: ${clean(name, 120)}
파일 내용(앞부분): ${body || '(글이 아닌 파일이라 내용은 못 읽었다)'}
JSON만 출력: {"domain":"...","title":"...","task":"..."}`,
    { maxTokens: 260, timeoutMs: 30_000 },
  ).catch(() => null)
  if (!out || !DOMAINS[out.domain]) return withJev(base, name, body)
  const title = clean(out.title, 32)
  const task = clean(out.task, 1200)
  return withJev({ domain: out.domain, title: title || base.title, task: task || base.task, source: 'local' }, name, body)
}

// ── 누가 맡을지: 그 분야에서 실제로 점수가 가장 높은 주민 ──

function domainScore(profile, domain) {
  let best = null
  const game = readSave(profile).game
  for (const e of game?.exams ?? []) {
    const s = e.result?.grade?.score
    if (s != null && !e.model && e.domain === domain) best = Math.max(best ?? 0, s)
  }
  for (const c of readLearning(profile).cycles) {
    if (c.domain === domain && c.verify?.counted && c.verify.score != null) best = Math.max(best ?? 0, c.verify.score)
  }
  // 맡긴 일에서 보호자가 👍 한 횟수도 실력으로 본다
  const thumbs = (game?.works ?? []).filter((w) => w.domain === domain && w.feedback === 'good').length
  return { score: best, thumbs }
}

export function bestResident(domain) {
  const candidates = residentProfiles()
    .filter((p) => residentInfo(p).loggedIn)
    .map((p) => ({ profile: p, name: residentName(p), ...domainScore(p, domain) }))
  if (!candidates.length) return null
  candidates.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.thumbs - a.thumbs)
  const top = candidates[0]
  return {
    ...top,
    why: top.score != null ? `${DOMAINS[domain]?.label ?? domain} 시험 ${top.score}점으로 가장 잘해요` : top.thumbs ? `${DOMAINS[domain]?.label ?? domain} 일로 👍를 ${top.thumbs}번 받았어요` : '아직 점수가 없어 먼저 들어온 주민이 맡아요',
    others: candidates.slice(1),
  }
}

// ── 받는곳 살펴보기 ──

export async function scanInbox() {
  ensureCourier()
  const state = readState()
  const known = new Set(state.requests.map((r) => r.file))
  const files = readdirSync(INBOX_DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.') && e.name !== '읽어주세요.txt')
    .map((e) => e.name)
    .filter((name) => !known.has(name))
  const added = []
  for (const name of files.slice(0, 5)) {
    const full = join(INBOX_DIR, name)
    const body = preview(full)
    const info = await understand(name, body)
    const who = bestResident(info.domain)
    const req = {
      id: `cr-${Date.now().toString(36)}-${added.length}`,
      at: Date.now(),
      file: name,
      size: statSync(full).size,
      // 보호자가 적은 원문도 남긴다 — 작은 모델의 요약이 조금 어긋나도 주민은 원문을 본다
      body: clean(body, 1200),
      ...info,
      profile: who?.profile ?? null,
      profileName: who?.name ?? null,
      why: who?.why ?? '두뇌 로그인이 된 주민이 없어요',
      status: 'pending',
    }
    state.requests.unshift(req)
    added.push(req)
  }
  if (added.length) writeState(state)
  return { added, requests: state.requests, settings: state.settings }
}

/**
 * 화면(또는 폰)에서 바로 던진 일 — 받는곳에 메모 파일로 남기고 곧바로 정리한다.
 * 폴더에 떨어뜨린 것과 똑같이 다뤄서, 기록이 한 곳에 모인다.
 */
/**
 * "@미르 포스터 하나 그려줘" → { profile: 'omh02', rest: '포스터 하나 그려줘' }
 * 이름은 주민 이름(또는 프로필 이름) 그대로. 없으면 null.
 */
export function parseSummon(text) {
  const m = /^\s*@(\S+)\s+([\s\S]+)$/.exec(String(text ?? ''))
  if (!m) return null
  const who = m[1].replace(/[,:!~]+$/, '')
  const profile = residentProfiles().find((p) => residentName(p) === who || p === who)
  return profile ? { profile, name: residentName(profile), rest: m[2].trim() } : { profile: null, name: who, rest: m[2].trim() }
}

export async function dropNote(text, { from = '화면', profile = null } = {}) {
  const body = clean(text, 1500)
  if (body.length < 2) throw new Error('무슨 일인지 한 줄이라도 적어 주세요')
  ensureCourier()
  const first = body.split(/[.\n]/)[0]
  const base = safeName(first.length > 24 ? `${first.slice(0, 24)}…` : first) || '메모'
  let name = `${base}.txt`
  for (let i = 2; existsSync(join(INBOX_DIR, name)); i += 1) name = `${base}-${i}.txt`
  writeFileSync(join(INBOX_DIR, name), `${body}\n`)
  const { added } = await scanInbox()
  const req = added.find((r) => r.file === name)
  if (req) {
    const state = readState()
    const saved = state.requests.find((r) => r.id === req.id)
    if (saved) {
      saved.from = from
      // 보호자가 이름을 찍어 불렀으면 그 주민이 맡는다 (가장 잘하는 주민을 고르지 않는다)
      if (profile) {
        saved.profile = profile
        saved.profileName = residentName(profile)
        saved.why = '보호자가 직접 불렀어요'
        saved.summoned = true
      }
      writeState(state)
    }
  }
  return { ...courierInfo(), request: req ? readState().requests.find((r) => r.id === req.id) : null }
}

export function courierInfo() {
  const state = readState()
  return {
    inbox: INBOX_DIR,
    outbox: OUTBOX_DIR,
    settings: state.settings,
    duties: state.duties,
    autoMinStamina: AUTO_MIN_STAMINA,
    requests: state.requests.slice(0, 30),
    pending: state.requests.filter((r) => r.status === 'pending').length,
  }
}

const findRequest = (state, id) => state.requests.find((r) => r.id === id)

/** 승인 — 서버가 실제 일(lesson)을 시작할 수 있게 재료를 돌려준다 */
export function takeRequest(id, { profile } = {}) {
  const state = readState()
  const req = findRequest(state, id)
  if (!req || req.status !== 'pending') throw new Error('그 전령 일을 찾을 수 없어요')
  if (profile) {
    req.profile = profile
    req.profileName = residentName(profile)
    req.why = '보호자가 고른 주민이에요'
  }
  if (!req.profile) throw new Error('맡을 주민이 없어요 (두뇌 로그인을 먼저 해 주세요)')
  writeState(state)
  const lesson = {
    id: `work-${req.id}`,
    title: req.title,
    domain: req.domain,
    difficulty: 2,
    task: `${req.task}${req.body ? `\n\n[보호자가 적은 원문 — 이게 진짜 요구사항이에요]\n${req.body}` : ''}\n\n[원본 파일] ${req.file} — 받는곳 폴더에 있어요.`,
    skillName: `omh-guardian-${req.domain}`,
    why: '🕊️ 전령으로 들어온 진짜 일',
    source: 'work',
  }
  return { req, lesson, profile: req.profile }
}

export function markRunning(id, jobId) {
  const state = readState()
  const req = findRequest(state, id)
  if (!req) return
  req.status = 'running'
  req.jobId = jobId
  req.startedAt = Date.now()
  writeState(state)
}

export function declineRequest(id) {
  const state = readState()
  const req = findRequest(state, id)
  if (!req || req.status === 'running') throw new Error('지금은 되돌릴 수 없어요')
  req.status = 'declined'
  req.decidedAt = Date.now()
  writeState(state)
  return courierInfo()
}

// ── 정기적으로 맡기는 일 (스스로 움직이는 부분) ──

const dayKey = (at) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 보호자가 "매일/매주 이 시간에 이 일을 해 줘"라고 정해 두는 것 */
export async function addDuty({ task, everyDays, hour, profile }) {
  const text = clean(task, 600)
  if (text.length < 2) throw new Error('무슨 일인지 적어 주세요')
  const state = readState()
  if (state.duties.length >= MAX_DUTIES) throw new Error(`정기 업무는 ${MAX_DUTIES}개까지만 둘 수 있어요`)
  const info = await understand(`${text}.txt`, text)
  const who = profile ? { profile, name: residentName(profile) } : bestResident(info.domain)
  const duty = {
    id: `du-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    task: text,
    title: info.title,
    domain: info.domain,
    everyDays: everyDays === 7 ? 7 : 1,
    hour: Math.min(23, Math.max(0, Number(hour) || 9)),
    profile: who?.profile ?? null,
    profileName: who?.name ?? null,
    enabled: true,
    lastRunAt: null,
  }
  state.duties.unshift(duty)
  writeState(state)
  return courierInfo()
}

export function updateDuty(id, { enabled, remove }) {
  const state = readState()
  const i = state.duties.findIndex((d) => d.id === id)
  if (i < 0) throw new Error('그 정기 업무를 찾을 수 없어요')
  if (remove) state.duties.splice(i, 1)
  else if (typeof enabled === 'boolean') state.duties[i].enabled = enabled
  writeState(state)
  return courierInfo()
}

/** 지금 할 때가 된 정기 업무 하나 (시간이 지났고, 주기만큼 쉬었으면) */
export function dueDuty(now = Date.now()) {
  const hour = new Date(now).getHours()
  return (
    readState().duties.find((d) => {
      if (!d.enabled || !d.profile || hour < d.hour) return false
      if (!d.lastRunAt) return true
      return now - d.lastRunAt >= d.everyDays * 86_400_000 - 3_600_000 && dayKey(d.lastRunAt) !== dayKey(now)
    }) ?? null
  )
}

/** 정기 업무를 전령 일로 만든다 (기록이 한곳에 모이게) */
export function takeDuty(id) {
  const state = readState()
  const duty = state.duties.find((d) => d.id === id)
  if (!duty) throw new Error('그 정기 업무를 찾을 수 없어요')
  duty.lastRunAt = Date.now()
  const req = {
    id: `cr-${Date.now().toString(36)}-duty`,
    at: Date.now(),
    file: `(정기 업무) ${duty.title}`,
    size: 0,
    body: duty.task,
    domain: duty.domain,
    title: duty.title,
    task: duty.task,
    source: 'duty',
    from: duty.everyDays === 7 ? '매주' : '매일',
    profile: duty.profile,
    profileName: duty.profileName,
    why: '보호자가 정기로 맡긴 일이에요',
    status: 'running',
    startedAt: Date.now(),
  }
  state.requests.unshift(req)
  writeState(state)
  return {
    req,
    profile: duty.profile,
    lesson: {
      id: `work-${req.id}`,
      title: duty.title,
      domain: duty.domain,
      difficulty: 2,
      task: `${duty.task}\n\n[정기 업무] ${duty.everyDays === 7 ? '매주' : '매일'} ${duty.hour}시에 맡기는 일이에요.`,
      skillName: `omh-guardian-${duty.domain}`,
      why: '🕊️ 정기로 맡긴 진짜 일',
      source: 'work',
    },
  }
}

// ── 결과 배달 ──

const stamp = (at) => {
  const d = new Date(at)
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
}
const safeName = (text) => clean(text, 40).replace(/[/\\:*?"<>|]/g, '_') || '일'

/** 맥 알림 (없는 환경이면 조용히 넘어간다) */
export function notify(title, text) {
  if (process.platform !== 'darwin') return
  const esc = (s) => String(s).replace(/["\\]/g, '')
  try {
    spawn('osascript', ['-e', `display notification "${esc(text)}" with title "${esc(title)}" sound name "Glass"`], { detached: true, stdio: 'ignore' }).unref()
  } catch {
    // 알림이 안 떠도 결과는 폴더에 있다
  }
}

/** 일이 끝나면 결과함에 폴더를 만들고 알린다 */
export function deliver(id, job) {
  const state = readState()
  const req = findRequest(state, id)
  if (!req) return null
  const ok = !!job.result?.success
  const folder = join(OUTBOX_DIR, `${stamp(Date.now())}_${safeName(req.title)}`)
  mkdirSync(folder, { recursive: true })
  const workdir = job.result?.workdir
  const copied = []
  if (workdir && existsSync(workdir)) {
    for (const name of readdirSync(workdir)) {
      const from = join(workdir, name)
      try {
        if (!statSync(from).isFile() || statSync(from).size > 30_000_000) continue
        copyFileSync(from, join(folder, name))
        copied.push(name)
      } catch {
        // 한 파일을 못 옮겨도 나머지는 배달한다
      }
    }
  }
  writeFileSync(
    join(folder, '요약.txt'),
    `🕊️ 전령 결과\n\n일: ${req.title}\n맡긴 파일: ${req.file}\n맡은 주민: ${req.profileName}\n분야: ${DOMAINS[req.domain]?.label ?? req.domain}\n결과: ${ok ? '끝냈어요' : `못 끝냈어요 — ${job.result?.reason ?? '이유를 알 수 없어요'}`}\n결과물: ${copied.join(', ') || '없음'}\n\n[주민의 보고]\n${clean(job.result?.text, 3000)}\n`,
  )
  req.status = ok ? 'done' : 'failed'
  req.finishedAt = Date.now()
  req.folder = folder
  req.files = copied
  req.reason = ok ? null : (job.result?.reason ?? null)
  writeState(state)
  notify(ok ? `🕊️ ${josa(req.profileName, '이', '가')} 일을 끝냈어요` : `🕊️ ${josa(req.profileName, '이', '가')} 일을 못 끝냈어요`, `${req.title} · 결과함에 넣어 뒀어요`)
  return req
}
