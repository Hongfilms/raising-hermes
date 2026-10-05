/**
 * 📱 폰에서 보기 — 내 컴퓨터에서 도는 오마이헤르메스를 밖에서 폰으로.
 * - 로컬 창구(127.0.0.1:8787)는 그대로 두고, 폰 창구(기본 8788)를 따로 연다. 기본은 꺼짐, 설정에서 켠다.
 * - 인터넷 전체에 공개하지 않는다: 같은 Wi-Fi 또는 Tailscale(내 기기끼리만 잇는 사설망) 주소로 접속한다.
 * - 6자리 PIN으로 로그인한 기기만 쓸 수 있다. 서버에는 세션 토큰의 해시만 저장하고, 기기별로 연결을 끊을 수 있다.
 *   PIN을 여러 번 틀리면 잠시 막고, 너무 많이 틀리면 PIN을 새로 만들 때까지 잠근다.
 * - PIN 보기·기기 관리·설정·폴더 열기는 폰에서 할 수 없다.
 * - 앱 화면은 빌드된 app/dist를 이 창구가 직접 내보낸다 (개발 서버를 네트워크에 열지 않는다).
 */
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VILLAGE_DIR } from './village.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'app', 'dist')
const FILE = join(VILLAGE_DIR, 'remote.json')
const COOKIE = 'omh_session'
const SESSION_DAYS = 30
// 🎓 일터·터미널 이름처럼 이 컴퓨터의 문을 여는 일은 폰에서 바꿀 수 없다 (보기만)
const REMOTE_DENY = [/^\w+ \/api\/remote(\/|$)/, /^POST \/api\/setup$/, /\/reveal$/, /\/lessons\/open$/, /\/backups\/import$/, /^POST \/api\/life(\/|$)/]
const SECURITY = { 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
}

const hash = (s) => createHash('sha256').update(String(s)).digest('hex')
const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

function readState() {
  let s = {}
  try {
    s = JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    // 처음
  }
  return {
    enabled: s.enabled === true,
    port: Number(s.port) || Number(process.env.OMH_REMOTE_PORT) || 8788,
    pin: typeof s.pin === 'string' ? s.pin : null,
    locked: s.locked === true,
    failures: Number(s.failures) || 0,
    sessions: Array.isArray(s.sessions) ? s.sessions : [],
  }
}

function writeState(s) {
  mkdirSync(VILLAGE_DIR, { recursive: true })
  writeFileSync(FILE, JSON.stringify(s, null, 2), { mode: 0o600 })
  chmodSync(FILE, 0o600)
}

function exec(cmd, args, timeoutMs) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (e) => {
      clearTimeout(timer)
      done({ code: -1, stdout, stderr: String(e) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      done({ code, stdout, stderr })
    })
  })
}

function addresses(port) {
  const out = []
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      const [o1, o2] = a.address.split('.').map(Number)
      const tailscale = o1 === 100 && o2 >= 64 && o2 <= 127
      out.push({ name, address: a.address, url: `http://${a.address}:${port}`, kind: tailscale ? 'tailscale' : 'lan' })
    }
  }
  return out.sort((a, b) => Number(b.kind === 'tailscale') - Number(a.kind === 'tailscale'))
}

async function tailscaleStatus() {
  const cli = existsSync('/usr/local/bin/tailscale') ? '/usr/local/bin/tailscale' : 'tailscale'
  const installed = existsSync('/Applications/Tailscale.app') || existsSync('/usr/local/bin/tailscale')
  if (!installed) return { installed: false, running: false, dnsName: null }
  const r = await exec(cli, ['status', '--json'], 5000)
  try {
    const j = JSON.parse(r.stdout)
    return { installed: true, running: j.BackendState === 'Running', dnsName: String(j.Self?.DNSName ?? '').replace(/\.$/, '') || null }
  } catch {
    return { installed: true, running: false, dnsName: null }
  }
}

let server = null
const attempts = new Map()

export async function remoteInfo() {
  const s = readState()
  const ts = await tailscaleStatus()
  const index = join(DIST, 'index.html')
  return {
    enabled: s.enabled,
    running: !!server?.listening,
    port: s.port,
    pin: s.pin,
    locked: s.locked,
    addresses: addresses(s.port),
    tailscale: { ...ts, url: ts.dnsName ? `http://${ts.dnsName}:${s.port}` : null },
    sessions: s.sessions.map(({ id, label, createdAt, lastSeen }) => ({ id, label, createdAt, lastSeen })),
    builtAt: existsSync(index) ? statSync(index).mtimeMs : null,
  }
}

