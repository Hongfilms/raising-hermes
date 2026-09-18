/**
 * 🏭 공방 — 성장한 주민들이 실제로 일하는 공간. **가구를 놓는 순서가 곧 작업 순서**다.
 *
 * 작업대를 왼쪽부터 놓고 주민을 앉히면, 그 순서대로 여러 주민이 이어서 일한다
 * (지금 있는 "마을 의뢰"를 그대로 쓴다 → 글로 단계를 적던 걸 배치로 바꾼 것).
 * 꾸미고 배치하는 건 공짜. 라인을 돌릴 때만 보호자의 한도를 쓴다.
 *
 * 저장: ohmyhermes-village/studio.json
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMAINS } from './curriculum.mjs'
import { readLearning } from './learning.mjs'
import { readSave } from './saves.mjs'
import { QUEST_ROLES, VILLAGE_DIR, isResident, residentInfo, residentName, residentProfiles } from './village.mjs'

const FILE = join(VILLAGE_DIR, 'studio.json')
export const STUDIO = { cols: 16, rows: 10 }
const MAX_ITEMS = 40

/** 놓을 수 있는 물건 — 책상은 의뢰 역할과 1:1이고, 나머지는 기존 기능으로 이어진다 */
export const CATALOG = {
  'desk-research': { kind: 'desk', role: 'research', label: '조사 책상', icon: '🔎', about: '자료를 찾아 정리해요 (리서처)' },
  'desk-writing': { kind: 'desk', role: 'writing', label: '글쓰기 책상', icon: '✒️', about: '앞 단계 자료로 글을 써요 (작가)' },
  'desk-planning': { kind: 'desk', role: 'planning', label: '검토 책상', icon: '🗂️', about: '앞 단계를 검토하고 정리해요 (편집장)' },
  basket: { kind: 'basket', label: '결과 바구니', icon: '🧺', about: '끝난 일이 여기로 와요' },
  mailbox: { kind: 'mailbox', label: '우편함', icon: '📮', about: '🕊️ 전령 받는곳으로 이어져요' },
  shelf: { kind: 'shelf', label: '책장', icon: '📚', about: '주민이 만든 스킬이 꽂혀요' },
  plant: { kind: 'plant', label: '화분', icon: '🪴', about: '그냥 예뻐요' },
  rug: { kind: 'rug', label: '양탄자', icon: '🟫', about: '그냥 아늑해요' },
}

const read = () => {
  try {
    const s = JSON.parse(readFileSync(FILE, 'utf8'))
    return { items: Array.isArray(s.items) ? s.items : [] }
  } catch {
    // 처음 들어오면 기본 배치를 깔아 준다 (빈 방이면 뭘 해야 할지 모르니까)
    return {
      items: [
        { id: 'd1', type: 'desk-research', x: 3, y: 4, profile: null },
        { id: 'd2', type: 'desk-writing', x: 7, y: 4, profile: null },
        { id: 'b1', type: 'basket', x: 12, y: 4 },
        { id: 'm1', type: 'mailbox', x: 1, y: 1 },
        { id: 's1', type: 'shelf', x: 13, y: 1 },
      ],
    }
  }
}

