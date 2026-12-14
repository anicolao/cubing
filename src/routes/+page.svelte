<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import {
    Bluetooth,
    BookOpen,
    History,
    Timer,
    ChevronRight,
    ChevronLeft,
    Play,
    Pause,
    RotateCcw,
    ArrowRight,
    ArrowLeft,
    Check,
    Lightbulb,
    Move3d,
    Keyboard,
    HelpCircle,
    X,
    RefreshCw,
    Eye,
    EyeOff,
    BookMarked,
    Repeat2,
    Maximize2,
    Minimize2,
    Users,
    Zap,
    Workflow,
    Layers
  } from '@lucide/svelte'
  import {
    fresh,
    sequenceId,
    parseId,
    following,
    maxNumber,
    readPosition,
    resume,
    type Sequence
  } from '../lib/sequence.ts'
  import { scrambleQueue } from '../lib/scrambleQueue.ts'
  import SequenceResults from '../lib/SequenceResults.svelte'
  import SequencePicker from '../lib/SequencePicker.svelte'
  import RobotSession from '../lib/RobotSession.svelte'
  import Spaced from '../lib/Spaced.svelte'
  import Cube from '../lib/Cube.svelte'
  import Badge from '../lib/Badge.svelte'
  import { courses, stages, goals } from '../lib/lessons.ts'
  import { triggers } from '../lib/triggers.ts'
  import { faces, apply, ganTurn, solved } from '../lib/cube.ts'
  import { newSession, nextTurn, duration, type Attempt } from '../lib/session.ts'
  import { newReview, reviewTurn } from '../lib/review.ts'
  import {
    history,
    connect,
    disconnect,
    scan,
    stopScan,
    native,
    uid,
    type Device
  } from '../lib/native.ts'
  import { Cloud } from '../lib/cloud.svelte.ts'
  import Rooms from '../lib/Rooms.svelte'
  import SharedBoard from '../lib/SharedBoard.svelte'
  import Methods from '../lib/Methods.svelte'
  import Analysis from '../lib/Analysis.svelte'
  import { viewState, viewTurn, type Phase } from '../lib/phase.ts'
  import Splits from '../lib/Splits.svelte'
  import { analyseInFrame, cfop, type Method } from '../lib/method.ts'
  import './style.css'
  type View = 'Learn' | 'Review' | 'Practice' | 'History' | 'Replay' | 'Robot' | 'Spaced'
  const pages = [
    { label: 'Learn', icon: BookOpen },
    { label: 'Practice', icon: Timer },
    { label: 'History', icon: History }
  ] as const
  let robotOpen = $state(false)
  let trainer = $state<Spaced>()
  let initialSet = $state(0)
  let view = $state<View>('Learn'),
    stage = $state(0),
    index = $state(0),
    cursor = $state(0)
  let triggerIndex = $state(-1)
  let part = $state(0)
  const trigger = $derived(triggers[triggerIndex])
  const unit = $derived(trigger?.steps[part])
  const lesson = $derived(unit?.lesson ?? courses[stage][index])
  const triggerTotal = triggers.flatMap((t) => t.steps).length
  let rehearsed = $state.raw<(typeof unit)[]>([])
  function inTrigger(i: number) {
    return unit?.offsets.some((at) => i >= at && i < at + trigger.moves.length)
  }
  let nextStage = $derived(
    index === courses[stage].length - 1 ? stages[(stage + 1) % stages.length].title : null
  )
  let nextLabel = $derived(nextStage ? 'Start ' + nextStage : 'Next case')
  let records = $state<Attempt[]>([]),
    replay = $state<Attempt | null>(null)
  const cloud = new Cloud((rows) => (records = rows))
  const queue = scrambleQueue()
  const cursorKey = $derived('scramble:' + cloud.owner)
  let upcoming = $state.raw<Sequence>()
  let active = $state.raw<Sequence>()
  let generating = $state(false),
    generationError = $state('')
  let loadId = 0
  function remember(seq: Sequence) {
    cloud.checkpoint(seq)
    upcoming = seq
    localStorage.setItem(cursorKey, sequenceId(resume(cloud.positions, seq.seed)))
  }
  function nextSequence() {
    const saved = readPosition(localStorage.getItem(cursorKey))
    if (saved) cloud.checkpoint(saved)
    return resume(cloud.positions, saved?.seed)
  }
  function advanceSequence(seq: Sequence) {
    if (seq.number < maxNumber) cloud.checkpoint(following(seq))
    if (upcoming?.seed === seq.seed)
      remember(seq.number < maxNumber ? resume(cloud.positions, seq.seed) : fresh())
  }
  function selectSequence(seq: Sequence) {
    close()
    if (robotOpen) remember(seq)
    else go('Practice', true, seq)
  }
  async function loadPosition(id: number, seq: Sequence) {
    generating = true
    try {
      const tokens = await queue.get(seq)
      if (id === loadId) session = newSession(solved, 'solve', tokens)
    } catch (e) {
      if (id === loadId) generationError = String(e)
    } finally {
      if (id === loadId) generating = false
    }
  }
  function nextScramble() {
    if (active && !session.done && !generationError) advanceSequence(active)
    reset()
  }
  let comparing = $state.raw<Attempt>()
  function compareTimes(attempt: Attempt) {
    comparing = attempt
    open('results')
  }
  let session = $state.raw(newSession(courses[0][0].start, 'cross'))
  let review = $state.raw(newReview(courses[0][0].start))
  let reviewing = $derived(view === 'Review')
  let physical = $state(false),
    hint = $state(false),
    expanded = $state(false),
    running = $state(false)
  let phase = $state.raw<Phase | null>(null)
  let showAll = $state(false)
  let moves = $derived(
    phase?.moves ?? (view === 'Replay' && replay ? replay.turns.map((t) => t.token) : lesson.moves)
  )
  let start = $derived(phase?.start ?? (view === 'Replay' && replay ? replay.start : lesson.start))
  let position = $derived(
    reviewing ? review.state : view === 'Practice' ? session.state : apply(moves.slice(0, cursor), start)
  )
  let motion = $state<{ from: number[]; token: string } | null>(null)
  let yaw = $state(45),
    pitch = $state(30)
  let visual = $state<HTMLDivElement>()
  let drag: { x: number; y: number } | null = null
  let popup = $state(''),
    modal: HTMLDialogElement
  let busy = $state(''),
    problem = $state(''),
    storageError = $state(''),
    devices = $state<Device[]>([]),
    device = $state<Device | null>(null),
    address = $state('')
  let clock = $state(0),
    began = 0
  let timer: ReturnType<typeof setInterval>, ticker: ReturnType<typeof setInterval>
  let interrupted = $state(false),
    ready = $state(false)
  let solves = $derived(records.filter((r) => !r.spaced))
  let completed = $derived(new Set(solves.filter((r) => !r.physical).map((r) => r.title)))
  let remembered = $state.raw<Device[]>([])
  function loadDevices() {
    try {
      const previous = localStorage.getItem('device')
      const saved = JSON.parse(localStorage.getItem('cubes:v1') ?? '[]')
      if (previous) saved.unshift(JSON.parse(previous))
      const known = new Map<string, Device>()
      for (const d of saved) {
        if (typeof d?.id === 'string' && d.id && typeof d.name === 'string' && !known.has(d.id))
          known.set(d.id, d)
      }
      remembered = [...known.values()]
      if (previous) rememberDevices(remembered)
    } catch {
      // Corrupt preferences must never authorize a connection.
      remembered = []
    }
  }
  function rememberDevices(devices: Device[]) {
    remembered = devices
    localStorage.setItem('cubes:v1', JSON.stringify(devices))
    localStorage.removeItem('device')
  }
  let practice = $derived(view === 'Practice'),
    guided = $derived(view === 'Learn' || view === 'Replay')
  let replayMethod = $state.raw<Method>(cfop)
  let recorded = $state.raw<Attempt | null>(null)
  let activeMethod = $state.raw<Method | null>(null)
  let chosen = $derived(
    view === 'Replay' ? replayMethod : (!session.done && activeMethod) || cloud.methods.selected
  )
  function useMethod(method: Method) {
    if (view === 'Replay') {
      if (method.stages[0].mask !== replayMethod.stages[0].mask) frameChoice = 'auto'
      selectPhase(null)
      replayMethod = method
    } else cloud.methods.choose(method)
    close()
  }
  const total = courses.flat().length
  function stop() {
    clearInterval(timer)
    running = false
  }
  function home() {
    yaw = 45
    pitch = 30
  }
  let frameChoice = $state('auto')
  const replayAnalysis = $derived(
    view === 'Replay' && replay
      ? analyseInFrame(replayMethod, replay.start, replay.turns, replay.physical ? frameChoice : 'D')
      : undefined
  )
  const grip = $derived(
    (phase ? replayAnalysis?.rows[phase.index] : replayAnalysis?.rows.find((row) => cursor <= row.end))
      ?.view
  )
  const displayedMotion = $derived(
    motion && grip ? { from: viewState(motion.from, grip), token: viewTurn(motion.token, grip) } : motion
  )
  let samples = $state.raw<Attempt['turns'][]>([])
  function selectPhase(next: Phase | null, at = 0, autoplay = false) {
    stop()
    motion = null
    phase = next
    cursor = at
    if (!next) showAll = false
    if (autoplay) play()
  }
  function recentTurns() {
    const history: Attempt['turns'][] = []
    let remaining = 10000
    for (const record of records) {
      if (!remaining) break
      const sample = record.turns.slice(-remaining)
      history.push(sample)
      remaining -= sample.length
    }
    return $state.snapshot(history)
  }
  function open(name: string) {
    stop()
    if (name === 'pair' && quietScan) cancelScan()
    popup = name
    modal.showModal()
  }
  function close() {
    if (popup === 'pair') cancelScan()
    modal.close()
    popup = ''
  }
  function restartReview() {
    motion = null
    review = newReview(lesson.start)
  }
  function reset(selected?: Sequence) {
    stop()
    motion = null
    cursor = 0
    phase = null
    showAll = false
    samples = []
    hint = false
    clock = 0
    activeMethod = null
    recorded = null
    frameChoice = 'auto'
    began = 0
    interrupted = false
    home()
    if (reviewing) restartReview()
    loadId++
    generating = false
    generationError = ''
    active = physical ? (selected ?? nextSequence()) : undefined
    session = physical ? newSession(solved, 'solve') : newSession(lesson.start, lesson.goal)
    if (active) {
      remember(active)
      void loadPosition(loadId, active)
    }
  }
  function go(dest: View, full = false, selected?: Sequence) {
    if (dest !== 'Learn' && dest !== 'Review') {
      if (dest === 'Practice' && unit?.source) {
        stage = unit.source.stage
        index = unit.source.index
      }
      triggerIndex = -1
    }
    if (robotOpen && dest !== 'History' && dest !== 'Replay') dest = 'Robot'
    view = dest
    physical = full
    expanded = false
    reset(selected)
  }
  function choose(s: number, i = 0) {
    triggerIndex = -1
    stage = s
    index = i
    physical = false
    reset()
  }
  function selectTrigger(n: number, step = 0) {
    triggerIndex = n
    part = step
    reset()
  }
  function advance(offset: number) {
    if (trigger) {
      const next = part + offset
      if (next >= trigger.steps.length) selectTrigger((triggerIndex + 1) % triggers.length)
      else if (next < 0) {
        const previous = (triggerIndex + triggers.length - 1) % triggers.length
        selectTrigger(previous, triggers[previous].steps.length - 1)
      } else selectTrigger(triggerIndex, next)
      return
    }
    const i = index + offset
    if (i >= courses[stage].length) choose((stage + 1) % stages.length)
    else if (i < 0) {
      const s = (stage + stages.length - 1) % stages.length
      choose(s, courses[s].length - 1)
    } else choose(stage, i)
  }
  function step(n: number, auto = false) {
    if (!auto) stop()
    const target = Math.max(0, Math.min(moves.length, n))
    motion = target === cursor + 1 ? { from: position, token: moves[cursor] } : null
    cursor = target
    if (cursor === moves.length) stop()
  }
  function play() {
    if (running) {
      stop()
      return
    }
    if (cursor === moves.length) step(0)
    startPlayback(moves.length)
  }
  function playTrigger(at: number) {
    stop()
    motion = null
    cursor = at
    visual?.scrollIntoView({ block: 'nearest' })
    startPlayback(at + trigger.moves.length)
  }
  function startPlayback(end: number) {
    running = true
    timer = setInterval(() => {
      step(cursor + 1, true)
      if (cursor >= end) stop()
    }, 700)
  }
  function record() {
    const attempt: Attempt = {
      id: uid(),
      occurredAtMs: Date.now(),
      ...(physical && active ? { sequence: sequenceId(active) } : {}),
      method: activeMethod ?? cloud.methods.selected,
      title: physical ? 'Physical solve' : lesson.title,
      start: session.target,
      turns: session.turns,
      physical,
      stage,
      lesson: index
    }
    recorded = attempt
    saveAttempt(attempt)
  }
  function saveAttempt(attempt: Attempt) {
    if (attempt.sequence) advanceSequence(parseId(attempt.sequence))
    records = [attempt, ...records]
    cloud.save(attempt).catch((e) => (storageError = 'Save failed. ' + String(e)))
  }
  async function enterRobot() {
    cancelScan()
    if (device || busy) await detach(false)
    if (view === 'Practice' && physical) {
      problem = ''
      robotOpen = true
      go('Robot')
    }
  }
  function turn(token: string, time: number, bluetooth = false) {
    if (cloud.onBoard) {
      if (!popup && cloud.room?.kind === 'practice' && (bluetooth || !device)) cloud.act({ turn: token })
      return
    }
    if (popup && practice && physical && bluetooth && !session.done) {
      interrupted = true
      began = 0
      clock = 0
    }
    if (popup || !ready || interrupted || generationError) return
    if (generating) {
      if (bluetooth) interrupted = true
      return
    }
    if (view === 'Spaced') {
      if (bluetooth || !device) trainer?.turn(token, time)
      return
    }
    if (reviewing) {
      if (device && !bluetooth) return
      if (unit && bluetooth && review.cursor === moves.length && token === 'L') return advance(1)
      const next = reviewTurn(review, moves, token)
      if (unit && next.cursor === moves.length && !rehearsed.includes(unit))
        rehearsed = [...rehearsed, unit]
      motion =
        next.state === review.start || next.state === review.state ? null : { from: review.state, token }
      review = next
      return
    }
    if (guided && bluetooth) {
      if (token === 'U') step(cursor + 1)
      if (token === "U'") step(cursor - 1)
      if (token === 'R') go(unit && !unit.source ? 'Review' : 'Practice')
      if (token === 'L' && view === 'Learn') advance(1)
      if (token === 'B' && view === 'Learn') go('Review')
      return
    }
    if (!practice || (!bluetooth && device)) return
    if (session.done) {
      if (token === 'U' && !physical) advance(1)
      if (token === 'R' && !physical) reset()
      return
    }
    motion = { from: session.state, token }
    session = nextTurn(session, token, time)
    if (session.turns.length === 1) {
      activeMethod = cloud.methods.selected
      began = performance.now()
    }
    if (session.done) {
      record()
      began = 0
    }
  }
  function key(e: KeyboardEvent) {
    if (e.target instanceof HTMLSelectElement) return
    if (popup || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const face = e.key.toUpperCase()
    if ((practice || reviewing || view === 'Spaced' || cloud.onBoard) && faces.includes(face))
      turn(face + (e.shiftKey ? "'" : ''), performance.now())
    if (cloud.onBoard) return
    if (guided && e.key === 'ArrowRight') step(cursor + 1)
    if (guided && e.key === 'ArrowLeft') step(cursor - 1)
    if (e.key === 'Escape') expanded = false
  }
  function showReplay(a: Attempt, choice = 'auto', selected: Phase | null = null) {
    replayMethod = a.method ?? cfop
    replay = a
    stage = a.stage
    index = a.lesson
    go('Replay')
    frameChoice = choice
    phase = selected
    samples = recentTurns()
  }
  let scanning = $state(false)
  let quietScan = $state(false)
  let nextScan = 0
  const retryAfter = new Map<string, number>()
  // Only one scan can own the native adapter. Yield to the pairing dialog
  // and robot session, and request a fresh advertisement after every failure.
  $effect(() => {
    if (!native || !ready || device || busy || scanning || robotOpen || popup === 'pair') return
    const timer = setTimeout(() => void discover(null, true), Math.max(0, nextScan - Date.now()))
    return () => clearTimeout(timer)
  })
  let scanId = 0
  function cancelScan() {
    if (!scanning) return
    const silent = quietScan
    scanning = false
    quietScan = false
    scanId++
    void stopScan().catch((e) => {
      if (!silent) problem = String(e)
    })
  }
  async function discover(target: Device | null = null, silent = false) {
    if (scanning || device || busy || robotOpen || (silent && popup === 'pair')) return
    const id = ++scanId
    devices = []
    scanning = true
    quietScan = silent
    if (!silent) problem = ''
    try {
      await scan((d) => {
        if (id !== scanId || !scanning) return
        if (silent) {
          if (remembered.some((c) => c.id === d.id) && Date.now() >= (retryAfter.get(d.id) ?? 0))
            void pair(d, true)
          return
        }
        if (!devices.some((item) => item.id === d.id)) devices.push(d)
        if (target?.id === d.id) void pair(d)
      })
      if (!silent && id === scanId && (target || !devices.length))
        problem = target
          ? `Could not find ${target.name}. Turn the cube and try again.`
          : 'No cubes found in 15 seconds. Turn the cube during the scan and disconnect other cube apps.'
    } catch (e) {
      if (id === scanId && !silent) problem = String(e)
    } finally {
      if (id === scanId) {
        if (silent) nextScan = Date.now() + 1500
        scanning = false
        quietScan = false
      }
    }
  }
  let connection = 0
  let activity = $state(0)
  let lastTurn = $state.raw<{ token: string } | null>(null)
  let signalHelp = $derived(
    'Blue indicates cube data. Mint indicates a turn.' +
      (lastTurn ? ' Last turn received: ' + lastTurn.token : ' No turns received yet.')
  )
  async function pair(d: Device, automatic = false) {
    if (device || busy || robotOpen) return
    cancelScan()
    devices = []
    const id = ++connection
    busy = 'Connecting to ' + d.name + '…'
    if (!automatic) problem = ''
    const savedAddress = (!automatic && address) || localStorage.getItem('address:' + d.id) || ''
    try {
      await connect(d, savedAddress, (update) => {
        if (id !== connection) return
        if (update.kind === 'ready') {
          cloud.signal('ready')
          busy = ''
          lastTurn = null
          device = d
          problem = ''
          retryAfter.delete(d.id)
          rememberDevices([d, ...remembered.filter((c) => c.id !== d.id)])
          if (savedAddress) localStorage.setItem('address:' + d.id, savedAddress)
          address = ''
          if (practice && !automatic) reset()
          if (
            practice &&
            automatic &&
            !session.done &&
            (session.turns.length || (physical && session.state !== solved))
          ) {
            interrupted = true
            began = 0
            clock = 0
          }
          if (popup === 'pair') close()
        } else if (device && update.kind === 'activity') {
          cloud.signal('activity')
          activity++
        } else if (device && update.kind === 'turn') {
          // Show every received turn, even if this mode has no action for it.
          const token = ganTurn(update.token)
          cloud.signal('turn', token)
          lastTurn = { token }
          turn(token, update.time, true)
        }
      })
    } catch (e) {
      if (id !== connection) return
      if (device || !automatic) problem = String(e)
    } finally {
      if (id === connection) {
        nextScan = Date.now() + (device ? 1500 : 3000)
        // Allow one prompt retry, then give other remembered cubes a window.
        if (!device) retryAfter.set(d.id, retryAfter.has(d.id) ? Date.now() + 10000 : nextScan)
        if (device) cloud.signal('disconnected')
        if (device && practice && !session.done) {
          interrupted = true
          began = 0
          clock = 0
        }
        device = null
        busy = ''
      }
    }
  }
  async function detach(forget: boolean) {
    cloud.signal('disconnected')
    connection++
    const current = device
    busy = 'Disconnecting…'
    device = null
    if (forget && current) {
      localStorage.removeItem('address:' + current.id)
      rememberDevices(remembered.filter((d) => d.id !== current.id))
      address = ''
    }
    if (current && practice && !session.done) {
      interrupted = true
      began = 0
      clock = 0
    }
    try {
      await disconnect()
    } catch (e) {
      problem = String(e)
    } finally {
      busy = ''
    }
  }
  let broadcasting = $derived(cloud.hosting && cloud.room?.kind === 'watch')
  // Only an explicitly opened watch room can see the live puzzle.
  $effect(() => {
    if (!broadcasting) return
    let previous = ''
    const publish = () => {
      const hidden = view === 'History' || view === 'Replay' || view === 'Spaced'
      const frame = hidden
        ? {
            stickers: solved.join(''),
            title: 'Sharing paused',
            status:
              view === 'Spaced'
                ? 'The host is training privately.'
                : 'The host is viewing private history.',
            count: 0
          }
        : {
            stickers: position.join(''),
            title: physical ? 'Physical solve' : lesson.title,
            status: practice
              ? interrupted
                ? 'Interrupted'
                : session.setup.length
                  ? 'Scrambling'
                  : session.done
                    ? 'Solved · ' + duration(session) + ' s'
                    : clock.toFixed(2) + ' s'
              : reviewing
                ? 'Review lesson'
                : 'Learn',
            count: practice ? session.turns.length : reviewing ? review.cursor : cursor
          }
      const key = JSON.stringify(frame)
      if (key !== previous) {
        previous = key
        cloud.screen(frame)
      }
    }
    const interval = setInterval(publish, 100)
    return () => clearInterval(interval)
  })
  onMount(async () => {
    loadDevices()
    try {
      if (!(await cloud.restore())) {
        cloud.methods.open()
        records = await history()
        cloud.openPositions(records)
      }
      ready = true
    } catch (e) {
      storageError = 'Could not read practice history. ' + String(e)
    }
    ticker = setInterval(() => {
      if (began) clock = (performance.now() - began) / 1000
    }, 40)
  })
  onDestroy(() => {
    cancelScan()
    queue.close()
    void cloud.dispose()
    stop()
    clearInterval(ticker)
  })
</script>

<svelte:window
  onkeydown={key}
  onpointerup={() => (drag = null)}
  onpointermove={(e) => {
    if (drag) {
      yaw += (e.clientX - drag.x) * 0.5
      pitch = Math.max(-89, Math.min(89, pitch + (e.clientY - drag.y) * 0.5))
      drag = { x: e.clientX, y: e.clientY }
    }
  }}
/>
<header>
  <div class="bar">
    <button class="brand" onclick={() => go(robotOpen ? 'Robot' : 'Learn')}>
      <img src="/logo.svg" alt="" />Cubing
    </button>
    <nav>
      {#if !cloud.onBoard}
        {#each pages as p}
          <button
            disabled={robotOpen && p.label === 'Learn'}
            class:active={view === p.label ||
              (view === 'Robot' && p.label === 'Practice') ||
              (view === 'Replay' && p.label === 'History') ||
              ((reviewing || view === 'Spaced') && p.label === 'Learn')}
            onclick={() => go(p.label)}
          >
            <p.icon size={17} />{p.label}
          </button>
        {/each}
      {/if}
      <button disabled={!ready || robotOpen} class:active={cloud.owner} onclick={() => open('rooms')}>
        <Users size={17} />{cloud.owner ? 'Rooms' : 'Sign in'}
      </button>
    </nav>
    <button
      class="pair"
      disabled={robotOpen}
      class:connected={device}
      onclick={() => open('pair')}
      title={device ? signalHelp : undefined}
    >
      <Bluetooth size={17} />{device?.name ??
        (busy
          ? 'Connecting…'
          : scanning && !quietScan
            ? 'Scanning…'
            : robotOpen
              ? 'Robot session'
              : 'Connect cube')}
      {#if device}
        <span class="signal" aria-hidden="true">
          <span class="light">
            {#key activity}<span class="data-light"></span>{/key}
            {#if lastTurn}
              {#key lastTurn}<span class="turn-light"></span>{/key}
            {/if}
          </span>
          <span class="last-turn">{lastTurn?.token ?? '–'}</span>
        </span>
      {/if}
    </button>
  </div>
</header>

<main>
  {#if cloud.error && !popup && !robotOpen}<button class="warning" onclick={() => open('rooms')}>
      {cloud.error} · Rooms
    </button>{/if}
  {#if cloud.room}
    <div class="room-bar">
      <div>
        <b>{cloud.room.label}</b> · {cloud.room.kind === 'practice'
          ? 'Shared controls'
          : cloud.hosting
            ? 'Sharing live'
            : 'Watching live'} · {1 + Object.keys(cloud.room.guests ?? {}).length} in room
      </div>
      <button class="outline" onclick={() => cloud.leave()}>
        {cloud.hosting ? 'End room' : 'Leave room'}
      </button>
    </div>
  {/if}
  {#if storageError}<div class="warning">{storageError}</div>{/if}
  {#if problem && !popup}<button class="warning" onclick={() => open('pair')}>
      {problem} · Manage connection
    </button>{/if}
  {#if robotOpen}
    <RobotSession
      {queue}
      sequence={upcoming!}
      switchSequence={() => open('sequence')}
      {cloud}
      method={cloud.methods.selected}
      save={saveAttempt}
      background={view !== 'Robot'}
      resume={() => go('Robot')}
      review={showReplay}
      exit={() => {
        robotOpen = false
        go('Practice', true)
      }}
    />
  {/if}
  {#if cloud.onBoard}
    <SharedBoard {cloud} paired={!!device} />
  {:else if view !== 'Robot'}
    <div class="headline" class:with-method={practice || view === 'Replay'}>
      <div>
        <div class="eyebrow">
          3×3×3 <span>/</span>
          {practice || view === 'Replay'
            ? 'SOLVE ANALYSIS'
            : view === 'History'
              ? 'PERSONAL RECORDS'
              : 'FRIDRICH METHOD'}
        </div>
        <h1>
          {view === 'Spaced'
            ? 'Spaced repetition'
            : trigger
              ? 'CFOP triggers'
              : view === 'Learn'
                ? 'CFOP essentials'
                : reviewing
                  ? 'Review lesson'
                  : view === 'History'
                    ? 'Solve history'
                    : view === 'Replay'
                      ? 'Solve replay'
                      : physical
                        ? 'Physical solve'
                        : 'Virtual practice'}
        </h1>
      </div>
      {#if view === 'Learn' || view === 'Spaced' || trigger}
        <div class="toggle learn-mode" role="group" aria-label="Training section">
          <button
            class:active={!trigger && view !== 'Spaced'}
            aria-pressed={!trigger && view !== 'Spaced'}
            onclick={() => (view === 'Spaced' ? go('Learn') : choose(stage, index))}
          >
            <Layers size={16} />Cases
          </button>
          <button
            class:active={!!trigger}
            aria-pressed={!!trigger}
            onclick={() => {
              if (view === 'Spaced') go('Learn')
              if (!trigger) selectTrigger(0)
            }}
          >
            <Zap size={16} />Triggers
          </button>
          <button
            class:active={view === 'Spaced'}
            aria-pressed={view === 'Spaced'}
            aria-label="Spaced repetition"
            onclick={() => {
              if (view !== 'Spaced') {
                initialSet = trigger ? courses.length : stage
                go('Spaced')
              }
            }}
          >
            <Repeat2 size={16} /> Spaced
          </button>
        </div>
      {/if}
      {#if trigger}
        <div class="progress">
          <div><strong>{rehearsed.length} / {triggerTotal}</strong> this session</div>
          <progress
            aria-label="Sequences completed this session"
            max={triggerTotal}
            value={rehearsed.length}
          ></progress>
        </div>
      {:else if view === 'Learn'}
        <div class="progress">
          <div><strong>{completed.size} / {total}</strong> cases practised</div>
          <progress max={total} value={completed.size}></progress>
        </div>
      {:else if practice || view === 'Replay'}
        <div class="method-tools">
          <button
            class="outline pick"
            disabled={practice && !session.done && session.turns.length > 0}
            onclick={() => open('methods')}
            title="Choose or edit a method"
          >
            <Workflow size={16} /><span>
              {view === 'Replay' ? 'Analyse as' : session.done ? 'Next method' : 'Method'} · {chosen.name}
            </span>
          </button>
          {#if practice}
            <div class="toggle">
              <button class:active={!physical} onclick={() => go('Practice')}>Virtual</button><button
                class:active={physical}
                onclick={() => go('Practice', true)}
              >
                Physical
              </button>
            </div>
          {:else}<button class="outline" onclick={() => go('History')}>
              <ArrowLeft size={16} /> Back to history
            </button>{/if}
        </div>{/if}
    </div>
    {#if view === 'Spaced'}
      {#key cloud.owner}
        <Spaced
          bind:this={trainer}
          initial={initialSet}
          {records}
          paired={!!device}
          blocked={!ready || !!popup}
          save={saveAttempt}
        />
      {/key}
    {:else if view === 'History'}
      <section class="records">
        {#each solves as a}
          <button class="record" onclick={() => showReplay(a)}>
            <Badge stage={a.stage} /><span>
              <b>{a.title}</b><small>
                {a.sequence
                  ? parseId(a.sequence).seed + ' · #' + parseId(a.sequence).number
                  : a.physical
                    ? 'Physical solve'
                    : stages[a.stage].title + ' · Virtual'}{a.method ? ' · ' + a.method.name : ''}
              </small>
            </span><span>{a.turns.length} turns</span><strong>{duration(a)} s</strong><ChevronRight />
          </button>
        {:else}<div class="empty">
            <History size={40} />
            <h2>No solves yet</h2>
            <p>Finish a drill or a physical solve to replay it here.</p>
            <button class="primary" onclick={() => go('Practice')}>
              {robotOpen ? 'Return to robot' : 'Start practice'}
              <ArrowRight size={18} />
            </button>
          </div>{/each}
      </section>
    {:else}
      {#if trigger}
        <div class="stages trigger-picker">
          {#each triggers as item, n}
            <button
              aria-label={item.title}
              aria-pressed={n === triggerIndex}
              onclick={() => selectTrigger(n)}
            >
              <span><small>0{n + 1} · {item.moves.join(' ')}</small><b>{item.title}</b></span>
              {#if item.steps.every((s) => rehearsed.includes(s))}
                <Check size={17} />
              {/if}
            </button>
          {/each}
        </div>
        <select
          class="trigger-select"
          aria-label="Choose a trigger"
          value={triggerIndex}
          onchange={(e) => selectTrigger(Number(e.currentTarget.value))}
        >
          {#each triggers as item, n}
            <option value={n}>0{n + 1} · {item.title} · {item.moves.join(' ')}</option>
          {/each}
        </select>
      {:else if !physical && view !== 'Replay'}
        <div class="stages">
          {#each stages as item, s}
            <button style:--accent={item.color} aria-pressed={stage === s} onclick={() => choose(s)}>
              <Badge stage={s} /><span><small>STAGE 0{s + 1}</small><b>{item.title}</b></span>
              {#if courses[s].every((c) => completed.has(c.title))}
                <span title="All cases practised"><Check size={17} /></span>
              {/if}
            </button>
          {/each}
        </div>
      {/if}
      <section class="workspace" class:replaying={view === 'Replay'}>
        <div bind:this={visual} class="visual" class:expanded>
          <div class="topline">
            {#if phase}
              <button class="label full-solve" onclick={() => selectPhase(null)}>
                <ArrowLeft size={15} /> Full solve
              </button>
            {:else}
              <span class="label"><i></i>{physical ? 'Physical cube' : 'Virtual cube'}</span>{/if}
            <div class="cluster">
              <button title="Reset view" onclick={home}><RotateCcw size={17} /></button><button
                title={expanded ? 'Exit full screen' : 'Full screen'}
                onclick={() => (expanded = !expanded)}
              >
                {#if expanded}<Minimize2 size={17} />{:else}<Maximize2 size={17} />{/if}
              </button>
            </div>
          </div>
          <div
            class="scene"
            role="application"
            aria-label="Drag to rotate the cube"
            onpointerdown={(e) => (drag = { x: e.clientX, y: e.clientY })}
          >
            <Cube
              state={viewState(position, grip)}
              focus={showAll ? undefined : phase?.focus}
              {yaw}
              {pitch}
              motion={displayedMotion}
            />
          </div>
          {#if phase}
            <div class="phase-caption" class:suggested={phase.suggested}>
              <b>{phase.name} · {phase.suggested ? 'Suggested' : 'Yours'}</b>
              <button aria-pressed={!showAll} onclick={() => (showAll = !showAll)}>
                {#if showAll}<EyeOff size={15} />{:else}<Eye size={15} />{/if} Focus pieces
              </button>
            </div>
          {:else}
            <div class="under"><Move3d size={16} /> Drag to rotate</div>
          {/if}
          {#if reviewing}
            <div class="review-controls">
              <div role="status" class:correction={review.undo.length > 0}>
                {#if review.undo.length}
                  Undo with <strong>{review.undo.at(-1)}</strong>
                {:else if review.half}
                  Repeat <strong>{review.half}</strong> to finish {moves[review.cursor]}
                {:else if review.cursor === moves.length}
                  <Check size={17} /> Sequence complete
                {:else}
                  Next <strong>{moves[review.cursor]}</strong>
                {/if}
              </div>
              <button class="outline" onclick={restartReview}>
                <RotateCcw size={15} /> Reset to start
              </button>
            </div>
          {/if}
          {#if guided}
            <div class="transport">
              <button title="Restart demonstration" onclick={() => step(0)}>
                <RotateCcw size={17} />
              </button>
              <button title="Previous move" disabled={!cursor} onclick={() => step(cursor - 1)}>
                <ChevronLeft />
              </button>
              <button class="play" title={running ? 'Pause' : 'Play moves'} onclick={play}>
                {#if running}<Pause size={17} fill="currentColor" />{:else}<Play
                    size={17}
                    fill="currentColor"
                  />{/if}
              </button>
              <button
                title="Next move"
                disabled={cursor === moves.length}
                onclick={() => step(cursor + 1)}
              >
                <ChevronRight />
              </button>
              <span>{cursor} / {moves.length}</span>
            </div>
          {:else if !reviewing || !device}
            <div class="entry">
              {#if device}<small>{device.name} · Yellow up · Green front</small>
              {:else}
                {#each [...faces] as face}<div>
                    {#each [face, face + "'"] as token}<button
                        disabled={!reviewing &&
                          (session.done || interrupted || generating || !!generationError)}
                        onclick={() => turn(token, performance.now())}
                      >
                        {token}
                      </button>{/each}
                  </div>{/each}
              {/if}
            </div>
          {/if}
        </div>
        <article>
          {#if view === 'Replay' && replay}
            <div class="eyebrow">{duration(replay)} s · {replay.turns.length} turns</div>
            <h2>{replay.title}</h2>
            {#if replay.sequence}<button class="link" onclick={() => compareTimes(replay!)}>
                Compare results · #{parseId(replay.sequence).number}
              </button>{/if}
            <div class="casebar replay-meta">
              <p>
                {replay.method ? 'Recorded with ' + replay.method.name + '.' : 'No method was recorded.'}
              </p>
              <button class="link" onclick={() => open('notation')}>
                <HelpCircle size={15} /> Notation
              </button>
            </div>
            <Splits
              bind:choice={frameChoice}
              onchange={() => selectPhase(null)}
              breakdown={replayAnalysis}
              physical={replay.physical}
              method={replayMethod}
              start={replay.start}
              turns={replay.turns}
            >
              {#snippet children(analysis, requests)}
                <Analysis
                  {analysis}
                  {requests}
                  history={samples}
                  {phase}
                  {cursor}
                  {running}
                  select={selectPhase}
                  toggle={play}
                />
              {/snippet}
            </Splits>
          {:else if unit}
            <div class="trigger-steps" role="group" aria-label="Trigger lesson">
              {#each trigger.steps as item, i}
                <button
                  class:active={part === i}
                  aria-pressed={part === i}
                  onclick={() => selectTrigger(triggerIndex, i)}
                >
                  {#if rehearsed.includes(item)}<Check size={14} />{/if}
                  {item.label}
                </button>
              {/each}
            </div>
            <div class="casebar">
              <div class="eyebrow">
                {unit.source
                  ? stages[unit.source.stage].title + ' · ' + trigger.title
                  : unit.offsets.length
                    ? 'Bonus algorithm · ' + trigger.title
                    : 'Used in ' + trigger.cases + ' of ' + total + ' cases'}
              </div>
              {#if unit.source}
                <button class="link" onclick={() => go('Practice')}>
                  <Timer size={15} /> Timed practice
                </button>
              {/if}
            </div>
            <h2>{lesson.title}</h2>
            <p>{lesson.tip}</p>
          {:else if physical}
            <div class="casebar">
              <div class="eyebrow">
                <span class="seed-name">{active?.seed}</span> · #{active?.number}
              </div>
              <button class="link" onclick={() => open('sequence')}> Sequence </button>
            </div>
            <h2>
              {generating
                ? 'Preparing scramble…'
                : generationError
                  ? 'Scramble unavailable'
                  : session.setup.length
                    ? 'Follow the scramble'
                    : 'Solve the cube'}
            </h2>
            {#if generationError}<p class="warning">{generationError}</p>{/if}
            <p>
              Begin with a solved cube. Hold yellow up and green in front. The first turn after the
              scramble starts the timer. A wrong setup turn adds its correction to the front.
            </p>
          {:else}
            <div class="casebar">
              <button class="eyebrow" style:color={stages[stage].color} onclick={() => open('cases')}>
                <Layers size={15} />
                {stages[stage].title} · Case {String(index + 1).padStart(2, '0')} / {String(
                  courses[stage].length
                ).padStart(2, '0')}
              </button>
              <div class="cluster">
                <button title="Previous case" onclick={() => advance(-1)}>
                  <ChevronLeft size={18} />
                </button><button title={nextLabel} onclick={() => advance(1)}>
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
            <h2>{lesson.title}</h2>
            {#if !practice || hint}<p>{lesson.tip}</p>
            {:else if !session.done}<p>
                Goal · {goals[lesson.goal]}. Hold yellow up and green in front. Follow the screen,
                regardless of your cube’s colours.
              </p>{/if}
          {/if}
          {#if practice}
            {#if interrupted}<p class="warning">Attempt interrupted. Reset before continuing.</p>
            {:else if session.done}
              <div class="success"><Check /> {physical ? 'Solve recorded' : 'Case complete'}</div>
            {:else if session.setup.length}
              <div class="tokens">
                {#each session.setup as m, i}<span class:current={!i}>{m}</span>{/each}
              </div>
            {:else if !physical}
              <button class="link" onclick={() => (hint = !hint)}>
                {#if hint}<EyeOff size={16} /> Hide solution{:else}<Eye size={16} /> Show solution{/if}
              </button>
              {#if hint}<div class="tokens">
                  {#each moves as m}<span>{m}</span>{/each}
                </div>{/if}
            {/if}
            <div class="stats">
              <span>{session.done ? duration(session) : clock.toFixed(2)} s</span><small>
                {session.turns.length}
                {session.turns.length === 1 ? 'turn' : 'turns'}
              </small>
            </div>
            {#if recorded?.method}
              <Splits
                bind:choice={frameChoice}
                compare={(p) => recorded && showReplay(recorded, frameChoice, p)}
                physical={recorded.physical}
                method={recorded.method}
                start={recorded.start}
                turns={recorded.turns}
              />
              {#if recorded.sequence}<button class="link" onclick={() => compareTimes(recorded!)}>
                  Compare results · #{parseId(recorded.sequence).number}
                </button>{/if}
              <button class="link" onclick={() => recorded && showReplay(recorded, frameChoice)}>
                Review splits <ChevronRight size={15} />
              </button>
            {/if}
            <div class="tokens">
              {#each session.turns.slice(-10) as t}<span>{t.token}</span>{/each}
            </div>
            <div class="actions">
              <button class="outline" onclick={physical ? nextScramble : () => reset()}>
                <Repeat2 size={17} />
                {physical && !generationError ? 'New scramble' : 'Retry'}
              </button>
              {#if physical && native && !cloud.room}
                <button
                  class="primary"
                  disabled={!ready || !!busy || (!session.done && session.turns.length > 0)}
                  onclick={enterRobot}
                >
                  Robot session
                </button>
              {:else if !physical}<button
                  class="primary"
                  onclick={() => (session.done ? advance(1) : go('Review'))}
                >
                  {session.done ? nextLabel : 'Review lesson'}<ArrowRight size={17} />
                </button>{/if}
            </div>
          {:else if reviewing}
            <div class="moves review-moves">
              <div class="casebar">
                <h3>Follow along</h3>
                <span>{review.cursor} / {moves.length} moves</span>
              </div>
              <progress aria-label="Moves completed" max={moves.length} value={review.cursor}></progress>
              {@render lessonSequence()}
            </div>
            <div class="note">
              <Lightbulb size={18} />
              <div>
                {#if unit}
                  {unit.cue} Hold yellow up and green in front. D2 restarts.
                {:else}
                  Follow the highlighted move with yellow up and green in front. Turn the bottom twice in
                  the same direction (D2) to restart at any time.
                {/if}
              </div>
            </div>
            <div class="actions">
              <button class="outline" onclick={() => go('Learn')}><Play size={15} /> Watch demo</button>
              {@render nextAction()}
            </div>
          {:else}
            {#if view === 'Learn'}
              <div class="moves">
                <div class="casebar">
                  <h3>Move sequence</h3>
                  <button class="link" onclick={() => open('notation')}>
                    <HelpCircle size={15} /> Notation
                  </button>
                </div>
                {@render lessonSequence()}
                {#if unit?.offsets.length}
                  <div class="trigger-clips">
                    {#each unit.offsets as at}
                      <button onclick={() => playTrigger(at)}>
                        <Play size={13} /> Play trigger · {at + 1}–{at + trigger.moves.length}
                      </button>
                    {/each}
                  </div>
                {/if}
              </div>
              <div class="note">
                <Lightbulb size={18} />
                <div>{unit?.cue ?? stages[stage].guide}</div>
              </div>
              <div class="actions">
                <button class={unit ? 'primary' : 'outline'} onclick={() => go('Review')}>
                  Follow along
                </button>
                {@render nextAction()}
              </div>
            {:else}
              <button class="primary wide" onclick={() => go('Practice', !!replay?.physical)}>
                {robotOpen
                  ? 'Return to robot'
                  : replay?.physical
                    ? 'New physical solve'
                    : 'Practise this case'}
                <ArrowRight size={18} />
              </button>
            {/if}
          {/if}
        </article>
      </section>
      <footer>
        <span>
          <Keyboard size={17} />{device
            ? unit
              ? reviewing
                ? 'D2 restarts · L advances after completing the sequence'
                : 'U / U′ step through moves · L advances · ' +
                  (unit.source ? 'B follows along · R starts practice' : 'B or R follows along')
              : reviewing
                ? 'Turn your cube to follow the sequence · D2 restarts'
                : practice
                  ? nextStage && !physical
                    ? `After solving · R retries and U starts ${nextStage}.`
                    : 'Virtual cases · R retries and U advances.'
                  : view === 'Replay'
                    ? 'U / U′ step through moves · R starts practice'
                    : 'U / U′ step through moves · R starts practice · B follows along · ' +
                      (nextStage ? `L starts ${nextStage}` : 'L skips case')
            : practice || reviewing
              ? 'Face keys turn clockwise · Shift reverses direction'
              : 'Use ← and → to step through moves'}
        </span>
        {#if !robotOpen}<button onclick={() => open('cases')}>
            <BookMarked size={16} /> Case library
          </button>{/if}
      </footer>
    {/if}
  {/if}
</main>

{#snippet lessonSequence()}
  <div class="tokens">
    {#each moves as m, i}
      {#if unit?.offsets.includes(i)}
        <div class="trigger-run" role="group" aria-label={trigger.title}>
          {#each trigger.moves as turn, j}
            {@render lessonToken(turn, i + j, true)}
          {/each}
        </div>
      {:else if !inTrigger(i)}
        {@render lessonToken(m, i, false)}
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet lessonToken(m: string, i: number, highlight: boolean)}
  {#if reviewing}
    <span
      class:highlight
      class:matched={i < review.cursor}
      class:current={i === review.cursor}
      aria-current={i === review.cursor ? 'step' : undefined}
    >
      {m}
    </span>
  {:else}
    <button
      class:highlight
      class:current={cursor === i + 1}
      title={'Go to move ' + (i + 1)}
      onclick={() => step(i + 1)}
    >
      {m}
    </button>
  {/if}
{/snippet}

{#snippet nextAction()}
  {#if trigger}
    <button class={reviewing ? 'primary' : 'outline'} onclick={() => advance(1)}>
      {trigger.steps[part + 1]
        ? 'Next example'
        : triggerIndex === triggers.length - 1
          ? 'First trigger'
          : 'Next trigger'}
      <ArrowRight size={16} />
    </button>
  {:else}
    <button class="primary" onclick={() => go('Practice')}>Practise this case</button>
  {/if}
{/snippet}

<dialog class:library={popup === 'methods'} bind:this={modal} oncancel={close}>
  <div class="casebar">
    <h2>
      {popup === 'results'
        ? 'Compare results'
        : popup === 'sequence'
          ? 'Scramble sequence'
          : popup === 'methods'
            ? 'Solve methods'
            : popup === 'rooms'
              ? 'Account & rooms'
              : popup === 'cases'
                ? 'Case library'
                : popup === 'pair'
                  ? 'Connect cube'
                  : 'Move notation'}
    </h2>
    <button title="Close" onclick={close}><X /></button>
  </div>
  {#if popup === 'results' && comparing}
    <SequenceResults {cloud} {records} attempt={comparing} robot={robotOpen} start={selectSequence} />
  {:else if popup === 'sequence' && upcoming}
    <SequencePicker
      current={upcoming}
      positions={cloud.positions}
      robot={robotOpen}
      running={!session.done && !!session.turns.length}
      start={selectSequence}
    />
  {:else if popup === 'methods'}
    <Methods library={cloud.methods} current={chosen} use={useMethod} replay={view === 'Replay'} />
  {:else if popup === 'rooms'}
    <Rooms
      {cloud}
      count={records.length}
      {close}
      {stage}
      {index}
      reset={() => {
        replay = null
        go('Learn')
      }}
    />
  {:else if popup === 'pair'}
    <p>
      Monster Go, GAN iCarry and GAN i3 · Gen 2 Bluetooth. Hold yellow up and green in front. Keep that
      grip through the exercise.
    </p>
    {#if !native}<div class="note">
        Use the Cubing desktop app for Bluetooth. In this preview you can practise with the on-screen
        turns or keyboard.
      </div>
    {:else if device}
      <button class="primary" onclick={() => detach(false)}>Switch cube</button>
      <button class="outline" onclick={() => detach(true)}>
        Disconnect {device.name} and forget
      </button>
    {:else}
      <p>
        Start a scan and turn your cube to wake it. Select it as soon as it appears. The app remembers
        your choice.
      </p>
      {#if problem}<p class="warning">{problem}</p>{/if}
      {#if busy}<p>{busy}</p>
        {#if busy.startsWith('Connecting')}<button class="outline" onclick={() => detach(false)}>
            Cancel connection
          </button>{/if}{:else}
        {#if scanning}<p role="status">Scanning for 15 seconds… Turn your cube now.</p>{/if}
        {#each devices as d}<button class="row" onclick={() => pair(d)}>
            {d.name}
            <ChevronRight />
          </button>{/each}
        <details>
          <summary>Optional Bluetooth address</summary><input
            aria-label="Bluetooth address"
            placeholder="AA:BB:CC:DD:EE:FF"
            bind:value={address}
          />
        </details>
        {#if scanning}<button class="outline" onclick={cancelScan}>Stop scanning</button>{:else}
          {#each remembered as cube}
            <button class="outline" onclick={() => discover(cube)}>
              Reconnect {cube.name}
            </button>
          {/each}
          <button class="primary" onclick={() => discover()}>
            <RefreshCw size={16} /> Scan for cubes
          </button>{/if}
      {/if}{/if}
  {:else if popup === 'cases'}
    {#each courses as list, s}<h3>{stages[s].title}</h3>
      {#each list as c, i}<button
          class="row"
          onclick={() => {
            if (view === 'Replay' || physical) go('Learn')
            choose(s, i)
            close()
          }}
        >
          {c.title}{#if completed.has(c.title)}<Check size={16} />{:else}<ChevronRight size={16} />{/if}
        </button>{/each}{/each}
  {:else}
    <p>
      Keep yellow on top and green facing you. Each letter names a face. Turn it clockwise as if looking
      straight at that face.
    </p>
    {#each ['U · Up · Yellow', 'R · Right · Orange', 'F · Front · Green', 'D · Down · White', 'L · Left · Red', 'B · Back · Blue'] as name}<div
        class="row"
      >
        {name}
      </div>{/each}
    <p>
      R means a quarter turn. R′ means counterclockwise. R2 means a half turn in either direction. Two
      physical quarter turns count as two recorded turns.
    </p>
  {/if}
</dialog>
