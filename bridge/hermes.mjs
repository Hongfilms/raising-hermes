/**
 * Hermes CLI 래퍼.
 * 모든 호출은 오마이헤르메스 전용 프로필(-p)로만 실행한다 — 기본 프로필(다른 에이전트 시스템)과 절대 섞이지 않게.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { readKey } from './openrouter.mjs'
import { recordRun } from './activity.mjs'

export const HERMES_BIN = process.env.OMH_HERMES_BIN ?? 'hermes'
export const AGENT_PROFILE = process.env.OMH_AGENT_PROFILE ?? 'ohmyhermes'
export const BUTLER_PROFILE = process.env.OMH_BUTLER_PROFILE ?? 'omhbutler'
export const HERMES_ROOT = process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes')
const sepProfiles = `${join(HERMES_ROOT, 'profiles')}/`

export const profileDir = (profile) => join(HERMES_ROOT, 'profiles', profile)
export const lessonsDir = (profile = AGENT_PROFILE) => join(profileDir(profile), 'workspace', 'lessons')

/** 같은 프로필에 동시에 여러 턴이 돌지 않도록 프로필별로 줄을 세운다 */
/**
 * 🛑 비상 정지 — 보호자가 누르면 주민들이 하던 일을 그 자리에서 멈추고, 다시 시작을 누를 때까지 아무 일도 시작하지 않는다.
 * - 돌고 있는 hermes 프로세스를 (그 프로세스가 띄운 것까지 묶음으로) 끈다
 * - 주민의 격리 방(Docker 컨테이너) 안에서 돌던 것도 멈춘다 — 그 주민의 폴더를 물고 있는 컨테이너만
 * - 정지 표시(halt.json)가 있는 동안 oneshot()은 일을 받지 않는다 (자동으로 도는 것·화면에서 시킨 것 모두)
 */
