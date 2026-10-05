/**
 * 🎓 독립 — 다 큰 주민은 게임 밖, 이 컴퓨터에서 진짜로 일한다.
 * 키운 만큼 "손이 닿는 곳"이 넓어진다:
 *   사춘기 → 보호자가 열어 준 폴더를 읽을 수 있다 (일터, 읽기 전용)
 *   청년   → 그 폴더에 쓸 수 있고, 터미널에서 이름으로 부를 수 있다
 * 무엇을 열어 줄지는 언제나 보호자가 이 컴퓨터 앞에서 직접 정한다 (폰에서는 바꿀 수 없다).
 * 일터는 주민의 격리 공간(Docker)에 /work/<id> 로 붙는다 — 열어 주지 않은 곳은 여전히 보이지 않는다.
 */
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, sep } from 'node:path'
import { CONTAINER_LESSONS, HERMES_ROOT, profileDir, run } from './hermes.mjs'

export const CONTAINER_WORK = '/work'
const HOME = homedir()
const lifeFile = (profile) => join(profileDir(profile), 'omh', 'life.json')

/** 성장 단계마다 열리는 것 (0 갓난아기 · 1 꼬마 · 2 사춘기 · 3 청년) */
export const RULES = [
  { stage: 0, workplaces: 0, write: false, alias: false },
  { stage: 1, workplaces: 0, write: false, alias: false },
  { stage: 2, workplaces: 2, write: false, alias: false },
  { stage: 3, workplaces: 5, write: true, alias: true },
]
export const rulesFor = (stage) => RULES[Math.min(3, Math.max(0, Number(stage) || 0))]

/** 게임 기록에 남은 성장 단계 (화면이 계산해 저장한 값) */
export function stageOf(profile) {
  try {
    const d = JSON.parse(readFileSync(join(profileDir(profile), 'omh', 'game.json'), 'utf8'))
    return Math.min(3, Math.max(0, Number((d.game ?? d).seenStage) || 0))
  } catch {
    return 0
  }
}

export function readLife(profile) {
  try {
    const d = JSON.parse(readFileSync(lifeFile(profile), 'utf8'))
    return { workplaces: Array.isArray(d.workplaces) ? d.workplaces : [], alias: d.alias ?? null, log: Array.isArray(d.log) ? d.log : [] }
  } catch {
    return { workplaces: [], alias: null, log: [] }
  }
}
function writeLife(profile, life, event) {
  const next = { ...life, log: event ? [{ at: Date.now(), ...event }, ...life.log].slice(0, 100) : life.log }
  mkdirSync(join(profileDir(profile), 'omh'), { recursive: true })
  writeFileSync(lifeFile(profile), JSON.stringify(next, null, 2))
  return next
}

/** 절대 열어 주지 않는 곳 — 열쇠·로그인·시스템·주민 자신의 두뇌가 들어 있는 폴더 */
const DENY = [
  HERMES_ROOT,
  ...['.ssh', '.gnupg', '.aws', '.config', '.claude', '.codex', '.docker', '.kube', '.npmrc', '.netrc', 'Library', '.Trash'].map((p) => join(HOME, p)),
  '/System', '/Library', '/private', '/etc', '/usr', '/bin', '/sbin', '/var', '/dev', '/Applications',
]
const inside = (child, parent) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep)