function write(state) {
  mkdirSync(VILLAGE_DIR, { recursive: true })
  const tmp = `${FILE}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ items: state.items.slice(0, MAX_ITEMS) }, null, 2))
  renameSync(tmp, FILE)
}

/** 그 분야에서 이 주민이 실제로 받은 최고 점수 (책상 등급 = 진짜 실력) */
function scoreOf(profile, domain) {
  let best = null
  const game = readSave(profile).game
  for (const e of game?.exams ?? []) {
    const s = e.result?.grade?.score
    if (s != null && !e.model && e.domain === domain) best = Math.max(best ?? 0, s)
  }
  for (const c of readLearning(profile).cycles) {
    if (c.domain === domain && c.verify?.counted && c.verify.score != null) best = Math.max(best ?? 0, c.verify.score)
  }
  return best
}

/** 왼쪽 → 오른쪽(같으면 위 → 아래) 순서가 작업 순서 */
export function studioLine(items = read().items) {
  return items
    .filter((i) => CATALOG[i.type]?.kind === 'desk')
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .map((i) => {
      const c = CATALOG[i.type]
      const domain = QUEST_ROLES[c.role].domain
      return {
        id: i.id,
        role: c.role,
        label: c.label,
        icon: c.icon,
        domain,
        domainLabel: DOMAINS[domain]?.label ?? domain,
        profile: i.profile ?? null,
        name: i.profile ? residentName(i.profile) : null,
        score: i.profile ? scoreOf(i.profile, domain) : null,
        ready: !!(i.profile && isResident(i.profile) && residentInfo(i.profile).loggedIn),
      }
    })
}

export function studioInfo() {
  const { items } = read()
  const line = studioLine(items)
  const residents = residentProfiles().map((p) => {
    const info = residentInfo(p)
    return { profile: p, name: residentName(p), loggedIn: info.loggedIn, race: info.meta?.race ?? 'human', look: info.meta?.look ?? 'boy', hair: info.meta?.hair ?? '#8b5a3c' }
  })
  const problems = []
  if (!line.length) problems.push('작업대가 하나도 없어요. 책상을 놓아 주세요.')
  if (line.length > 4) problems.push('작업대는 4개까지만 이어서 일해요. 오른쪽 것부터 치워 주세요.')
  if (line.some((s) => !s.profile)) problems.push('빈 책상이 있어요. 주민을 앉혀 주세요.')
  if (line.some((s) => s.profile && !s.ready)) problems.push('두뇌 로그인이 안 된 주민이 앉아 있어요.')
  if (!items.some((i) => CATALOG[i.type]?.kind === 'basket')) problems.push('결과 바구니가 없어요 (결과를 어디에 둘지 정해 주세요).')
  return { size: STUDIO, catalog: CATALOG, items, line, residents, problems, canRun: problems.length === 0 }
}

const inside = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < STUDIO.cols && y >= 0 && y < STUDIO.rows

export function placeItem({ id, type, x, y, profile }) {
  const state = read()
  if (id) {
    const item = state.items.find((i) => i.id === id)
    if (!item) throw new Error('그 물건을 찾을 수 없어요')
    if (x != null && y != null) {
      if (!inside(x, y)) throw new Error('공방 밖에는 놓을 수 없어요')
      if (state.items.some((i) => i.id !== id && i.x === x && i.y === y)) throw new Error('거기엔 이미 뭔가 있어요')
      item.x = x
      item.y = y
    }
    if (profile !== undefined) {
      if (profile && !isResident(profile)) throw new Error('알 수 없는 주민이에요')
      if (profile && state.items.some((i) => i.id !== id && i.profile === profile)) throw new Error('그 주민은 이미 다른 책상에 앉아 있어요')
      item.profile = profile || null
    }
  } else {
    if (!CATALOG[type]) throw new Error('그런 물건은 없어요')
    if (!inside(x, y)) throw new Error('공방 밖에는 놓을 수 없어요')
    if (state.items.some((i) => i.x === x && i.y === y)) throw new Error('거기엔 이미 뭔가 있어요')
    if (state.items.length >= MAX_ITEMS) throw new Error('공방이 꽉 찼어요')
    state.items.push({ id: `it-${Date.now().toString(36)}`, type, x, y, ...(CATALOG[type].kind === 'desk' ? { profile: null } : {}) })
  }
  write(state)
  return studioInfo()
}

export function removeItem(id) {
  const state = read()
  const i = state.items.findIndex((x) => x.id === id)
  if (i < 0) throw new Error('그 물건을 찾을 수 없어요')
  state.items.splice(i, 1)
  write(state)
  return studioInfo()
}

/** 배치 그대로 마을 의뢰(여러 단계)로 바꾼다 — 실제 실행은 서버가 기존 길로 한다 */
export function lineToQuest({ title, request, depth }) {
  const info = studioInfo()
  if (!info.canRun) throw new Error(info.problems[0])
  return {
    title: String(title ?? '').trim().slice(0, 60) || info.line.map((s) => s.icon).join('') + ' 공방 작업',
    request: String(request ?? '').trim().slice(0, 1000),
    depth: depth === 'deep' ? 'deep' : 'quick',
    steps: info.line.map((s) => ({ profile: s.profile, role: s.role })),
  }
}
