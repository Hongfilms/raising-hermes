import { josa, particle } from './game/josa'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Domain, GameState, GuardianReview, Lesson, LessonJob, QuestOutcome, Snapshot, Stage } from './game/types'
import { bridge, galleryImageUrl, type HermesStatus, type StaminaInfo } from './agent/bridge'
import { computeGrowth, STAGE_NAME, statLabel } from './game/growth'
import { awardJobItem, flipItem, moveItem, ownedItems, placeItem, resetLayout, storeItem } from './game/room'
import { SKILL_STATS } from './game/types'
import { buildSoul } from './game/persona'
import { addExam, addLessons, addWork, applyLessonResult, applyQuestReward, claimMilestones, newGame, reviewWork, type NewGameOptions } from './game/state'
import { RACES } from './game/data/races'
import { activeProfile, flushSave, loadGame, onSaveEvent, saveGame, setActiveProfile, startSaveWatch, syncAll, syncGame } from './game/save'
import { Room } from './components/Room'
import { GrowthPanel } from './components/GrowthPanel'
import { Connect } from './components/Connect'
import { Butler } from './components/Butler'
import { CurriculumBoard } from './components/CurriculumBoard'
import { LessonRun } from './components/LessonRun'
import { Talk } from './components/Talk'
import { Shop } from './components/ShopAndRoom'
import { GrowthBook } from './components/GrowthBook'
import { SettingsPanel } from './components/SettingsPanel'
import { BrainSection } from './components/BrainSection'
import { jobItem } from './game/data/roomItems'
import { art } from './assets/art'
import { HermesSprite } from './components/HermesSprite'
import { LifePanel } from './components/LifePanel'
import { SkillShelf } from './components/SkillShelf'
import { MemoryBoard } from './components/MemoryBoard'
import { ToolRack } from './components/ToolRack'
import { ActivityPanel } from './components/ActivityPanel'
import { WeekRecap } from './components/WeekRecap'
import { ContestPanel } from './components/ContestPanel'
import { VisitScene, type VisitorLook } from './components/VisitScene'
import { receiveVisit, todaysVisit, type Visit, type VillageFacts } from './game/visits'
import { recapFor, weekStart } from './game/recap'
import { ResultScene, type ResultSceneData } from './components/ResultScene'
import { Village } from './components/Village'
import { Gallery } from './components/Gallery'
import { WorkBoard } from './components/WorkBoard'
import { ReviewInbox } from './components/ReviewInbox'
import { CourierBoard } from './components/CourierBoard'
import { Studio } from './village/Studio'
import { Summon } from './components/Summon'
import { AllMenu } from './components/AllMenu'
import { ScheduleBoard } from './components/ScheduleBoard'
import { ExamBoard } from './components/ExamBoard'
import { RemoteSection } from './components/RemoteSection'
import { StaminaPanel } from './components/StaminaPanel'
import { LearningPanel } from './components/LearningPanel'
import { VillageMap, type VillageAction } from './village/VillageMap'
import { IsoVillage } from './village/IsoVillage'
import { PlaceScene, placeReady } from './village/PlaceScene'
import { BackupSection } from './components/BackupSection'
import { Modal } from './components/ui'
import { Setup, StageUp, TitleScreen } from './components/Scenes'

type Screen = 'title' | 'setup' | 'main'
type ModalId = 'activity' | 'butler' | 'lessons' | 'talk' | 'shop' | 'room' | 'book' | 'settings' | 'village' | 'gallery' | 'work' | 'review' | 'exam' | 'stamina' | 'learning' | 'courier' | 'studio' | 'summon' | 'schedule' | 'life' | 'recap' | 'contest' | 'skills' | 'brain' | 'memory' | 'tools'

