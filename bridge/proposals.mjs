/**
 * 🙋 주민이 먼저 제안하기 — "이거 제가 할까요?"
 *
 * 무엇을 제안할지는 **진짜 상태**가 정한다 (안 본 시험, 약한 분야, 친구가 가진 스킬, 받는곳에 밀린 일).
 * 말투만 이 컴퓨터의 두뇌가 붙인다(토큰 0). 실행은 언제나 보호자가 승인할 때만 — 한도를 쓰는 건 보호자 돈이다.
 *
 * 저장: ohmyhermes-village/proposals.json (거절한 제안은 7일 동안 다시 올리지 않는다)
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMAINS } from './curriculum.mjs'
import { EXAMS } from './exams.mjs'
import { thinkJson } from './localbrain.mjs'
import { readLearning } from './learning.mjs'
import { readSave } from './saves.mjs'
import { courierInfo } from './courier.mjs'
import { josa, residentInfo, residentName, residentProfiles, VILLAGE_DIR } from './village.mjs'

const FILE = join(VILLAGE_DIR, 'proposals.json')
const MAX = 30
const DECLINE_COOLDOWN = 7 * 86_400_000
/** 이 시간이 지나도 받는곳에 그대로 있는 일은 주민이 먼저 맡겠다고 한다 */
const WAITING_TOO_LONG = 3 * 3_600_000
const clean = (text, max = 160) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function readAll() {
  try {
    const s = JSON.parse(readFileSync(FILE, 'utf8'))
    return Array.isArray(s) ? s : []
  } catch {
    return []
  }
}

