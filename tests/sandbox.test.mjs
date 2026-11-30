// 🧱 격리 없는 주민에게는 컴퓨터에 손대는 도구를 주지 않는다
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { sandboxEnv } from './helpers.mjs'

const env = sandboxEnv()
Object.assign(process.env, env)
delete process.env.OMH_ALLOW_UNSANDBOXED
const hermes = await import('../bridge/hermes.mjs')
after(() => rmSync(env.HOME, { recursive: true, force: true }))

test('격리 안 된 주민은 파일·터미널 도구로 실행하지 않는다', async () => {
  mkdirSync(join(env.OMH_HERMES_ROOT, 'profiles', 'ohmyhermes', 'workspace'), { recursive: true })
  for (const toolsets of [['file'], ['terminal', 'skills'], undefined]) {
    const res = await hermes.oneshot('ohmyhermes', '안녕', { toolsets })
    assert.equal(res.failed, true)
    assert.match(res.error, /격리/)
  }
})

test('집사도 격리 없이는 컴퓨터에 손대는 도구를 받지 못한다', async () => {
  mkdirSync(join(env.OMH_HERMES_ROOT, 'profiles', 'omhbutler', 'workspace'), { recursive: true })
  for (const toolsets of [['terminal'], undefined]) {
    const res = await hermes.oneshot('omhbutler', '안녕', { toolsets })
    assert.equal(res.failed, true)
    assert.match(res.error, /격리/)
  }
  const ok = await hermes.oneshot('omhbutler', '안녕', { toolsets: ['todo'] })
  assert.equal(ok.failed, false, ok.error)
})

test('격리 안 돼도 컴퓨터에 손대지 않는 도구는 돈다', async () => {
  const res = await hermes.oneshot('ohmyhermes', '안녕', { toolsets: ['todo'] })
  assert.equal(res.failed, false, res.error)
  assert.match(res.text, /가짜 대답/)
})

test('프로필 만들기는 첫 주민을 Docker 격리로 맞춘다', async () => {
  const log = await hermes.setupProfiles()
  assert.ok(log.some((l) => l.includes('격리')), log.join('\n'))
  const config = readFileSync(join(env.OMH_HERMES_ROOT, 'profiles', 'ohmyhermes', 'config.yaml'), 'utf8')
  assert.match(config, /^terminal:\n(\s+.*\n)*\s+backend: docker/m)
  assert.ok(config.includes(':/lessons'), config)
  assert.equal(hermes.isDockerSandbox('ohmyhermes'), true)
  const res = await hermes.oneshot('ohmyhermes', '안녕', { toolsets: ['file'] })
  assert.equal(res.failed, false, res.error)
})

test('이미 격리된 주민의 설정은 다시 바꾸지 않는다', async () => {
  assert.equal(await hermes.ensureSandbox('ohmyhermes'), false)
})
