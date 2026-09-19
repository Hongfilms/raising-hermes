/**
 * 🏘️ 살아 있는 마을의 온톨로지 — 장소 · 주민 · NPC · 관계 · 사건을 구조화된 사실로 만든다.
 *
 * - 주민이 어디서 무엇을 하는지는 "실제 상태"에서 나온다: 진행 중인 수업·시험·맡긴 일·자율 학습·마을 의뢰 → 그 장소,
 *   체력(실제 사용 한도)이 바닥이면 쉬고, 밤엔 잔다. 그 밖엔 시간대별 일과 (토큰 0).
 * - 작은 로컬 모델에게는 사실 조각만 짧게 준다 → 지어내지 않고 입력도 가볍다. 못 쓰면 틀 문장.
 * - 대화는 마을 사건 기록(world-events.json)에 남는다 → 나중에 밤 성찰(교사 두뇌)의 재료.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMAINS } from './curriculum.mjs'
import { thinkJson } from './localbrain.mjs'
import { readLearning } from './learning.mjs'
import { readSave } from './saves.mjs'
import { TIRED_AT } from './stamina.mjs'
import { josa, news, residentInfo, residentName, residentProfiles, VILLAGE_DIR } from './village.mjs'

const EVENTS_FILE = join(VILLAGE_DIR, 'world-events.json')

export const PLACES = {
  home: { name: '집', about: '주민이 자고 쉬는 곳' },
  plaza: { name: '광장', about: '마을 게시판과 소식이 모이는 곳' },
  library: { name: '도서관', about: '수업과 실력 시험을 보는 곳' },
  workshop: { name: '작업실', about: '보호자가 맡긴 일을 하는 곳' },
  training: { name: '훈련장', about: '스스로 연습(자율 학습)하는 곳' },
  cafe: { name: '카페', about: '쉬면서 수다 떠는 곳' },
  shop: { name: '잡화점', about: '가구와 물건을 파는 곳' },
}

export const NPCS = [
  { id: 'npc-lumi', name: '루미', role: '도서관 사서', place: 'library', personality: '차분하고 책을 좋아한다. 주민들의 시험 점수를 꼼꼼히 기억한다', speech: '조곤조곤한 존댓말' },
  { id: 'npc-felix', name: '펠릭스', role: '게시판지기', place: 'plaza', personality: '마을 소식을 누구보다 빨리 전하는 소식통', speech: '활기찬 반말' },
  { id: 'npc-mocha', name: '모카', role: '카페 주인', place: 'cafe', personality: '다정하고 주민들 컨디션을 챙긴다', speech: '따뜻한 존댓말' },
  { id: 'npc-dotori', name: '도토리', role: '잡화점 주인', place: 'shop', personality: '장사 수완이 좋고 새 가구 자랑을 좋아한다', speech: '능청스러운 말투' },
  { id: 'npc-bolt', name: '볼트', role: '작업반장', place: 'workshop', personality: '무뚝뚝하지만 일 잘한 주민은 꼭 인정한다', speech: '짧고 굵은 반말' },
  { id: 'npc-sage', name: '세이지', role: '훈련 교관', place: 'training', personality: '엄격하지만 발전을 보면 누구보다 기뻐한다', speech: '힘찬 존댓말' },
]

const RACE = { human: '인간', demon: '마족', spirit: '정령', automata: '오토마타' }

const periodOf = (h) => (h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 18 ? 'day' : h >= 18 && h < 21 ? 'evening' : 'night')
const PERIOD_NAME = { dawn: '이른 아침', day: '낮', evening: '저녁', night: '밤' }
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** 진행 중인 작업이 이 주민의 것이면 그 장소와 할 일 */
function jobActivity(running, profile) {
  if (!running) return null
  if (running.type === 'quest') {
    return (running.quest?.steps ?? []).some((s) => s.profile === profile) ? { place: 'plaza', activity: 'quest', label: '마을 의뢰를 하는 중' } : null
  }
  if (running.profile !== profile) return null
  if (running.type === 'learning') return { place: 'training', activity: 'learning', label: '스스로 연습하는 중' }
  const source = running.lesson?.source
  if (source === 'exam') return { place: 'library', activity: 'exam', label: '실력 시험을 보는 중' }
  if (source === 'work') return { place: 'workshop', activity: 'work', label: '맡긴 일을 하는 중' }
  return { place: 'library', activity: 'lesson', label: '수업을 듣는 중' }
}

