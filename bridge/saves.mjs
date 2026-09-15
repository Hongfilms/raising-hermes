/**
 * 성장 기록(게임 저장)의 원본을 내 컴퓨터 — 주민 프로필 폴더 omh/game.json — 에 둔다.
 * 브라우저 저장소는 화면을 빨리 열기 위한 사본일 뿐이라, 브라우저를 바꾸거나 저장소를 지워도 기록이 남는다.
 * rev(버전)로 여러 창·브라우저가 동시에 쓸 때 오래된 화면이 새 기록을 덮어쓰지 못하게 한다.
 * 이 폴더는 Docker 수업 폴더에 연결되지 않으므로 에이전트가 자기 점수를 고칠 수 없다.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { profileDir } from './hermes.mjs'

const MAX_BYTES = 2_500_000
const KEEP_DAILY = 14
const dirOf = (profile) => join(profileDir(profile), 'omh')
const fileOf = (profile) => join(dirOf(profile), 'game.json')

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text)
  renameSync(tmp, file)
}

export function readSave(profile) {
  try {
    const s = JSON.parse(readFileSync(fileOf(profile), 'utf8'))
    return { rev: Number(s.rev) || 0, savedAt: s.savedAt ?? null, game: s.game ?? null }
  } catch {
    return { rev: 0, savedAt: null, game: null }
  }
}

/** baseRev가 지금 버전과 같을 때만 저장한다. 다르면 저장하지 않고 최신 기록을 돌려준다. */
export function writeSave(profile, baseRev, game) {
  const current = readSave(profile)
  if (current.rev !== baseRev) return { conflict: true, ...current }
  if (game !== null) {
    if (typeof game !== 'object' || Array.isArray(game) || game.version !== 2) throw new Error('게임 기록 형식이 올바르지 않아요')
    if (game.profile !== profile) throw new Error('다른 주민의 기록이에요')
  }
  const savedAt = Date.now()
  const text = JSON.stringify({ rev: current.rev + 1, savedAt, game })
  if (text.length > MAX_BYTES) throw new Error('게임 기록이 너무 커요')

  const dir = dirOf(profile)
  mkdirSync(dir, { recursive: true })
  if (current.game) {
    // 하루 한 번 사본을 남긴다 — 기록이 망가지거나 실수로 지워도 되돌릴 수 있게
    const daily = join(dir, `game.${localDay()}.json`)
    if (!existsSync(daily)) copyFileSync(fileOf(profile), daily)
    const olds = readdirSync(dir)
      .filter((f) => /^game\.\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
    for (const f of olds.slice(0, -KEEP_DAILY)) rmSync(join(dir, f), { force: true })
    if (game === null) copyFileSync(fileOf(profile), join(dir, `game.reset-${savedAt}.json`))
  }
  writeAtomic(fileOf(profile), text)
  return { conflict: false, rev: current.rev + 1, savedAt }
}

/** 백업에서 되살린 주민: 기록을 새 이름표로 새로 시작한다 */
export function replaceSave(profile, game) {
  mkdirSync(dirOf(profile), { recursive: true })
  writeAtomic(fileOf(profile), JSON.stringify({ rev: 1, savedAt: Date.now(), game: game ? { ...game, profile } : null }))
}
