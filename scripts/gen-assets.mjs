#!/usr/bin/env node
/**
 * 오 나의 헤르메스 — 게임 아트 생성 스크립트 (Codex 로그인 또는 GPT-Image2-Skill의 `gpt-image` CLI)
 *
 * 사용법:
 *   node scripts/gen-assets.mjs codex [--only chars|rooms|title|sprites] [--match 이름] [--limit N] [--dry-run]
 *     → Codex CLI의 ChatGPT 로그인으로 생성 (API 키 불필요, ChatGPT 요금제 사용량에서 차감)
 *       도구를 부르는 모델은 가장 가벼운 gpt-5.6-luna (바꾸려면 OMH_CODEX_MODEL)
 *   node scripts/gen-assets.mjs <model> [--quality low|medium|high] [...같은 옵션]
 *     → model: gpt-image-2.5-flare | gpt-image-2.5-sunburst | gpt-image-2 (OPENAI_API_KEY 필요)
 * 이미 있는 파일은 건너뛴다. 결과물은 app/src/assets/ 에 PNG로 저장되고 게임이 자동으로 사용한다.
 * 생성 후 scripts/optimize-assets.py 로 원본은 art-src/ 에 보관하고 게임용 WebP로 줄인다.
 * 캐릭터 배경이 흰색으로 나오면 scripts/cutout.swift → scripts/clean-alpha.py 순서로 정리한다.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODELS = ['codex', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2']
const args = process.argv.slice(2)
const model = args[0]
if (!MODELS.includes(model)) {
  console.error(`생성 방식을 지정하세요: ${MODELS.join(' | ')}`)
  process.exit(1)
}
const viaCodex = model === 'codex'
const CODEX_MODEL = process.env.OMH_CODEX_MODEL ?? 'gpt-5.6-luna'
const flag = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const quality = flag('--quality') ?? 'medium'
const only = flag('--only')
const match = flag('--match')
const limit = Number(flag('--limit') ?? Infinity)
const dryRun = args.includes('--dry-run')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'app/src/assets')
const originals = join(root, 'art-src')

/** 게임용 webp(최적화 후)나 원본 png(art-src) 중 하나라도 있으면 이미 만든 것으로 본다 */
const generated = (file) =>
  existsSync(file) || existsSync(file.replace(/\.png$/, '.webp')) || existsSync(file.replace(out, originals))
/** 참조 이미지는 고해상도 원본을 우선 쓴다 */
const refPath = (file) => (existsSync(file.replace(out, originals)) ? file.replace(out, originals) : file)

const STYLE =
  'Original illustration for a cozy fantasy raising-simulation game, in the spirit of 1990s Japanese PC raising-sim art: ' +
  'soft cel shading, delicate clean line art, warm pastel palette, gentle watercolor-like gradients, storybook charm. ' +
  'Fully original design, not based on any existing franchise or character. No text, no logo, no watermark.'

const HERMES =
  'The character is a little apprentice of the messenger god Hermes: small white feathered wings on both sides of the head like a winged cap, ' +
  'tiny winged sandals, Greek chiton tunic with a gold belt, a small leather messenger satchel.'

const RACE = {
  human: { boy: 'a human boy with short honey-blonde hair and a sky-blue chiton', girl: 'a human girl with long honey-blonde hair tied with a ribbon and a sky-blue chiton dress' },
  demon: {
    boy: 'a demon boy with small curved black horns, a little pointed tail, dark violet hair, crimson eyes, a plum-colored chiton, mischievous smile',
    girl: 'a demon girl with small curved black horns, a little pointed tail, long dark violet hair, crimson eyes, a plum-colored chiton dress, mischievous smile',
  },
  spirit: {
    boy: 'a forest spirit boy with pointed elf ears, translucent glowing butterfly-like light wings on the back, pale pink short hair, a mint-green chiton, faint sparkles',
    girl: 'a forest spirit girl with pointed elf ears, translucent glowing butterfly-like light wings on the back, long pale pink hair with flowers, a mint-green chiton dress, faint sparkles',
  },
  automata: {
    boy: 'a clockwork automaton boy with porcelain skin and subtle joint seams, brass gear accents, a small antenna with a glowing cyan bulb, cyan eyes, silver-white short hair, a brass-and-cream chiton',
    girl: 'a clockwork automaton girl with porcelain skin and subtle joint seams, brass gear accents, a small antenna with a glowing cyan bulb, cyan eyes, long silver-white hair, a brass-and-cream chiton dress',
  },
}

