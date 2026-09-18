/**
 * 💬 대화 라우팅 — 가벼운 수다는 이 컴퓨터의 두뇌가, 진짜 일은 Hermes가.
 *
 * 왜: 대화 한 번에도 도구 설명서가 통째로 들어가서 한도가 줄어든다(7-9). 인사·안부·짧은 잡담까지
 * 클라우드로 보낼 이유가 없다. 다만 **도구가 필요한 말은 반드시 Hermes로** 보낸다 — 로컬 두뇌는
 * 파일도, 검색도, 기억 저장도 못 하니 "했다"고 말하면 거짓말이 된다.
 *
 * 안전장치:
 * - 규칙으로 먼저 거른다(도구 낌새가 있으면 무조건 Hermes). 애매하면 Hermes가 기본값.
 * - 로컬이 답할 때도 근거는 진짜 사실 조각(이름·성격·최근 소식·시험 점수·가진 스킬)뿐이다.
 * - 로컬이 답한 대화는 다음 Hermes 호출 앞에 짧게 붙여 준다 → 주민이 흐름을 놓치지 않는다.
 * - 화면에 "이 컴퓨터 두뇌"라고 표시하고, 보호자가 언제든 끄거나 같은 말을 Hermes로 다시 물을 수 있다.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMAINS } from './curriculum.mjs'
import { findSkillFiles, frontmatter } from './growth.mjs'
import { profileDir, readText } from './hermes.mjs'
import { readLearning } from './learning.mjs'
import { thinkJson } from './localbrain.mjs'
import { readSave } from './saves.mjs'
import { VILLAGE_DIR, news, residentInfo, residentName } from './village.mjs'

const FILE = join(VILLAGE_DIR, 'chat-routing.json')
const MAX_LOCAL_CHARS = 100
const BUFFER_TURNS = 4

export function routingSettings() {
  let s = {}
  try {
    s = JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    // 처음
  }
  return { enabled: s.enabled !== false }
}

export function saveRouting(body) {
  const s = routingSettings()
  if (typeof body.enabled === 'boolean') s.enabled = body.enabled
  mkdirSync(VILLAGE_DIR, { recursive: true })
  writeFileSync(FILE, JSON.stringify(s, null, 2))
  return s
}

/** 도구가 필요한 낌새 — 하나라도 걸리면 Hermes로 (로컬은 이런 걸 할 수 없다) */
const TOOL_HINTS = [
  /그려|그림|이미지|사진|일러스트|로고|포스터/,
  /찾아|검색|알아봐|조사|최신|뉴스|기사|자료|출처|링크|https?:\/\//i,
  /파일|저장|폴더|경로|문서|정리해|작성|써\s?줘|만들어|고쳐|수정|바꿔\s?줘|코드|스크립트|프로그램/,
  /기억해|외워|잊지\s?마|메모/,
  /번역|요약|분석|계산|검토|리뷰|확인해/,
  /읽어|열어|보여\s?줘|출력|목록\s?만들/,
  /해\s?줘|해\s?주세요|부탁/,
]
/** 반대로 이런 건 로컬이 답해도 되는 가벼운 말 */
const SMALL_TALK = [
  /안녕|잘\s?잤|잘\s?자|반가|고마워|고맙|미안|사랑|좋아해|축하|화이팅|수고|잘했|잘한다|대단/,
  /뭐\s?해|뭐해|어때|어떄|괜찮|기분|피곤|힘들|졸려|심심|배고|날씨|기다렸|보고\s?싶/,
  /누구|이름이|몇\s?살|어디\s?살|좋아하는/,
]

/** 이 말을 누가 받을지 — 애매하면 Hermes (진짜 에이전트가 기본) */
export function classify(message) {
  const text = String(message ?? '').trim()
  if (!text) return { where: 'hermes', why: '빈 메시지' }
  if (TOOL_HINTS.some((re) => re.test(text))) return { where: 'hermes', why: '도구가 필요한 말' }
  if (SMALL_TALK.some((re) => re.test(text)) && text.length <= MAX_LOCAL_CHARS * 2) return { where: 'local', why: '가벼운 수다' }
  if (text.length <= MAX_LOCAL_CHARS && !/\?{2,}|[.!?]\s+\S/.test(text)) return { where: 'local', why: '짧은 한마디' }
  return { where: 'hermes', why: '긴 이야기' }
}

// ── 로컬이 답할 때 쓰는 사실 조각 ──

