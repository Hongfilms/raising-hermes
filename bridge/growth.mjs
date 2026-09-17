/**
 * 에이전트의 "실제 학습 상태" 스냅샷.
 * 게임의 성장 단계·능력치·직업은 전부 여기서 읽은 값으로 계산한다.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { AGENT_PROFILE, profileDir, readText, runProfile } from './hermes.mjs'

export function findSkillFiles(dir) {
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue // .archive 등은 제외
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...findSkillFiles(full))
    else if (entry.name === 'SKILL.md') out.push(full)
  }
  return out
}

export function frontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---/)
  if (!match) return {}
  const get = (key) => match[1].match(new RegExp(`^\\s*${key}:\\s*(.+)$`, 'm'))?.[1]?.trim().replace(/^["']|["']$/g, '')
  return { name: get('name'), description: get('description'), category: get('category') }
}

/** `hermes curator usage` 표 → { name: { origin, use, view, patch, activity, last } } */
export function parseUsage(stdout) {
  const rows = {}
  for (const line of stdout.split('\n')) {
    const m = line.match(/^\s+(\S+)\s+(bundled|agent|hub|user|\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/)
    if (m && m[1] !== 'skill') rows[m[1]] = { origin: m[2], use: +m[3], view: +m[4], patch: +m[5], activity: +m[6], last: m[7] }
  }
  return rows
}

/** MEMORY.md / USER.md 항목 분리 (Hermes는 § 구분자를 쓰고, 없으면 줄 단위) */
function memoryEntries(text) {
  const trimmed = text.trim()
  if (!trimmed) return []
  const parts = trimmed.includes('§') ? trimmed.split('§') : trimmed.split('\n')
  return parts.map((p) => p.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean)
}

/** 🔁 자율 학습에서 발전이 확인돼 남긴 검증 시험 점수 (bridge/learning.mjs가 기록) */
function selfExams(dir) {
  try {
    const s = JSON.parse(readText(join(dir, 'omh', 'learning.json')) || '{}')
    return (s.cycles ?? [])
      .filter((c) => c.verify?.counted && c.verify.score != null)
      .map((c) => ({ domain: c.domain, score: c.verify.score, at: c.finishedAt ?? c.startedAt, version: c.verify.version, folder: c.verify.folder, cycleId: c.id, outcome: c.outcome }))
  } catch {
    return []
  }
}

export async function snapshot(profile = AGENT_PROFILE) {
  const dir = profileDir(profile)
  const [journeyRes, usageRes, sessionsRes] = await Promise.all([
    runProfile(profile, ['journey', '--json'], { timeoutMs: 60_000 }),
    runProfile(profile, ['curator', 'usage'], { timeoutMs: 60_000 }),
    runProfile(profile, ['sessions', 'stats'], { timeoutMs: 60_000 }),
  ])

  let journey = null
  try {
    journey = JSON.parse(journeyRes.stdout.slice(journeyRes.stdout.indexOf('{')))
  } catch {
    journey = null
  }
  const usage = parseUsage(usageRes.stdout)
  const skillsRoot = join(dir, 'skills')

  const skills = findSkillFiles(skillsRoot).map((file) => {
    const meta = frontmatter(readText(file))
    const folder = relative(skillsRoot, file).split(sep)
    const name = meta.name ?? folder.at(-2)
    const u = usage[name] ?? {}
    return {
      name,
      description: meta.description ?? '',
      category: meta.category ?? (folder.length > 2 ? folder[0] : 'general'),
      origin: u.origin ?? 'agent',
      use: u.use ?? 0,
      view: u.view ?? 0,
      patch: u.patch ?? 0,
      updatedAt: statSync(file).mtimeMs,
    }
  })

  const num = (label) => Number(sessionsRes.stdout.match(new RegExp(`${label}:\\s*(\\d+)`))?.[1] ?? 0)

  return {
    at: Date.now(),
    profile,
    skills,
    learnedSkills: skills.filter((s) => s.origin !== 'bundled' && s.origin !== 'hub'),
    memory: memoryEntries(readText(join(dir, 'memories', 'MEMORY.md'))),
    userMemory: memoryEntries(readText(join(dir, 'memories', 'USER.md'))),
    sessions: { total: num('Total sessions'), messages: num('Total messages') },
    journey: journey?.stats ?? null,
    selfExams: selfExams(dir),
  }
}

/** 수업 전후 스냅샷 비교 → 실제로 무엇을 배웠는지 */
export function diff(before, after) {
  const prev = new Map(before.skills.map((s) => [s.name, s]))
  return {
    newSkills: after.learnedSkills.filter((s) => !prev.has(s.name)),
    improvedSkills: after.learnedSkills.filter((s) => prev.has(s.name) && s.updatedAt > prev.get(s.name).updatedAt),
    newMemories: after.memory.filter((m) => !before.memory.includes(m)),
    newUserMemories: after.userMemory.filter((m) => !before.userMemory.includes(m)),
  }
}
