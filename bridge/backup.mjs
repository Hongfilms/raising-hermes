/**
 * 주민 백업·되살리기 — 오래 키운 에이전트를 잃지 않게.
 *
 * 담는 것(허용 목록만): 성격(SOUL.md) · 기억 · 스킬 · 수업 폴더 · 계획 · 성장 기록(omh/) · 그린 그림(cache/images) · 대화 기록(state.db 사본)
 * 절대 담지 않는 것: 로그인 정보(auth.json) · 환경 변수(.env) · 설정 파일(config.yaml) · 로그 · 캐시
 *   → 모델 이름·제공자·그림 도구 여부만 기록해 두고, 되살릴 때 다시 설정한다. 로그인은 보호자가 다시 한다.
 * 되살리기는 언제나 "새 주민"으로 한다 (지금 있는 주민을 덮어쓰지 않는다).
 */
import { execFile, spawn } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { profileDir, run } from './hermes.mjs'
import { replaceSave } from './saves.mjs'
import { VILLAGE_DIR, createResident, isResident, residentInfo, saveMeta, setImageTool } from './village.mjs'

export const BACKUP_DIR = join(VILLAGE_DIR, 'backups')
const FORMAT = 1
const INCLUDE = ['SOUL.md', 'memories', 'skills', 'workspace', 'plans', 'omh', 'cache/images', 'cache/generated/images']
const NEVER = new Set(['auth.json', 'auth.lock', '.env', 'config.yaml'])
const FILE_RE = /^(ohmyhermes|omh\d{2,3})-\d{8}-\d{6}\.tar\.gz$/
const SETTING_RE = /^[\w.:/-]{1,80}$/

function exec(cmd, args, { timeoutMs = 120_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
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

/** 복사할 때 거르기: 민감한 파일 · 잠금 파일 · 링크(폴더 밖을 가리킬 수 있어서) */
const keep = (src) => {
  const name = basename(src)
  if (NEVER.has(name) || name.endsWith('.lock')) return false
  return !lstatSync(src).isSymbolicLink()
}

const walkFiles = (dir) =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(join(dir, e.name)) : [join(dir, e.name)])) : []

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

const entryOf = (file, manifest) => ({
  file,
  profile: manifest.profile,
  name: manifest.name,
  createdAt: manifest.createdAt,
  size: statSync(join(BACKUP_DIR, file)).size,
  skills: manifest.skills ?? 0,
  lessonsDone: manifest.lessonsDone ?? 0,
})

