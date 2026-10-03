import { useEffect, useState } from 'react'
import type { GameState } from '../game/types'
import { bridge, type BrainInfo, type LifeInfo } from '../agent/bridge'
import { Intro, Modal } from './ui'

interface Tool {
  icon: string
  name: string
  on: boolean
  note: string
}

/**
 * 🧰 도구 걸이 — 이 주민이 지금 진짜로 쓸 수 있는 도구. 켜진 것만 빛난다.
 * 두뇌, 파일·터미널(격리된 작업 방), 웹 검색, AI 그림, 이 컴퓨터의 그림·목소리·영상, 일터, 터미널 이름.
 */
export function ToolRack({ game, imageEnabled, onClose }: { game: GameState; imageEnabled: boolean; onClose: () => void }) {
  const [brain, setBrain] = useState<BrainInfo>()
  const [life, setLife] = useState<LifeInfo>()
  const [media, setMedia] = useState<{ tts: { ready: boolean }; image: { ready: boolean } }>()
  useEffect(() => {
    bridge.brain(game.profile).then(setBrain).catch(() => undefined)
    bridge.life(game.profile).then(setLife).catch(() => undefined)
    bridge.hobby().then((h) => setMedia(h.media)).catch(() => undefined)
  }, [game.profile])

  const brainName = brain ? (brain.provider === 'openrouter' ? brain.openrouter?.brains.find((b) => b.id === brain.model)?.label : brain.options.find((o) => o.id === brain.model)?.label) ?? brain.model : null
  const rw = life?.workplaces.filter((w) => w.mode === 'rw').length ?? 0
  const tools: Tool[] = [
    { icon: '🔮', name: '두뇌', on: !!brain?.model, note: brainName ? `${brainName}${brain?.provider === 'openrouter' ? ' (OpenRouter)' : ' (ChatGPT 로그인)'}` : '살피는 중…' },
    { icon: '📂', name: '파일 · 터미널', on: true, note: '격리된 작업 방 안에서만' },
    { icon: '🔎', name: '웹 검색', on: true, note: '자료조사·신뢰 수업과 맡긴 일에서' },
    { icon: '🎨', name: 'AI 그림', on: imageEnabled, note: imageEnabled ? 'ChatGPT 그림 도구 (한도 씀)' : '꺼져 있어요 · 설정에서 켜요' },
    { icon: '🖼️', name: '이 컴퓨터의 그림', on: !!media?.image.ready, note: 'Z-Image · 한도 0' },
    { icon: '🔊', name: '이 컴퓨터의 목소리', on: !!media?.tts.ready, note: 'Supertonic · 한도 0' },
    { icon: '🎬', name: '영상 엮기', on: true, note: '그림 + 목소리 + 자막 → mp4' },
    { icon: '🚪', name: '일터', on: !!life?.workplaces.length, note: life ? `${life.workplaces.length}곳 (쓰기 ${rw})` : '…' },
    { icon: '⌨️', name: '터미널 이름', on: !!life?.alias, note: life?.alias ? life.alias : life?.rules.alias ? '아직 없음' : '청년부터' },
    { icon: '🖱️', name: '브라우저 · 화면 조작', on: false, note: '주지 않아요 (보호자 결정)' },
  ]

  return (
    <Modal title={`🧰 ${game.name}의 도구 걸이`} onClose={onClose}>
      <Intro more="일을 맡기면 이 도구들로 진짜 일을 해요. 켜진 도구만 빛나요. 두뇌는 두뇌 수정에서, 일터는 일터 문에서, AI 그림은 설정에서 바꿔요.">
        지금 쓸 수 있는 도구 {tools.filter((t) => t.on).length}개
      </Intro>
      <ul className="tool-rack">
        {tools.map((t) => (
          <li key={t.name} className={t.on ? 'on' : ''}>
            <span className="tool-icon">{t.icon}</span>
            <b>{t.name}</b>
            <small>{t.note}</small>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
