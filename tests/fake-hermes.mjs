#!/usr/bin/env node
/**
 * 시험용 가짜 Hermes — 진짜 모델·로그인·Docker 없이 브릿지를 돌려 보려고 쓴다.
 * 브릿지가 실제로 부르는 명령 몇 가지만 흉내 낸다:
 *   --version · profile list · profile create · -p <프로필> config set · -p <프로필> -z <지시>
 * 프로필은 OMH_HERMES_ROOT/profiles/<이름>/ 아래에 만들고, config set 값은 config.yaml로 적는다.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.env.OMH_HERMES_ROOT
if (!ROOT) {
  console.error('OMH_HERMES_ROOT가 필요해요')
  process.exit(2)
}
const PROFILES = join(ROOT, 'profiles')
let args = process.argv.slice(2)
let profile = 'default'
if (args[0] === '-p') {
  profile = args[1]
  args = args.slice(2)
}
const dir = (p) => join(PROFILES, p)
const stateFile = (p) => join(dir(p), '.fake-config.json')
const readState = (p) => (existsSync(stateFile(p)) ? JSON.parse(readFileSync(stateFile(p), 'utf8')) : {})

/** 점 이름(terminal.backend)으로 모은 값을 YAML로 적는다 — 브릿지는 config.yaml의 terminal 구역을 글자로 읽는다 */
function writeConfig(p, state) {
  const sections = {}
  for (const [key, value] of Object.entries(state)) {
    const [top, ...rest] = key.split('.')
    ;(sections[top] ??= {})[rest.join('.')] = value
  }
  let yaml = ''
  for (const [top, entries] of Object.entries(sections)) {
    yaml += `${top}:\n`
    for (const [k, v] of Object.entries(entries)) {
      let parsed = v
      try {
        parsed = JSON.parse(v)
      } catch {
        // 글자 그대로
      }
      if (Array.isArray(parsed)) yaml += `  ${k}:\n${parsed.map((x) => `    - ${x}\n`).join('')}`
      else yaml += `  ${k}: ${v}\n`
    }
  }
  writeFileSync(join(dir(p), 'config.yaml'), yaml)
}

const [cmd, sub] = args
if (cmd === '--version') {
  console.log('Hermes Agent v0.0.0-fake')
} else if (cmd === 'profile' && sub === 'list') {
  const names = existsSync(PROFILES) ? readdirSync(PROFILES) : []
  console.log(['Profile          Model', ...names.map((n) => `${n}  fake/model`)].join('\n'))
} else if (cmd === 'profile' && sub === 'create') {
  const name = args[2]
  const from = args.includes('--clone-from') ? args[args.indexOf('--clone-from') + 1] : null
  for (const d of ['skills', 'memories', 'workspace']) mkdirSync(join(dir(name), d), { recursive: true })
  const state = from && existsSync(stateFile(from)) ? readState(from) : {}
  if (from && existsSync(join(dir(from), 'SOUL.md'))) cpSync(join(dir(from), 'SOUL.md'), join(dir(name), 'SOUL.md'))
  writeFileSync(stateFile(name), JSON.stringify(state))
  writeConfig(name, state)
  console.log(`created ${name}`)
} else if (cmd === 'config' && sub === 'set') {
  const state = { ...readState(profile), [args[2]]: args[3] }
  writeFileSync(stateFile(profile), JSON.stringify(state))
  writeConfig(profile, state)
  console.log(`✓ Set ${args[2]}`)
} else if (cmd === '-z') {
  const usageFile = args.includes('--usage-file') ? args[args.indexOf('--usage-file') + 1] : null
  if (usageFile) writeFileSync(usageFile, JSON.stringify({ input_tokens: 10, output_tokens: 5, failed: false }))
  console.log(`가짜 대답 (${profile})\nRESULT: ok`)
} else {
  // 모르는 명령은 조용히 성공 처리 (브릿지가 켜질 때 부르는 부가 명령들)
}