export async function createBackup(profile, { gallery = {} } = {}) {
  if (!isResident(profile)) throw new Error('알 수 없는 주민이에요')
  const src = profileDir(profile)
  const stage = mkdtempSync(join(tmpdir(), 'omh-backup-'))
  try {
    const entries = new Set()
    for (const rel of INCLUDE) {
      const from = join(src, rel)
      if (!existsSync(from)) continue
      cpSync(from, join(stage, rel), { recursive: true, filter: keep })
      entries.add(rel.split('/')[0])
    }
    // 대화 기록 DB는 쓰는 중일 수 있어 sqlite 백업 명령으로 온전한 사본을 만든다
    if (existsSync(join(src, 'state.db'))) {
      const r = await exec('sqlite3', [join(src, 'state.db'), `.backup '${join(stage, 'state.db')}'`])
      if (r.code === 0 && existsSync(join(stage, 'state.db'))) entries.add('state.db')
    }

    const info = residentInfo(profile)
    let game = null
    try {
      game = JSON.parse(readFileSync(join(src, 'omh', 'game.json'), 'utf8')).game
    } catch {
      // 성장 기록이 아직 없으면 에이전트 데이터만 백업
    }
    const manifest = {
      format: FORMAT,
      createdAt: Date.now(),
      profile,
      name: info.meta.name || game?.name || profile,
      meta: info.meta,
      model: info.model,
      provider: info.provider,
      imageEnabled: info.imageEnabled,
      gallery,
      skills: walkFiles(join(stage, 'skills')).filter((f) => basename(f) === 'SKILL.md').length,
      lessonsDone: game?.lessonsDone ?? 0,
    }
    writeFileSync(join(stage, 'omh-backup.json'), JSON.stringify(manifest, null, 2))

    // 마지막 안전 확인: 로그인 정보·환경 변수·설정 파일이 섞였으면 백업을 만들지 않는다
    if (walkFiles(stage).some((f) => NEVER.has(basename(f)))) throw new Error('민감한 파일이 섞여 있어 백업을 중단했어요')

    mkdirSync(BACKUP_DIR, { recursive: true })
    const file = `${profile}-${stamp()}.tar.gz`
    const r = await exec('tar', ['-czf', join(BACKUP_DIR, file), '-C', stage, 'omh-backup.json', ...entries], { timeoutMs: 300_000 })
    if (r.code !== 0) {
      rmSync(join(BACKUP_DIR, file), { force: true })
      throw new Error(r.stderr.trim() || '압축하지 못했어요')
    }
    return entryOf(file, manifest)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

/**
 * 📥 다른 컴퓨터에서 가져온 꾸러미 넣기 — 파일 고르는 창을 띄워 백업 폴더로 복사한다 (원본은 그대로).
 * 꾸러미에는 로그인·열쇠·일터가 들어 있지 않다. 되살린 뒤 새 컴퓨터의 보호자가 두뇌 로그인과 일터를 다시 열어 준다.
 */
export async function importBackup() {
  const picked = await new Promise((resolve) =>
    execFile('osascript', ['-e', 'POSIX path of (choose file with prompt "가져올 주민 꾸러미(.tar.gz)를 골라 주세요")'], { timeout: 180_000 }, (error, stdout) => resolve(error ? '' : String(stdout).trim())),
  )
  if (!picked) return { imported: null }
  const name = basename(picked)
  if (!FILE_RE.test(name)) throw new Error('오 나의 헤르메스가 만든 꾸러미가 아니에요 (이름이 "주민-날짜-시각.tar.gz" 모양이어야 해요)')
  if (statSync(picked).size > 2_000_000_000) throw new Error('꾸러미가 너무 커요')
  // 안에 꾸러미 설명서가 있는지 먼저 본다
  const meta = await exec('tar', ['-xzOf', picked, 'omh-backup.json'])
  try {
    JSON.parse(meta.stdout)
  } catch {
    throw new Error('꾸러미를 읽지 못했어요 (설명서가 없어요)')
  }
  mkdirSync(BACKUP_DIR, { recursive: true })
  const dest = join(BACKUP_DIR, name)
  if (!existsSync(dest)) copyFileSync(picked, dest)
  return { imported: name }
}

export async function listBackups() {
  if (!existsSync(BACKUP_DIR)) return []
  const out = []
  for (const file of readdirSync(BACKUP_DIR).filter((f) => FILE_RE.test(f))) {
    const r = await exec('tar', ['-xzOf', join(BACKUP_DIR, file), 'omh-backup.json'])
    try {
      out.push(entryOf(file, JSON.parse(r.stdout)))
    } catch {
      // 망가진 백업은 목록에서 뺀다
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt)
}

export async function restoreBackup(file) {
  if (!FILE_RE.test(file) || !existsSync(join(BACKUP_DIR, file))) throw new Error('백업 파일을 찾을 수 없어요')
  const stage = mkdtempSync(join(tmpdir(), 'omh-restore-'))
  try {
    const x = await exec('tar', ['-xzf', join(BACKUP_DIR, file), '-C', stage], { timeoutMs: 300_000 })
    if (x.code !== 0) throw new Error(x.stderr.trim() || '압축을 풀지 못했어요')
    const manifest = JSON.parse(readFileSync(join(stage, 'omh-backup.json'), 'utf8'))
    if (manifest.format !== FORMAT) throw new Error('지원하지 않는 백업 형식이에요')

    const info = await createResident()
    const dest = profileDir(info.profile)
    for (const rel of INCLUDE) {
      const from = join(stage, rel)
      if (!existsSync(from)) continue
      rmSync(join(dest, rel), { recursive: true, force: true })
      cpSync(from, join(dest, rel), { recursive: true, filter: keep })
    }
    const db = join(stage, 'state.db')
    if (existsSync(db) && !lstatSync(db).isSymbolicLink()) {
      for (const f of ['state.db', 'state.db-wal', 'state.db-shm']) rmSync(join(dest, f), { force: true })
      cpSync(db, join(dest, 'state.db'))
    }

    // 성장 기록은 새 주민 이름표로 바꿔 단다
    let game = null
    try {
      game = JSON.parse(readFileSync(join(stage, 'omh', 'game.json'), 'utf8')).game
    } catch {
      // 성장 기록 없는 백업
    }
    replaceSave(info.profile, game)

    // 설정 파일은 백업에 없으니 기록해 둔 두뇌·그림 도구 설정만 다시 건다
    const now = residentInfo(info.profile)
    if (SETTING_RE.test(manifest.provider ?? '') && manifest.provider !== now.provider) await run(['-p', info.profile, 'config', 'set', 'model.provider', manifest.provider])
    if (SETTING_RE.test(manifest.model ?? '') && manifest.model !== now.model) await run(['-p', info.profile, 'config', 'set', 'model.default', manifest.model])
    if (manifest.imageEnabled === true) await setImageTool(info.profile, true).catch(() => undefined)

    const name = String(manifest.name || info.profile).slice(0, 20)
    saveMeta(info.profile, { ...(manifest.meta ?? {}), name })
    return { profile: info.profile, name, gallery: manifest.gallery ?? {} }
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