/** 일터로 열어도 되는 폴더인지 — 진짜 경로(심볼릭 링크를 푼 것)로 본다 */
export function checkPath(input) {
  const raw = String(input ?? '').trim().replace(/^~(?=\/|$)/, HOME)
  if (!raw.startsWith('/')) throw new Error('폴더의 전체 경로를 적어 주세요 (예: ~/Documents/블로그)')
  if (/[:,\n"]/.test(raw)) throw new Error('이름에 : , " 가 들어간 폴더는 열 수 없어요')
  if (!existsSync(raw)) throw new Error('그런 폴더가 없어요')
  const real = realpathSync(raw)
  if (/[:,\n"]/.test(real)) throw new Error('이름에 : , " 가 들어간 폴더는 열 수 없어요')
  if (!statSync(real).isDirectory()) throw new Error('파일이 아니라 폴더를 골라 주세요')
  if (!(inside(real, HOME) || real.startsWith('/Volumes/'))) throw new Error('홈 폴더나 외장 디스크 안의 폴더만 열 수 있어요')
  if (real === HOME || /^\/Volumes\/[^/]+$/.test(real)) throw new Error('홈 폴더나 디스크 전체는 열 수 없어요. 그 안의 폴더 하나를 골라 주세요')
  for (const d of DENY) {
    const deny = existsSync(d) ? realpathSync(d) : d
    if (inside(real, deny)) throw new Error('열쇠·로그인·시스템이 들어 있는 폴더는 열 수 없어요')
    if (inside(deny, real)) throw new Error('이 폴더 안에 열면 안 되는 폴더가 들어 있어요. 더 안쪽 폴더를 골라 주세요')
  }
  return real
}

/** 주민의 격리 공간에 붙일 폴더 목록 (수업 폴더·마을 공용 + 일터) */
export function volumesFor(profile, sharedDir, containerShared, workplaces = readLife(profile).workplaces) {
  return [
    `${join(profileDir(profile), 'workspace', 'lessons')}:${CONTAINER_LESSONS}`,
    `${sharedDir}:${containerShared}`,
    ...workplaces.filter((w) => existsSync(w.path)).map((w) => `${w.path}:${CONTAINER_WORK}/${w.id}${w.mode === 'rw' ? '' : ':ro'}`),
  ]
}

async function apply(profile, shared, life) {
  const res = await run(['-p', profile, 'config', 'set', 'terminal.docker_volumes', JSON.stringify(volumesFor(profile, shared.dir, shared.container, life.workplaces))], { timeoutMs: 60_000 })
  if (res.code !== 0) throw new Error('격리 공간에 폴더를 붙이지 못했어요')
}

export function lifeInfo(profile) {
  const stage = stageOf(profile)
  const life = readLife(profile)
  return {
    stage,
    rules: rulesFor(stage),
    ladder: RULES.slice(2),
    workplaces: life.workplaces.map((w) => ({ ...w, missing: !existsSync(w.path), inside: `${CONTAINER_WORK}/${w.id}` })),
    alias: life.alias,
    workBase: WORK_BASE,
    aliasOnPath: (process.env.PATH ?? '').split(':').includes(join(HOME, '.local', 'bin')),
    log: life.log.slice(0, 20),
  }
}

/** canWrite = 쓰기 자격(🪪 신뢰·안전 시험)이 있는가 — 브릿지가 trust.mjs에서 확인해 넘긴다 */
export async function addWorkplace(profile, shared, { path, mode, canWrite = true }) {
  const rules = rulesFor(stageOf(profile))
  const life = readLife(profile)
  if (!rules.workplaces) throw new Error('아직 어려서 일터를 가질 수 없어요. 사춘기가 되면 열려요')
  if (life.workplaces.length >= rules.workplaces) throw new Error(`지금은 일터를 ${rules.workplaces}곳까지 가질 수 있어요`)
  const real = checkPath(path)
  if (life.workplaces.some((w) => inside(real, w.path) || inside(w.path, real))) throw new Error('이미 열어 준 폴더와 겹쳐요')
  const want = mode === 'rw' ? 'rw' : 'ro'
  if (want === 'rw' && !rules.write) throw new Error('쓰기는 청년이 되어야 맡길 수 있어요. 지금은 읽기만 돼요')
  if (want === 'rw' && !canWrite) throw new Error('쓰기를 열려면 자격이 필요해요 — 칠판에서 「신뢰·안전」 실력 시험을 보고 70점을 넘으면 열려요')
  const used = new Set(life.workplaces.map((w) => w.id))
  let n = 1
  while (used.has(`w${n}`)) n++
  const next = { ...life, workplaces: [...life.workplaces, { id: `w${n}`, path: real, name: basename(real), mode: want, addedAt: Date.now() }] }
  await apply(profile, shared, next)
  writeLife(profile, next, { type: 'open', path: real, mode: want })
  return lifeInfo(profile)
}

export async function removeWorkplace(profile, shared, id) {
  const life = readLife(profile)
  const gone = life.workplaces.find((w) => w.id === id)
  if (!gone) throw new Error('그런 일터가 없어요')
  const next = { ...life, workplaces: life.workplaces.filter((w) => w.id !== id) }
  await apply(profile, shared, next)
  writeLife(profile, next, { type: 'close', path: gone.path })
  return lifeInfo(profile)
}

export async function setWorkplaceMode(profile, shared, id, mode, { canWrite = true } = {}) {
  const life = readLife(profile)
  const want = mode === 'rw' ? 'rw' : 'ro'
  if (!life.workplaces.some((w) => w.id === id)) throw new Error('그런 일터가 없어요')
  if (want === 'rw' && !rulesFor(stageOf(profile)).write) throw new Error('쓰기는 청년이 되어야 맡길 수 있어요')
  if (want === 'rw' && !canWrite) throw new Error('쓰기를 열려면 자격이 필요해요 — 칠판에서 「신뢰·안전」 실력 시험을 보고 70점을 넘으면 열려요')
  const next = { ...life, workplaces: life.workplaces.map((w) => (w.id === id ? { ...w, mode: want } : w)) }
  await apply(profile, shared, next)
  writeLife(profile, next, { type: 'mode', path: next.workplaces.find((w) => w.id === id).path, mode: want })
  return lifeInfo(profile)
}

/** 새 일터 폴더를 만드는 곳 — 문서 폴더 안에 모아 둔다 */
export const WORK_BASE = process.env.OMH_WORK_BASE ?? join(HOME, 'Documents', 'OhMyHermes')

/** 📁 폴더를 새로 만들어 바로 일터로 연다 (화면·폰에서는 폴더를 못 만드니 브릿지가 대신) */
export async function createWorkplace(profile, shared, { name, owner, canWrite = true }) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ')
  if (!clean || clean.length > 40 || /^[.]|[\/:,"\n]/.test(clean)) throw new Error('폴더 이름은 40자 안쪽으로, / : , " 없이 적어 주세요')
  const dir = join(WORK_BASE, String(owner || profile).replace(/[\/:,"\n]/g, ''), clean)
  if (existsSync(dir)) throw new Error('같은 이름의 폴더가 이미 있어요')
  // 열 수 있는 자리인지 먼저 확인하고 만든다
  const rules = rulesFor(stageOf(profile))
  const life = readLife(profile)
  if (!rules.workplaces) throw new Error('아직 어려서 일터를 가질 수 없어요. 사춘기가 되면 열려요')
  if (life.workplaces.length >= rules.workplaces) throw new Error(`지금은 일터를 ${rules.workplaces}곳까지 가질 수 있어요`)
  mkdirSync(dir, { recursive: true })
  // 주민을 위해 새로 만든 빈 폴더라, 쓰기 자격이 있으면 쓰게 연다 (없으면 읽기만 — 자격을 얻은 뒤 보호자가 바꿔 준다)
  return addWorkplace(profile, shared, { path: dir, mode: rules.write && canWrite ? 'rw' : 'ro', canWrite })
}

/** 📝 이 일터에서 지킬 것 — 일을 맡길 때마다 주민에게 함께 전한다 */
export function setWorkplaceNote(profile, id, note) {
  const life = readLife(profile)
  if (!life.workplaces.some((w) => w.id === id)) throw new Error('그런 일터가 없어요')
  const text = String(note ?? '').replace(/\r/g, '').trim().slice(0, 600)
  writeLife(profile, { ...life, workplaces: life.workplaces.map((w) => (w.id === id ? { ...w, note: text } : w)) }, { type: 'note', path: life.workplaces.find((w) => w.id === id).path })
  return lifeInfo(profile)
}

/**
 * 📚 공부한 것 가져오기 — 수업에서 만든 결과물을 일터의 "공부한 것" 폴더로 복사한다.
 * 수업 결과물은 Hermes 안쪽 폴더에 있어서 보호자 눈에 안 보이고 일의 재료로 쓰기도 어렵다. 복사는 브릿지가 하므로 읽기 전용 일터에도 넣을 수 있다.
 * 이미 가져온 수업은 건너뛴다 (다시 누르면 새로 끝낸 수업만 온다).
 */
export function importStudies(profile, id) {
  const life = readLife(profile)
  const w = life.workplaces.find((x) => x.id === id)
  if (!w || !existsSync(w.path)) throw new Error('폴더를 찾을 수 없어요')
  let lessons = []
  try {
    const d = JSON.parse(readFileSync(join(profileDir(profile), 'omh', 'game.json'), 'utf8'))
    lessons = ((d.game ?? d).curriculum?.lessons ?? []).filter((l) => l.status === 'done')
  } catch {}
  const dest = join(w.path, '공부한 것')
  mkdirSync(dest, { recursive: true })
  const taken = new Set(readdirSync(dest))
  let added = 0
  const rows = []
  lessons.forEach((l, i) => {
    const src = join(profileDir(profile), 'workspace', 'lessons', String(l.id).replace(/[^\w-]/g, ''))
    if (!existsSync(src)) return
    const title = String(l.title ?? '수업').replace(/[\/:,"\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50)
    const name = `${String(i + 1).padStart(2, '0')} ${title}`
    const score = l.result?.grade?.score
    rows.push(`- ${name}${score != null ? ` (${score}점)` : ''}`)
    if (taken.has(name)) return
    cpSync(src, join(dest, name), { recursive: true, filter: (f) => !/(^|\/)(\.DS_Store|reference\.md)$/.test(f) })
    added++
  })
  writeFileSync(join(dest, '읽어 보세요.md'), `# 공부한 것\n\n수업에서 직접 만든 결과물이에요. 일을 맡을 때 재료와 본보기로 써요.\n\n${rows.join('\n')}\n`)
  if (added) writeLife(profile, life, { type: 'import', path: dest, name: `${added}개` })
  return { ...lifeInfo(profile), imported: added, total: rows.length }
}

/** Finder에서 일터 열기 */
export async function revealWorkplace(profile, id) {
  const w = readLife(profile).workplaces.find((x) => x.id === id)
  if (!w || !existsSync(w.path)) throw new Error('폴더를 찾을 수 없어요')
  await sh('/usr/bin/open', [w.path])
  return { ok: true }
}

const sh = (cmd, args, timeout = 30_000) =>
  new Promise((resolve) => execFile(cmd, args, { timeout }, (error, stdout, stderr) => resolve({ code: error ? (error.code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr) })))

/** 이 맥에서 폴더 고르는 창을 띄운다 (보호자가 컴퓨터 앞에 있을 때만 의미가 있다) */
export async function chooseFolder(name) {
  const r = await sh('osascript', ['-e', `POSIX path of (choose folder with prompt "${String(name).replace(/["\\]/g, '')}에게 열어 줄 폴더를 골라 주세요")`], 180_000)
  if (r.code !== 0) return { path: null }
  return { path: r.stdout.trim().replace(/\/$/, '') }
}

/** ⌨️ 터미널 이름 — `mir "이거 정리해 줘"`처럼 어디서든 부른다 (Hermes의 프로필 별칭) */
export async function setAlias(profile, name) {
  const life = readLife(profile)
  if (!name) {
    if (!life.alias) return lifeInfo(profile)
    const r = await run(['profile', 'alias', profile, '--remove', '--name', life.alias], { timeoutMs: 60_000 })
    if (r.code !== 0) throw new Error('터미널 이름을 지우지 못했어요')
    writeLife(profile, { ...life, alias: null }, { type: 'alias-off', name: life.alias })
    return lifeInfo(profile)
  }
  if (!rulesFor(stageOf(profile)).alias) throw new Error('터미널 이름은 청년이 되어야 가질 수 있어요')
  const alias = String(name).trim().toLowerCase()
  if (!/^[a-z][a-z0-9-]{1,15}$/.test(alias)) throw new Error('영어 소문자로 시작하는 2~16자 이름을 적어 주세요 (숫자와 - 가능)')
  if (alias !== life.alias && (await sh('/usr/bin/which', [alias])).code === 0) throw new Error(`"${alias}"는 이미 이 컴퓨터에 있는 명령이에요. 다른 이름을 골라 주세요`)
  if (life.alias && life.alias !== alias) await run(['profile', 'alias', profile, '--remove', '--name', life.alias], { timeoutMs: 60_000 })
  const r = await run(['profile', 'alias', profile, '--name', alias], { timeoutMs: 60_000 })
  if (r.code !== 0) throw new Error(`터미널 이름을 만들지 못했어요: ${(r.stderr || r.stdout).trim().split('\n').pop()?.slice(0, 120) ?? ''}`)
  writeLife(profile, { ...life, alias }, { type: 'alias', name: alias })
  return lifeInfo(profile)
}

/** 일을 맡길 때 주민에게 알려 주는 일터 안내 */
export function workplaceGuide(profile) {
  const places = readLife(profile).workplaces.filter((w) => existsSync(w.path))
  if (!places.length) return ''
  return `
[일터 — 보호자가 열어 준 이 컴퓨터의 진짜 폴더]
${places.map((w) => `- ${CONTAINER_WORK}/${w.id} = "${w.name}" (${w.mode === 'rw' ? '읽고 쓸 수 있음' : '읽기만'})${w.note ? `\n  보호자가 이 폴더에 일러둔 말: ${w.note.replace(/\n/g, ' / ')}` : ''}`).join('\n')}
일터 안에 "공부한 것" 폴더가 있으면 네가 수업에서 만든 결과물이다 — 먼저 읽어 보고 재료와 본보기로 쓴다.
규칙: 이 일에 필요할 때만 들여다본다. 읽기만 되는 곳은 고치려 하지 않는다. 쓸 수 있는 곳이라도 있던 파일을 지우거나 덮어쓰지 말고 새 파일로 만든다 — 꼭 고쳐야 하면 무엇을 왜 바꿨는지 결과 메모에 적는다. 열쇠·비밀번호처럼 보이는 내용은 옮겨 적지 않는다.
`
}
