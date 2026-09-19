/**
 * 🌱 취미 창작 — 주민이 매일 스스로 작은 작품을 만들며 산다. **클라우드 한도 0.**
 *
 * 이 컴퓨터의 두뇌(qwen)가 오늘의 소재·형식·글을 정하고, 로컬 그림(Z-Image)·목소리(Supertonic)·영상(ffmpeg)으로 만든다.
 * 소재는 지어내지 않는다 — 마을 소식·마을에서 나눈 대화·시험 점수 같은 **진짜 있었던 일**에서만 가져온다.
 *
 * 형식은 주민의 목표 직업(전문 분야)을 따른다:
 *   영상 쪽 → 🎬 짧은 영상(장면 2~3개) / 그림 쪽 → 🖼️ 그림 한 장 / 그 밖 → 📜 시화(그림 + 시)
 *
 * 진짜 일(보호자가 부르는 일)은 Hermes가 하고, 이건 주민의 "사는 모습"이다. 화면에도 그렇게 구분해 보여 준다.
 * 저장: 주민 프로필 workspace/hobby/<날짜시각>/ (meta.json + 결과 파일)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { profileDir, readText } from './hermes.mjs'
import { thinkJson } from './localbrain.mjs'
import { card, draw, mediaStatus, render, speak } from './media.mjs'
import { readSave } from './saves.mjs'
import { VILLAGE_DIR, addNews, josa, news, residentInfo, residentName, residentProfiles } from './village.mjs'
import { worldEvents } from './world.mjs'

const SETTINGS = join(VILLAGE_DIR, 'hobby.json')
export const hobbyDir = (profile) => join(profileDir(profile), 'workspace', 'hobby')
const clean = (text, max = 200) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const FORMAT_LABEL = { clip: '🎬 짧은 영상', picture: '🖼️ 그림', poem: '📜 시화' }

export function hobbySettings() {
  let s = {}
  try {
    s = JSON.parse(readFileSync(SETTINGS, 'utf8'))
  } catch {
    // 처음 — 기본은 켜 두되 하루 한 작품 (로컬이라 한도는 0, 맥의 힘만 잠깐 쓴다)
  }
  return {
    enabled: s.enabled !== false,
    hour: Number.isInteger(s.hour) ? s.hour : 15,
    perDay: Number.isInteger(s.perDay) ? Math.min(3, Math.max(1, s.perDay)) : 1,
  }
}

export function saveHobbySettings(body) {
  const s = hobbySettings()
  if (typeof body.enabled === 'boolean') s.enabled = body.enabled
  if (Number.isInteger(body.hour) && body.hour >= 0 && body.hour <= 23) s.hour = body.hour
  if (Number.isInteger(body.perDay)) s.perDay = Math.min(3, Math.max(1, body.perDay))
  mkdirSync(VILLAGE_DIR, { recursive: true })
  writeFileSync(SETTINGS, JSON.stringify(s, null, 2))
  return s
}

/** 주민의 전문 분야 → 오늘 만들 형식 */
export function formatFor(profile) {
  const job = String(readSave(profile).game?.curriculum?.goal?.job ?? '')
  if (/영상|영화|필름|감독|video|film/i.test(job)) return 'clip'
  if (/그림|시각|미술|일러스트|디자인|화가|art/i.test(job)) return 'picture'
  return 'poem'
}

