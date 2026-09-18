/**
 * 검토함 — 에이전트가 스스로 남긴 기억·스킬을 보호자가 확인하고, 고치거나 치운다.
 * 웹에서 읽은 글이 기억에 섞여 들어가는 것(오염)을 막는 안전장치이자, 보호자가 직접 가르치는 또 하나의 방법.
 * 확인 상태는 주민 프로필 omh/review.json, 치운 기억·스킬 기록은 omh/review-trash.json (되돌리기용).
 * 스킬은 지우지 않고 Hermes curator archive로 보관한다 (언제든 되돌릴 수 있다).
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { profileDir, readText, run, runProfile } from './hermes.mjs'
import { findSkillFiles, frontmatter, parseUsage } from './growth.mjs'

const MEMORY_FILES = { 'MEMORY.md': 'memory', 'USER.md': 'user' }
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)
const reviewFile = (p) => join(profileDir(p), 'omh', 'review.json')
const trashFile = (p) => join(profileDir(p), 'omh', 'review-trash.json')

const readJson = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}
function writeAtomic(file, text) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text)
  renameSync(tmp, file)
}

function stateOf(profile) {
  const s = readJson(reviewFile(profile), {})
  return { memory: Array.isArray(s.memory) ? s.memory : [], skills: s.skills && typeof s.skills === 'object' ? s.skills : {} }
}
const saveState = (profile, s) => writeAtomic(reviewFile(profile), JSON.stringify(s, null, 2))
const trashOf = (profile) => readJson(trashFile(profile), [])
const saveTrash = (profile, t) => writeAtomic(trashFile(profile), JSON.stringify(t.slice(0, 50), null, 2))

/** Hermes 기억 파일은 항목 사이를 § 로 나눈다 (없으면 줄 단위) — 고쳐 쓸 때 원문을 그대로 다룬다 */
const rawEntries = (text) =>
  (text.includes('§') ? text.split('§') : text.split('\n')).map((e) => e.trim()).filter(Boolean)
const memoryPath = (profile, file) => join(profileDir(profile), 'memories', file)
const writeMemory = (profile, file, entries) => writeAtomic(memoryPath(profile, file), entries.length ? `${entries.join('\n§\n')}\n` : '')

/**
 * 보호자가 승인한 문장을 진짜 기억(MEMORY.md)에 남긴다 (📔 하루 정리에서 부른다).
 * 승인한 것이므로 검토함에서는 "확인함"으로 표시된 채 들어간다.
 */
export function appendMemory(profile, text) {
  const clean = String(text ?? '').replace(/§/g, '').trim().slice(0, 600)
  if (!clean) throw new Error('남길 내용이 비어 있어요')
  const entries = rawEntries(readText(memoryPath(profile, 'MEMORY.md')))
  if (!entries.includes(clean)) entries.push(clean)
  writeMemory(profile, 'MEMORY.md', entries)
  const state = stateOf(profile)
  state.memory = [...new Set([...state.memory, `MEMORY.md:${hash(clean)}`])]
  saveState(profile, state)
  return clean
}

/** 에이전트가 만든 스킬만 (기본 제공·허브 설치 스킬은 검토 대상이 아니다) */
export async function learnedSkills(profile) {
  const root = join(profileDir(profile), 'skills')
  const usage = parseUsage((await runProfile(profile, ['curator', 'usage'], { timeoutMs: 60_000 })).stdout)
  return findSkillFiles(root)
    .map((file) => {
      const text = readText(file)
      const meta = frontmatter(text)
      const folder = relative(root, file).split(sep)
      const name = meta.name ?? folder.at(-2)
      return {
        name,
        description: meta.description ?? '',
        category: meta.category ?? (folder.length > 2 ? folder[0] : 'general'),
        origin: usage[name]?.origin ?? 'agent',
        use: usage[name]?.use ?? 0,
        view: usage[name]?.view ?? 0,
        patch: usage[name]?.patch ?? 0,
        lastActivity: usage[name]?.last ?? 'never',
        hash: hash(text),
        updatedAt: statSync(file).mtimeMs,
        file,
      }
    })
    .filter((s) => s.origin !== 'bundled' && s.origin !== 'hub')
}

export async function reviewInbox(profile) {
  const state = stateOf(profile)
  const memories = Object.entries(MEMORY_FILES).flatMap(([file, kind]) =>
    rawEntries(readText(memoryPath(profile, file))).map((text) => {
      const id = `${file}:${hash(text)}`
      return { id, file, kind, text, reviewed: state.memory.includes(id) }
    }),
  )
  const skills = (await learnedSkills(profile)).map(({ file, hash: h, ...s }) => ({
    ...s,
    id: s.name,
    status: state.skills[s.name] === h ? 'reviewed' : state.skills[s.name] ? 'changed' : 'new',
  }))
  return {
    memories,
    skills,
    trash: trashOf(profile).slice(0, 20),
    pending: memories.filter((m) => !m.reviewed).length + skills.filter((s) => s.status !== 'reviewed').length,
  }
}

