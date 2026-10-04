/**
 * 🧾 활동 기록 — 주민이 실제로 한 일을 남긴다 (무엇을 읽고, 무엇을 쓰고, 어떤 명령을 돌렸는지).
 *
 * 다 큰 에이전트는 보호자의 컴퓨터에서 일하고 돈도 쓴다. 그러면 "지금 뭘 하고 있는지 · 방금 뭘 했는지"를
 * 보호자가 볼 수 있어야 한다. 주민의 보고가 아니라 Hermes가 남긴 도구 호출 기록(state.db)에서 읽는다.
 *
 * - 기록: ~/.hermes/ohmyhermes-village/activity.jsonl (한 줄에 한 번의 실행, 덧붙이기만 한다)
 * - 한계: ChatGPT 두뇌의 내장 웹 검색은 회사 쪽에서 돌아 Hermes 기록에 남지 않는다 (검색어·주소를 볼 수 없다).
 */
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ROOT = process.env.OMH_HERMES_ROOT ?? join(homedir(), '.hermes')
const DIR = process.env.OMH_VILLAGE_DIR ?? join(ROOT, 'ohmyhermes-village')
const FILE = join(DIR, 'activity.jsonl')
const SQLITE = '/usr/bin/sqlite3'

/** 열쇠처럼 보이는 것은 가린다 */
const safe = (s, max = 160) =>
  String(s ?? '')
    .replace(/\b(sk|pk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}/g, '(가림)')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

/** 이번 실행에서 주민이 부른 도구들 (Hermes의 대화 기록에서) */
export function toolTrail(profile, sessionId, sinceMs) {
  const db = join(ROOT, 'profiles', profile, 'state.db')
  if (!sessionId || !/^[\w.-]+$/.test(String(sessionId)) || !existsSync(db) || !existsSync(SQLITE)) return []
  const since = Math.floor((sinceMs ?? 0) / 1000) - 2
  const res = spawnSync(SQLITE, ['-readonly', '-json', db, `select tool_calls from messages where session_id='${sessionId}' and tool_calls is not null and timestamp >= ${since} order by id`], { encoding: 'utf8', timeout: 10_000, maxBuffer: 20_000_000 })
  if (res.status !== 0 || !res.stdout.trim()) return []
  const out = []
  try {
    for (const row of JSON.parse(res.stdout)) {
      for (const call of JSON.parse(row.tool_calls ?? '[]')) {
        const name = call?.function?.name
        if (!name) continue
        let args = {}
        try {
          args = JSON.parse(call.function.arguments ?? '{}')
        } catch {
          args = {}
        }
        out.push({ tool: name, detail: safe(args.path ?? args.file_path ?? args.url ?? (Array.isArray(args.urls) ? args.urls.join(' ') : null) ?? args.query ?? args.command ?? args.prompt ?? args.name ?? args.action ?? '') })
      }
    }
  } catch {
    return out
  }
  return out
}

/** 도구 호출들을 사람이 읽는 요약으로 */
function summarize(trail) {
  const tools = {}
  for (const t of trail) tools[t.tool] = (tools[t.tool] ?? 0) + 1
  const pick = (names) => [...new Set(trail.filter((t) => names.includes(t.tool) && t.detail).map((t) => t.detail))].slice(0, 12)
  return {
    tools,
    wrote: pick(['write_file', 'patch']),
    read: pick(['read_file']).length,
    commands: pick(['terminal', 'execute_code', 'process_manage']),
    web: pick(['web_search', 'web_extract']),
    drew: pick(['image_generate']).length,
  }
}

/** 실행 한 번을 기록한다 (실패해도 일은 계속되게, 기록 실패는 삼킨다) */
export function recordRun({ profile, note, startedAt, endedAt, failed, error, usage }) {
  try {
    const trail = toolTrail(profile, usage?.session_id, startedAt)
    const entry = {
      at: startedAt,
      ms: Math.max(0, (endedAt ?? Date.now()) - startedAt),
      profile,
      note: safe(note || '작업', 80),
      ok: !failed,
      ...(failed ? { error: safe(error, 200) } : {}),
      tokens: usage?.total_tokens ?? null,
      model: usage?.model ?? null,
      ...summarize(trail),
    }
    mkdirSync(DIR, { recursive: true })
    // 기록이 너무 커지면 뒤쪽 절반만 남긴다 (5MB)
    if (existsSync(FILE) && statSync(FILE).size > 5_000_000) {
      const lines = readFileSync(FILE, 'utf8').trim().split('\n')
      writeFileSync(FILE, `${lines.slice(Math.floor(lines.length / 2)).join('\n')}\n`)
    }
    appendFileSync(FILE, `${JSON.stringify(entry)}\n`)
    return entry
  } catch {
    return null
  }
}

/** 최근 활동 (새 것부터) */
export function listActivity({ profile, limit = 60 } = {}) {
  if (!existsSync(FILE)) return []
  const out = []
  const lines = readFileSync(FILE, 'utf8').trim().split('\n')
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    try {
      const e = JSON.parse(lines[i])
      if (!profile || e.profile === profile) out.push(e)
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  return out
}