const dayKey = (at = Date.now()) => {
  const d = new Date(at)
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

// ── 작품 목록 ──

export function hobbyWorks(profile, limit = 20) {
  const root = hobbyDir(profile)
  if (!existsSync(root)) return []
  return readdirSync(root)
    .filter((f) => /^\d{8}-\d{4}$/.test(f))
    .sort()
    .reverse()
    .slice(0, limit)
    .map((folder) => {
      try {
        const meta = JSON.parse(readFileSync(join(root, folder, 'meta.json'), 'utf8'))
        return { ...meta, folder, profile, name: residentName(profile) }
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

const madeToday = () => residentProfiles().flatMap((p) => hobbyWorks(p, 5)).filter((w) => w.folder.startsWith(dayKey())).length

// ── 오늘의 소재 (진짜 있었던 일만) ──

function factsOf(profile) {
  const game = readSave(profile).game
  const soul = readText(join(profileDir(profile), 'SOUL.md'))
  const mark = soul.indexOf('<!-- oh-my-hermes:soul -->')
  return {
    name: residentName(profile),
    나: clean(mark < 0 ? soul : soul.slice(mark + 26), 500),
    목표_직업: game?.curriculum?.goal?.job ?? null,
    최근_소식: news(60)
      .filter((n) => n.profile === profile || !n.profile)
      .slice(0, 5)
      .map((n) => clean(n.text, 80)),
    마을에서_나눈_말: worldEvents(80)
      .filter((e) => (e.who ?? []).includes(profile))
      .slice(0, 3)
      .flatMap((e) => (e.lines ?? []).slice(0, 2).map((l) => `${l.speaker}: ${clean(l.text, 50)}`)),
  }
}

async function plan(profile, format) {
  const facts = factsOf(profile)
  const shape =
    format === 'clip'
      ? '{"title":"12자 안팎 제목","scenes":[{"prompt":"영어 그림 설명","line":"장면 나레이션 한국어 1문장"}],"mood":"한 단어"}  (scenes는 2~3개)'
      : format === 'picture'
        ? '{"title":"12자 안팎 제목","prompt":"영어 그림 설명","note":"작가 노트 한국어 1~2문장","mood":"한 단어"}'
        : '{"title":"12자 안팎 제목","poem":"한국어 시 4~6줄 (줄은 \\n으로)","prompt":"시에 어울리는 영어 그림 설명","mood":"한 단어"}'
  const out = await thinkJson(
    `너는 육성 게임 주민 ${facts.name}이야. 오늘 취미로 작은 작품을 하나 만든다. 아래 JSON 사실에서 소재 하나를 골라.
규칙:
- 소재는 사실에 있는 일에서만 고른다. 사실에 없는 사건·사람·점수를 만들지 않는다. 사실이 적으면 오늘의 기분이나 마을 풍경을 담는다.
- 그림 설명(prompt)만 영어로 쓰고, 거기에만 화풍(pixel art, warm colors)을 넣는다. 한 그림에는 한 순간·한 장소만 담는다. "no text" 같은 부정문은 쓰지 않는다(그림 모델이 오히려 글자를 그린다) — 대신 보여야 할 것만 적는다. 한국어 글(시·노트·나레이션)에는 화풍·색감 같은 제작 지시를 쓰지 않는다.
- 한국어 글은 너의 성격과 말투를 살린다.
사실:
${JSON.stringify(facts)}
JSON만 출력: ${shape}`,
    { maxTokens: 500, timeoutMs: 60_000 },
  ).catch(() => null)
  return out
}

// ── 만들기 ──

let busy = false
export const hobbyBusy = () => busy

export async function makeHobby(profile, { format: forced } = {}) {
  if (busy) throw new Error('다른 취미 작품을 만드는 중이에요')
  const status = mediaStatus()
  if (!status.image.ready) throw new Error('로컬 그림 모델이 준비되지 않았어요')
  busy = true
  const started = Date.now()
  const format = forced && FORMAT_LABEL[forced] ? forced : formatFor(profile)
  const d = new Date()
  const folder = `${dayKey()}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
  const dir = join(hobbyDir(profile), folder)
  try {
    mkdirSync(dir, { recursive: true })
    const idea = await plan(profile, format)
    if (!idea?.title) throw new Error('오늘은 떠오르는 게 없대요 (이 컴퓨터의 두뇌가 답하지 않았어요)')
    const title = clean(idea.title, 30)
    const meta = { title, format, mood: clean(idea.mood, 12), at: Date.now(), files: [], cover: null, text: '', source: 'local' }

    if (format === 'clip') {
      const scenes = (Array.isArray(idea.scenes) ? idea.scenes : []).slice(0, 3).filter((s) => s?.prompt && s?.line)
      if (!scenes.length) throw new Error('장면 구상이 비었어요')
      const voice = residentInfo(profile).meta?.look === 'girl' ? 'F2' : 'M2'
      const parts = []
      for (const [i, s] of scenes.entries()) {
        await draw({ prompt: clean(s.prompt, 600), dir, name: `scene${i + 1}.png`, size: 768 })
        await speak({ text: clean(s.line, 200), voice, dir, name: `scene${i + 1}.wav` })
        parts.push({ image: `scene${i + 1}.png`, audio: `scene${i + 1}.wav`, caption: clean(s.line, 80) })
      }
      await render({ scenes: parts, dir, name: 'clip.mp4' })
      meta.files = ['clip.mp4', ...parts.map((p) => p.image)]
      meta.cover = 'scene1.png'
      meta.text = parts.map((p) => p.caption).join(' / ')
    } else if (format === 'picture') {
      await draw({ prompt: clean(idea.prompt, 600), dir, name: 'picture.png', size: 1024 })
      meta.files = ['picture.png']
      meta.cover = 'picture.png'
      meta.text = clean(idea.note, 200)
    } else {
      const poem = String(idea.poem ?? '').replace(/\\n/g, '\n').split('\n').map((l) => clean(l, 40)).filter(Boolean).slice(0, 6).join('\n')
      if (!poem) throw new Error('시가 비었어요')
      await draw({ prompt: clean(idea.prompt, 600), dir, name: 'art.png', size: 1024 })
      await card({ image: 'art.png', title, text: poem, signature: `— ${residentName(profile)}`, dir, name: 'poem.png' })
      meta.files = ['poem.png', 'art.png']
      meta.cover = 'poem.png'
      meta.text = poem
    }
    meta.took = Math.round((Date.now() - started) / 1000)
    const tmp = join(dir, 'meta.json.tmp')
    writeFileSync(tmp, JSON.stringify(meta, null, 2))
    renameSync(tmp, join(dir, 'meta.json'))
    const verb = format === 'clip' ? '짧은 영상을 만들었어요' : format === 'picture' ? '그림을 그렸어요' : '시화를 지었어요'
    addNews([{ icon: '🌱', profile, text: `${josa(residentName(profile), '이', '가')} 취미로 「${title}」 ${verb} (이 컴퓨터에서, 한도 0).` }])
    return { ...meta, folder, profile, name: residentName(profile) }
  } finally {
    busy = false
  }
}

/** 오늘 차례인 주민 — 하루 perDay개까지, 가장 오래 쉰 주민부터 */
export function nextHobbyist() {
  const s = hobbySettings()
  if (!s.enabled || new Date().getHours() < s.hour || madeToday() >= s.perDay) return null
  const candidates = residentProfiles().map((p) => ({ p, last: hobbyWorks(p, 1)[0]?.at ?? 0 }))
  candidates.sort((a, b) => a.last - b.last)
  return candidates[0]?.p ?? null
}

/** 파일 하나 (그림·목소리·영상) — 그 주민의 취미 폴더 안에서만 */
export function hobbyFile(profile, folder, name) {
  if (!/^\d{8}-\d{4}$/.test(folder) || !/^[\w.-]+$/.test(name)) throw new Error('잘못된 파일 경로예요')
  const full = join(hobbyDir(profile), folder, name)
  if (!existsSync(full) || !statSync(full).isFile()) throw new Error('파일을 찾을 수 없어요')
  return full
}