const HALT_FILE = join(process.env.OMH_VILLAGE_DIR ?? join(process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes'), 'ohmyhermes-village'), 'halt.json')
const live = new Map() // child → { profile, note, startedAt }

export function haltState() {
  try {
    const h = JSON.parse(readFileSync(HALT_FILE, 'utf8'))
    return { halted: !!h.halted, at: h.at ?? null, stopped: h.stopped ?? 0 }
  } catch {
    return { halted: false, at: null, stopped: 0 }
  }
}

/** 지금 돌고 있는 주민의 일 */
export const runningNow = () => [...live.values()].filter((i) => i.agent).map(({ profile, note, startedAt }) => ({ profile, note, startedAt }))

/**
 * 돌고 있는 일을 끈다 (profile을 주면 그 주민 것만). 끈 개수를 돌려준다.
 * residents = 격리 방을 멈춰도 되는 프로필들 (주민·집사). 그 밖의 Hermes 프로필이 쓰는 컨테이너는 건드리지 않는다
 */
export function killRunning(profile, residents = []) {
  let n = 0
  for (const [child, info] of live) {
    if (profile && info.profile !== profile) continue
    n++
    const kill = (sig) => {
      try {
        process.kill(-child.pid, sig) // 묶음째 (hermes가 띄운 것까지)
      } catch {
        try {
          child.kill(sig)
        } catch {
          // 이미 끝났다
        }
      }
    }
    kill('SIGTERM')
    setTimeout(() => kill('SIGKILL'), 2500).unref()
  }
  // 격리 방 안에서 돌던 것 — 그 주민의 폴더를 물고 있는 컨테이너만 멈춘다 (다른 Docker 작업은 건드리지 않는다)
  try {
    const ids = spawnSync('docker', ['ps', '-q'], { encoding: 'utf8', timeout: 8000 }).stdout?.trim().split('\n').filter(Boolean) ?? []
    if (ids.length) {
      const rows = spawnSync('docker', ['inspect', '--format', '{{.Id}} {{range .Mounts}}{{.Source}}|{{end}}', ...ids], { encoding: 'utf8', timeout: 8000 }).stdout ?? ''
      const marks = (profile ? [profile] : residents).map((name) => `${sepProfiles}${name}/`)
      const mine = rows.split('\n').filter((r) => marks.some((m) => r.includes(m))).map((r) => r.split(' ')[0]).filter(Boolean)
      if (mine.length) spawn('docker', ['stop', '-t', '2', ...mine], { stdio: 'ignore', detached: true }).unref()
    }
  } catch {
    // Docker가 없거나 꺼져 있으면 건너뛴다
  }
  return n
}

/** 비상 정지를 켜거나 끈다 */
export function setHalt(on, residents = []) {
  const stopped = on ? killRunning(undefined, residents) : 0
  mkdirSync(join(HALT_FILE, '..'), { recursive: true })
  writeFileSync(HALT_FILE, JSON.stringify({ halted: !!on, at: Date.now(), stopped }))
  return haltState()
}

// 브릿지가 꺼질 때 돌던 일을 함께 끈다 (묶음으로 띄워서 저절로는 안 꺼진다)
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.once(sig, () => {
    killRunning()
    process.exit(0)
  })
}

const queues = new Map()
function enqueue(profile, task) {
  const prev = queues.get(profile) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(task)
  queues.set(profile, next)
  return next
}

/** hermes 프로세스 실행 (프로필 인자 없이 쓰는 건 status/version 같은 읽기 전용 명령뿐) */
/** 프로필 설정의 model.provider (없으면 null) */
/**
 * 🖼️ 그림 도구가 그림을 저장하는 폴더들.
 * Hermes 0.21.5부터 cache/generated/images 로 바뀌었다(전에는 cache/images). 예전 폴더만 보면
 * 대화에 그림이 안 붙고 작품실에도 안 모인다 (실제로 겪은 일).
 */
export const imageCacheDirs = (profile) => [join(profileDir(profile), 'cache', 'generated', 'images'), join(profileDir(profile), 'cache', 'images')]

/** 그 폴더들에 있는 그림 파일 (새 폴더 먼저, 같은 이름은 한 번만) */
export function cachedImages(profile) {
  const out = []
  const seen = new Set()
  for (const dir of imageCacheDirs(profile)) {
    let names = []
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (seen.has(name) || !/\.(png|jpe?g|webp|gif)$/i.test(name)) continue
      seen.add(name)
      out.push({ name, full: join(dir, name) })
    }
  }
  return out
}

export function providerOf(profile) {
  const config = readText(join(profileDir(profile), 'config.yaml'))
  return config.match(/^model:\n(?:[ \t]+.*\n)*?[ \t]+provider:\s*(\S+)/m)?.[1] ?? null
}

/** 🌐 OpenRouter 두뇌를 쓰는 프로필을 실행할 때만 열쇠를 환경변수로 넘긴다 (다른 프로필·Docker 안으로는 가지 않는다) */
function keyEnv(args) {
  if (args[0] !== '-p' || providerOf(args[1]) !== 'openrouter') return {}
  const key = readKey()
  return key ? { OPENROUTER_API_KEY: key } : {}
}

export function run(args, { cwd, env = {}, timeoutMs = 120_000, onLine, note } = {}) {
  return new Promise((resolve) => {
    // 묶음(프로세스 그룹)으로 띄운다 — 🛑 비상 정지 때 hermes가 띄운 것까지 한 번에 끄려고
    const child = spawn(HERMES_BIN, args, { cwd, detached: true, env: { ...process.env, NO_COLOR: '1', ...keyEnv(args), ...env } })
    if (args[0] === '-p') live.set(child, { profile: args[1], note: note ?? '', startedAt: Date.now(), agent: args.includes('-z') })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {
        child.kill('SIGTERM')
      }
    }, timeoutMs)
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      if (onLine) for (const line of String(chunk).split('\n')) if (line.trim()) onLine(line)
    })
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      live.delete(child)
      resolve({ code: -1, stdout, stderr: String(error) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      live.delete(child)
      resolve({ code, stdout, stderr })
    })
  })
}

