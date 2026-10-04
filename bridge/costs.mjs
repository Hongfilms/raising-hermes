/**
 * 🧹 스킬 정리 · 📐 호출 무게 — 무엇이 매 호출 비용을 만드는지 보여주고, 정리할 스킬을 고른다.
 *
 * 실측(`hermes prompt-size`, 2026-09-15 미르): 시스템 프롬프트 약 20KB + 도구 설명서 약 40KB(도구 25개 전부) — 스킬 목록은 0.9KB.
 * → 비용을 가장 크게 줄이는 건 "필요한 도구만 켜기"(수업·대화 모두). 스킬 정리는 헷갈림·중복을 줄여 품질을 지키고,
 *   스킬이 수십 개로 늘어났을 때 목록 비용이 커지는 것을 막는 일이다.
 */
import { runProfile, oneshot } from './hermes.mjs'
import { DOMAINS, LESSON_TOOLSETS } from './curriculum.mjs'
import { learnedSkills, reviewAction } from './review.mjs'
import { applySkill, skillGuide } from './skills.mjs'

/** 대화는 가벼운 도구만: 파일·터미널처럼 큰 일은 📮 일 맡기기로 */
export const CHAT_TOOLSETS = ['web', 'skills', 'memory', 'vision']

const WEIGHT_CACHE_MS = 10 * 60_000
const weightCache = new Map()
/** 도구 설명서·시스템 프롬프트는 대부분 영어 → 1토큰 ≈ 4바이트, 한국어가 섞여 조금 더 무겁게 잡는다 */
const bytesToTokens = (b) => Math.round(b / 3.5)

export async function callWeight(profile, { fresh = false } = {}) {
  const hit = weightCache.get(profile)
  if (!fresh && hit && Date.now() - hit.at < WEIGHT_CACHE_MS) return hit.value
  const r = await runProfile(profile, ['prompt-size', '--json'], { timeoutMs: 120_000 })
  let d
  try {
    d = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')))
  } catch {
    throw new Error('호출 무게를 재지 못했어요')
  }
  const toolset = Object.fromEntries((d.toolsets_breakdown ?? []).map((t) => [t.toolset, t.json_bytes]))
  const base = d.system_prompt?.bytes ?? 0
  const withTools = (sets) => base + sets.reduce((sum, t) => sum + (toolset[t] ?? 0), 0)
  const modes = [
    { key: 'all', label: '도구 전부 켠 호출 (예전 대화)', bytes: base + (d.tools?.json_bytes ?? 0) },
    { key: 'chat', label: '💬 대화 (지금)', bytes: withTools(CHAT_TOOLSETS) },
    ...Object.entries(LESSON_TOOLSETS).map(([domain, sets]) => ({ key: domain, label: `📚 ${DOMAINS[domain].label} 수업·일`, bytes: withTools(sets) })),
  ].map((m) => ({ ...m, tokens: bytesToTokens(m.bytes) }))
  const value = {
    model: d.model ?? null,
    systemPrompt: base,
    skillsIndex: d.skills_index?.bytes ?? 0,
    memory: d.memory?.bytes ?? 0,
    userProfile: d.user_profile?.bytes ?? 0,
    tools: { count: d.tools?.count ?? 0, bytes: d.tools?.json_bytes ?? 0 },
    toolsets: (d.toolsets_breakdown ?? []).map((t) => ({ toolset: t.toolset, tools: t.tool_count, bytes: t.json_bytes })),
    modes,
    skills: (d.skills_breakdown ?? []).map((s) => ({ name: s.name, indexBytes: s.index_line_total_bytes ?? s.index_line_bytes ?? 0, skillMdBytes: s.skill_md_bytes ?? 0 })),
    measuredAt: Date.now(),
  }
  weightCache.set(profile, { at: Date.now(), value })
  return value
}

/** 한국어·영어 섞인 짧은 글의 글자 2개 조각 겹침 정도 (0~1) */
function similarity(a, b) {
  const grams = (s) => {
    const t = String(s).toLowerCase().replace(/omh-|[^\p{L}\p{N}]+/gu, '')
    const out = new Set()
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2))
    return out
  }
  const A = grams(a)
  const B = grams(b)
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const g of A) if (B.has(g)) hit++
  return hit / (A.size + B.size - hit)
}

