/**
 * 📄 완성본 만들기 — 주민이 쓴 글(마크다운)을 보호자가 바로 쓸 수 있는 문서(HTML · PDF)로 만든다.
 *
 * 왜: 결과물이 `topic_summary.md` 같은 글 조각으로 끝나면 시안처럼 보인다. 내용은 주민이 쓰고,
 * 모양(제목 면 · 글꼴 · 표 · 그림 넣기 · 인쇄 여백)은 브릿지가 늘 같은 품질로 입힌다 — 모델 호출이 들지 않는다.
 *
 * - 대표 결과물: 주민이 보고에 적은 `FINAL: 파일`, 없으면 작업 폴더 맨 위의 가장 큰 .md
 * - 결과: 작업 폴더에 `완성본 - <제목>.html` (그림을 안에 품어 파일 하나로 열린다) + 같은 이름의 .pdf (크롬이 있을 때)
 * - 주민이 쓴 원본은 건드리지 않는다.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const FINAL_PREFIX = '완성본 - '
const CHROME = process.env.OMH_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const IMAGE_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' }
/** 대표 결과물로 치지 않는 글 (재료 · 메모) */
const NOT_MAIN = /^(reference|artist-note|readme|notes?|memo|읽어 보세요)\.md$/i

/** 받침에 맞는 조사 (헤르가 · 필름이) */
const iga = (word) => {
  const c = String(word).trim().charCodeAt(String(word).trim().length - 1)
  return `${word}${c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가'}`
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 작업 폴더 안의 그림을 문서 안에 품는다 (밖의 파일이나 너무 큰 그림은 넣지 않는다) */
function dataUri(workdir, ref) {
  if (/^(https?:|data:)/i.test(ref)) return null
  const full = resolve(workdir, decodeURIComponent(ref.replace(/^\.\//, '')))
  const mime = IMAGE_MIME[extname(full).toLowerCase()]
  if (!mime || !full.startsWith(workdir + sep) || !existsSync(full) || statSync(full).size > 4_000_000) return null
  return `data:${mime};base64,${readFileSync(full).toString('base64')}`
}

function inline(text, workdir, used) {
  // 코드 조각은 먼저 떼어 두고(안의 기호를 건드리지 않게) 마지막에 되돌린다
  const codes = []
  let s = esc(text).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (all, alt, ref) => {
    const uri = dataUri(workdir, ref.replace(/&amp;/g, '&'))
    if (!uri) return /^https?:/i.test(ref) ? `<a href="${ref}">${alt || ref}</a>` : `<em>(그림: ${alt || ref})</em>`
    used.add(ref.replace(/^\.\//, ''))
    return `<img src="${uri}" alt="${alt}">`
  })
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`)
}

/** 마크다운 → HTML (제목 · 문단 · 목록(겹침) · 표 · 인용 · 코드 · 가로줄 · 그림 · 링크). 글 속의 HTML은 글자로 보인다 */
export function mdToHtml(md, workdir = '', used = new Set()) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n')
  const out = []
  const il = (t) => inline(t, workdir, used)
  let i = 0
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l ?? '')
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
  const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const fence = line.match(/^\s*```(\w*)/)
    if (fence) {
      const buf = []
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) buf.push(lines[i])
      i++
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`)
      continue
    }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*$/)
    if (h) { out.push(`<h${h[1].length}>${il(h[2])}</h${h[1].length}>`); i++; continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue }
    if (isRow(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '')) {
      const head = cells(line)
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : ''))
      const rows = []
      for (i += 2; i < lines.length && isRow(lines[i]); i++) rows.push(cells(lines[i]))
      const td = (tag, c, k) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${il(c ?? '')}</${tag}>`
      out.push(`<div class="table"><table><thead><tr>${head.map((c, k) => td('th', c, k)).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => td('td', r[k], k)).join('')}</tr>`).join('')}</tbody></table></div>`)
      continue
    }
    if (/^\s*>/.test(line)) {
      const buf = []
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) buf.push(lines[i].replace(/^\s*>\s?/, ''))
      out.push(`<blockquote>${mdToHtml(buf.join('\n'), workdir, used)}</blockquote>`)
      continue
    }
    if (LIST.test(line)) {
      // 들여쓰기 깊이로 겹친 목록을 만든다
      const items = []
      for (; i < lines.length; i++) {
        const m = lines[i].match(LIST)
        if (m) items.push({ depth: Math.floor(m[1].replace(/\t/g, '  ').length / 2), ordered: /\d/.test(m[2]), text: m[3] })
        else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) items[items.length - 1].text += ' ' + lines[i].trim()
        else break
      }
      const build = (from, depth) => {
        let html = ''
        let k = from
        const tag = items[from].ordered ? 'ol' : 'ul'
        while (k < items.length && items[k].depth >= depth) {
          if (items[k].depth > depth) { const [sub, next] = build(k, items[k].depth); html = html.replace(/<\/li>$/, `${sub}</li>`); k = next; continue }
          const task = items[k].text.match(/^\[([ xX])\]\s+(.*)$/)
          html += `<li${task ? ' class="task"' : ''}>${task ? `<span class="box">${task[1] === ' ' ? '☐' : '☑'}</span> ${il(task[2])}` : il(items[k].text)}</li>`
          k++
        }
        return [`<${tag}>${html}</${tag}>`, k]
      }
      out.push(build(0, items[0].depth)[0])
      continue
    }
    const buf = []
    for (; i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*>)/.test(lines[i]) && !LIST.test(lines[i]) && !(isRow(lines[i]) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '')); i++) buf.push(lines[i].trim())
    const p = il(buf.join('\n')).replace(/\n/g, '<br>')
    out.push(/^<img [^>]+>$/.test(p) ? `<figure>${p}</figure>` : `<p>${p}</p>`)
  }
  return out.join('\n')
}

const STYLE = `
:root { --ink: #23262d; --soft: #5b6270; --line: #e3e6ec; --accent: #2f5fd0; --wash: #f5f7fb; }
* { box-sizing: border-box; }
html { background: #eceff4; }
body { margin: 0; font: 16px/1.75 "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif; color: var(--ink); word-break: keep-all; overflow-wrap: anywhere; -webkit-font-smoothing: antialiased; }
.page { max-width: 820px; margin: 32px auto; background: #fff; border-radius: 6px; box-shadow: 0 2px 18px rgba(20, 30, 60, 0.08); overflow: hidden; }
header.cover { padding: 56px 64px 34px; border-bottom: 1px solid var(--line); background: linear-gradient(180deg, #fbfcfe, #fff); }
header.cover .kind { font-size: 13px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent); }
header.cover h1 { margin: 10px 0 14px; font-size: 32px; line-height: 1.3; letter-spacing: -0.02em; }
header.cover .meta { font-size: 14px; color: var(--soft); }
main { padding: 34px 64px 48px; }
h1, h2, h3, h4 { line-height: 1.35; letter-spacing: -0.01em; break-after: avoid; }
main h1 { font-size: 25px; margin: 2em 0 0.6em; }
h2 { font-size: 21px; margin: 2em 0 0.6em; padding-bottom: 0.3em; border-bottom: 2px solid var(--ink); }
h3 { font-size: 17.5px; margin: 1.7em 0 0.4em; }
h4 { font-size: 16px; margin: 1.4em 0 0.3em; color: var(--soft); }
main > :first-child { margin-top: 0; }
p { margin: 0.7em 0; }
a { color: var(--accent); text-decoration: none; border-bottom: 1px solid rgba(47, 95, 208, 0.3); }
ul, ol { margin: 0.6em 0; padding-left: 1.5em; }
li { margin: 0.25em 0; }
li.task { list-style: none; margin-left: -1.3em; }
blockquote { margin: 1.1em 0; padding: 0.6em 1.1em; background: var(--wash); border-left: 4px solid var(--accent); border-radius: 0 6px 6px 0; color: #333a48; }
blockquote p { margin: 0.3em 0; }
code { font: 0.9em/1.5 "SF Mono", Menlo, Consolas, monospace; background: var(--wash); padding: 0.12em 0.38em; border-radius: 4px; }
pre { background: #1f2430; color: #e6e9f0; padding: 16px 18px; border-radius: 8px; overflow: auto; break-inside: avoid; }
pre code { background: none; padding: 0; color: inherit; font-size: 13.5px; }
.table { overflow-x: auto; margin: 1.1em 0; }
table { border-collapse: collapse; width: 100%; font-size: 14.5px; }
th, td { padding: 9px 12px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
thead th { background: var(--wash); border-bottom: 2px solid #cfd5e0; font-weight: 700; white-space: nowrap; }
tbody tr:nth-child(even) td { background: #fafbfd; }
hr { border: 0; border-top: 1px solid var(--line); margin: 2.2em 0; }
figure { margin: 1.4em 0; text-align: center; break-inside: avoid; }
img { max-width: 100%; height: auto; border-radius: 8px; }
figcaption { font-size: 13px; color: var(--soft); margin-top: 6px; }
table.kv { margin: 0.8em 0; }
table.kv th { width: 28%; background: var(--wash); font-weight: 600; color: #3b4252; white-space: normal; }
table.kv td > ul, table.kv td > ol { margin: 0; }
table.kv table.kv { margin: 0; font-size: 14px; }
.card { border: 1px solid var(--line); border-radius: 10px; padding: 4px 18px 10px; margin: 14px 0; break-inside: avoid; }
.card h3 { margin-top: 0.9em; }
.none { color: #a0a6b2; }
.origin { margin-top: 2.2em; font-size: 13px; color: var(--soft); }
.gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.gallery figure { margin: 0; }
footer { padding: 18px 64px 26px; border-top: 1px solid var(--line); font-size: 12.5px; color: #8a909c; display: flex; justify-content: space-between; gap: 12px; }
@media (max-width: 640px) { .page { margin: 0; border-radius: 0; } header.cover, main, footer { padding-left: 22px; padding-right: 22px; } header.cover { padding-top: 34px; } header.cover h1 { font-size: 25px; } }
@page { size: A4; margin: 18mm 16mm; }
@media print { html { background: #fff; } .page { margin: 0; max-width: none; box-shadow: none; border-radius: 0; } header.cover { padding: 0 0 22px; background: none; } main { padding: 22px 0 0; } footer { padding: 14px 0 0; } tr, li, blockquote { break-inside: avoid; } a { border-bottom: 0; } }
`

/** 사람이 읽는 파일 이름 (폴더 기호 · 제어 문자를 뺀다) */
const fileTitle = (title) => String(title).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || '결과물'

/** 대표 결과물 고르기 */
export function pickMain(workdir, report = '') {
  const named = String(report).split('\n').reverse().map((l) => l.match(/FINAL:\s*`?([^`\n]+?)`?\s*$/)?.[1]?.trim()).find(Boolean)
  if (named) {
    const rel = named.replace(/^.*\/(?=[^/]+$)/, (dir) => (existsSync(join(workdir, named)) ? dir : ''))
    for (const cand of [named, rel, named.split('/').pop()]) {
      const full = resolve(workdir, cand)
      if (full.startsWith(workdir + sep) && existsSync(full) && statSync(full).isFile() && /\.(md|markdown|txt|json|csv)$/i.test(full) && !cand.startsWith(FINAL_PREFIX)) return cand
    }
  }
  const top = readdirSync(workdir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.(md|markdown)$/i.test(e.name) && !NOT_MAIN.test(e.name) && !e.name.startsWith('.') && !e.name.startsWith(FINAL_PREFIX))
    .map((e) => ({ name: e.name, size: statSync(join(workdir, e.name)).size }))
    .sort((a, b) => b.size - a.size)
  if (top[0]) return top[0].name
  // 글이 없고 자료 파일(JSON·CSV)이 하나뿐이면 그것이 대표 결과물이다
  const data = readdirSync(workdir, { withFileTypes: true }).filter((e) => e.isFile() && /\.(json|csv)$/i.test(e.name) && !e.name.startsWith('.'))
  return data.length === 1 ? data[0].name : null
}

/** 자료 파일에 자주 나오는 항목 이름 → 한국어 (모르는 낱말은 그대로 둔다) */
const WORDS = {
  title: '제목', name: '이름', purpose: '목적', summary: '요약', description: '설명', note: '메모', notes: '메모', source: '출처', sources: '출처',
  url: '주소', link: '주소', author: '저자', organization: '기관', date: '날짜', publication: '발행', year: '연도', type: '종류', id: '번호',
  claim: '주장', claims: '주장', caution: '주의', quality: '품질', checks: '점검', check: '점검', citation: '인용', style: '형식', basis: '근거',
  used: '쓰임', for: '', in: '', text: '본문', map: '연결', to: '→', supporting: '뒷받침', bibliographic: '서지', journal: '학술지', volume: '권호',
  or: '·', and: '·', items: '항목', item: '항목', steps: '단계', step: '단계', result: '결과', results: '결과', total: '합계', price: '가격',
  cost: '비용', budget: '예산', plan: '계획', schedule: '일정', week: '주', day: '날', task: '할 일', tasks: '할 일', status: '상태', priority: '우선순위',
  risk: '위험', risks: '위험', reason: '이유', example: '예시', examples: '예시', category: '분류', count: '개수', amount: '금액', document: '문서',
}
/** 자료의 항목 이름을 읽기 좋게 (source_id → 출처 번호) */
const label = (key) =>
  esc(
    String(key)
      .split(/[_\s]+/)
      .map((w) => WORDS[w.toLowerCase()] ?? w)
      .filter(Boolean)
      .join(' ')
      .replace(/\s*([·→])\s*/g, ' $1 ')
      .trim() || String(key),
  )
const scalar = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)
function scalarHtml(v) {
  if (v === null || v === '') return '<span class="none">—</span>'
  if (typeof v === 'string' && /^https?:\/\/\S+$/.test(v)) return `<a href="${esc(v)}">${esc(v)}</a>`
  return esc(String(v)).replace(/\n/g, '<br>')
}

/** 자료(JSON)를 사람이 읽는 문서로: 낱값은 표의 한 줄, 낱값 목록은 글머리표, 묶음의 목록은 표나 카드로 */
function dataHtml(v, depth = 0) {
  if (scalar(v)) return scalarHtml(v)
  if (Array.isArray(v)) {
    if (!v.length) return '<span class="none">—</span>'
    if (v.every(scalar)) return `<ul>${v.map((x) => `<li>${scalarHtml(x)}</li>`).join('')}</ul>`
    if (v.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
      const keys = [...new Set(v.flatMap((x) => Object.keys(x)))]
      // 칸이 적고 값이 모두 짧으면 표 하나로, 아니면 묶음마다 카드로
      const flat = keys.length <= 5 && v.every((x) => keys.every((k) => scalar(x[k]) && String(x[k] ?? '').length <= 60))
      if (flat) return `<div class="table"><table><thead><tr>${keys.map((k) => `<th>${label(k)}</th>`).join('')}</tr></thead><tbody>${v.map((x) => `<tr>${keys.map((k) => `<td>${scalarHtml(x[k] ?? null)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      return v
        .map((x, i) => {
          const head = ['title', 'name', 'claim', 'label', 'id', 'source_id'].map((k) => x[k]).find((t) => typeof t === 'string' && t) ?? `${i + 1}`
          return `<section class="card"><h3>${esc(head)}</h3>${dataHtml(x, depth + 1)}</section>`
        })
        .join('')
    }
    return `<ol>${v.map((x) => `<li>${dataHtml(x, depth + 1)}</li>`).join('')}</ol>`
  }
  return `<table class="kv"><tbody>${Object.entries(v).map(([k, x]) => `<tr><th>${label(k)}</th><td>${dataHtml(x, depth + 1)}</td></tr>`).join('')}</tbody></table>`
}

/** JSON 결과물 → { title, content } */
function jsonDoc(text, fallbackTitle) {
  const data = JSON.parse(text)
  if (!data || typeof data !== 'object') return null
  if (Array.isArray(data)) return { title: fallbackTitle, content: dataHtml(data) }
  const titleKey = ['document_title', 'title', 'name', 'topic', 'subject'].find((k) => typeof data[k] === 'string' && data[k].trim())
  const entries = Object.entries(data).filter(([k]) => k !== titleKey)
  const facts = entries.filter(([, v]) => scalar(v))
  const groups = entries.filter(([, v]) => !scalar(v))
  const content = [facts.length ? dataHtml(Object.fromEntries(facts)) : '', ...groups.map(([k, v]) => `<h2>${label(k)}</h2>\n${dataHtml(v)}`)].join('\n')
  return { title: titleKey ? data[titleKey] : fallbackTitle, content }
}

/** CSV 결과물 → 표 */
function csvDoc(text, fallbackTitle) {
  const rows = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x !== '')) rows.push(row); row = [] }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); if (row.some((x) => x !== '')) rows.push(row) }
  if (rows.length < 2) return null
  const [head, ...body] = rows
  return { title: fallbackTitle, content: `<div class="table"><table><thead><tr>${head.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${body.slice(0, 2000).map((r) => `<tr>${head.map((_, k) => `<td>${scalarHtml(r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` }
}

/** 본문에 안 쓰인 그림 (작업 폴더 맨 위와 images/) — 문서 끝에 모아 싣는다 */
function looseImages(workdir, used) {
  const found = []
  for (const dir of ['', 'images']) {
    const base = join(workdir, dir)
    if (!existsSync(base)) continue
    for (const e of readdirSync(base, { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name
      if (e.isFile() && IMAGE_MIME[extname(e.name).toLowerCase()] && !used.has(rel) && !e.name.startsWith('.')) found.push(rel)
    }
  }
  return found.slice(0, 8)
}

function toPdf(html, pdf) {
  return new Promise((done) => {
    if (!existsSync(CHROME)) return done(false)
    rmSync(pdf, { force: true })
    const profile = mkdtempSync(join(tmpdir(), 'omh-pdf-'))
    // 크롬은 PDF를 다 쓰고도 바로 꺼지지 않을 때가 있다(40초 넘게 붙잡고 있는 것을 봤다) →
    // 파일이 다 써진 것을 확인하면 기다리지 않고 우리가 끈다. 도우미 프로세스까지 함께 끄도록 묶음으로 띄운다.
    const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${profile}`, '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { stdio: 'ignore', detached: true })
    let finished = false
    let lastSize = -1
    const stop = () => {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }
    const end = () => {
      if (finished) return
      finished = true
      clearInterval(watch)
      clearTimeout(timer)
      stop()
      setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500)
      done(existsSync(pdf) && statSync(pdf).size > 1000)
    }
    const watch = setInterval(() => {
      const size = existsSync(pdf) ? statSync(pdf).size : -1
      if (size > 1000 && size === lastSize) return end()
      lastSize = size
    }, 400)
    const timer = setTimeout(end, 30_000)
    child.on('error', end)
    child.on('close', end)
  })
}

/**
 * 작업 폴더의 대표 결과물을 완성본으로 만든다.
 * @returns {Promise<null | { source: string, html: string, pdf: string | null, title: string }>} 만들 글이 없으면 null
 */
export async function finishDeliverable(workdir, { report = '', author = '', kind = '결과물', fallbackTitle = '' } = {}) {
  if (!workdir || !existsSync(workdir)) return null
  const source = pickMain(workdir, report)
  if (!source) return null
  const md = readFileSync(join(workdir, source), 'utf8')
  if (md.trim().length < 40) return null
  const used = new Set()
  let title = ''
  let content = ''
  if (/\.(json|csv)$/i.test(source)) {
    // 자료 파일이 결과물이면, 그 자료를 사람이 읽는 문서로 펼친다 (원본 파일은 그대로 둔다)
    let doc = null
    try {
      doc = /\.json$/i.test(source) ? jsonDoc(md, fallbackTitle || source) : csvDoc(md, fallbackTitle || source)
    } catch {
      doc = null
    }
    if (!doc) return null
    title = doc.title
    content = `${doc.content}\n<p class="origin">원본 자료 파일: ${esc(source)}</p>`
  } else {
    // 첫 제목(# …)은 문서의 얼굴로 올리고 본문에서는 뺀다
    const first = md.match(/^\s*#\s+(.+?)\s*#*\s*$/m)
    const lead = first && md.slice(0, first.index).trim() === ''
    title = (lead ? first[1] : '') || fallbackTitle || source.replace(/\.[^.]+$/, '')
    content = mdToHtml(lead ? md.slice(first.index + first[0].length) : md, workdir, used)
  }
  const extra = looseImages(workdir, used)
    .map((rel) => ({ rel, uri: dataUri(workdir, rel) }))
    .filter((x) => x.uri)
  if (extra.length) content += `\n<h2>그림</h2>\n<div class="gallery">${extra.map((x) => `<figure><img src="${x.uri}" alt="${esc(x.rel)}"><figcaption>${esc(x.rel.split('/').pop())}</figcaption></figure>`).join('')}</div>`
  const date = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
  const plain = title.replace(/[*_`]/g, '')
  const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base target="_blank">
<title>${esc(plain)}</title>
<style>${STYLE}</style>
</head>
<body>
<div class="page">
<header class="cover">
<div class="kind">${esc(kind)}</div>
<h1>${esc(plain)}</h1>
<div class="meta">${author ? `${esc(author)} · ` : ''}${date}</div>
</header>
<main>
${content}
</main>
<footer><span>${author ? `${esc(iga(author))} 만들었어요` : ''}</span><span>오 나의 헤르메스</span></footer>
</div>
</body>
</html>
`
  const name = `${FINAL_PREFIX}${fileTitle(plain)}`
  const htmlFile = join(workdir, `${name}.html`)
  writeFileSync(htmlFile, html)
  const pdfFile = join(workdir, `${name}.pdf`)
  const pdf = await toPdf(htmlFile, pdfFile).catch(() => false)
  return { source, html: `${name}.html`, pdf: pdf ? `${name}.pdf` : null, title: plain }
}