export default function App() {
  const [profile, setProfile] = useState(() => activeProfile())
  const [game, setGame] = useState<GameState | undefined>(() => loadGame(activeProfile()))
  const [screen, setScreen] = useState<Screen>('title')
  const [modal, setModal] = useState<ModalId | null>(null)
  const [status, setStatus] = useState<HermesStatus>()
  const [connected, setConnected] = useState(false)
  const [loginNeeded, setLoginNeeded] = useState(false)
  const [imageEnabled, setImageEnabled] = useState(false)
  const [artwork, setArtwork] = useState<{ url: string; title: string }>()
  const [reviewPending, setReviewPending] = useState(0)
  const [courierPending, setCourierPending] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [floaters, setFloaters] = useState<{ key: string; text: string; tone: 'stat' | 'gold' | 'stage' }[]>([])
  const [today, setToday] = useState<{ label: string; icon: string; enabled: boolean } | null>(null)
  const loadToday = useCallback(async () => {
    try {
      const s = await bridge.schedule(activeProfile())
      const a = s.activities[s.today.activity]
      setToday({ label: a.label, icon: a.icon, enabled: s.enabled })
    } catch {
      setToday(null)
    }
  }, [])
  const todayPlan = today?.enabled ? `${today.icon} ${today.label}` : null
  const [outside, setOutside] = useState(false)
  const [fading, setFading] = useState(false)
  const [stamina, setStamina] = useState<StaminaInfo>()
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // 🛑 비상 정지 상태 (다른 창·폰에서 눌러도 보이게 20초마다 본다)
  const [halted, setHalted] = useState(false)
  const loadHalt = useCallback(() => {
    bridge
      .activity(undefined, 1)
      .then((r) => setHalted(r.halt.halted))
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    loadHalt()
    const t = window.setInterval(loadHalt, 20_000)
    return () => window.clearInterval(t)
  }, [loadHalt])
  const [runVisible, setRunVisible] = useState(true)
  const [stageUp, setStageUp] = useState<{ from: Stage; to: Stage }>()
  const [scene, setScene] = useState<ResultSceneData>()
  // 🏛️ 마을 속 공간에 들어가 있으면 그곳 (도서관·작업실·훈련장·카페·잡화점)
  const [inPlace, setInPlace] = useState<string | null>(null)
  // 🚪 방문 — 마을 소식(친구의 취미 작품, 대회 결과)을 받아 두고, 오늘 올 손님을 정한다
  const [facts, setFacts] = useState<VillageFacts & { looks?: Record<string, VisitorLook> }>({})
  const [visiting, setVisiting] = useState<Visit>()
  useEffect(() => {
    if (!connected) return
    Promise.all([bridge.hobby().catch(() => undefined), bridge.contest().catch(() => undefined)]).then(([h, c]) =>
      setFacts({
        hobbies: h?.works.map((w) => ({ profile: w.profile, name: w.name, title: w.title, format: w.format, at: w.at })),
        contest: c?.current ?? null,
        looks: Object.fromEntries((c?.entrants ?? []).map((e) => [e.profile, { ...e.meta, stage: e.stage }])),
      }),
    )
  }, [connected, profile])
  // 지금 돌고 있는 수업·일·시험 (방 안에서 어디에 서 있을지 정한다)
  const [activeLesson, setActiveLesson] = useState<Pick<Lesson, 'source' | 'domain'> & { phase: string; file?: string; fresh?: boolean }>()
  const activeJobId = game?.activeJobId
  useEffect(() => {
    setActiveLesson(undefined)
    if (!activeJobId) return
    let live = true
    // 도는 동안 6초마다 진짜 진행(단계, 방금 만든 파일)을 받아 방 안 말풍선에 보여 준다
    const tick = () =>
      bridge
        .job(activeJobId)
        .then((j) => {
          if (!live) return
          if (j.status !== 'running') {
            // 창을 닫아 둔 사이에 끝났으면 결과 창을 다시 띄운다 (안 그러면 방 안에서는 계속 "수업 듣는 중"으로 보인다)
            setActiveLesson(undefined)
            setRunVisible(true)
            return
          }
          const f = j.live?.files[0]
          setActiveLesson({ source: j.lesson.source, domain: j.lesson.domain, phase: j.phase, file: f?.name.split('/').pop(), fresh: !!f && Date.now() - f.at < 20_000 })
        })
        .catch(() => undefined)
    void tick()
    const t = window.setInterval(tick, 6000)
    return () => {
      live = false
      window.clearInterval(t)
    }
  }, [activeJobId])
  // 방금 끝난 수업·일·시험 — 능력치가 다시 계산되면 결과 장면으로 보여 준다
  const pendingScene = useRef<Pick<ResultSceneData, 'kind' | 'title' | 'success' | 'score'> | null>(null)
  const soulSent = useRef('')
  const metaSent = useRef('')

  useEffect(() => {
    if (game) saveGame(game.profile, game)
  }, [game])

  // 성장 기록의 원본은 내 컴퓨터(브릿지)에 있다: 처음 열 때 맞추고, 다른 창·브라우저가 먼저 바꾼 기록은 받아온다
  useEffect(() => {
    const off = onSaveEvent((e) => {
      if (e.profile !== activeProfile()) return
      if (e.type === 'error') return setError(e.message)
      setGame(e.game)
      if (e.reason === 'conflict') setNotice('💾 다른 창에서 먼저 바뀐 기록을 불러왔어요. 이 창의 마지막 변경은 반영되지 않았을 수 있어요')
    })
    const stopWatch = startSaveWatch()
    syncGame(activeProfile())
      .then((g) => g && setGame((cur) => cur ?? g))
      .catch(() => undefined)
    return () => {
      off()
      stopWatch()
    }
  }, [])

  const update = useCallback((fn: (g: GameState) => GameState) => setGame((g) => (g ? fn(g) : g)), [])
  const growth = useMemo(() => (game ? computeGrowth(game, game.lastSnapshot) : undefined), [game])

  // 📈 수업·시험이 끝나 능력·골드·성장 단계가 오르면 방 위에 "+N"이 떠오른다
  const floaterTimer = useRef<number | undefined>(undefined)
  const before = useRef<{ profile: string; stats: Record<string, number>; gold: number; stage: number; xp: number } | null>(null)
  useEffect(() => {
    if (!game || !growth) return
    const now = { profile: game.profile, stats: { ...growth.stats } as Record<string, number>, gold: game.gold, stage: growth.stage, xp: growth.xp }
    const prev = before.current
    before.current = now
    if (!prev || prev.profile !== now.profile) {
      pendingScene.current = null
      return
    }
    // 🎬 방금 끝난 수업·일·시험이 있으면 "+N"이 떠오르는 대신 결과 장면을 연다
    if (pendingScene.current) {
      const head = pendingScene.current
      pendingScene.current = null
      setScene({
        ...head,
        gold: Math.max(0, now.gold - prev.gold),
        stats: SKILL_STATS.map((k) => ({ key: k, from: prev.stats[k], to: now.stats[k] })).filter((s) => Math.round(s.to) !== Math.round(s.from)),
        xp: { from: Math.max(prev.xp, growth.stageFloor), to: now.xp, floor: growth.stageFloor, next: growth.nextStageXp },
        stage: growth.stage,
      })
      return
    }
    const out: { key: string; text: string; tone: 'stat' | 'gold' | 'stage' }[] = []
    if (now.stage > prev.stage) out.push({ key: `stage-${Date.now()}`, text: `🌟 ${josa(STAGE_NAME[growth.stage], '이', '가')} 됐어요!`, tone: 'stage' })
    for (const k of SKILL_STATS) {
      const d = Math.round(now.stats[k] - prev.stats[k])
      if (d > 0) out.push({ key: `${k}-${Date.now()}`, text: `${statLabel[k]} +${d}`, tone: 'stat' })
    }
    if (now.gold > prev.gold) out.push({ key: `gold-${Date.now()}`, text: `🪙 +${now.gold - prev.gold}C`, tone: 'gold' })
    if (!out.length) return
    setFloaters(out.slice(0, 4))
    // 타이머는 효과 정리와 따로 둔다 — 4초 안에 상태가 또 바뀌어도 알림이 남아 있지 않게
    window.clearTimeout(floaterTimer.current)
    floaterTimer.current = window.setTimeout(() => setFloaters([]), 4200)
  }, [game, growth])
  useEffect(() => () => window.clearTimeout(floaterTimer.current), [])

  // 실제 Hermes 상태 읽기 → 마일스톤 보상 (다른 주민으로 바뀐 사이 도착한 결과는 버린다)
  const refresh = useCallback(async (target: string) => {
    setRefreshing(true)
    setError('')
    try {
      const snap = await bridge.growth(target)
      // 검토함에 새로 확인할 기억·스킬이 몇 개인지
      bridge
        .review(target)
        .then((r) => activeProfile() === target && setReviewPending(r.pending))
        .catch(() => undefined)
      setGame((g) => {
        if (!g || g.profile !== target) return g
        const withSnap = { ...g, lastSnapshot: snap }
        const { state, reached } = claimMilestones(withSnap, computeGrowth(withSnap, snap), snap)
        if (reached.length) setNotice(`🏅 ${reached.map((m) => m.title).join(' · ')}`)
        return state
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRefreshing(false)
    }
  }, [])

  const checkLogin = useCallback(async (target: string) => {
    try {
      const v = await bridge.village()
      void syncAll(v.residents.map((r) => r.profile))
      const me = v.residents.find((r) => r.profile === target)
      setLoginNeeded(!!me && !me.loggedIn)
      setImageEnabled(!!me?.imageEnabled)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  // 🕊️ 전령 받는곳에 새 일이 있는지 (파일 읽기 + 로컬 두뇌라 한도를 쓰지 않는다)
  useEffect(() => {
    if (!connected) return
    const check = () => void bridge.courier().then((c) => setCourierPending(c.pending)).catch(() => {})
    check()
    const timer = window.setInterval(check, 60_000)
    return () => window.clearInterval(timer)
  }, [connected, modal])

  const onConnected = useCallback((s: HermesStatus) => {
    setStatus(s)
    setConnected(true)
  }, [])

  // 연결되면(또는 주민이 바뀌면) 두뇌 로그인 확인 + 성장 기록 읽기
  useEffect(() => {
    if (!connected || screen !== 'main') return
    void checkLogin(profile)
    void refresh(profile)
    void loadToday()
  }, [connected, screen, profile, checkLogin, refresh, loadToday])

  // 일과표가 바꾼 게임 기록(수업 확인 기다림 등)을 1분마다 받아온다 — 창을 켜 둔 채여도 보이게
  useEffect(() => {
    if (!connected || screen !== 'main') return
    const timer = window.setInterval(() => {
      void syncGame(activeProfile())
        .then((g) => g && setGame(g))
        .catch(() => undefined)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [connected, screen])

  // 방 벽에 걸 작품: 가장 최근에 전시한 그림 (창을 닫을 때마다 다시 읽는다)
  useEffect(() => {
    if (!connected || screen !== 'main' || modal) return
    let alive = true
    bridge
      .gallery(profile)
      .then((r) => {
        const pick = r.items.filter((i) => i.featured).sort((a, b) => (b.featuredAt ?? 0) - (a.featuredAt ?? 0))[0]
        if (alive) setArtwork(pick ? { url: galleryImageUrl(profile, pick.id), title: pick.title || '전시 작품' } : undefined)
      })
      .catch(() => alive && setArtwork(undefined))
    return () => {
      alive = false
    }
  }, [connected, screen, profile, modal])

  // ⚡ 실제 체력(ChatGPT 사용 한도): 연결되면 · 주민이 바뀌면 · 5분마다
  const loadStamina = useCallback(async (target: string, fresh = false) => {
    try {
      const s = await bridge.stamina(target, fresh)
      if (activeProfile() === target) setStamina(s)
    } catch {
      // 체력을 못 재도 게임은 계속한다
    }
  }, [])

  useEffect(() => {
    if (!connected || screen !== 'main') return
    void loadStamina(profile)
    const timer = window.setInterval(() => void loadStamina(profile), 5 * 60_000)
    return () => window.clearInterval(timer)
  }, [connected, screen, profile, loadStamina])

  // 🔁 자율 학습 한 순환이 끝나면 성장 기록과 체력을 새로 읽는다
  const onLearningChanged = useCallback(() => {
    void refresh(profile)
    void loadStamina(profile, true)
  }, [refresh, loadStamina, profile])

  // 주민 이름·모습을 마을에 알린다
  useEffect(() => {
    if (!connected || !game) return
    const meta = { name: game.name, race: game.race, look: game.look, hair: game.hair, guardianTitle: game.guardianTitle }
    const key = `${game.profile}:${JSON.stringify(meta)}`
    if (key === metaSent.current) return
    metaSent.current = key
    bridge.saveMeta(game.profile, meta).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [connected, game])

  // 성장 단계가 오르면 연출
  useEffect(() => {
    // 📜 주가 바뀌면 그때의 능력을 재 두고(다음 결산의 기준), 지난주에 한 일이 있으면 결산을 한 번 보여 준다
    if (game && growth) {
      const now = weekStart(Date.now())
      if (!game.weekBases?.[String(now)]) {
        const keep = Object.fromEntries(Object.entries(game.weekBases ?? {}).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 7))
        update((g) => ({ ...g, weekBases: { ...keep, [String(now)]: { stats: { ...growth.stats }, xp: growth.xp } } }))
      }
      const last = weekStart(now - 1)
      if (game.seenRecap !== last) {
        update((g) => ({ ...g, seenRecap: last }))
        if (!recapFor(game, last).empty) setModal((m) => m ?? 'recap')
      }
    }
    // 🧊 배치 규칙이 바뀌기 전에 옮겨 둔 자리는 한 번 처음 자리로 (새 칸에 안 맞아서)
    if (game && game.isoGrid !== 2) update((g) => ({ ...g, isoLayout: {}, isoGrid: 2 }))
    // 🔮📌🧰🚪 에이전트의 속을 보여 주는 물건 — 모든 주민의 방에 한 번씩 놓아 준다 (그림이 준비됐을 때)
    if (game) {
      const give = ['brain', 'corkboard', 'toolrack', 'door'].filter((id) => art(`iso/${id}.png`) && !ownedItems(game).includes(id))
      if (give.length) update((g) => give.reduce((acc, id) => placeItem({ ...acc, roomOwned: [...new Set([...ownedItems(acc), id])] }, id), g))
    }
    // 💼 정해진 직업을 저장해 둔다 (다음부터는 이 직업이 기준이 되어 쉽게 뒤집히지 않는다)
    if (game && growth?.jobStat && game.career !== growth.jobStat) {
      const career = growth.jobStat
      update((g) => ({ ...g, career }))
    }
    // 🎁 직업을 얻으면(견습을 떼면) 그 직업의 물건이 방에 놓인다 — 그림이 준비된 것만
    if (game && growth?.jobStat) {
      const item = jobItem(growth.jobStat)
      if (item && art(item.art) && !ownedItems(game).includes(item.id)) {
        const stat = growth.jobStat
        const title = growth.job.title
        update((g) => awardJobItem(g, stat, title))
        setNotice(`🎁 ${josa(title, '이', '가')} 된 기념으로 「${item.name}」${particle(item.name, '이', '가')} 방에 놓였어요`)
      }
    }
    // 🎂 태어난 날 — 처음 한 번만 정한다 (기록이 남아 있으면 가장 오래된 날)
    if (game && !game.bornAt) update((g) => ({ ...g, bornAt: Math.min(Date.now(), ...g.log.map((l) => l.at).filter((t) => t > 0)) }))
    if (!game || !growth || growth.stage <= game.seenStage) return
    setStageUp({ from: game.seenStage, to: growth.stage })
    update((g) => ({ ...g, seenStage: growth.stage }))
  }, [game, growth, update])

  // 성장 상태를 실제 에이전트의 SOUL.md에 반영 (바뀐 경우에만)
  useEffect(() => {
    if (!connected || !game || !growth || !game.lastSnapshot) return
    const soul = buildSoul(game, growth)
    const key = `${game.profile}:${soul}`
    if (key === soulSent.current) return
    soulSent.current = key
    bridge.soul(game.profile, soul).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [connected, game, growth])

  // 상담 창을 닫은 사이 집사가 커리큘럼을 다 짰으면 알려준다
  const draftNotified = useRef('')
  useEffect(() => {
    const draft = game?.curriculumDraft
    if (!game || !draft || modal === 'butler') return
    const key = `${game.profile}:${draft.lessons.map((l) => l.id).join(',')}`
    if (draftNotified.current === key) return
    draftNotified.current = key
    setNotice(`📜 집사가 "${draft.goal.job}" 커리큘럼을 다 짰어요! 🎩 집사 상담에서 확인해 주세요`)
  }, [game, modal])

  // 커리큘럼이 없으면 집사 상담부터
  useEffect(() => {
    if (connected && !loginNeeded && screen === 'main' && game && !game.curriculum && !game.butlerChat.length && !modal) setModal('butler')
  }, [connected, loginNeeded, screen, game, modal])

  const switchResident = async (target: string) => {
    // 이 브라우저에 사본이 없으면(되살린 주민·다른 브라우저) 컴퓨터의 기록을 먼저 받아온다
    const g = loadGame(target) ?? (await syncGame(target).catch(() => undefined))
    setActiveProfile(target)
    setProfile(target)
    void syncGame(target).catch(() => undefined)
    setGame(g)
    setModal(null)
    setStageUp(undefined)
    setLoginNeeded(false)
    setScreen(g ? 'main' : 'setup')
  }

  const start = (o: Omit<NewGameOptions, 'profile'>) => {
    setGame(newGame({ ...o, profile }))
    setScreen('main')
  }

  /** 체력이 바닥이면 큰 일을 시작하기 전에 한 번 더 묻는다 */
  const lowStaminaOk = () => {
    const left = stamina?.account.available ? (stamina.account.stamina ?? null) : null
    if (left == null || left >= (stamina?.tiredAt ?? 15)) return true
    return window.confirm(
      `⚡ 체력(ChatGPT 사용 한도)이 ${left}%밖에 없어요.\n도중에 한도에 닿으면 멈출 수 있고, ${josa(game?.guardianTitle ?? '보호자', '이', '가')} ChatGPT·Codex에서 쓸 몫도 줄어요. 그래도 시작할까요?`,
    )
  }

  const startLesson = async (lesson: Lesson) => {
    if (!game || !lowStaminaOk()) return
    setError('')
    try {
      if (lesson.source === 'work') update((g) => addWork(g, lesson))
      // 같은 커리큘럼에서 앞서 해 본 수업들 — 이어지는 과제가 이전 결과물을 찾을 수 있게
      const previous = lesson.source === 'work' ? [] : (game.curriculum?.lessons ?? []).filter((l) => l.id !== lesson.id && (l.attempts ?? 0) > 0).map((l) => ({ id: l.id, title: l.title }))
      const { jobId } = await bridge.startLesson(game.profile, lesson, game.curriculum?.goal, previous)
      update((g) => ({ ...g, activeJobId: jobId }))
      setRunVisible(true)
      setModal(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const startExam = async (domain: Domain, model?: string) => {
    if (!game || !lowStaminaOk()) return
    setError('')
    try {
      const { jobId, lesson } = await bridge.startExam(game.profile, domain, model)
      update((g) => ({ ...addExam(g, lesson), activeJobId: jobId }))
      setRunVisible(true)
      setModal(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const retestLesson = async (lesson: Lesson) => {
    if (!game) return
    setError('')
    setNotice(`🔁 집사가 "${lesson.title}" 재시험 문제를 내는 중이에요…`)
    try {
      const retest = await bridge.retest(lesson, game.curriculum?.goal)
      update((g) => addLessons(g, [retest], 'retest'))
      setNotice(`🔁 재시험: ${retest.title}`)
      await startLesson(retest)
    } catch (e) {
      setNotice('')
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  /** AI 그림 도구는 성장에 필요할 때 보호자가 확인하고 이 주민에게만 켠다 */
  const toggleImage = async (enable: boolean) => {
    if (!game) return
    if (enable && !window.confirm(`${game.name}에게 AI 그림 도구를 켤까요?\nChatGPT 로그인으로 그리고(키 불필요), 그림 한 장마다 사용량이 들어요. 이 주민에게만 켜져요.`)) return
    setError('')
    try {
      const info = await bridge.setImageTool(game.profile, enable)
      setImageEnabled(info.imageEnabled)
      setNotice(info.imageEnabled ? `🎨 ${josa(game.name, '이', '가')} 이제 AI로 그림을 그릴 수 있어요` : `🎨 ${game.name}의 AI 그림 도구를 껐어요`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const finishLesson = (job: LessonJob | null, review?: GuardianReview, trainedAfter?: Snapshot) => {
    if (!job?.result) {
      update((g) => ({ ...g, activeJobId: undefined }))
      return
    }
    const after = trainedAfter ?? job.result.after
    pendingScene.current = {
      kind: job.lesson.source === 'exam' ? 'exam' : job.lesson.source === 'work' ? 'work' : 'lesson',
      title: job.lesson.title,
      success: job.lesson.source === 'work' && review ? review.verdict === 'good' : !!job.result.success,
      score: job.result.grade?.score ?? null,
    }
    update((g) => {
      const next = applyLessonResult(g, job.lesson.id, { ...job.result!, guardian: review })
      if (!after) return next
      const withSnap = { ...next, lastSnapshot: after }
      const { state, reached } = claimMilestones(withSnap, computeGrowth(withSnap, after), after)
      if (reached.length) setNotice(`🏅 ${reached.map((m) => m.title).join(' · ')}`)
      return state
    })
    bridge
      .review(profile)
      .then((r) => setReviewPending(r.pending))
      .catch(() => undefined)
    void loadStamina(profile, true)
  }

  const finishQuest = useCallback(
    (outcome: QuestOutcome) => {
      for (const step of outcome.steps) {
        if (step.status === 'waiting' || step.status === 'running') continue
        const success = step.status === 'done'
        if (step.profile === profile) update((g) => applyQuestReward(g, outcome.title, step.label, success))
        else {
          const other = loadGame(step.profile)
          if (other) saveGame(step.profile, applyQuestReward(other, outcome.title, step.label, success))
        }
      }
      if (outcome.status === 'done') setNotice(`🏘️ 마을 의뢰 "${outcome.title}" 완료!`)
      void refresh(profile)
    },
    [profile, update, refresh],
  )

  /** 🚪 집 ↔ 🏘️ 도트 마을 (포켓몬처럼 화면이 어두워졌다 밝아지며 바뀐다) */
  const travel = (toOutside: boolean) => {
    setFading(true)
    window.setTimeout(() => setOutside(toOutside), 300)
    window.setTimeout(() => setFading(false), 650)
  }

  /** 마을에서 주민·NPC·건물을 통해 기존 기능 창을 연다 (다른 주민이면 먼저 그 주민으로 바꾼다) */
  const openFromVillage = async (action: VillageAction, target?: string) => {
    if (target && target !== profile) await switchResident(target)
    setModal(action)
  }

  // 알림 띠는 읽을 만큼 떠 있다가 스스로 사라진다 (눌러서 바로 닫을 수도 있다)
  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(''), 9000)
    return () => window.clearTimeout(t)
  }, [notice])

  const toast = notice && (
    <button className="toast" onClick={() => setNotice('')}>
      {notice}
    </button>
  )

  if (screen === 'setup') return <Setup onStart={start} onBack={() => setScreen(game ? 'main' : 'title')} />
  if (screen === 'title' || !game || !growth) {
    return <TitleScreen hasSave={!!game} onNew={() => setScreen('setup')} onContinue={() => setScreen('main')} />
  }

  const staminaLeft = stamina?.account.available ? (stamina.account.stamina ?? null) : null
  const tired = staminaLeft != null && staminaLeft < (stamina?.tiredAt ?? 15)
  const mood = tired ? 'tired' : growth.stats.mood >= 75 ? 'happy' : growth.stats.mood < 35 ? 'upset' : 'normal'
  // 지금 하는 일 → 방 안 어디에서 하는지 (그림은 이젤, 시험·연습은 칠판, 맡긴 일은 우편함 옆, 나머지는 책상)
  const runningLesson = game.activeJobId ? activeLesson : undefined
  const activityBase = !game.activeJobId
    ? undefined
    : runningLesson?.source === 'exam'
      ? { item: 'chalkboard', text: '시험 보는 중' }
      : runningLesson?.source === 'work'
        ? { item: runningLesson.domain === 'art' ? 'easel' : 'desk', text: '맡은 일 하는 중' }
        : { item: runningLesson?.domain === 'art' ? 'easel' : 'desk', text: runningLesson?.domain === 'art' ? '그림 그리는 중' : '수업 듣는 중' }
  // 진짜 진행: 방금 만든 파일이 있으면 그 이름을, 채점·정리 단계면 그 단계를 보여 준다
  const activity = activityBase && {
    ...activityBase,
    text: runningLesson?.phase && /채점|정리/.test(runningLesson.phase) ? runningLesson.phase : activityBase.text,
    detail: runningLesson?.file ? `${runningLesson.file} ${runningLesson.fresh ? '쓰는 중' : '만듦'}` : undefined,
  }
  const visit = !game.activeJobId && !modal ? todaysVisit(game, facts) : null
  const greeting = tired && !game.activeJobId
    ? `헉헉… ${game.guardianTitle}, 조금 지쳤어요. 체력이 ${staminaLeft}%밖에 없어서 큰 일은 쉬었다 할래요.`
    : game.activeJobId
    ? `(${josa(game.name, '이', '가')} 수업 폴더에서 열심히 과제 중…)`
    : !game.curriculum
      ? `${game.guardianTitle}, 저는 어떤 헤르메스가 되면 좋을까요? 집사님과 이야기해 주세요!`
      : growth.stage === 0
        ? `우우~ ${game.guardianTitle}! 헤르헤르! (수업 듣고 싶어요)`
        : today?.enabled
          ? `${game.guardianTitle}! 오늘은 ${today.icon} ${today.label} 날이에요.`
          : `${game.guardianTitle}! 오늘은 어떤 걸 배워 볼까요?`

  return (
    <div className="app">
      {toast}
      {fading && <div className="screen-fade" />}
      {!connected && <Connect onReady={onConnected} />}
      {connected && loginNeeded && (
        <Modal title="🔑 두뇌 로그인이 필요해요">
          <p>
            {game.name}의 전용 프로필(<code>{profile}</code>)은 아직 두뇌(모델)에 로그인하지 않았어요. 로그인은 주민마다 따로 저장돼요. 터미널에서 실행한 뒤 OpenAI Codex를 골라 주세요.
          </p>
          <pre className="cmd">hermes -p {profile} model</pre>
          <footer className="modal-foot">
            <button className="btn ghost" onClick={() => setModal('village')}>마을로</button>
            <button className="btn primary" onClick={() => void checkLogin(profile)}>로그인했어요</button>
          </footer>
        </Modal>
      )}
      {halted && (
        <button className="halt-banner" onClick={() => setModal('activity')}>
          🛑 비상 정지 중이에요 — 주민들이 아무 일도 하지 않아요. 눌러서 다시 시작할 수 있어요.
        </button>
      )}
      <header className="topbar frame">
        <h1 className="logo small" onClick={() => setScreen('title')}>
          오 나의 <span>헤르메스</span>
        </h1>
        <div className="topbar-info">
          <button className="pill" onClick={() => setModal('village')} title="마을에서 다른 주민으로 바꾸기">
            🪽 {game.name} · {RACES[game.race].name} · {STAGE_NAME[growth.stage]}
          </button>
          <span className="pill">{growth.job.icon} {growth.job.title}</span>
          <span className="pill">🪙 {game.gold}C</span>
          {staminaLeft != null && (
            <button className={`pill ${tired ? 'warn' : ''}`} onClick={() => setModal('stamina')} title="실제 사용 한도 (ChatGPT 요금제)">
              ⚡ {staminaLeft}%
            </button>
          )}
          {(!connected || loginNeeded) && <span className="pill warn">{!connected ? '연결 전' : '두뇌 로그인 필요'}</span>}
          <button className={`pill halt-pill ${halted ? 'on' : ''}`} disabled={!connected} onClick={() => setModal('activity')} title="지금 하는 일 보기 · 비상 정지">
            {halted ? '🛑 정지 중' : '🧾 활동'}
          </button>
          <button className="pill summon-pill" disabled={!connected} onClick={() => setModal('summon')} title="@이름으로 주민을 불러 바로 일 시키기">
            📣 부르기
          </button>
          {game.activeJobId && !runVisible && (
            <button className="pill live" onClick={() => setRunVisible(true)}>
              📖 수업 중 (보기)
            </button>
          )}
        </div>
      </header>
      {error && (
        <p className="error banner" onClick={() => setError('')}>
          {error}
        </p>
      )}

      {outside ? (
        inPlace && placeReady(inPlace) ? (
          <PlaceScene place={inPlace as 'library'} guardianTitle={game.guardianTitle} onLeave={() => setInPlace(null)} onOpen={(action, target) => void openFromVillage(action, target)} />
        ) : art('village/ground.png') && art('village/b-house.png') && art('village/b-library.png') ? (
          <IsoVillage game={game} onGoHome={() => travel(false)} onOpen={(action, target) => void openFromVillage(action, target)} onEnter={(p) => (placeReady(p) ? setInPlace(p) : undefined)} />
        ) : (
          <VillageMap game={game} onGoHome={() => travel(false)} onOpen={(action, target) => void openFromVillage(action, target)} />
        )
      ) : (
      <main className="main-grid">
        <section className="stage-col">
          <div className="frame room-frame">
            <Room
              game={game}
              stage={growth.stage}
              mood={mood}
              bounce={refreshing}
              artwork={artwork}
              onArtwork={() => setModal('gallery')}
              onGoOutside={() => travel(true)}
              onTalk={() => (connected && !loginNeeded ? setModal('talk') : setError('브릿지에 연결되고 두뇌 로그인이 돼야 말을 걸 수 있어요'))}
              onAction={(action) => (connected || action === 'settings' || action === 'book' ? setModal(action) : setError('브릿지에 연결되면 쓸 수 있어요'))}
              badges={{ shelf: reviewPending, mailbox: courierPending }}
              editing={editing}
              onMove={(id, i, j) => update((g) => moveItem(g, id, i, j))}
              onFlip={(id, hasBack) => update((g) => flipItem(g, id, hasBack))}
              onStore={(id) => update((g) => storeItem(g, id))}
              onPlace={(id) => update((g) => placeItem(g, id))}
              onResetLayout={() => update((g) => resetLayout(g))}
              onEditDone={() => setEditing(false)}
              onEdit={() => setEditing(true)}
              floaters={floaters}
              activity={activity}
              job={growth.jobStat}
              brain={{ color: stamina?.account.plan === 'OpenRouter' ? '#c39bff' : stamina?.account.supported ? '#8ee6c0' : '#ffd27a', light: staminaLeft == null ? 0.45 : 0.25 + (staminaLeft / 100) * 0.6, thinking: !!game.activeJobId }}
              knock={visit && !visiting ? { name: visit.visitor.name, onOpen: () => setVisiting(visit) } : undefined}
            />
            <div className="dialogue with-face">
              {/* 대화 장면에서는 원래 그림체의 얼굴이 나온다 (방 안에서는 작은 아이소메트릭 모습) */}
              <button className="dialogue-face" onClick={() => (connected && !loginNeeded ? setModal('talk') : undefined)} aria-label={`${game.name}에게 말 걸기`}>
                <HermesSprite race={game.race} look={game.look} hair={game.hair} stage={growth.stage} mood={mood} size={150} job={growth.jobStat} />
              </button>
              <span className="name-tag">{game.name}</span>
              <p>{greeting}</p>
            </div>
          </div>
          <nav className="dock" aria-label="방 밖의 메뉴">
            <button className="dock-btn primary" disabled={!connected} onClick={() => setModal('schedule')}>
              <b>이번 주 일과</b>
              <small>{todayPlan ? `오늘 · ${todayPlan}` : '요일마다 할 일'}</small>
            </button>
            <button className="dock-btn" onClick={() => setModal('shop')}>
              <b>꾸미기</b>
              <small>상점 · 가구 · 벽지</small>
            </button>
            <button className="dock-btn" disabled={!connected || loginNeeded} onClick={() => setModal('studio')}>
              <b>공방</b>
              <small>여럿이 이어서 일하기</small>
            </button>
            <button className="dock-btn ghost" onClick={() => setMenuOpen(true)}>
              <b>모든 메뉴</b>
              <small>한눈에 보기</small>
            </button>
          </nav>
        </section>
        <GrowthPanel game={game} growth={growth} snapshot={game.lastSnapshot} refreshing={refreshing} onRefresh={() => void refresh(profile)} onDiploma={growth.stage === 3 ? () => setStageUp({ from: 2, to: 3 }) : undefined} />
      </main>
      )}

      {modal === 'butler' && <Butler game={game} onUpdate={update} onClose={() => setModal(null)} />}
      {modal === 'lessons' && (
        <CurriculumBoard
          game={game}
          running={!!game.activeJobId}
          onStart={(l) => void startLesson(l)}
          onRetest={(l) => void retestLesson(l)}
          imageEnabled={imageEnabled}
          onEnableImage={() => void toggleImage(true)}
          onUpdate={update}
          onButler={() => setModal('butler')}
          onClose={() => setModal(null)}
        />
      )}
      {game.activeJobId && runVisible && <LessonRun game={game} jobId={game.activeJobId} onFinish={finishLesson} onHide={() => setRunVisible(false)} />}
      {modal === 'talk' && <Talk game={game} growth={growth} onUpdate={update} onClose={() => setModal(null)} />}
      {modal === 'village' && (
        <Village
          activeProfile={profile}
          onSwitch={(p) => void switchResident(p)}
          onNewResident={(p) => void switchResident(p)}
          onQuestFinished={finishQuest}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'gallery' && <Gallery game={game} onClose={() => setModal(null)} />}
      {modal === 'work' && (
        <WorkBoard
          game={game}
          running={!!game.activeJobId}
          imageEnabled={imageEnabled}
          onStart={(w) => void startLesson(w)}
          onReview={(w, v) => update((g) => reviewWork(g, w.id, v))}
          onEnableImage={() => void toggleImage(true)}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'review' && <ReviewInbox game={game} onChanged={setReviewPending} onClose={() => setModal(null)} />}
      {modal === 'courier' && <CourierBoard game={game} running={!!game.activeJobId} onClose={() => setModal(null)} />}
      {modal === 'studio' && <Studio game={game} running={!!game.activeJobId} onClose={() => setModal(null)} />}
      {modal === 'summon' && <Summon onClose={() => setModal(null)} />}
      {modal === 'contest' && <ContestPanel onClose={() => setModal(null)} onDone={() => void syncGame(profile).catch(() => undefined)} />}
      {modal === 'recap' && <WeekRecap game={game} onClose={() => setModal(null)} />}
      {modal === 'life' && <LifePanel game={game} onClose={() => setModal(null)} onGiveWork={() => setModal('summon')} />}
      {modal === 'schedule' && <ScheduleBoard game={game} onClose={() => { setModal(null); void loadToday() }} />}
      {menuOpen && (
        <AllMenu
          connected={connected}
          loginNeeded={loginNeeded}
          badges={{ review: reviewPending, courier: courierPending }}
          onPick={(id) => {
            setMenuOpen(false)
            if (id === 'room') setEditing(true)
            else setModal(id)
          }}
          onClose={() => setMenuOpen(false)}
        />
      )}
      {modal === 'learning' && <LearningPanel game={game} onChanged={onLearningChanged} onClose={() => setModal(null)} />}
      {modal === 'stamina' && (
        <StaminaPanel game={game} stamina={stamina} running={!!game.activeJobId} onRefresh={() => void loadStamina(profile, true)} onClose={() => setModal(null)} />
      )}
      {modal === 'exam' && <ExamBoard game={game} running={!!game.activeJobId} onStart={(d, m) => void startExam(d, m)} onClose={() => setModal(null)} />}
      {modal === 'shop' && (
        <Shop
          game={game}
          onUpdate={update}
          onEditRoom={() => {
            setModal(null)
            setEditing(true)
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'memory' && <MemoryBoard game={game} onReview={() => setModal('review')} onClose={() => setModal(null)} />}
      {modal === 'tools' && <ToolRack game={game} imageEnabled={imageEnabled} onClose={() => setModal(null)} />}
      {modal === 'activity' && <ActivityPanel profile={profile} name={game.name} onClose={() => setModal(null)} onChange={loadHalt} />}
      {modal === 'skills' && <SkillShelf game={game} onClose={() => setModal(null)} />}
      {modal === 'brain' && (
        <Modal title="🔮 두뇌 수정" onClose={() => setModal(null)}>
          <BrainSection profile={profile} name={game.name} />
        </Modal>
      )}
      {modal === 'book' && <GrowthBook game={game} snapshot={game.lastSnapshot} onClose={() => setModal(null)} />}
      {modal === 'settings' && (
        <SettingsPanel
          status={status}
          residentName={game.name}
          imageEnabled={imageEnabled}
          onToggleImage={(on) => void toggleImage(on)}
          onReset={() => {
            saveGame(profile, undefined)
            setGame(undefined)
            setModal(null)
            setScreen('setup')
          }}
          onClose={() => setModal(null)}
        >
          <BrainSection profile={profile} name={game.name} />
          <RemoteSection />
          <BackupSection game={game} beforeBackup={() => flushSave(profile)} onRestored={(p) => void switchResident(p)} />
        </SettingsPanel>
      )}
      {visiting && (
        <VisitScene
          visit={visiting}
          friend={facts.looks?.[visiting.visitor.id]}
          onDone={(go) => {
            const v = visiting
            setVisiting(undefined)
            update((g) => receiveVisit(g, v))
            if (go && v.go) setModal(v.go.action)
          }}
        />
      )}
      {scene && <ResultScene game={game} data={scene} onClose={() => setScene(undefined)} />}
      {stageUp && !scene && (
        <StageUp
          {...stageUp}
          game={game}
          growth={growth}
          onClose={() => setStageUp(undefined)}
          onOpenLife={() => {
            setStageUp(undefined)
            setModal('life')
          }}
        />
      )}
    </div>
  )
}