async function buildApp() {
  const r = await exec('npm', ['--prefix', join(ROOT, 'app'), 'run', 'build'], 180_000)
  if (r.code === 0 && existsSync(join(DIST, 'index.html'))) return
  // 코드를 고치는 중이라 빌드가 실패해도, 전에 만든 화면이 있으면 그걸로 연다 (폰 접속이 끊기지 않게)
  if (existsSync(join(DIST, 'index.html'))) {
    console.warn(`📱 앱 화면을 새로 빌드하지 못해 이전 화면으로 엽니다: ${(r.stderr || r.stdout).trim().split('\n').slice(-2).join(' ')}`)
    return
  }
  throw new Error(`앱 화면을 빌드하지 못했어요: ${(r.stderr || r.stdout).trim().slice(-300)}`)
}

const json = (res, code, data) => {
  res.writeHead(code, { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
const redirect = (res, to, extra = {}) => {
  res.writeHead(303, { ...SECURITY, Location: to, ...extra })
  res.end()
}

function tokenOf(req) {
  return String(req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`))?.[1] ?? null
}

function sessionOf(req) {
  const token = tokenOf(req)
  if (!token) return null
  const s = readState()
  const h = hash(token)
  const session = s.sessions.find((x) => x.hash === h)
  if (!session || Date.now() - session.createdAt > SESSION_DAYS * 86_400_000) return null
  if (Date.now() - (session.lastSeen ?? 0) > 60_000) {
    session.lastSeen = Date.now()
    writeState(s)
  }
  return session
}

const deviceLabel = (ua = '') =>
  /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : '기기'

async function login(req, res) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 2000) return redirect(res, '/?e=pin')
  }
  const ip = req.socket.remoteAddress ?? '?'
  const s = readState()
  const a = attempts.get(ip) ?? { count: 0, until: 0 }
  if (s.locked) return redirect(res, '/?e=locked')
  if (a.until > Date.now()) return redirect(res, '/?e=wait')
  const pin = new URLSearchParams(raw).get('pin') ?? ''
  if (!s.pin || !/^\d{6}$/.test(pin) || hash(pin) !== hash(s.pin)) {
    a.count += 1
    if (a.count >= 5) {
      a.count = 0
      a.until = Date.now() + 10 * 60_000
    }
    attempts.set(ip, a)
    s.failures += 1
    if (s.failures >= 30) s.locked = true
    writeState(s)
    return redirect(res, `/?e=${s.locked ? 'locked' : a.until > Date.now() ? 'wait' : 'pin'}`)
  }
  attempts.delete(ip)
  const token = randomBytes(32).toString('base64url')
  s.sessions = [...s.sessions, { id: randomBytes(6).toString('hex'), hash: hash(token), label: deviceLabel(req.headers['user-agent']), createdAt: Date.now(), lastSeen: Date.now() }].slice(-10)
  s.failures = 0
  writeState(s)
  redirect(res, '/', { 'Set-Cookie': `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86_400}` })
}

const LOGIN_ERRORS = {
  pin: 'PIN이 틀렸어요.',
  wait: '여러 번 틀려서 10분 동안 막았어요. 잠시 뒤에 다시 해 주세요.',
  locked: '틀린 시도가 너무 많아 잠겼어요. 컴퓨터의 ⚙️ 설정 → 📱 폰에서 보기에서 PIN을 새로 만들어 주세요.',
}

function loginPage(res, error) {
  const message = LOGIN_ERRORS[error] ?? ''
  res.writeHead(200, { ...SECURITY, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>오 나의 헤르메스 · 폰에서 보기</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#2a2440;font-family:system-ui,-apple-system,sans-serif;color:#3a2e1f}
form{background:#fff8ea;border-radius:18px;padding:28px 24px;width:min(340px,calc(100vw - 48px));box-shadow:0 10px 30px rgba(0,0,0,.35);display:grid;gap:14px;text-align:center}
h1{margin:0;font-size:1.4rem}p{margin:0;font-size:.92rem;line-height:1.5}input{font-size:1.8rem;letter-spacing:.4em;text-align:center;padding:10px;border:2px solid #e8d9b8;border-radius:12px}
button{font-size:1.05rem;padding:12px;border:0;border-radius:12px;background:#d9a441;color:#2a1c05;font-weight:700}.err{color:#a3273d}</style></head>
<body><form method="post" action="/login"><h1>🪽 오 나의 헤르메스</h1><p>컴퓨터의 ⚙️ 설정 → 📱 폰에서 보기에 나온 6자리 PIN을 넣어 주세요.</p>
${message ? `<p class="err">${message}</p>` : ''}<input name="pin" inputmode="numeric" pattern="\\d{6}" maxlength="6" autocomplete="one-time-code" autofocus required aria-label="PIN">
<button type="submit">들어가기</button></form></body></html>`)
}

function serveStatic(res, pathname) {
  let file
  try {
    file = resolve(DIST, `.${decodeURIComponent(pathname)}`)
  } catch {
    file = DIST
  }
  if (!file.startsWith(DIST + sep) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html')
  if (!existsSync(file)) {
    res.writeHead(503, { ...SECURITY, 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('앱 화면이 아직 준비되지 않았어요.')
  }
  const immutable = file.includes(`${sep}assets${sep}`)
  res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' })
  res.end(readFileSync(file))
}

async function handle(req, res, handleApi) {
  const url = new URL(req.url, 'http://remote')
  if (req.method === 'POST' && url.pathname === '/login') return login(req, res)
  const session = sessionOf(req)
  if (url.pathname.startsWith('/api/')) {
    if (!session) return json(res, 401, { error: '폰 접속이 만료됐어요. PIN으로 다시 들어와 주세요.', remoteLogin: true })
    if (REMOTE_DENY.some((re) => re.test(`${req.method} ${url.pathname}`))) return json(res, 403, { error: '이 기능은 컴퓨터에서만 쓸 수 있어요' })
    const origin = req.headers.origin
    if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) return json(res, 403, { error: 'forbidden' })
    return handleApi(req, res, url)
  }
  if (!session) return loginPage(res, url.searchParams.get('e'))
  if (url.pathname === '/logout') {
    const s = readState()
    writeState({ ...s, sessions: s.sessions.filter((x) => x.id !== session.id) })
    return redirect(res, '/', { 'Set-Cookie': `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` })
  }
  return serveStatic(res, url.pathname)
}

function start(handleApi) {
  if (server?.listening) return Promise.resolve()
  const { port } = readState()
  const srv = createServer((req, res) => {
    handle(req, res, handleApi).catch((error) => {
      if (!res.headersSent) res.writeHead(500, { ...SECURITY, 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(String(error?.message ?? error))
    })
  })
  return new Promise((ok, fail) => {
    srv.once('error', (error) => fail(new Error(error.code === 'EADDRINUSE' ? `포트 ${port}를 이미 다른 프로그램이 쓰고 있어요` : error.message)))
    srv.listen(port, '0.0.0.0', () => {
      server = srv
      ok()
    })
  })
}

function stop() {
  return new Promise((done) => {
    if (!server) return done()
    const srv = server
    server = null
    srv.close(() => done())
    srv.closeAllConnections?.()
  })
}

export async function setRemoteEnabled(enable, handleApi) {
  const s = readState()
  if (!enable) {
    await stop()
    writeState({ ...s, enabled: false })
    return remoteInfo()
  }
  await buildApp()
  if (!s.pin) s.pin = newPin()
  await start(handleApi)
  writeState({ ...s, enabled: true })
  return remoteInfo()
}

/** 브릿지가 켜질 때: 전에 켜 두었으면 (코드가 바뀌었을 수 있으니 새로 빌드해서) 다시 연다 */
export async function startRemoteIfEnabled(handleApi) {
  const s = readState()
  if (!s.enabled) return
  await buildApp()
  await start(handleApi)
  console.log(`📱 폰 접속 창구: 포트 ${s.port} (PIN 로그인 필요)`)
}

export async function remoteRotatePin() {
  const s = readState()
  writeState({ ...s, pin: newPin(), locked: false, failures: 0 })
  attempts.clear()
  return remoteInfo()
}

export async function remoteRevoke(id) {
  const s = readState()
  writeState({ ...s, sessions: id === 'all' ? [] : s.sessions.filter((x) => x.id !== id) })
  return remoteInfo()
}
