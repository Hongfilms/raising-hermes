/**
 * Hermes CLI 래퍼.
 * 모든 호출은 오마이헤르메스 전용 프로필(-p)로만 실행한다 — 기본 프로필(다른 에이전트 시스템)과 절대 섞이지 않게.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export const HERMES_BIN = process.env.OMH_HERMES_BIN ?? 'hermes'
export const AGENT_PROFILE = process.env.OMH_AGENT_PROFILE ?? 'ohmyhermes'
export const BUTLER_PROFILE = process.env.OMH_BUTLER_PROFILE ?? 'omhbutler'
export const HERMES_ROOT = process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes')

export const profileDir = (profile) => join(HERMES_ROOT, 'profiles', profile)
export const lessonsDir = (profile = AGENT_PROFILE) => join(profileDir(profile), 'workspace', 'lessons')

/** 같은 프로필에 동시에 여러 턴이 돌지 않도록 프로필별로 줄을 세운다 */
const queues = new Map()
function enqueue(profile, task) {
  const prev = queues.get(profile) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(task)
  queues.set(profile, next)
  return next
}

/** hermes 프로세스 실행 (프로필 인자 없이 쓰는 건 status/version 같은 읽기 전용 명령뿐) */
export function run(args, { cwd, env = {}, timeoutMs = 120_000, onLine } = {}) {
  return new Promise((resolve) => {
    const child = spawn(HERMES_BIN, args, { cwd, env: { ...process.env, NO_COLOR: '1', ...env } })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs)
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      if (onLine) for (const line of String(chunk).split('\n')) if (line.trim()) onLine(line)
    })
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr: String(error) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
  })
}

export const runProfile = (profile, args, options) => enqueue(profile, () => run(['-p', profile, ...args], options))

/** 프로필이 Docker 격리 실행을 쓰는지 (terminal.backend: docker) */
export function isDockerSandbox(profile) {
  const config = readText(join(profileDir(profile), 'config.yaml'))
  const terminal = config.match(/^terminal:\n((?:[ \t]+.*\n?)*)/m)?.[1] ?? ''
  return /^\s+backend:\s*docker\b/m.test(terminal)
}

/** 수업 폴더의 컨테이너 안 경로 (docker_volumes: lessons → /lessons) */
export const CONTAINER_LESSONS = '/lessons'

/**
 * 원샷 턴: 최종 답변 텍스트와 사용량 리포트를 돌려준다.
 * toolCwd — 에이전트 도구(파일·터미널)가 일할 폴더. Docker 격리면 컨테이너 안 경로를 준다.
 */
export async function oneshot(profile, prompt, { cwd, toolCwd, resume, toolsets, reasoning, overrides = [], timeoutMs = 600_000 } = {}) {
  const usageFile = join(tmpdir(), `omh-usage-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
  const args = ['-z', prompt, '--usage-file', usageFile]
  // 비용 절감: 필요한 도구 꾸러미만 켜서 매 호출마다 보내는 도구 설명서를 줄이고, 추론 강도를 과제에 맞춘다
  if (toolsets?.length) args.push('-t', toolsets.join(','))
  if (reasoning) args.push('--reasoning', reasoning)
  // 이어갈 대화가 있으면 세션 ID로 재개 (원샷 모드는 이름으로 새 세션을 만들지 못한다)
  if (resume) args.push('--resume', resume)
  const workdir = cwd ?? join(profileDir(profile), 'workspace')
  args.push('--in', workdir)
  if (resume) args.push('--no-restore-cwd')
  const docker = isDockerSandbox(profile)
  // 이 실행에만 적용할 설정 (예: 심층 조사의 호출 한도). 끝나면 restore 값으로 되돌린다.
  const sets = [...overrides]
  // Docker 격리는 TERMINAL_CWD 환경변수를 무시하고 설정의 terminal.cwd만 따른다.
  if (docker && toolCwd) sets.push({ key: 'terminal.cwd', value: toolCwd, restore: CONTAINER_LESSONS })
  // 로컬 실행: 원샷 모드는 설정의 작업 폴더를 도구에 넘기지 않아 $HOME에 파일을 만든다 → TERMINAL_CWD로 명시
  const env = docker ? {} : { TERMINAL_CWD: toolCwd ?? workdir }
  const exec = () => run(['-p', profile, ...args], { cwd: workdir, env, timeoutMs })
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
  return {
    text: res.stdout.trim(),
    failed,
    error: failed ? (usage?.failure ?? res.stderr.trim().split('\n').slice(-3).join(' ')) || `exit ${res.code}` : null,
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