/** 할 일이 없을 때의 일과 (2시간마다 바뀌고, 주민마다 다르다) */
function routine(profile, hour, tired) {
  if (hour >= 22 || hour < 7) return { place: 'home', activity: 'sleep', label: '자는 중' }
  if (tired) return hour < 18 ? { place: 'cafe', activity: 'rest', label: '지쳐서 카페에서 쉬는 중' } : { place: 'home', activity: 'rest', label: '집에서 쉬는 중' }
  const options = [
    { place: 'plaza', activity: 'stroll', label: '광장을 산책하는 중' },
    { place: 'cafe', activity: 'chat', label: '카페에서 쉬는 중' },
    { place: 'library', activity: 'read', label: '도서관에서 책 읽는 중' },
    { place: 'training', activity: 'stretch', label: '훈련장에서 몸 푸는 중' },
    { place: 'shop', activity: 'browse', label: '잡화점 구경하는 중' },
  ]
  return options[(Math.floor(hour / 2) + hash(profile)) % options.length]
}

export function worldState({ running, stamina }) {
  const hour = new Date().getHours()
  const tired = !!(stamina?.available && stamina.stamina != null && stamina.stamina < TIRED_AT)
  const residents = residentProfiles().map((profile, index) => {
    const info = residentInfo(profile)
    const meta = info.meta ?? {}
    const game = readSave(profile).game
    const busy = jobActivity(running, profile)
    return {
      id: profile,
      kind: 'resident',
      name: meta.name || profile,
      race: meta.race ?? 'human',
      look: meta.look ?? 'boy',
      hair: meta.hair ?? '#8b5a3c',
      role: game?.curriculum?.goal?.job ?? '견습 헤르메스',
      house: index,
      loggedIn: info.loggedIn,
      busy: !!busy,
      ...(busy ?? routine(profile, hour, tired)),
    }
  })
  const npcs = NPCS.map((n) => ({ id: n.id, kind: 'npc', name: n.name, role: n.role, place: n.place, activity: 'work', label: `${josa(PLACES[n.place].name, '을', '를')} 지키는 중`, busy: false }))
  return { at: Date.now(), hour, period: periodOf(hour), tired, stamina: stamina?.available ? stamina.stamina ?? null : null, residents, npcs, events: worldEvents(12) }
}

// ── 사실 조각 (작은 모델용) ──

function strengths(profile) {
  const best = {}
  const game = readSave(profile).game
  for (const e of game?.exams ?? []) {
    const s = e.result?.grade?.score
    if (s != null && !e.model) best[e.domain] = Math.max(best[e.domain] ?? 0, s)
  }
  for (const c of readLearning(profile).cycles) {
    if (c.verify?.counted && c.verify.score != null) best[c.domain] = Math.max(best[c.domain] ?? 0, c.verify.score)
  }
  return Object.entries(best)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([d, s]) => `${DOMAINS[d]?.label ?? d} 시험 ${s}점`)
}

function factsOf(actor) {
  if (actor.kind === 'npc') {
    const n = NPCS.find((x) => x.id === actor.id)
    return { name: n.name, who: `${PLACES[n.place].name}의 ${n.role}`, personality: n.personality, speech: n.speech }
  }
  const taughtBy = residentProfiles()
    .filter((p) => p !== actor.id)
    .flatMap((p) => readLearning(p).cycles.filter((c) => (c.sharedTo ?? []).includes(actor.id)).map((c) => `${residentName(p)}에게 ${josa(c.skillName, '을', '를')} 배움`))
  return {
    name: actor.name,
    who: `${RACE[actor.race] ?? actor.race} 주민, ${actor.role}`,
    now: actor.label,
    strengths: strengths(actor.id),
    recent: news(40)
      .filter((n) => n.profile === actor.id)
      .slice(0, 3)
      .map((n) => n.text),
    learned_from_friends: taughtBy.slice(0, 2),
  }
}

// ── 사건 기록 ──

export function worldEvents(limit = 20) {
  try {
    return JSON.parse(readFileSync(EVENTS_FILE, 'utf8')).slice(0, limit)
  } catch {
    return []
  }
}