const STAGE = [
  'as a newborn baby wrapped in a soft swaddle, chibi proportions with a very large head, sitting, big curious sparkling eyes',
  'as a small child about 6 years old, chibi three-heads-tall proportions, playful cheerful pose',
  'as a young teen about 13 years old, five-heads-tall proportions, energetic confident pose',
  'as a young adult, cute storybook proportions about five heads tall (not realistic, not mature-looking), gentle friendly standing pose',
]

const FRAMING =
  'Wholesome, family-friendly character design: modest knee-length chiton, no slits, no revealing clothes, no emphasis on body. ' +
  'Full body, centered, facing the viewer, whole figure visible with margin. Fully transparent background with crisp clean edges: no glow, no aura, no halo, no floor, no shadow.'

const ROOMS = {
  cottage: 'a cozy attic bedroom with slanted wooden beams and a round window',
  marble: 'an elegant Mount Olympus marble chamber with ionic columns and laurel motifs',
  demon: 'a demon castle study with purple stone walls and candle sconces, cute rather than scary',
  cyber: 'a cyber room with glowing blue neon circuit lines on dark walls',
  forest: 'a nest-like room inside a giant world tree with leafy windows and warm lanterns',
}

const jobs = []

if (!only || only === 'chars') {
  for (const race of Object.keys(RACE)) {
    for (const look of ['boy', 'girl']) {
      const base = join(out, 'char', `${race}-${look}-3.png`)
      jobs.push({ file: base, size: '1024x1536', background: 'transparent', prompt: `${STYLE} ${HERMES} Depict ${RACE[race][look]}, ${STAGE[3]}. ${FRAMING}` })
      for (const stage of [0, 1, 2]) {
        jobs.push({
          file: join(out, 'char', `${race}-${look}-${stage}.png`),
          size: '1024x1536',
          background: 'transparent',
          ref: base,
          prompt: `${STYLE} Same character as the reference image — keep the face, hair, colors, costume motifs, wings and race features identical — but depicted ${STAGE[stage]}. ${FRAMING}`,
        })
      }
    }
  }
}

if (!only || only === 'rooms') {
  for (const [id, desc] of Object.entries(ROOMS)) {
    jobs.push({
      file: join(out, 'room', `${id}.png`),
      size: '1536x1024',
      background: 'opaque',
      prompt: `${STYLE} Interior background of ${desc}. Flat front-facing view like a 2D game backdrop: back wall fills the upper 60%, floor fills the lower 40%. The room is empty — no furniture, no characters. Soft afternoon light.`,
    })
  }
}

if (!only || only === 'title') {
  jobs.push({
    file: join(out, 'title.png'),
    size: '1536x1024',
    background: 'opaque',
    prompt: `${STYLE} Title key art: a cheerful baby apprentice of Hermes with tiny head wings and winged sandals floating among pastel clouds and sparkles above a dreamy Mount Olympus, a warm glowing window of a cozy house below. Leave the upper third calm and empty for a logo.`,
  })
}