const DAY = 86_400_000
function lastActiveAgo(last) {
  const m = String(last ?? '').match(/(\d+)\s*([smhdw])/)
  if (!m) return null
  return Number(m[1]) * { s: 1000, m: 60_000, h: 3_600_000, d: DAY, w: 7 * DAY }[m[2]]
}

export async function skillCleanup(profile) {
  const [weight, skills] = await Promise.all([callWeight(profile), learnedSkills(profile)])
  const sizes = new Map(weight.skills.map((s) => [s.name, s]))
  const now = Date.now()
  const list = skills.map((s) => {
    const idle = s.lastActivity === 'never' ? now - s.updatedAt : lastActiveAgo(s.lastActivity) ?? now - s.updatedAt
    const unused = s.use === 0 && s.view === 0
    return {
      name: s.name,
      description: s.description,
      category: s.category,
      use: s.use,
      view: s.view,
      patch: s.patch,
      lastActivity: s.lastActivity,
      updatedAt: s.updatedAt,
      indexBytes: sizes.get(s.name)?.indexBytes ?? 0,
      skillMdBytes: sizes.get(s.name)?.skillMdBytes ?? 0,
      idleDays: Math.floor(idle / DAY),
      suggestion: unused && idle > 14 * DAY ? 'idle' : null,
    }
  })
  const similar = []
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]
      const b = list[j]
      const score = similarity(`${a.name} ${a.description}`, `${b.name} ${b.description}`)
      if (score >= 0.3) {
        // 더 많이 쓰인 쪽을 남긴다
        const [keep, drop] = a.use + a.view + a.patch >= b.use + b.view + b.patch ? [a, b] : [b, a]
        similar.push({ keep: keep.name, drop: drop.name, score: Math.round(score * 100) })
      }
    }
  }
  return { weight, skills: list, similar: similar.sort((x, y) => y.score - x.score).slice(0, 10) }
}

/** 비슷한 두 스킬을 에이전트가 직접 하나로 합치고, 남은 하나는 보관함으로 (되돌리기 가능) */
export async function mergeSkills(profile, keep, drop) {
  const names = new Set((await learnedSkills(profile)).map((s) => s.name))
  if (keep === drop || !names.has(keep) || !names.has(drop)) throw new Error('합칠 스킬을 찾을 수 없어요')
  const prompt = `[스킬 정리 — 비슷한 스킬 합치기]
두 스킬 "${keep}"와 "${drop}"는 내용이 겹쳐.
할 일 (반드시 모두):
1) skill_view로 두 스킬을 읽어.
2) "${keep}"에 "${drop}"의 쓸모 있는 절차·주의점을 빠짐없이 합친 전체 내용을 아래 방법으로 적어. 겹치는 내용은 한 번만 쓰고, 설명(description)은 두 쓰임을 모두 담게 한국어로 써.
${skillGuide(keep)}
3) "${drop}"는 고치거나 지우지 마 (보관함으로는 오마이헤르메스가 옮긴다).
4) 마지막 줄에 RESULT: 합침 완료 를 출력해.

비용 예산: skill_view 두 번. 파일 검색 금지.`
  const res = await oneshot(profile, prompt, { toolsets: ['skills'], reasoning: 'low', timeoutMs: 300_000 })
  // 📚 합친 내용을 책장에 꽂는다 (한 번 실행에서는 skill_manage가 없다). 꽂지 못했으면 아무것도 치우지 않는다
  const saved = res.failed ? { saved: false, reason: res.error } : applySkill(profile, res.text, { name: keep, category: 'productivity' })
  const ok = saved.saved && /RESULT:\s*합침 완료/.test(res.text)
  if (ok) await reviewAction(profile, { action: 'archive', id: drop })
  weightCache.delete(profile)
  return { ok, error: res.failed ? res.error : ok ? null : `합치지 못해서 원래 스킬은 그대로 두었어요${saved.reason ? ` (${saved.reason})` : ''}`, tokens: res.usage?.total_tokens ?? 0 }
}
