<script lang="ts">
  import { recording } from '../lib/platform/recording.ts'
  import { demoNotation, grip, yPrime, yPrimeTitle } from '../lib/grip.ts'
  import { provideOrientation } from '../lib/ui/orientation.ts'
  import { viewState } from '../lib/phase.ts'
  import Orientation from '../lib/pairing/Orientation.svelte'
  import MoveSequence from '../lib/training/MoveSequence.svelte'
  import LessonPanel from '../lib/training/LessonPanel.svelte'
  import TriggerIntro from '../lib/training/TriggerIntro.svelte'
  import LessonPicker from '../lib/training/LessonPicker.svelte'
  import PhysicalAverages from '../lib/solves/PhysicalAverages.svelte'
  import SolveHistory from '../lib/solves/SolveHistory.svelte'
  import PageHeading from '../lib/training/PageHeading.svelte'
  import { playback } from '../lib/ui/playback.svelte.ts'
  import CubeViewport from '../lib/ui/CubeViewport.svelte'
  import TurnControls from '../lib/ui/TurnControls.svelte'
  import MoveTokens from '../lib/ui/MoveTokens.svelte'
  import SolveStats from '../lib/ui/SolveStats.svelte'
  import { share, acceptsTurns, type Page, type Link } from '../lib/rooms/workspace.ts'
  import { mirror } from '../lib/rooms/mirror.svelte.ts'
  import { onMount, onDestroy, untrack } from 'svelte'
  import {
    X,
    BookOpen,
    LayoutGrid,
    GraduationCap,
    History,
    Timer,
    ChevronRight,
    ChevronLeft,
    ArrowRight,
    Check,
    Keyboard,
    HelpCircle,
    Eye,
    EyeOff,
    BookMarked,
    Repeat2,
    Users,
    Layers
  } from '@lucide/svelte'
  import { parseId, type Sequence } from '../lib/sequence.ts'
  import { timedPractice } from '../lib/training/practice.svelte.ts'
  import SequenceResults from '../lib/solves/SequenceResults.svelte'
  import SequencePicker from '../lib/solves/SequencePicker.svelte'
  import RobotSession from '../lib/robot/RobotSession.svelte'
  import Spaced from '../lib/training/Spaced.svelte'
  import { atMove, openSlots, appearance, paint, type DisplayMode } from '../lib/focus.ts'
  import PracticeDisplay from '../lib/ui/PracticeDisplay.svelte'
  import SequencePreview from '../lib/methods/SequencePreview.svelte'
  import {
    startingMoves,
    movesFrom,
    lessonConstraints,
    lessonClips,
    defaultDisplay,
    f2lLesson,
    lessonFocus,
    goals,
    courseProgress,
    evidence,
    skill,
    reviewIndex,
    freeOpening,
    countedMoves,
    withinSpacedLimit,
    type Book
  } from '../lib/book.ts'
  import { matches as exact } from '../lib/spaced.ts'
  import { attempt as makeAttempt } from '../lib/session.ts'
  import CaseLibrary from '../lib/training/CaseLibrary.svelte'
  import CourseLibrary from '../lib/methods/CourseLibrary.svelte'
  import { faces, faceNames, apply, solved } from '../lib/cube.ts'
  import { duration, type Attempt } from '../lib/session.ts'
  import { newReview, reviewTurn } from '../lib/review.ts'
  import { native } from '../lib/platform/native.ts'
  import { cubeRadio } from '../lib/platform/radio.svelte.ts'
  import ConnectionPill from '../lib/pairing/ConnectionPill.svelte'
  import Pairing from '../lib/pairing/Pairing.svelte'
  import { Cloud } from '../lib/account/cloud.svelte.ts'
  import Rooms from '../lib/rooms/Rooms.svelte'
  import SharedBoard from '../lib/rooms/SharedBoard.svelte'
  import Methods from '../lib/methods/Methods.svelte'
  import { emptyHistory, paceSample } from '../lib/platform/history.ts'
  import type { Phase } from '../lib/phase.ts'
  import Splits from '../lib/solves/Splits.svelte'
  import { analyseInFrame, cfop, type Method } from '../lib/method.ts'
  import './style.css'
  import { Course, type View } from '../lib/training/course.svelte.ts'
  const pages = [
    { label: 'Learn', icon: BookOpen },
    { label: 'Practice', icon: GraduationCap },
    { label: 'Train', icon: Timer },
    { label: 'Algorithms', icon: LayoutGrid },
    { label: 'History', icon: History }
  ] as const
  let workspace = $state<HTMLDivElement>()
  let remote = $state<HTMLDivElement>()
  let remoteDialog = $state<HTMLDialogElement>()
  let remotePage = $state('')
  let notationPreview = $state<SequencePreview>()
  let remotePopup = $state('')
  let channel: Link | undefined
  let robotOpen = $state(false)
  let trainer = $state<Spaced>()
  let initialSet = $state(0)
  let view = $state<View>('Learn')
  const player = playback(() => ({ moves, position }))
  const { step, stop, selectPhase } = player
  const { cursor } = $derived(player.state)
  const phase = $derived(player.phase)
  const course = new Course(() => {
    if (!course.trigger) physical = false
    reset()
  })
  const { stage, index, trigger, unit, lesson, nextLabel, nextStage } = $derived(course)
  let choice = $state<DisplayMode>()
  let variation = $state(0)
  const clips = $derived(lessonClips(lesson))
  let practiceClip = $state(0)
  const mask = $derived(lessonFocus(lesson, course.source.book.method, 0, clips))
  const displayMode = $derived(choice ?? defaultDisplay(lesson, course.source.book.method))
  const f2l = $derived(f2lLesson(lesson, course.source.book.method))
  const constraints = $derived(lessonConstraints(lesson, course.source.book.method, mask))
  const look = $derived.by(() => {
    variation
    return appearance(mask, displayMode, clips, constraints)
  })
  function reshuffle() {
    if (training && !physical && !solving) reset()
    else if (reviewing) restartReview()
    else variation++
  }
  function chooseMode(next: DisplayMode) {
    const shuffle = next === 'scrambled' || displayMode === 'scrambled'
    choice = next
    if (shuffle && !solving) reshuffle()
  }
  const { choose, advance } = course
  const { book, stages, courses } = $derived(course.content)
  let catalog = $state<CourseLibrary>()
  let usedHint = $state(false)
  let followTurns: Attempt['turns'] = []

  function install(b: Book) {
    cloud.books.activate(b)
    cloud.methods.choose(b.method)
    loadBook(b)
    close()
  }
  function loadBook(b: Book) {
    const place = cloud.books.place(b)
    view = 'Learn'
    physical = false
    course.load(b, cloud.books.available, place?.step, place?.preferences)
  }
  function prefer(index: number) {
    const choices = { ...cloud.books.place(book)?.preferences, [lesson.id]: index }
    cloud.books.remember(book, lesson.id, choices)
    course.load(book, cloud.books.available, lesson.id, choices)
  }
  $effect(() => {
    const owner = cloud.owner
    if (ready)
      untrack(() => {
        if (cloud.books.owner === owner) {
          course.resetRehearsals()
          loadBook(cloud.books.current)
        }
      })
  })
  $effect(() => {
    if (ready && view === 'Learn' && !unit) {
      const id = lesson.id,
        activeBook = book
      untrack(() => {
        if (cloud.books.cache.active === activeBook.id) cloud.books.remember(activeBook, id)
      })
    }
  })
  let records = $state.raw(emptyHistory()),
    replay = $state<Attempt | null>(null)
  const cloud = new Cloud((rows) => (records = rows))
  const { rooms, progress } = cloud
  const guest = $derived(rooms.collaborating && !rooms.hosting)
  const timed = timedPractice(progress)
  const {
    active,
    session,
    activeMethod,
    recorded,
    interrupted,
    generating,
    generationError,
    time: solveTime,
    running: solving
  } = $derived(timed.display)
  const { queue } = timed
  let pinned = $state(cloud.facing)
  $effect(() => {
    if (!locked) pinned = cloud.facing
  })
  const facing = $derived(grip(pinned))
  const displayed = $derived(view === 'Replay' && replay ? grip(replay.grip) : facing)
  provideOrientation(() => (popup === 'pair' ? facing : displayed))
  const makeJournal = () =>
    recording(() => ({
      owner: cloud.owner,
      grip: pinned,
      save: saveAttempt,
      error: (e) => (storageError = 'Recovery unavailable. ' + String(e))
    }))
  const ordinary = makeJournal(),
    spacedJournal = makeJournal(),
    robotJournal = makeJournal()
  function interrupt(reason: Attempt['interrupted'] = 'paused') {
    ordinary.finish(reason)
    timed.interrupt()
  }
  function selectSequence(seq: Sequence) {
    close()
    if (robotOpen) progress.remember(seq)
    else go('Train', true, seq)
  }
  let topTurn: 'cube' | 'manual' | undefined
  function nextScramble() {
    timed.skip()
    reset()
  }
  let comparing = $state.raw<Attempt>()
  function compareTimes(attempt: Attempt) {
    comparing = attempt
    open('results')
  }
  let review = $state.raw(newReview(solved))
  let reviewing = $derived(view === 'Practice')
  let physical = $state(false),
    hint = $state(false)
  let moves = $derived(
    phase?.moves ?? (view === 'Replay' && replay ? replay.turns.map((t) => t.token) : lesson.moves)
  )
  let start = $derived(phase?.start ?? (view === 'Replay' && replay ? replay.start : lesson.start))
  let position = $derived(
    reviewing ? review.state : view === 'Train' ? session.state : apply(moves.slice(0, cursor), start)
  )
  const dialogTitles: Record<string, string> = {
    courses: 'Course library',
    results: 'Compare results',
    sequence: 'Scramble sequence',
    methods: 'Solve methods',
    rooms: 'Account & rooms',
    cases: 'Case library',
    pair: 'Connect cube'
  }
  let popup = $state(''),
    modal: HTMLDialogElement
  let storageError = $state('')
  const radio = cubeRadio({
    relative: (token) => facing.relative(token),
    enabled: () => ready,
    robotOpen: () => robotOpen,
    pairing: () => popup === 'pair',
    signal: (kind, token) => rooms.signal(kind, token),
    turn: (token, time) => turn(token, time, true),
    ready(automatic) {
      topTurn = undefined
      if (training && !automatic) reset()
      if (
        training &&
        automatic &&
        !session.done &&
        (session.turns.length || (physical && session.state !== solved))
      )
        interrupt()
      if (popup === 'pair') close()
    },
    lost() {
      topTurn = undefined
      if (training && !session.done)
        interrupt(radio.state.problem.includes('Lost turns') ? 'gap' : 'disconnect')
      if (view === 'Spaced') spacedJournal.finish('disconnect')
    }
  })
  const { cancelScan, loadDevices, detach } = radio
  const { device, busy, problem, quietScan } = $derived(radio.state)
  const checkStart = $derived(
    physical &&
      !!device &&
      !interrupted &&
      !session.done &&
      session.state === solved &&
      !session.turns.length &&
      radio.state.position !== radio.state.reference
  )
  let ready = $state(false)
  const {
    done: completed,
    counts,
    complete,
    next: recommended
  } = $derived(courseProgress(course.content, records.credits.get(book.id)))
  const requirement = $derived(
    lesson.requires && !completed.has(lesson.requires)
      ? courses.flat().find((l) => l.id === lesson.requires)
      : undefined
  )
  let training = $derived(view === 'Train'),
    guided = $derived(view === 'Learn' || view === 'Replay')
  const regrip = $derived(
    !physical && (view === 'Learn' || training || reviewing) && lesson.rotated ? yPrime : undefined
  )
  const lessonTitle = $derived(regrip ? yPrimeTitle(lesson.title) : lesson.title)
  const locked = $derived(
    robotOpen ||
      (view === 'Spaced' && !!trainer?.active()) ||
      (training &&
        !interrupted &&
        !session.done &&
        (solving || (physical && session.state !== solved))) ||
      (reviewing && review.cursor > 0 && review.cursor < lesson.moves.length)
  )
  let replayMethod = $state.raw<Method>(cfop)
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
  let frameChoice = $state('auto')
  const replayAnalysis = $derived(
    view === 'Replay' && replay
      ? analyseInFrame(replayMethod, replay.start, replay.turns, replay.physical ? frameChoice : 'D')
      : undefined
  )
  let samples = $state.raw<Attempt['turns'][]>([])
  let gridShortcut = $state(false)
  function open(name: string) {
    topTurn = undefined
    gridShortcut = name === 'algorithms'
    if (gridShortcut) name = 'courses'
    stop()
    if (name === 'rooms' && training && solving) interrupt()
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
    player.state.motion = null
    followTurns = []
    variation++
    review = newReview(paint(lesson.start, look.background))
  }
  function reset(selected?: Sequence) {
    topTurn = undefined
    ordinary.finish('reset')
    selectPhase(null)
    samples = []
    hint = false
    usedHint = false
    frameChoice = 'auto'
    player.home()
    if (reviewing) restartReview()
    else variation++
    practiceClip = 0
    timed.reset(
      lesson,
      physical,
      selected,
      training,
      training && !physical ? look.background : undefined
    )
  }
  function go(dest: View, full = false, selected?: Sequence) {
    course.navigate(dest)
    if (robotOpen && dest !== 'History' && dest !== 'Replay') dest = 'Robot'
    view = dest
    physical = full
    player.state.expanded = false
    reset(selected)
  }
  function saveAttempt(attempt: Attempt) {
    attempt.grip ??= pinned
    if (!attempt.interrupted && attempt.sequence) progress.advanceSequence(parseId(attempt.sequence))
    cloud.save(attempt).catch((e) => (storageError = 'Save failed. ' + String(e)))
  }
  async function enterRobot() {
    cancelScan()
    if (device || busy) await detach(false)
    if (view === 'Train' && physical) {
      radio.state.problem = ''
      robotOpen = true
      go('Robot')
    }
  }
  function turn(token: string, time: number, bluetooth = false) {
    if (guest) {
      if (!popup && acceptsTurns(remotePopup) && (bluetooth || !device || remotePopup))
        channel?.send(['turn', token, bluetooth, remotePopup])
      return
    }
    // One monotonic timebase for mixed input from different Bluetooth clocks.
    if (rooms.collaborating) time = performance.now()
    if (rooms.onBoard) {
      if (!popup && rooms.room?.kind === 'practice' && (bluetooth || !device)) rooms.act({ turn: token })
      return
    }
    if (popup) {
      if (training && physical && bluetooth && !session.done) interrupt()
      if (popup === 'notation') notationPreview?.turn(token)
      if (popup === 'courses') catalog?.record(token)
      return
    }
    if (!ready || interrupted || generationError || checkStart) return
    if (generating) {
      if (bluetooth) interrupt()
      return
    }
    if (view === 'Spaced') {
      if (rooms.collaborating || bluetooth || !device) trainer?.turn(token, time)
      return
    }
    // The radio already sent a turn relative to the original centres. Only virtual
    // inputs name faces in the displayed frame.
    if (regrip) {
      if (guided || (training && session.done)) {
        if (bluetooth) token = regrip.relative(token)
      } else if (!bluetooth) token = regrip.absolute(token)
    }
    if (reviewing) {
      if (device && !bluetooth && !rooms.collaborating) return
      if (unit && bluetooth && review.cursor === moves.length && token === 'L') return advance(1)
      const next = reviewTurn(review, moves, token)
      if (next.start === next.state) followTurns = []
      else if (review.cursor < moves.length) followTurns.push({ token, time })
      if (next.cursor === moves.length && review.cursor !== moves.length) {
        course.complete()
        if (!unit && lesson.grade === 'follow')
          saveAttempt(
            makeAttempt({
              title: lesson.title,
              stage,
              lesson: index,
              start: review.start,
              physical: false,
              turns: followTurns,
              learning: evidence(book, stages[stage].title, lesson, 'follow', !requirement)
            })
          )
      }
      player.state.motion =
        next.state === review.start || next.state === review.state ? null : { from: review.state, token }
      review = next
      return
    }
    if (guided && bluetooth) {
      if (token === 'U') step(cursor + 1)
      if (token === "U'") step(cursor - 1)
      if (token === 'R' && (view !== 'Replay' || replayLesson))
        go(unit && !unit.source ? 'Practice' : 'Train')
      if (token === 'L' && view === 'Learn') advance(1)
      if (token === 'B' && view === 'Learn') go('Practice')
      return
    }
    if (!bluetooth && device && !rooms.collaborating) return
    // Read the gesture in the user's grip. During setup and timing, U U′
    // remains two ordinary turns, including a possible scramble correction.
    if ((view === 'History' && !robotOpen) || (training && physical && session.done)) {
      const source = bluetooth ? 'cube' : 'manual'
      const next = token === "U'" && topTurn === source
      topTurn = token === 'U' ? source : undefined
      if (next) go('Train', true)
      return
    }
    if (!training) return
    if (session.done) {
      if (token === 'U') advance(1)
      if (token === 'R') reset()
      return
    }
    if (physical) token = facing.absolute(token)
    player.state.motion = { from: session.state, token }
    const result = timed.takeTurn(token, time, cloud.methods.selected, course)
    if (
      !physical &&
      practiceClip + 1 < clips.length &&
      clips[practiceClip].complete(timed.display.session.state)
    )
      practiceClip++
    if (result) {
      if (!physical) {
        const pass =
          lesson.grade === 'exact'
            ? exact(movesFrom(lesson, result.start), result.turns)
            : lesson.grade === 'unaided'
              ? !usedHint
              : lesson.grade !== 'follow'
        result.learning = evidence(book, stages[stage].title, lesson, 'solve', !requirement && pass)
      }
      const saved = ordinary.track(result, timed.display.session.done)
      if (saved) timed.complete(saved)
    }
  }
  function key(e: KeyboardEvent) {
    if (!ready) return
    if (e.target instanceof HTMLTextAreaElement) return
    if (e.target instanceof HTMLSelectElement) return
    if (e.target instanceof HTMLInputElement && (view !== 'Spaced' || e.target.type !== 'checkbox')) return
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const face = e.key.toUpperCase()
    if (popup) {
      if (acceptsTurns(popup) && faces.includes(face))
        turn(face + (e.shiftKey ? "'" : ''), performance.now())
      return
    }
    if (
      (training || reviewing || view === 'Spaced' || view === 'History' || rooms.onBoard) &&
      faces.includes(face)
    )
      turn(face + (e.shiftKey ? "'" : ''), performance.now())
    if (guest && !remotePopup) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
        channel?.send(['step', e.key === 'ArrowRight' ? 1 : -1])
      if (e.key === 'Escape') channel?.send(['escape'])
    }
    if (rooms.onBoard) return
    if (guided && e.key === 'ArrowRight') step(cursor + 1)
    if (guided && e.key === 'ArrowLeft') step(cursor - 1)
    if (e.key === 'Escape') player.state.expanded = false
  }
  const replayLesson = $derived(
    replay?.learning?.course === book.id
      ? courses.flat().find((l) => skill(l) === replay?.learning?.skill)
      : undefined
  )
  function showReplay(a: Attempt, choice = 'auto', selected: Phase | null = null) {
    replayMethod = a.method ?? cfop
    replay = a
    if (replayLesson) [course.stage, course.index] = course.address(replayLesson.id)
    go('Replay')
    frameChoice = choice
    selectPhase(selected)
    const owner = cloud.owner
    const id = a.id
    void paceSample(owner)
      .then((sample) => {
        if (owner === cloud.owner && view === 'Replay' && replay?.id === id) samples = sample
      })
      .catch((e) => (storageError = 'Pace history unavailable. ' + String(e)))
  }
  function navigate(page: Page) {
    if (guest) channel?.send(['page', page])
    else if (page === 'Algorithms') open('algorithms')
    else go(page)
  }
  const navPage = $derived(
    guest
      ? remotePage
      : popup === 'courses' && gridShortcut
        ? 'Algorithms'
        : view === 'Spaced' || view === 'Robot'
          ? 'Train'
          : view === 'Replay' ? 'History' : view
  )
  $effect(() => {
    const id = rooms.roomId
    if (!id || !rooms.collaborating || !rooms.approved) return
    const viewer = guest
    const surface = viewer ? remote : workspace
    const dialog = viewer ? remoteDialog : modal
    if (!surface || !dialog) return
    const link = rooms.workspaceLink()
    return untrack(() => {
      if (!viewer)
        return share(link, surface, dialog, {
          page: () => navPage as Page,
          popup: () => popup,
          navigate,
          turn: (token, bluetooth) => turn(token, performance.now(), bluetooth),
          step: (by) => {
            if (guided) step(cursor + by)
          },
          escape: () => {
            if (popup) close()
            else player.state.expanded = false
          }
        })
      channel = link
      const stop = mirror(link, surface, dialog, (page, name) => {
        remotePage = page
        remotePopup = name
      })
      return () => {
        stop()
        channel = undefined
        remotePage = remotePopup = ''
      }
    })
  })
  let broadcasting = $derived(rooms.hosting && rooms.room?.kind === 'watch')
  // Only an explicitly opened watch room can see the live puzzle.
  $effect(() => {
    if (!broadcasting) return
    return rooms.broadcast(() => {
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
            stickers: (physical
              ? viewState(position, facing.view)
              : viewState(position, regrip?.view).map((c) => facing.palette[c])
            ).join(''),
            title: physical ? 'Physical solve' : lessonTitle,
            status: training
              ? interrupted
                ? 'Interrupted'
                : session.setup.length
                  ? 'Scrambling'
                  : session.done
                    ? 'Solved · ' + duration(session) + ' s'
                    : solveTime + ' s'
              : reviewing
                ? 'Guided practice'
                : 'Learn',
            count: training ? session.turns.length : reviewing ? review.cursor : cursor
          }
      return frame
    })
  })
  onMount(async () => {
    loadDevices()
    try {
      await cloud.open()
      ready = true
    } catch (e) {
      storageError = 'Could not read practice history. ' + String(e)
    }
  })
  onDestroy(() => {
    cancelScan()
    void cloud.dispose()
  })