export async function reviewSkillText(profile, name) {
  const skill = (await learnedSkills(profile)).find((s) => s.name === name)
  if (!skill) throw new Error('스킬을 찾을 수 없어요')
  return readText(skill.file).slice(0, 60_000)
}

function findMemory(profile, id) {
  const cut = String(id ?? '').indexOf(':')
  const file = String(id).slice(0, cut)
  if (cut < 1 || !MEMORY_FILES[file]) throw new Error('기억 정보가 올바르지 않아요')
  const entries = rawEntries(readText(memoryPath(profile, file)))
  const index = entries.findIndex((e) => `${file}:${hash(e)}` === id)
  if (index < 0) throw new Error('기억을 찾을 수 없어요 (그사이 바뀌었을 수 있어요). 새로 고침해 주세요.')
  return { file, entries, index }
}

export async function reviewAction(profile, { action, id, text }) {
  const state = stateOf(profile)
  const trash = trashOf(profile)
  const isMemory = String(id ?? '').includes(':')

  if (action === 'keep-all') {
    const inbox = await reviewInbox(profile)
    state.memory = inbox.memories.map((m) => m.id)
    for (const s of await learnedSkills(profile)) state.skills[s.name] = s.hash
  } else if (action === 'keep' && isMemory) {
    findMemory(profile, id)
    if (!state.memory.includes(id)) state.memory.push(id)
  } else if (action === 'keep') {
    const skill = (await learnedSkills(profile)).find((s) => s.name === id)
    if (!skill) throw new Error('스킬을 찾을 수 없어요')
    state.skills[skill.name] = skill.hash
  } else if (action === 'edit' && isMemory) {
    const { file, entries, index } = findMemory(profile, id)
    const clean = String(text ?? '').replace(/§/g, '').trim().slice(0, 600)
    if (!clean) throw new Error('고친 내용이 비어 있어요. 지우려면 지우기를 눌러 주세요.')
    trash.unshift({ at: Date.now(), kind: 'memory-edit', file, text: entries[index], after: clean })
    entries[index] = clean
    writeMemory(profile, file, entries)
    state.memory.push(`${file}:${hash(clean)}`)
  } else if (action === 'delete' && isMemory) {
    const { file, entries, index } = findMemory(profile, id)
    const [removed] = entries.splice(index, 1)
    writeMemory(profile, file, entries)
    trash.unshift({ at: Date.now(), kind: 'memory', file, text: removed })
  } else if (action === 'archive') {
    const skill = (await learnedSkills(profile)).find((s) => s.name === id)
    if (!skill) throw new Error('에이전트가 만든 스킬만 치울 수 있어요')
    const r = await run(['-p', profile, 'curator', 'archive', skill.name], { timeoutMs: 60_000 })
    if (r.code !== 0) throw new Error(`스킬을 보관하지 못했어요: ${(r.stderr || r.stdout).trim().slice(-200)}`)
    delete state.skills[skill.name]
    trash.unshift({ at: Date.now(), kind: 'skill', name: skill.name, description: skill.description })
  } else if (action === 'restore') {
    const i = trash.findIndex((t) => String(t.at) === String(id))
    if (i < 0) throw new Error('되돌릴 기록을 찾을 수 없어요')
    const t = trash[i]
    if (t.kind === 'skill') {
      const r = await run(['-p', profile, 'curator', 'restore', t.name], { timeoutMs: 60_000 })
      if (r.code !== 0) throw new Error(`스킬을 되돌리지 못했어요: ${(r.stderr || r.stdout).trim().slice(-200)}`)
    } else if (MEMORY_FILES[t.file]) {
      const entries = rawEntries(readText(memoryPath(profile, t.file)))
      const current = t.kind === 'memory-edit' ? entries.indexOf(t.after) : -1
      if (current >= 0) entries[current] = t.text
      else if (!entries.includes(t.text)) entries.push(t.text)
      writeMemory(profile, t.file, entries)
      state.memory.push(`${t.file}:${hash(t.text)}`)
    }
    trash.splice(i, 1)
  } else {
    throw new Error('알 수 없는 검토 동작이에요')
  }

  // 지금 있는 항목의 확인 표시만 남긴다
  const live = new Set(Object.keys(MEMORY_FILES).flatMap((file) => rawEntries(readText(memoryPath(profile, file))).map((e) => `${file}:${hash(e)}`)))
  state.memory = [...new Set(state.memory)].filter((m) => live.has(m))
  saveState(profile, state)
  saveTrash(profile, trash)
}
