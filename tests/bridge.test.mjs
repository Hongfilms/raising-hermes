// 🔌 브릿지를 가짜 Hermes로 켜서 기본 동작과 문단속을 확인한다
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { request } from 'node:http'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { HERE, sandboxEnv } from './helpers.mjs'
import { join } from 'node:path'

const PORT = 18000 + Math.floor(Math.random() * 1000)
let child
const env = sandboxEnv()

function call(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json', ...headers } }, (res) => {
      let data = ''
      res.on('data', (c) => (data += c))
      res.on('end', () => {
        let json = null
        try {
          json = JSON.parse(data)
        } catch {
          // 글자 응답
        }
        resolve({ status: res.statusCode, json, text: data })
      })
    })
    req.on('error', reject)
    if (body) req.write(JSON.stringify(body))
    req.end()
  })
}

before(async () => {
  child = spawn(process.execPath, [join(HERE, '..', 'bridge', 'server.mjs')], {
    env: { ...process.env, ...env, OMH_BRIDGE_PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (d) => (log += d))
  child.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 50; i++) {
    try {
      if ((await call('/api/status')).status === 200) return
    } catch {
      // 아직 안 켜짐
    }
    await sleep(200)
  }
  throw new Error(`브릿지가 켜지지 않았어요\n${log}`)
})

after(() => {
  child?.kill()
  rmSync(env.HOME, { recursive: true, force: true })
})

test('상태: 가짜 Hermes를 찾는다', async () => {
  const r = await call('/api/status')
  assert.equal(r.status, 200)
  assert.equal(r.json.installed, true)
  assert.match(r.json.version, /fake/)
})

test('다른 웹사이트에서 온 요청은 막는다', async () => {
  const r = await call('/api/status', { headers: { origin: 'https://evil.example' } })
  assert.equal(r.status, 403)
})

test('이 컴퓨터 이름이 아닌 Host는 막는다 (DNS 리바인딩)', async () => {
  const r = await call('/api/status', { headers: { host: `evil.example:${PORT}` } })
  assert.equal(r.status, 403)
})

test('게임 화면에서 온 요청은 받는다', async () => {
  const r = await call('/api/status', { headers: { origin: 'http://localhost:5173' } })
  assert.equal(r.status, 200)
})

test('연결하면 전용 프로필이 격리된 채로 생긴다', async () => {
  const r = await call('/api/setup', { method: 'POST', body: {}, headers: { origin: 'http://localhost:5173' } })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.status.agent.exists, true)
  assert.equal(r.json.status.butler.exists, true)
  assert.ok(r.json.log.some((l) => l.includes('격리')), r.json.log.join('\n'))
})

test('기본 프로필이나 모르는 프로필은 대상이 아니다', async () => {
  for (const p of ['default', 'omhbutler', '../etc']) {
    const r = await call(`/api/growth?profile=${encodeURIComponent(p)}`)
    assert.notEqual(r.status, 200, `${p}: ${r.text}`)
  }
})