</script>

<svelte:window onkeydown={key} />
{#if !ready}
  <main>
    {#if storageError}
      <div role="alert" class="warning">{storageError}</div>
      <button class="outline" onclick={() => location.reload()}>Retry opening trainer</button>
    {:else}
      <p role="status">Opening practice history…</p>
    {/if}
  </main>
{:else}
<header>
  <div class="bar">
    <button class="brand" onclick={() => (robotOpen ? go('Robot') : navigate('Learn'))}>
      <img src="/logo.svg" alt="" />Cubing
    </button>
    <nav>
      {#if !rooms.onBoard || (guest && rooms.approved)}
        {#each pages as p}
          <button
            disabled={robotOpen && p.label !== 'Train' && p.label !== 'History'}
            class:active={navPage === p.label}
            aria-current={navPage === p.label ? 'page' : undefined}
            onclick={() => navigate(p.label)}
          >
            <p.icon size={17} />{p.label}
          </button>
        {/each}
      {/if}
      <button disabled={!ready || robotOpen} class:active={cloud.owner} onclick={() => open('rooms')}>
        <Users size={17} />{cloud.owner ? 'Rooms' : 'Sign in'}
      </button>
    </nav>
    <ConnectionPill state={radio.state} {robotOpen} open={() => open('pair')} />
  </div>
</header>

<main>
  {#if cloud.error && !popup && !robotOpen}<button class="warning" onclick={() => open('rooms')}>
      {cloud.error} · Rooms
    </button>{/if}
  {#if rooms.room}
    <div class="room-bar">
      <div>
        <b>{rooms.room.label}</b> · {rooms.room.kind === 'practice'
          ? 'Shared controls'
          : rooms.collaborating
            ? 'Collaborating'
            : rooms.hosting
              ? 'Sharing live'
              : 'Watching live'} · {1 +
          Object.values(rooms.room.guests ?? {}).filter((g) => g === true).length} in room
      </div>
      {#if rooms.collaborating && rooms.hosting}
        {#each Object.entries(rooms.room.guests ?? {}) as [user, state]}
          {#if state === true}
            <button class="link" aria-label="Remove guest" onclick={() => rooms.admit(user, false)}>
              Remove guest {user.slice(-6)}
            </button>
          {/if}
        {/each}
      {/if}
      <button class="outline" onclick={() => rooms.leave()}>
        {rooms.hosting ? 'End room' : 'Leave room'}
      </button>
    </div>
  {/if}
  {#if rooms.collaborating && rooms.hosting}
    {#each Object.entries(rooms.room?.guests ?? {}) as [user, state]}
      {#if state === 'waiting'}
        <div class="room-bar">
          <span>
            Guest {user.slice(-6)} requests control of your trainer and access to your history.
          </span>
          <button class="primary" onclick={() => rooms.admit(user, true)}>Allow</button>
          <button class="outline" onclick={() => rooms.admit(user, false)}>Decline</button>
        </div>
      {/if}
    {/each}
  {/if}
  {#if storageError}<div class="warning">{storageError}</div>{/if}
  {#if problem && !popup}<button class="warning" onclick={() => open('pair')}>
      {problem} · Manage connection
    </button>{/if}
  {#if robotOpen}
    <RobotSession
      {queue}
      sequence={progress.upcoming!}
      switchSequence={() => open('sequence')}
      {cloud}
      method={cloud.methods.selected}
      journal={robotJournal}
      background={view !== 'Robot'}
      resume={() => go('Robot')}
      review={showReplay}
      exit={() => {
        robotOpen = false
        go('Train', true)
      }}
    />
  {/if}
  {#if guest}
    {#if !rooms.approved}
      <p role="status">
        Waiting for the host. Tell them your guest code <strong>{rooms.joinCode}</strong>.
      </p>
    {:else}
      {#if remotePopup === 'unavailable'}<p role="status">
          Could not read this workspace. Check that both versions match.
        </p>
      {:else if !remotePage}<p role="status">Connecting to the shared trainer…</p>
      {:else if remotePopup === 'private'}<p role="status">
          The host is managing their account or cube. Sharing is paused.
        </p>{/if}
      <div style="display:contents" bind:this={remote}></div>
      <dialog bind:this={remoteDialog}></dialog>
    {/if}
  {:else if rooms.onBoard}
    <SharedBoard {rooms} paired={!!device} />
  {:else if view !== 'Robot'}
    <div style="display:contents" bind:this={workspace}>
      <PageHeading
        {course}
        {view}
        {physical}
        {go}
        method={chosen.name}
        done={session.done}
        running={solving}
        {complete}
        completed={completed.size}
        books={() => open('courses')}
        methods={() => open('methods')}
        spaced={() => {
          initialSet = reviewIndex(course.source.sets, trigger?.steps[0].lesson ?? lesson)
          go('Spaced')
        }}
      />
      {#if view === 'Spaced'}
        {#key cloud.owner}
          <Spaced
            bind:this={trainer}
            content={course.content}
            initial={initialSet}
            learn={(id) => {
              const source = course.content
              go('Learn')
              course.relearn(source, id)
            }}
            training={cloud.books.place(book)?.training}
            configure={(id, options) => cloud.books.configureTraining(book, id, options)}
            initialShuffle={choice === 'scrambled'}
            {records}
            paired={!!device && !rooms.collaborating}
            shared={rooms.collaborating}
            blocked={!ready || !!popup}
            journal={spacedJournal}
          />
        {/key}
      {:else if view === 'History'}
        <SolveHistory {records} {showReplay} start={() => go('Train')} {robotOpen} />
      {:else}
        {#if !physical && view !== 'Replay'}<LessonPicker {course} {completed} />{/if}
        <section class="workspace" class:replaying={view === 'Replay'}>
          <CubeViewport
            {player}
            {position}
            {physical}
            {replayAnalysis}
            lessonView={regrip?.view}
            physicalView={physical || (view === 'Replay' && replay?.physical)
              ? displayed.view
              : undefined}
            appearance={physical || view === 'Replay'
              ? undefined
              : atMove(
                  (training || reviewing) && look.background ? undefined : look,
                  reviewing ? review.cursor : training ? (clips[practiceClip]?.at ?? 0) : cursor
                )}
          >
            <TurnControls
              {player}
              free={view === 'Learn' ? freeOpening(lesson) : 0}
              review={reviewing ? review : undefined}
              {moves}
              {guided}
              {regrip}
              device={rooms.collaborating ? null : device}
              {restartReview}
              {turn}
              disabled={!reviewing &&
                ((session.done && !physical) || interrupted || generating || !!generationError || checkStart)}
            />
          </CubeViewport>
          <article>
            {#if view === 'Replay' && replay}
              <div class="eyebrow">{duration(replay)} s · {replay.turns.length} turns</div>
              <h2>{displayed.cue(replay.title)}</h2>
              {#if replay.interrupted}
                <p class="warning">
                  Interrupted · {{
                    restart: 'App closed',
                    disconnect: 'Cube disconnected',
                    reset: 'Attempt reset',
                    paused: 'Training paused',
                    gap: 'Missing Bluetooth turns'
                  }[replay.interrupted]}. Partial replay only.
                </p>
              {/if}
              {@render comparisonLink(replay)}
              <div class="casebar replay-meta">
                <p>
                  {replay.method
                    ? 'Recorded with ' + replay.method.name + '.'
                    : 'No method was recorded.'}
                </p>
                {@render notationLink()}
              </div>
              <Splits
                bind:choice={frameChoice}
                breakdown={replayAnalysis}
                attempt={replay}
                method={replayMethod}
                {player}
                history={samples}
              />
            {:else if unit}
              <TriggerIntro {course} training={() => go('Train')} />
            {:else if physical}
              <div class="casebar">
                <div class="eyebrow">
                  <span class="seed-name">{active?.seed}</span> · #{active?.number}
                </div>
                <button class="link" onclick={() => open('sequence')}> Sequence </button>
              </div>
              {#if !session.done}
                <h2>
                  {generating
                    ? 'Preparing scramble…'
                    : generationError
                      ? 'Scramble unavailable'
                      : session.setup.length
                        ? 'Follow the scramble'
                        : 'Solve the cube'}
                </h2>
              {/if}
              {#if checkStart}
                <div class="warning" role="alert">
                  {#if !radio.state.reference}
                    This cube reports turns only. Solve it, check that each face is one colour, then
                    confirm the solved position for this connection.
                  {:else}
                    The cube reports an unsolved position. Solve it before scrambling. If all six faces
                    are already one colour each, confirm the solved position for this connection.
                  {/if}
                  <button
                    data-owner
                    class="outline"
                    onclick={() => {
                      if (checkStart) {
                        radio.state.reference = radio.state.position
                        radio.state.calibrated = true
                      }
                    }}
                  >
                    Use this position as solved
                  </button>
                </div>
              {:else if device && !interrupted && !session.done && session.state === solved}
                <small>
                  {!radio.state.position
                    ? 'No position report · Check all six faces.'
                    : radio.state.calibrated
                      ? 'Solved reference confirmed for this connection'
                      : 'Cube reports solved'}
                </small>
              {/if}
              {#if generationError}<p class="warning">{generationError}</p>{/if}
              {#if !session.done}
                <p>
                  Begin with a solved cube. Hold {facing.hold}. The first turn after the scramble starts
                  the timer. A wrong setup turn adds its correction to the front.
                </p>
              {/if}
            {:else}
              <div class="casebar">
                <button class="eyebrow" style:color={stages[stage].color} onclick={() => open('cases')}>
                  <Layers size={15} />
                  {stages[stage].title} ·
                  {#if course.pairGroup}
                    {course.pairGroup.name}
                  {:else}
                    Case {String(index + 1).padStart(2, '0')} / {String(courses[stage].length).padStart(
                      2,
                      '0'
                    )}
                  {/if}
                </button>
                <div class="cluster">
                  <button title="Previous case" onclick={() => advance(-1)}>
                    <ChevronLeft size={18} />
                  </button><button title={nextLabel} onclick={() => advance(1)}>
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
              <h2>{displayed.cue(lessonTitle)}</h2>
              {#if !training && !reviewing && completed.has(lesson.id) && recommended}
                <button class="link" onclick={() => choose(...course.address(recommended?.id))}>
                  Continue · {displayed.cue(recommended.title)}<ChevronRight size={15} />
                </button>
              {/if}
              {#if requirement}
                <p>
                  Free training · Complete <button
                    class="link"
                    onclick={() => choose(...course.address(requirement?.id))}
                  >
                    {displayed.cue(requirement.title)}
                  </button> first to earn credit.
                </p>
              {:else if lesson.grade || lesson.count || lesson.optional}
                <p>
                  {lesson.optional ? 'Optional · ' : ''}{{
                    solve: 'Reach the goal',
                    follow: 'Guided practice',
                    exact: 'Exact algorithm',
                    unaided: 'Without hints'
                  }[lesson.grade ?? 'solve']} · {counts.get(skill(lesson)) ?? 0} / {lesson.count ?? 1}
                </p>
              {/if}
              {#if course.routes.length > 1 && !course.compareRoutes && view === 'Learn'}
                <select
                  aria-label="Preferred algorithm"
                  class="full-select"
                  value={cloud.books.place(book)?.preferences[lesson.id] ?? 0}
                  onchange={(e) => {
                    prefer(Number(e.currentTarget.value))
                    e.currentTarget.blur()
                  }}
                >
                  {#each course.routes as demo, i}
                    <option value={i}>
                      {i + 1} · {course.canCompare
                        ? countedMoves(demo.moves, lesson.freeFace) + ' moves · '
                        : ''}{demoNotation(demo)}{withinSpacedLimit(lesson, demo.moves) ? '' : ' · Too long for Spaced'}
                    </option>
                  {/each}
                </select>
              {/if}
              {#if course.compareRoutes && view === 'Learn'}
                <details class="case-notes">
                  <summary>Recognition and solving tips</summary>
                  <p>{facing.cue(lesson.tip)}</p>
                  {#if lesson.guide}<p>{facing.cue(lesson.guide)}</p>{/if}
                </details>
              {:else if regrip}
                <p><b>y′</b> · Rotate the whole cube so {facing.name(2).toLowerCase()} moves to the
                  right. Keep {facing.name(0).toLowerCase()} up and {facing.name(4).toLowerCase()} in front.
                  Solve the back-right slot, then return to your usual grip.</p>
              {:else if !training || hint}<p>{facing.cue(lesson.tip)}</p>
              {:else if !session.done}<p>
                  Goal · {facing.cue(lesson.target?.name ?? goals[lesson.goal])}. Hold {facing.hold}.
                  Follow the screen, regardless of your cube’s colours.
                </p>{/if}
            {/if}
            {#if !physical && view !== 'Replay' && (displayMode !== 'original' || choice)}
              <PracticeDisplay
                {mask}
                {constraints}
                bind:mode={() => displayMode, chooseMode}
                disabled={training && solving}
                shuffle={reshuffle}
              />
            {/if}
            {#if training}
              {#if interrupted}<p class="warning">Attempt interrupted. Reset before continuing.</p>
              {:else if session.done}
                <div class="success">
                  <Check />
                  {physical
                    ? 'Solve recorded'
                    : recorded?.learning?.passed === false
                      ? 'Solved · No lesson credit'
                      : 'Case complete'}
                </div>
              {:else if checkStart}<p>Waiting for a solved cube.</p>
              {:else if session.setup.length}
                <MoveTokens moves={session.setup.map(facing.relative)} current={0} />
              {:else if !physical}
                <button
                  class="link"
                  onclick={() => {
                    hint = !hint
                    usedHint = true
                  }}
                >
                  {#if hint}<EyeOff size={16} /> Hide solution{:else}<Eye size={16} /> Show solution{/if}
                </button>
                {#if hint}<MoveSequence {course} moves={movesFrom(lesson, session.target)} />{/if}
              {/if}
              {#if f2l && !physical && !session.done && !interrupted}
                <small class="slot-status">To finish · {openSlots(session.state)
                  .map((slot) => regrip && slot !== 'Cross' ? [...slot].map(regrip.relative).join('') : slot)
                  .join(' · ')}</small>
              {/if}
              <SolveStats time={solveTime} count={session.turns.length} />
              {#if physical}
                <PhysicalAverages times={records.physicalTimes} shortcut={session.done && !interrupted} />
              {/if}
              {#if recorded?.method}
                <Splits
                  bind:choice={frameChoice}
                  compare={(p) => recorded && showReplay(recorded, frameChoice, p)}
                  method={recorded.method}
                  attempt={recorded}
                />
                {@render comparisonLink(recorded)}
                <button class="link" onclick={() => recorded && showReplay(recorded, frameChoice)}>
                  Review splits <ChevronRight size={15} />
                </button>
              {/if}
              <MoveTokens
                moves={session.turns
                  .slice(-10)
                  .map((t) => (physical ? facing.relative(t.token) : regrip?.relative(t.token) ?? t.token))}
              />
              <div class="actions">
                <button class="outline" onclick={physical ? nextScramble : () => reset()}>
                  <Repeat2 size={17} />
                  {physical && !generationError ? 'New scramble' : 'Retry'}
                </button>
                {#if physical && native && !rooms.room}
                  <button class="primary" disabled={!ready || !!busy || solving} onclick={enterRobot}>
                    Robot session
                  </button>
                {:else if !physical}<button
                    class="primary"
                    onclick={() => (session.done ? advance(1) : go('Practice'))}
                  >
                    {session.done ? nextLabel : 'Practice with guidance'}<ArrowRight size={17} />
                  </button>{/if}
              </div>
            {:else if reviewing || view === 'Learn'}
              <LessonPanel
                {course}
                {prefer}
                {reviewing}
                progress={review.cursor}
                {player}
                {go}
                notation={notationLink}
              />
            {:else}
              <button
                class="primary wide"
                onclick={() =>
                  replay?.physical || replayLesson || robotOpen
                    ? go('Train', !!replay?.physical)
                    : go('History')}
              >
                {robotOpen
                  ? 'Return to robot'
                  : replay?.physical
                    ? 'New physical solve'
                    : replayLesson
                      ? 'Train this case'
                      : 'Back to history'}
                <ArrowRight size={18} />
              </button>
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
                    (unit.source ? 'B starts practice · R starts training' : 'B or R starts practice')
                : reviewing
                  ? moves.includes('D2')
                    ? 'Follow the written D2 · select Reset to start for another try'
                    : 'Turn your cube to follow the sequence · D2 restarts'
                  : training
                    ? nextStage && !physical
                      ? `After solving · R retries and U starts ${nextStage}.`
                      : 'Virtual cases · R retries and U advances.'
                    : view === 'Replay'
                      ? 'U / U′ step through moves · R starts training'
                      : 'U / U′ step through moves · R starts training · B starts practice · ' +
                        (nextStage ? `L starts ${nextStage}` : 'L skips case')
              : training || reviewing
                ? 'Face keys turn clockwise · Shift reverses direction'
                : 'Use ← and → to step through moves'}
          </span>
          {#if !robotOpen}<button onclick={() => open('cases')}>
              <BookMarked size={16} /> Case library
            </button>{/if}
        </footer>
      {/if}
    </div>
  {/if}
</main>
{/if}

{#snippet notationLink()}
  <button class="link" onclick={() => open('notation')}><HelpCircle size={15} /> Notation</button>
{/snippet}

{#snippet comparisonLink(attempt: Attempt)}
  {#if attempt.sequence && !attempt.interrupted}
    <button class="link" onclick={() => compareTimes(attempt)}>
      Compare results · #{parseId(attempt.sequence).number}
    </button>
  {/if}
{/snippet}

<dialog
  class:courses={popup === 'courses'}
  class:library={popup === 'methods' || popup === 'cases' ||
    popup === 'courses' ||
    (popup === 'notation' && view === 'Learn')}
  bind:this={modal}
  oncancel={close}
>
  <div class="casebar">
    <h2>{popup === 'courses' && gridShortcut ? 'Algorithms' : dialogTitles[popup] ?? 'Move notation'}</h2>
    <button title="Close" onclick={close}><X /></button>
  </div>
  {#if popup === 'results' && comparing}
    <SequenceResults {cloud} {records} attempt={comparing} robot={robotOpen} start={selectSequence} />
  {:else if popup === 'sequence' && progress.upcoming}
    <SequencePicker
      current={progress.upcoming}
      positions={progress.positions}
      robot={robotOpen}
      running={solving}
      start={selectSequence}
    />
  {:else if popup === 'courses'}
    <CourseLibrary
      bind:mode={() => displayMode, chooseMode}
      bind:this={catalog}
      bind:gridShortcut
      {cloud}
      current={book}
      use={install}
    />
  {:else if popup === 'methods'}
    <Methods library={cloud.methods} current={chosen} use={useMethod} replay={view === 'Replay'} />
  {:else if popup === 'rooms'}
    <Rooms
      {book}
      {cloud}
      count={records.count}
      {close}
      {stage}
      {index}
      reset={() => {
        replay = null
        go('Learn')
      }}
    />
  {:else if popup === 'pair'}
    <Pairing {radio} />
    <Orientation code={cloud.facing} locked={locked || !ready} set={(code) => cloud.setGrip(code)} />
  {:else if popup === 'cases'}
    <CaseLibrary {course} {completed} open={(id) => {
      if (view === 'Replay' || physical) go('Learn')
      choose(...course.address(id))
      close()
    }}/>
  {:else}
    {#if popup === 'notation' && view === 'Learn'}
      <h3>{displayed.cue(lesson.title)}</h3>
      <PracticeDisplay {mask} {constraints} bind:mode={() => displayMode, chooseMode} shuffle={reshuffle} />
      <SequencePreview bind:this={notationPreview} setup={startingMoves(lesson)} answer={lesson.moves} appearance={look}>
        <small>
          {regrip
            ? 'Setup and solution here use the original grip. After y′, play these F turns as R turns.'
            : lesson.route
            ? 'The scramble includes the cross.'
            : lesson.setup
              ? 'This lesson uses a fixed starting position.'
              : lesson.finish
                ? 'The first ' +
                  lesson.finish.length +
                  ' moves mix the other pieces. The rest undo the solution.'
                : 'Start solved and undo the solution, last move first.'}
        </small>
      </SequencePreview>
    {/if}
    <p>
      Keep {displayed.hold}. Each letter names a face. Turn it clockwise as if looking straight at that
      face.
    </p>
    {#each faceNames as name, i}<div class="row">{faces[i]} · {name} · {displayed.name(i)}</div>{/each}
    <p>
      R means a quarter turn. R′ means counterclockwise. R2 means a half turn in either direction. Two
      physical quarter turns count as two recorded turns.
    </p>
  {/if}
</dialog>