const SOUL_MARK = '<!-- oh-my-hermes:soul -->'
const clean = (text, max = 200) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function soulOf(profile) {
  const text = readText(join(profileDir(profile), 'SOUL.md'))
  const i = text.indexOf(SOUL_MARK)
  return clean(i < 0 ? text : text.slice(i + SOUL_MARK.length), 700)
}

function skillsOf(profile) {
  try {
    // 기본 제공 스킬(apple-notes 등)은 빼고, 주민이 배우며 만든 omh-* 스킬만 (검토함과 같은 기준)
    const learned = findSkillFiles(join(profileDir(profile), 'skills'))
      .map((file) => frontmatter(readText(file)))
      .filter((m) => m.name?.startsWith('omh-'))
    // 개수를 함께 준다 (안 그러면 작은 모델이 숫자를 지어낸다)
    return { count: learned.length, list: learned.slice(0, 8).map((m) => `${m.name}: ${clean(m.description, 60)}`) }
  } catch {
    return { count: 0, list: [] }
  }
}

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
  return Object.entries(best)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([d, s]) => `${DOMAINS[d]?.label ?? d} 시험 ${s}점`)
}

// ── 로컬이 답한 대화는 다음 Hermes 호출에 짧게 얹어 준다 ──

const buffers = new Map()

export function pushLocal(profile, user, reply) {
  const list = [...(buffers.get(profile) ?? []), { user: clean(user, 120), reply: clean(reply, 120) }].slice(-BUFFER_TURNS)
  buffers.set(profile, list)
}

/** Hermes에게 물을 때, 그사이 로컬로 나눈 가벼운 대화를 한 번만 앞에 붙인다 */
export function flushPrefix(profile) {
  const list = buffers.get(profile)
  if (!list?.length) return ''
  buffers.delete(profile)
  return `[방금 나눈 가벼운 대화 — 이 컴퓨터의 작은 두뇌가 대신 답한 것이라 너는 기억하지 못한다. 참고만 해]
${list.map((t) => `보호자: ${t.user}\n나(대신 답함): ${t.reply}`).join('\n')}

[지금 보호자가 물어본 것]
`
}

export const hasPending = (profile) => !!buffers.get(profile)?.length

// ── 로컬 답 만들기 ──

export async function localReply(profile, message, history = []) {
  const meta = residentInfo(profile).meta ?? {}
  const game = readSave(profile).game
  const skills = skillsOf(profile)
  const facts = {
    name: residentName(profile),
    나: soulOf(profile) || `${meta.race ?? 'human'} 주민`,
    목표_직업: game?.curriculum?.goal?.job ?? null,
    시험_점수: scoresOf(profile),
    가진_스킬_개수: skills.count,
    가진_스킬: skills.list,
    최근_소식: news(40)
      .filter((n) => n.profile === profile)
      .slice(0, 3)
      .map((n) => clean(n.text, 80)),
    보호자_호칭: game?.guardianTitle ?? '보호자',
  }
  const recent = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? '보호자' : '나'}: ${clean(m.content, 100)}`)
    .join('\n')
  const prompt = `너는 육성 게임 주민 ${facts.name}이고, 보호자와 가볍게 이야기 중이야. 아래 JSON 사실만 근거로 짧게 대답해.
규칙:
- 사실에 없는 사건·점수·이름은 절대 만들지 않는다. 모르면 "그건 잘 모르겠어요"라고 말한다.
- 스킬·점수·최근 일을 물으면 "가진_스킬"·"시험_점수"·"최근_소식"에 적힌 것만 그대로 말한다.
  개수를 말할 때는 "가진_스킬_개수"를 쓰고, 목록이 비어 있으면 "아직 없어요"라고 솔직히 말한다. 시험 제목을 스킬 이름처럼 말하지 않는다.
- 파일 만들기·검색·그림·기억 저장 같은 일은 지금 할 수 없다. 그런 부탁을 받으면 "그건 제대로 해볼게요, 다시 한 번 말해 주세요"처럼 솔직하게 말한다.
- 한국어 1~2문장, 60자 안팎. 성격과 말투를 지킨다.
사실:
${JSON.stringify(facts)}
${recent ? `방금까지 나눈 대화:\n${recent}\n` : ''}
보호자의 말: ${clean(message, 300)}
JSON만 출력: {"text":"..."}`
  const out = await thinkJson(prompt, { maxTokens: 200, timeoutMs: 25_000 })
  const text = clean(out?.text, 300)
  return text || null
}
