/**
 * 📚 스킬 꽂아 주기 — 주민이 보고에 적은 스킬을 브릿지가 그 주민의 스킬 책장(SKILL.md)에 넣는다.
 *
 * 왜: Hermes 0.21.5부터 "한 번 실행"(`hermes -z`)에서는 skill_manage 도구를 숨긴다 (agent/oneshot_footprint.py —
 * "한 번 돌고 끝나는 실행은 다음에 써먹을 일이 없다"). 그런데 오 나의 헤르메스의 수업·일·연습은 전부 한 번 실행이고,
 * 주민의 프로필은 계속 남아 다음 수업에서 그 스킬을 쓴다. 그 뒤로 어떤 주민도 스킬을 저장하지 못하고 있었다.
 * Hermes 소스를 고치지 않고, 주민이 마지막 보고에 정해진 모양으로 스킬을 적으면 브릿지가 파일로 저장한다.
 *
 * - 우리가 만든 스킬(이름이 omh- 로 시작)만 쓴다. 다른 스킬은 건드리지 않는다.
 * - 이미 있던 스킬은 덮어쓰기 전에 사본을 남긴다 (profiles/<주민>/backups/omh-skills/).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { findSkillFiles, frontmatter } from './growth.mjs'
import { profileDir } from './hermes.mjs'

const OPEN = '<<<SKILL'
const CLOSE = 'SKILL>>>'

/** 지시문에 붙이는 "스킬 적는 법" */
export function skillGuide(name) {
  return `스킬 저장 방법 — 이 실행에는 skill_manage 도구가 없다. 대신 마지막 보고에 아래 모양 그대로 적으면 브릿지가 네 스킬 책장에 꽂아 준다:
${OPEN} ${name}
description: 언제 쓰는 스킬인지 한 줄 (한국어)
---
# 스킬 제목
1. 다음에도 그대로 따라 할 수 있는 절차·점검 항목 (한국어, 번호 목록)
${CLOSE}
이미 ${name} 스킬이 있으면 먼저 skill_view로 읽고, 고칠 곳을 고친 "전체 내용"을 다시 적어 (통째로 바뀐다). 이 묶음은 한 번만 적어.`
}

/** 이 주민에게 그 이름의 스킬이 이미 있으면 그 파일 */
function existingSkill(profile, name) {
  const root = join(profileDir(profile), 'skills')
  for (const file of findSkillFiles(root)) {
    try {
      if (frontmatter(readFileSync(file, 'utf8')).name === name) return file
    } catch {
      // 읽지 못하는 스킬 파일은 건너뛴다
    }
  }
  return null
}

/**
 * 보고에서 스킬 묶음을 찾아 저장한다.
 * @returns {{ saved: boolean, created?: boolean, reason?: string, text: string }} text = 스킬 묶음을 뺀 보고
 */
export function applySkill(profile, report, { name, category }) {
  const text = String(report ?? '')
  // 주민이 표시를 조금 다르게 써도 읽는다 (실제로 끝을 "SKILL>>"로 쓴 적이 있다): 여는 표시 << 이상, 닫는 표시 >> 이상.
  // 닫는 표시가 아예 없으면 FINAL:/RESULT:/WEB: 줄 앞까지를 스킬로 본다.
  const opens = [...text.matchAll(/<{2,}\s*SKILL\b/g)]
  if (!opens.length) return { saved: false, reason: '보고에 스킬이 적혀 있지 않아요', text }
  const start = opens[opens.length - 1].index
  const rest = text.slice(start)
  const close = rest.match(/\n[ \t]*SKILL\s*>{2,}[^\n]*/)
  const tail = close ? null : rest.slice(1).match(/\n[ \t]*[-*]?\s*(FINAL|RESULT|WEB)\s*:/)
  const blockEnd = close ? close.index : tail ? tail.index + 1 : rest.length
  const afterEnd = close ? close.index + close[0].length : blockEnd
  const cleaned = `${text.slice(0, start).trimEnd()}\n${rest.slice(afterEnd).trimStart()}`.trim()
  if (!/^omh-[\w-]+$/.test(String(name)) || !/^[\w-]+$/.test(String(category))) return { saved: false, reason: '스킬 이름이 올바르지 않아요', text: cleaned }
  const block = rest.slice(0, blockEnd).replace(/^[^\n]*\n/, '') // 첫 줄(표시와 이름)은 버린다 — 이름은 브릿지가 정한 것을 쓴다
  const m = block.match(/^\s*description:\s*(.+?)\s*\n\s*---\s*\n([\s\S]*)$/)
  if (!m) return { saved: false, reason: '스킬 모양이 맞지 않아요 (description 줄과 --- 가 필요해요)', text: cleaned }
  const description = m[1].replace(/[\r\n]+/g, ' ').slice(0, 300)
  const body = m[2].trim()
  if (body.length < 30) return { saved: false, reason: '스킬 내용이 너무 짧아요', text: cleaned }
  if (body.length > 15_000) return { saved: false, reason: '스킬 내용이 너무 길어요', text: cleaned }
  const old = existingSkill(profile, name)
  const file = old ?? join(profileDir(profile), 'skills', category, name, 'SKILL.md')
  if (old) {
    const keep = join(profileDir(profile), 'backups', 'omh-skills')
    mkdirSync(keep, { recursive: true })
    copyFileSync(old, join(keep, `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.md`))
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`)
  return { saved: true, created: !old, text: cleaned }
}

/** 스킬 파일이 있는지 (시험용) */
export const hasSkill = (profile, name) => !!existingSkill(profile, name) && existsSync(existingSkill(profile, name))