function logEvent(event) {
  const all = [{ at: Date.now(), ...event }, ...worldEvents(200)].slice(0, 200)
  mkdirSync(VILLAGE_DIR, { recursive: true })
  const tmp = `${EVENTS_FILE}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(all, null, 2))
  renameSync(tmp, EVENTS_FILE)
}

const findActor = (state, id) => [...state.residents, ...state.npcs].find((a) => a.id === id)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const clean = (text, max = 80) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

// ── 주민끼리 마주쳤을 때 ──

const lastChatter = new Map()

export async function chatter(aId, bId, state) {
  const a = findActor(state, aId)
  const b = findActor(state, bId)
  if (!a || !b || a.id === b.id) throw new Error('대화할 주민을 찾을 수 없어요')
  const key = [a.id, b.id].sort().join('|')
  const last = lastChatter.get(key)
  if (last && Date.now() - last.at < 60_000) return last.value

  const place = PLACES[a.place]?.name ?? '마을'
  const facts = { place, time: PERIOD_NAME[state.period], a: factsOf(a), b: factsOf(b), village_news: news(2).map((n) => n.text) }
  const prompt = `너는 픽셀 마을 게임의 대사 작가야. 아래 JSON 사실만 근거로, ${josa(a.name, '과', '와')} ${b.name}가 ${place}에서 마주쳤을 때 주고받는 짧은 대화를 2~3줄 만들어.
규칙:
- 사실에 없는 사건·점수·이름은 절대 만들지 않는다.
- 각 줄은 한국어 40자 안팎. 각자 성격·말투를 지킨다.
- 인사, 근황, 서로의 최근 일에 대한 짧은 반응 정도로 가볍게.
사실:
${JSON.stringify(facts)}
JSON만 출력: {"lines":[{"speaker":"${a.name}","text":"..."},{"speaker":"${b.name}","text":"..."}]}`
  const out = await thinkJson(prompt, { maxTokens: 220 })
  let lines = Array.isArray(out?.lines)
    ? out.lines
        .filter((l) => (l?.speaker === a.name || l?.speaker === b.name) && typeof l?.text === 'string' && l.text.trim())
        .slice(0, 4)
        .map((l) => ({ speaker: l.speaker, text: clean(l.text) }))
    : []
  const source = lines.length >= 2 ? 'local' : 'template'
  if (source === 'template') {
    lines = [
      { speaker: a.name, text: pick([`안녕, ${b.name}!`, `${b.name}, 여기서 보네.`, `${b.name}, 오늘 어때?`]) },
      { speaker: b.name, text: pick(['응, 그럭저럭 지내!', '마침 쉬던 참이었어.', '오늘도 바빴지 뭐.']) },
    ]
  }
  const value = { lines: lines.map((l) => ({ ...l, id: l.speaker === a.name ? a.id : b.id })), source }
  lastChatter.set(key, { at: Date.now(), value })
  logEvent({ type: 'chatter', place: a.place, who: [a.id, b.id], lines, source })
  return value
}

// ── 보호자가 말을 걸었을 때 ──

export async function greet(targetId, state, guardianTitle = '보호자') {
  const t = findActor(state, targetId)
  if (!t) throw new Error('말을 걸 주민을 찾을 수 없어요')
  const who = clean(guardianTitle, 20) || '보호자'
  const facts = { place: PLACES[t.place]?.name, time: PERIOD_NAME[state.period], speaker: factsOf(t), listener: `${who} (마을 주민들을 키우는 보호자)`, village_news: news(2).map((n) => n.text) }
  const prompt = `너는 픽셀 마을 게임의 대사 작가야. 아래 JSON 사실만 근거로, ${josa(t.name, '이', '가')} ${facts.place}에서 ${who}를 만나 건네는 말을 1~2문장 만들어.
규칙: 사실에 없는 사건·점수·이름은 만들지 않는다 / 한국어 60자 안팎 / 성격·말투를 지킨다 / 지금 하는 일이나 최근 일을 자연스럽게 섞는다.
사실:
${JSON.stringify(facts)}
JSON만 출력: {"text":"..."}`
  const out = await thinkJson(prompt, { maxTokens: 160 })
  const text = typeof out?.text === 'string' && out.text.trim() ? clean(out.text, 120) : null
  const value = {
    text:
      text ??
      (t.kind === 'npc'
        ? pick([`어서 오세요, ${who}! ${PLACES[t.place].name}에 무슨 일이세요?`, `${who}, 오늘도 마을이 평화롭네요.`])
        : pick([`${who}! ${t.label.replace(/ 중$/, '')} 중이었어요.`, `${who}, 밖에서 보니 반가워요!`])),
    source: text ? 'local' : 'template',
  }
  logEvent({ type: 'greet', place: t.place, who: [t.id], lines: [{ speaker: t.name, text: value.text }], source: value.source })
  return value
}
