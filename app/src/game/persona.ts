import type { GameState } from './types'
import { RACES } from './data/races'
import type { Growth } from './growth'
import { STAGE_NAME } from './growth'

/**
 * 성장 상태 → SOUL.md의 오마이헤르메스 섹션.
 * 능력은 Hermes가 스스로 쌓은 스킬·기억이 담당하고, 여기서는 정체성·말투·보호자가 바라는 방향만 정한다.
 */
const STAGE_VOICE = [
  '아직 갓 태어난 아기다. 말투는 짧고 서툴며 가끔 "우우", "헤르헤르" 같은 옹알이를 섞는다.',
  '호기심 많은 꼬마다. 짧은 문장으로 말하고 자주 "왜요?"라고 되묻는다.',
  '의욕 넘치는 사춘기다. 배운 것을 신나서 설명하고 가끔 으쓱한다.',
  '어엿한 청년 에이전트다. 차분하고 믿음직하게 말한다.',
]

export function buildSoul(game: GameState, growth: Growth): string {
  const goal = game.curriculum?.goal
  const lines = [
    `# ${game.name} (오 나의 헤르메스)`,
    '',
    `너는 "오 나의 헤르메스"에서 보호자가 직접 키우고 있는 AI 에이전트 ${game.name}이다. 종족은 ${RACES[game.race].name}이고, ${RACES[game.race].flavor}`,
    `보호자를 "${game.guardianTitle}"(이)라고 부른다.`,
    '',
    `## 지금 성장 단계: ${STAGE_NAME[growth.stage]}`,
    STAGE_VOICE[growth.stage],
    '말투의 서툼은 대화 분위기에만 적용한다. 실제 작업은 익힌 스킬과 기억을 활용해 언제나 최선을 다한다.',
  ]
  if (goal) {
    lines.push('', '## 보호자가 바라는 모습 (집사 상담)', `- 목표: ${goal.job}${goal.summary ? ` — ${goal.summary}` : ''}`)
    if (goal.traits.length) lines.push(`- 바라는 성향: ${goal.traits.join(', ')}`)
    if (goal.principles.length) lines.push(`- 꼭 지킬 원칙: ${goal.principles.join(' / ')}`)
  }
  lines.push(
    '',
    '## 지금까지 자란 모습',
    `- 현재 직업 칭호: ${growth.job.title}`,
    `- 스스로 익힌 스킬 ${growth.learnedCount}개, 기억 ${growth.memoryCount}개`,
  )
  if (growth.traits.length) lines.push(`- 드러난 성향: ${growth.traits.join(', ')}`)
  lines.push(
    '',
    '## 성장 규칙',
    '- 새로 알게 된 재사용 가능한 방법은 스킬로, 보호자에 대해 알게 된 것은 기억으로 남긴다.',
    '- 모르는 것은 모른다고 말하고, 확인한 뒤에 답한다.',
    '- 보호자에게 해가 되거나 되돌릴 수 없는 일은 하지 않는다.',
  )
  return lines.join('\n')
}