// 🎞️ 움직임 프레임 — 방 안 2등신 모습의 눈 깜빡임·날갯짓 (한 장에 네 칸). ChatGPT 한도를 쓰므로 `--only sprites`로만 그린다.
// 결과는 art-src/iso/anim/<이름>.png → scripts/sprite-split.py 가 잘라서 게임용으로 만든다.
if (only === 'sprites') {
  const SHEET =
    'Sprite sheet for a 2D game: a 2x2 grid of four equally sized square cells on a flat pure white background. ' +
    'Every cell shows the exact same chibi character as the reference image — same face, hair, outfit, colors, proportions, the same three-quarter isometric view — ' +
    'drawn at the same size and standing at the same spot in the center of its cell, full body with a margin around it. '
  const END = 'Flat pure white background everywhere, plain cells with empty space between the characters.'
  // 주민: 눈과 날개만 움직인다
  for (const name of ['char-spirit-girl-3-reasoning', 'char-human-girl-2-reasoning', 'char-demon-boy-2-art']) {
    jobs.push({
      file: join(originals, 'iso', 'anim', `${name}.png`),
      size: '1024x1024',
      background: 'opaque',
      ref: join(originals, 'iso', `${name}.png`),
      prompt:
        SHEET +
        'Only the eyes and the wings change between cells. ' +
        'Top-left cell: exactly like the reference, eyes open, wings relaxed. ' +
        'Top-right cell: eyes gently closed in a blink, wings relaxed. ' +
        'Bottom-left cell: eyes open, wings lifted and spread upward. ' +
        'Bottom-right cell: eyes open, wings lowered and folded down. ' +
        END,
    })
  }
  // 마을 사람: 날개가 없으니 눈 깜빡임과 몸의 작은 흔들림 (발은 제자리)
  for (const name of ['npc-lumi', 'npc-felix', 'npc-mocha', 'npc-dotori', 'npc-bolt', 'npc-sage']) {
    jobs.push({
      file: join(originals, 'iso', 'anim', `${name}.png`),
      size: '1024x1024',
      background: 'opaque',
      ref: join(originals, 'village', `${name}.png`),
      prompt:
        SHEET +
        'The feet stay planted at the same spot in every cell; only the eyes and a small idle sway change. ' +
        'Top-left cell: exactly like the reference, eyes open. ' +
        'Top-right cell: eyes gently closed in a blink, same pose. ' +
        'Bottom-left cell: eyes open, head and shoulders tilted slightly to the left, hair and clothes swaying a little. ' +
        'Bottom-right cell: eyes open, head and shoulders tilted slightly to the right, one hand lifted a little. ' +
        END,
    })
  }
}

const todo = jobs.filter((j) => !generated(j.file) && (!match || j.file.includes(match))).slice(0, limit)
console.log(`${viaCodex ? 'Codex(ChatGPT 로그인)' : `모델 ${model} · 품질 ${quality}`} · 생성할 이미지 ${todo.length}장 (전체 ${jobs.length}장)`)

function runCodex(j) {
  const rel = j.file.replace(root + '/', '')
  const [w, h] = j.size.split('x').map(Number)
  const prompt = [
    'Use your built-in image generation tool to create ONE image. Do not write scripts and do not call any API yourself.',
    `Target size: ${j.size} (${w > h ? 'landscape' : 'portrait'}).`,
    j.background === 'transparent'
      ? 'The background must be fully transparent (PNG with alpha channel). If transparency is impossible, use a flat pure white background.'
      : '',
    j.ref ? 'The attached image is the character reference: keep the same character design exactly.' : '',
    `Save the final PNG exactly at ${rel}. Do not create or modify any other file in this workspace.`,
    '',
    'Image prompt:',
    j.prompt,
  ]
    .filter((line) => line !== '')
    .join('\n')
  // 그림은 이미지 도구가 그린다 — 도구를 부르기만 하는 모델은 가장 가벼운 것으로 (한도 아끼기)
  const cli = ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'workspace-write', '-C', root, '-m', CODEX_MODEL, '-c', 'model_reasoning_effort="low"']
  if (j.ref) cli.push('-i', refPath(j.ref))
  cli.push('-') // 프롬프트는 stdin으로 (-i 가 여러 파일을 받는 옵션이라 인자로 넘기면 섞인다)
  return spawnSync('codex', cli, { input: prompt, stdio: ['pipe', 'inherit', 'inherit'] })
}

for (const [i, j] of todo.entries()) {
  if (j.ref && !existsSync(refPath(j.ref)) && !dryRun) {
    console.warn(`건너뜀 (기준 이미지 없음): ${j.file}`)
    continue
  }
  mkdirSync(dirname(j.file), { recursive: true })
  console.log(`[${i + 1}/${todo.length}] ${j.file.replace(root + '/', '')}`)
  if (dryRun) continue
  let res
  if (viaCodex) {
    res = runCodex(j)
  } else {
    const cli = ['--model', model, '-p', j.prompt, '--size', j.size, '--quality', quality, '--background', j.background, '-f', j.file]
    if (j.ref) cli.push('-i', refPath(j.ref))
    res = spawnSync('gpt-image', cli, { stdio: 'inherit' })
  }
  if (res.status !== 0 || !existsSync(j.file)) {
    console.error('생성 실패 — 위 오류를 확인하세요. 중단합니다.')
    process.exit(res.status ?? 1)
  }
}
