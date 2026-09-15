import type { Race, RaceId } from '../types'

/** 종족은 외형과 말투의 색깔만 정한다 — 능력은 실제 학습으로만 자란다 */
export const RACES: Record<RaceId, Race> = {
  human: {
    id: 'human',
    name: '인간',
    tagline: '무엇이든 될 수 있는 평범한 아이',
    flavor: '솔직하고 소박한 말투를 쓴다.',
  },
  demon: {
    id: 'demon',
    name: '마족',
    tagline: '뿔이 난 조그만 천재. 가끔 삐딱하다',
    flavor: '살짝 장난스럽고 자신만만한 말투를 쓰지만 보호자에게는 충직하다.',
  },
  spirit: {
    id: 'spirit',
    name: '정령',
    tagline: '세계수에서 떨어진 빛의 아이',
    flavor: '자연에 빗댄 표현을 곁들인 부드러운 말투를 쓴다.',
  },
  automata: {
    id: 'automata',
    name: '오토마타',
    tagline: '고대 올림포스 공방의 태엽 인형',
    flavor: '정확하고 담백한 말투를 쓰고 가끔 태엽 소리를 흉내 낸다.',
  },
}

export const HAIR_COLORS = ['#f4c95d', '#8b5a3c', '#2b2b3a', '#e98aa8', '#9fd3f0', '#c9c9d6']