export const runProfile = (profile, args, options) => enqueue(profile, () => run(['-p', profile, ...args], options))

/** 모델 서버 쪽의 일시적인 문제(응답 스트림 멈춤·타임아웃·과부하·요청 한도)인지 */
export const isTransientError = (message) =>
  /no SSE events|stream (stalled|produced no)|empty stream|timed? ?out|ECONNRESET|ETIMEDOUT|socket hang up|overloaded|rate.?limit|\b(429|500|502|503|504)\b/i.test(String(message))

/** 프로필이 Docker 격리 실행을 쓰는지 (terminal.backend: docker) */
export function isDockerSandbox(profile) {
  const config = readText(join(profileDir(profile), 'config.yaml'))
  const terminal = config.match(/^terminal:\n((?:[ \t]+.*\n?)*)/m)?.[1] ?? ''
  return /^\s+backend:\s*docker\b/m.test(terminal)
}

/** 수업 폴더의 컨테이너 안 경로 (docker_volumes: lessons → /lessons) */
export const CONTAINER_LESSONS = '/lessons'

/** 격리 방 이미지 (scripts/install.sh·setup.sh와 같은 것) */
export const SANDBOX_IMAGE = 'nikolaik/python-nodejs:python3.11-nodejs20'

/** 파일·터미널·코드 실행처럼 컴퓨터에 손대는 도구 꾸러미 — 격리 없이는 주민에게 주지 않는다 */
const HOST_TOOLSETS = new Set(['file', 'terminal', 'code_execution'])

/** 이 실행이 격리 없이 컴퓨터에 손댈 수 있는지 (도구 꾸러미를 안 고르면 Hermes는 전부 켠다) */
const touchesHost = (toolsets) => !toolsets?.length || toolsets.some((t) => HOST_TOOLSETS.has(t))

/**
 * 주민 프로필을 Docker 격리 실행으로 맞춘다. 수업은 승인 없이 도구를 실행하므로, 컴퓨터에서 보이는 곳은 수업 폴더뿐이어야 한다.
 * 이미 격리돼 있으면 아무것도 바꾸지 않는다 (일터 폴더 목록은 life.mjs가 관리).
 */
export async function ensureSandbox(profile) {
  if (isDockerSandbox(profile)) return false
  mkdirSync(lessonsDir(profile), { recursive: true })
  for (const [key, value] of [
    ['terminal.backend', 'docker'],
    ['terminal.docker_image', SANDBOX_IMAGE],
    ['terminal.docker_volumes', JSON.stringify([`${lessonsDir(profile)}:${CONTAINER_LESSONS}`])],
    ['terminal.docker_mount_cwd_to_workspace', 'false'],
    ['terminal.cwd', CONTAINER_LESSONS],
  ]) {
    const res = await run(['-p', profile, 'config', 'set', key, value], { timeoutMs: 60_000 })
    if (res.code !== 0) throw new Error(`${profile} 격리 설정 실패 (${key}): ${res.stderr || res.stdout}`)
  }
  return true
}

/**
 * 원샷 턴: 최종 답변 텍스트와 사용량 리포트를 돌려준다.
 * toolCwd — 에이전트 도구(파일·터미널)가 일할 폴더. Docker 격리면 컨테이너 안 경로를 준다.
 */
