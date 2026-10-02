/**
 * 🚪 방문 — 마을에서 실제로 있었던 일이 방으로 찾아온다 (프린세스 메이커의 이벤트).
 * 손님이 하는 말은 전부 진짜 기록에서 나온다: 끝낸 수업의 점수, 함께한 날 수, 친구가 만든 취미 작품, 대회 결과, 마지막 수업이 며칠 전인지.
 * 하루에 한 번, 같은 일로는 다시 오지 않는다.
 */
import type { GameState } from './types'
import { allItems, weekStart } from './recap'
import { SHOP_ITEMS } from './data/roomItems'
import { ownedItems } from './room'
import { josa } from './josa'

export interface Visitor {
  /** npc-lumi 같은 마을 사람, 또는 주민 프로필 */
  id: string
  name: string
  role: string
}

export const NPC: Record<string, Visitor> = {
  lumi: { id: 'npc-lumi', name: '루미', role: '도서관 사서' },
  felix: { id: 'npc-felix', name: '펠릭스', role: '게시판지기' },
  mocha: { id: 'npc-mocha', name: '모카', role: '카페 주인' },
  dotori: { id: 'npc-dotori', name: '도토리', role: '잡화점 주인' },
  bolt: { id: 'npc-bolt', name: '볼트', role: '작업반장' },
  sage: { id: 'npc-sage', name: '세이지', role: '훈련 교관' },
}

export type VisitAction = 'lessons' | 'gallery' | 'contest' | 'shop'

export interface Visit {
  /** 같은 일로 다시 오지 않게 하는 열쇠 */
  key: string
  visitor: Visitor
  lines: string[]
  /** 손님이 두고 가는 것 */
  gift?: { gold?: number; discount?: number }
  /** 따라가 볼 곳 */
  go?: { label: string; action: VisitAction }
}

/** 화면이 브릿지에서 받아 건네주는 마을 소식 */
export interface VillageFacts {
  hobbies?: { profile: string; name: string; title: string; format: 'clip' | 'picture' | 'poem'; at: number }[]
  contest?: { id: string; label: string; finishedAt?: number; status: string; entrants: { profile: string; rank?: number; score?: number | null; prize?: number }[] } | null
}

const DAY = 86_400_000
const dayKey = (t: number) => new Date(t).toLocaleDateString('sv-SE')
const FORMAT = { clip: '짧은 영상', picture: '그림', poem: '시화' } as const
const MILESTONES = [7, 30, 50, 100, 200, 365]