function writeAll(list) {
  mkdirSync(VILLAGE_DIR, { recursive: true })
  const tmp = `${FILE}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(list.slice(0, MAX), null, 2))
  renameSync(tmp, FILE)
}

// ── 진짜 상태에서 "할 만한 일" 찾기 ──

function scoresOf(profile) {
  const best = {}
  const game = readSave(profile).game
  for (const e of game?.exams ?? []) {
    const s = e.result?.grade?.score
    if (s != null && !e.model) best[e.domain] = Math.max(best[e.domain] ?? 0, s)
  }
  for (const c of readLearning(profile).cycles) {
    if (c.verify?.counted && c.verify.score != null) best[c.domain] = Math.max(best[c.domain] ?? 0, c.verify.score)
  }
  return best
}

/** 주민 한 명이 지금 하고 싶어 할 만한 일 (가장 도움이 되는 것 하나) */
function seedsFor(profile) {
  const out = []
  const best = scoresOf(profile)
  const goalJob = readSave(profile).game?.curriculum?.goal?.job ?? null

  // 1) 아직 한 번도 안 본 시험 — 실력을 재야 뭘 고칠지 안다
  const untested = Object.keys(EXAMS).filter((d) => best[d] == null)
  if (untested.length) {
    const d = untested[0]
    out.push({ kind: 'exam', domain: d, why: `${DOMAINS[d]?.label ?? d} 실력을 아직 한 번도 재 본 적이 없어요`, priority: 3 })
  }

  // 2) 점수가 가장 낮은 분야 — 스스로 연습해서 올리고 싶다
  const scored = Object.entries(best).sort((a, b) => a[1] - b[1])
  if (scored.length && scored[0][1] < 80) {
    const [d, score] = scored[0]
    out.push({ kind: 'learning', domain: d, why: `${DOMAINS[d]?.label ?? d}가 ${score}점이라 제일 약해요`, priority: 2 })
  }

  // 3) 친구가 발전을 확인한 스킬 — 배우고 싶다
  for (const other of residentProfiles()) {
    if (other === profile) continue
    for (const c of readLearning(other).cycles) {
      if (c.outcome !== 'kept' || !c.skillName || (c.sharedTo ?? []).includes(profile)) continue
      out.push({ kind: 'share', from: other, cycleId: c.id, skillName: c.skillName, why: `${josa(residentName(other), '이', '가')} 연습으로 발전을 확인한 스킬이에요`, priority: 1 })
      break
    }
  }
  return { seeds: out, goalJob }
}

/** 받는곳에서 오래 기다리는 일 — 그 일을 맡기로 된 주민이 먼저 손을 든다 */
function waitingSeeds() {
  const now = Date.now()
  return courierInfo()
    .requests.filter((r) => r.status === 'pending' && r.profile && now - r.at > WAITING_TOO_LONG)
    .slice(0, 2)
    .map((r) => ({ kind: 'courier', profile: r.profile, requestId: r.id, title: r.title, why: '받는곳에서 기다린 지 좀 됐어요', priority: 4 }))
}

// ── 주민의 말 (로컬 두뇌, 토큰 0) ──

async function speak(profile, seed) {
  const name = residentName(profile)
  const what =
    seed.kind === 'exam'
      ? `${DOMAINS[seed.domain]?.label ?? seed.domain} 실력 시험을 보는 것`
      : seed.kind === 'learning'
        ? `${DOMAINS[seed.domain]?.label ?? seed.domain}를 스스로 연습하는 것`
        : seed.kind === 'share'
          ? `${residentName(seed.from)}에게 ${seed.skillName} 스킬을 배우는 것`
          : `받는곳에서 기다리는 "${seed.title}" 일을 맡는 것`
  const out = await thinkJson(
    `너는 육성 게임 주민 ${name}이야. 보호자에게 "${what}"을 해도 되는지 먼저 물어보는 말을 1문장으로 써.
규칙: 사실에 없는 내용은 만들지 않는다 / 이유(${seed.why})를 자연스럽게 담는다 / 한국어 50자 안팎 / 공손하되 씩씩하게.
JSON만 출력: {"text":"..."}`,
    { maxTokens: 140, timeoutMs: 20_000 },
  ).catch(() => null)
  const text = clean(out?.text, 160)
  return { text: text || `${seed.why}. 제가 ${what}을 해 봐도 될까요?`, source: text ? 'local' : 'template' }
}

// ── 제안 만들기 ──

const keyOf = (p) => `${p.profile}:${p.kind}:${p.domain ?? p.cycleId ?? p.requestId ?? ''}`

export async function refreshProposals() {
  const all = readAll()
  const now = Date.now()
  const blocked = new Set(
    all.filter((p) => p.status === 'pending' || (p.status === 'declined' && now - (p.decidedAt ?? 0) < DECLINE_COOLDOWN) || p.status === 'approved').map(keyOf),
  )
  const candidates = []
  for (const profile of residentProfiles()) {
    if (!residentInfo(profile).loggedIn) continue
    const { seeds } = seedsFor(profile)
    for (const s of seeds) candidates.push({ ...s, profile })
  }
  candidates.push(...waitingSeeds())
  candidates.sort((a, b) => b.priority - a.priority)

  const added = []
  for (const seed of candidates) {
    const p = { ...seed, id: `pp-${now.toString(36)}-${added.length}`, at: now, status: 'pending', name: residentName(seed.profile) }
    if (blocked.has(keyOf(p))) continue
    blocked.add(keyOf(p))
    const said = await speak(seed.profile, seed)
    all.unshift({ ...p, ...said })
    added.push(p)
    if (added.length >= 2) break // 한 번에 두 개까지만 (조르지 않게)
  }
  if (added.length) writeAll(all)
  return { added, list: proposalList() }
}

export function proposalList() {
  const all = readAll()
  return {
    pending: all.filter((p) => p.status === 'pending'),
    recent: all.filter((p) => p.status !== 'pending').slice(0, 10),
    count: all.filter((p) => p.status === 'pending').length,
  }
}

/** 보호자의 결정 — 승인하면 서버가 진짜로 시작할 수 있게 재료를 돌려준다 */
export function decideProposal(id, action) {
  const all = readAll()
  const p = all.find((x) => x.id === id && x.status === 'pending')
  if (!p) throw new Error('그 제안을 찾을 수 없어요')
  p.status = action === 'approve' ? 'approved' : 'declined'
  p.decidedAt = Date.now()
  writeAll(all)
  return p
}

export function markProposalDone(id, note) {
  const all = readAll()
  const p = all.find((x) => x.id === id)
  if (!p) return
  p.note = clean(note, 120)
  writeAll(all)
}