export async function oneshot(profile, prompt, { cwd, toolCwd, resume, toolsets, reasoning, model, overrides = [], timeoutMs = 600_000, note } = {}) {
  // 🛑 비상 정지 중에는 어떤 일도 시작하지 않는다
  if (haltState().halted) return { text: '', failed: true, halted: true, error: '🛑 비상 정지 중이에요. "다시 시작"을 눌러야 주민이 일할 수 있어요.', transient: false, usage: null }
  const startedAt = Date.now()
  // 활동 기록에 남길 이름 — 안 주면 지시문의 첫 줄
  const what = note ?? String(prompt).split('\n')[0].replace(/^\[|\]$/g, '').slice(0, 80)
  const usageFile = join(tmpdir(), `omh-usage-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
  const args = ['-z', prompt, '--usage-file', usageFile]
  // 비용 절감: 필요한 도구 꾸러미만 켜서 매 호출마다 보내는 도구 설명서를 줄이고, 추론 강도를 과제에 맞춘다
  if (toolsets?.length) args.push('-t', toolsets.join(','))
  if (reasoning) args.push('--reasoning', reasoning)
  // 두뇌 비교 시험처럼 이 실행에만 다른 모델을 쓸 때
  if (model) args.push('-m', model)
  // 이어갈 대화가 있으면 세션 ID로 재개 (원샷 모드는 이름으로 새 세션을 만들지 못한다)
  if (resume) args.push('--resume', resume)
  const workdir = cwd ?? join(profileDir(profile), 'workspace')
  args.push('--in', workdir)
  if (resume) args.push('--no-restore-cwd')
  const docker = isDockerSandbox(profile)
  // 🧱 격리 없는 주민에게는 컴퓨터에 손대는 도구를 주지 않는다 (집사는 todo·vision만 쓴다)
  if (!docker && profile !== BUTLER_PROFILE && touchesHost(toolsets) && process.env.OMH_ALLOW_UNSANDBOXED !== '1')
    return { text: '', failed: true, error: '🧱 이 주민은 아직 격리된 방(Docker)에서 돌지 않아요. 설정에서 헤르메스 연결을 다시 하거나 scripts/setup.sh로 점검해 주세요.', transient: false, usage: null }
  // 이 실행에만 적용할 설정 (예: 심층 조사의 호출 한도). 끝나면 restore 값으로 되돌린다.
  const sets = [...overrides]
  // Docker 격리는 TERMINAL_CWD 환경변수를 무시하고 설정의 terminal.cwd만 따른다.
  if (docker && toolCwd) sets.push({ key: 'terminal.cwd', value: toolCwd, restore: CONTAINER_LESSONS })
  // 로컬 실행: 원샷 모드는 설정의 작업 폴더를 도구에 넘기지 않아 $HOME에 파일을 만든다 → TERMINAL_CWD로 명시
  const env = {
    ...(docker ? {} : { TERMINAL_CWD: toolCwd ?? workdir }),
    // ChatGPT(Codex) 응답이 잠깐 멈추면 끊는 감시 시간. 요청이 작으면(도구 꾸러미를 줄인 수업) 기본 12초라,
    // 긴 결과물을 한 번에 쓰는 동안 끊겨 버린다 → 넉넉히 준다 (비용은 늘지 않고 기다리는 시간만 늘어남)
    HERMES_CODEX_EVENT_STALE_TIMEOUT_SECONDS: process.env.OMH_CODEX_IDLE_SECONDS ?? '90',
  }
  const exec = () => run(['-p', profile, ...args], { cwd: workdir, env, timeoutMs, note: what })
  // 같은 프로필 줄 안에서 "설정 적용 → 실행 → 복원"을 한 묶음으로 처리해 다른 요청이 끼어들지 않게 한다
  const res = await enqueue(profile, async () => {
    for (const s of sets) await run(['-p', profile, 'config', 'set', s.key, String(s.value)], { timeoutMs: 60_000 })
    try {
      return await exec()
    } finally {
      for (const s of sets) await run(['-p', profile, 'config', 'set', s.key, String(s.restore)], { timeoutMs: 60_000 })
    }
  })
  let usage = null
  try {
    usage = JSON.parse(readFileSync(usageFile, 'utf8'))
    rmSync(usageFile, { force: true })
  } catch {
    // 사용량 파일이 없으면 실패 원인은 stderr로 판단
  }
  const failed = res.code !== 0 || usage?.failed === true
  // 실패 이유는 사용량 리포트 → stderr → stdout(원샷 모드는 에러 문장을 stdout에 찍는다) 순으로 찾는다
  const tail = (s) => String(s ?? '').trim().split('\n').filter(Boolean).slice(-3).join(' ')
  // 🛑 도는 중에 비상 정지가 눌렸으면 그렇게 알린다 (일시적 오류로 보고 다시 시도하지 않게)
  const stopped = failed && haltState().halted
  const error = !failed ? null : stopped ? '🛑 비상 정지로 멈췄어요.' : usage?.failure || tail(res.stderr) || tail(res.stdout) || `종료 코드 ${res.code}`
  // 🧾 무엇을 했는지 활동 기록에 남긴다 (도구 호출은 Hermes의 기록에서 읽는다)
  recordRun({ profile, note: what, startedAt, endedAt: Date.now(), failed, error, usage })
  return {
    text: res.stdout.trim(),
    failed,
    ...(stopped ? { halted: true } : {}),
    error,
    transient: failed && !stopped && isTransientError(`${usage?.failure ?? ''} ${res.stderr} ${res.stdout}`),
    usage,
  }
}

export async function status() {
  const version = await run(['--version'], { timeoutMs: 30_000 })
  if (version.code !== 0) return { installed: false }
  const list = await run(['profile', 'list'], { timeoutMs: 30_000 })
  const model = (profile) => {
    const row = list.stdout.split('\n').find((line) => line.replace(/[◆\s]+/, ' ').trim().startsWith(profile + ' '))
    return row ? row.replace(/[◆]/g, '').trim().split(/\s{2,}/)[1] ?? null : null
  }
  return {
    installed: true,
    version: version.stdout.split('\n')[0].trim(),
    agent: { profile: AGENT_PROFILE, exists: existsSync(profileDir(AGENT_PROFILE)), model: model(AGENT_PROFILE) },
    butler: { profile: BUTLER_PROFILE, exists: existsSync(profileDir(BUTLER_PROFILE)), model: model(BUTLER_PROFILE) },
  }
}

/**
 * 전용 프로필 만들기. 기본 프로필의 모델 설정·키만 가져오고, 스킬·기억은 비운 "갓난아기"로 시작한다.
 * (--clone은 스킬까지 복사하므로 복사된 스킬은 backups/로 옮긴다)
 */
export async function setupProfiles() {
  const log = []
  for (const [profile, description] of [
    [AGENT_PROFILE, 'Oh My Hermes 육성 에이전트 — 커리큘럼 과제로 성장하는 전용 프로필'],
    [BUTLER_PROFILE, 'Oh My Hermes 집사 — 보호자와 상담해 커리큘럼을 짜는 전용 프로필 (기억 저장 안 함)'],
  ]) {
    if (existsSync(profileDir(profile))) {
      log.push(`${profile}: 이미 있음`)
      continue
    }
    const created = await run(['profile', 'create', profile, '--clone', '--no-alias', '--description', description], { timeoutMs: 120_000 })
    if (created.code !== 0) throw new Error(`${profile} 프로필 생성 실패: ${created.stderr || created.stdout}`)
    const dir = profileDir(profile)
    const skills = join(dir, 'skills')
    if (existsSync(skills)) {
      const backup = join(dir, 'backups', `cloned-skills-${Date.now()}`)
      mkdirSync(backup, { recursive: true })
      for (const entry of readdirSync(skills)) renameSync(join(skills, entry), join(backup, entry))
    }
    for (const file of ['MEMORY.md', 'USER.md']) rmSync(join(dir, 'memories', file), { force: true })
    if (profile === BUTLER_PROFILE) {
      await run(['-p', profile, 'config', 'set', 'memory.memory_enabled', 'false'])
      await run(['-p', profile, 'config', 'set', 'memory.user_profile_enabled', 'false'])
    }
    log.push(`${profile}: 생성됨`)
  }
  // 첫 주민은 격리된 방에서 돈다 (마을의 다른 주민은 이 설정을 복제해 태어난다)
  if (await ensureSandbox(AGENT_PROFILE)) log.push(`${AGENT_PROFILE}: 격리된 방(Docker) 설정`)
  return log
}

export function readText(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

export const mtime = (path) => {
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}