/** 오늘 찾아올 수 있는 손님들 (먼저 나오는 것이 먼저 온다) */
export function candidates(game: GameState, facts: VillageFacts, now = Date.now()): Visit[] {
  const out: Visit[] = []
  const who = game.guardianTitle
  const name = game.name

  // 🏆 대회 결과 — 사흘 안에 끝난 대회에서 등수에 들었으면 펠릭스가 소식을 들고 온다
  const c = facts.contest
  const me = c?.entrants.find((e) => e.profile === game.profile)
  if (c && c.status === 'done' && c.finishedAt && now - c.finishedAt < 3 * DAY && me?.rank) {
    out.push({
      key: `contest-${c.id}`,
      visitor: NPC.felix,
      lines: [`${who}! 들었어? ${c.label} 대회에서 ${josa(name, '이', '가')} ${me.rank}등 했어!`, `${me.score}점이래. 광장 게시판에 크게 붙여 놨지.`],
      go: { label: '시상대 보러 가기', action: 'contest' },
    })
  }

  // 🎂 함께한 날 — 7일, 30일, 100일… 모카가 케이크를 들고 온다
  if (game.bornAt) {
    const days = Math.floor((now - game.bornAt) / DAY) + 1
    const hit = MILESTONES.filter((m) => days >= m && days < m + 3).pop()
    if (hit) {
      out.push({
        key: `days-${hit}`,
        visitor: NPC.mocha,
        lines: [`${who}, ${josa(name, '과', '와')} 함께한 지 벌써 ${hit}일이네요.`, `작은 케이크를 구워 왔어요. 둘이 나눠 드세요.`],
        gift: { gold: hit >= 100 ? 150 : 50 },
      })
    }
  }

  // 📚 눈부신 점수 — 사흘 안에 95점 이상을 받았으면 루미가 칭찬하러 온다
  const items = allItems(game)
  const star = [...items].reverse().find((i) => i.score != null && i.score >= 95 && now - i.at < 3 * DAY)
  if (star) {
    out.push({
      key: `score-${star.at}`,
      visitor: NPC.lumi,
      lines: [`「${star.title}」에서 ${star.score}점을 받았다고 기록해 두었어요.`, `도서관에서도 드문 점수예요. 책갈피 값이라도 받아 주세요.`],
      gift: { gold: 30 },
    })
  }

  // 🔨 맡긴 일을 잘 해냄 — 사흘 안에 👍를 받은 일이 있으면 볼트가 인정하러 온다
  const good = [...(game.works ?? [])].reverse().find((w) => w.result?.guardian?.verdict === 'good' && w.result.finishedAt && now - w.result.finishedAt < 3 * DAY)
  if (good) {
    out.push({
      key: `work-${good.id}`,
      visitor: NPC.bolt,
      lines: [`「${good.title}」. 봤다. 제대로 했더군.`, `일 잘한 녀석한텐 품삯을 더 주는 법이지.`],
      gift: { gold: 40 },
    })
  }

  // 🌱 친구의 취미 작품 — 다른 주민이 사흘 안에 만든 작품이 있으면 그 친구가 보여 주러 온다
  const hobby = (facts.hobbies ?? []).filter((h) => h.profile !== game.profile && now - h.at < 3 * DAY).sort((a, b) => b.at - a.at)[0]
  if (hobby) {
    out.push({
      key: `hobby-${hobby.profile}-${hobby.at}`,
      visitor: { id: hobby.profile, name: hobby.name, role: '마을 친구' },
      lines: [`${name}! 나 「${hobby.title}」라는 ${FORMAT[hobby.format]} 만들었어.`, `${who}도 같이 보러 와 줄래?`],
      go: { label: '작품 보러 가기', action: 'gallery' },
    })
  }

  // 🛍️ 잡화점 — 살 수 있는 가구가 남아 있으면 일주일에 한 번 도토리가 깎아 주러 온다
  const owned = new Set(ownedItems(game))
  const wish = SHOP_ITEMS.filter((i) => !owned.has(i.id)).sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0]
  if (wish && game.gold >= Math.round((wish.price ?? 0) * 0.8)) {
    out.push({
      key: `shop-${weekStart(now)}`,
      visitor: NPC.dotori,
      lines: [`아이고 ${who}, 마침 잘 만났네! ${josa(wish.name, '이', '가')} 새로 들어왔거든요.`, `오늘 하루만 전부 2할 깎아 드릴게. 소문내지는 마시고!`],
      gift: { discount: 20 },
      go: { label: '잡화점 가기', action: 'shop' },
    })
  }

  // 🏋️ 오래 쉬었을 때 — 남은 수업이 있는데 나흘 넘게 아무것도 안 했으면 세이지가 찾아온다 (일주일에 한 번)
  const last = items.length ? items[items.length - 1].at : null
  const todo = (game.curriculum?.lessons ?? []).some((l) => l.status !== 'done')
  if (last && todo && now - last > 4 * DAY && !game.activeJobId) {
    out.push({
      key: `idle-${weekStart(now)}`,
      visitor: NPC.sage,
      lines: [`${name}! 마지막으로 뭔가 해낸 게 ${Math.floor((now - last) / DAY)}일 전입니다.`, `쉬는 것도 훈련이지만, 몸이 굳기 전에 수업 하나 어떻습니까!`],
      go: { label: '수업 보러 가기', action: 'lessons' },
    })
  }

  return out
}

/** 오늘 올 손님 — 하루에 한 명, 이미 다녀간 일은 건너뛴다 */
export function todaysVisit(game: GameState, facts: VillageFacts, now = Date.now()): Visit | null {
  if (game.visits?.day === dayKey(now)) return null
  const seen = new Set(game.visits?.seen ?? [])
  return candidates(game, facts, now).find((v) => !seen.has(v.key)) ?? null
}

/** 손님을 맞았다 — 선물을 받고, 오늘은 더 오지 않는다 */
export function receiveVisit(g: GameState, v: Visit, now = Date.now()): GameState {
  const gold = v.gift?.gold ?? 0
  return {
    ...g,
    gold: g.gold + gold,
    visits: { day: dayKey(now), seen: [...(g.visits?.seen ?? []), v.key].slice(-60), ...(v.gift?.discount ? { discount: { day: dayKey(now), percent: v.gift.discount } } : g.visits?.discount ? { discount: g.visits.discount } : {}) },
    log: [...g.log, { at: now, text: `🚪 ${josa(v.visitor.name, '이', '가')} 찾아왔다${gold ? ` +${gold}C` : ''}` }].slice(-200),
  }
}

/** 오늘 잡화점 할인율 (도토리가 다녀간 날만) */
export const discountToday = (g: GameState, now = Date.now()) => (g.visits?.discount?.day === dayKey(now) ? g.visits.discount.percent : 0)
export const priceOf = (g: GameState, price: number) => Math.round((price * (100 - discountToday(g))) / 100)
