import { trainingStart } from '../book.ts'
import { solved } from '../cube.ts'
import { courses, type Lesson } from '../lessons.ts'
import { newSession, nextTurn, duration, type Attempt } from '../session.ts'
import { solveClock } from '../ui/solveClock.svelte.ts'
import { sequenceId, type Sequence } from '../sequence.ts'
import type { Method } from '../method.ts'
import type { Progress } from '../account/progress.svelte.ts'
import type { Course } from './course.svelte.ts'
import { scrambleQueue } from '../workers/scrambleQueue.ts'
import { onDestroy } from 'svelte'

export function timedPractice(progress: Progress) {
  const queue = scrambleQueue()
  onDestroy(queue.close)
  const clock = solveClock()
  let session = $state.raw(newSession(courses[0][0].start, 'cross'))
  let recorded = $state.raw<Attempt | null>(null)
  let activeMethod = $state.raw<Method | null>(null)
  let active = $state.raw<Sequence>()
  let interrupted = $state(false)
  let generating = $state(false)
  let generationError = $state('')
  let generation = 0

  // A stale worker reply must never replace a newer scramble or a virtual drill.
  async function load(id: number, seq: Sequence) {
    try {
      const moves = await queue.get(seq)
      if (id === generation) session = newSession(solved, 'solve', moves)
    } catch (error) {
      if (id === generation) generationError = String(error)
    } finally {
      if (id === generation) generating = false
    }
  }
  function reset(
    lesson: Lesson,
    physical: boolean,
    selected?: Sequence,
    vary = false,
    background?: number[]
  ) {
    generation++
    clock.reset()
    activeMethod = null
    recorded = null
    interrupted = false
    generationError = ''
    active = physical ? (selected ?? progress.nextSequence()) : undefined
    session = physical
      ? newSession(solved, 'solve')
      : newSession(
          vary ? trainingStart(lesson, Math.random, background) : lesson.start,
          lesson.target ?? lesson.goal
        )
    generating = !!active
    if (active) {
      progress.remember(active)
      void load(generation, active)
    }
  }
  function skip() {
    if (active && !session.done && !generationError) progress.advanceSequence(active)
  }
  function interrupt() {
    interrupted = true
    clock.reset()
  }
  function takeTurn(token: string, time: number, method: Method, course: Course) {
    session = nextTurn(session, token, time)
    if (session.turns.length === 1) {
      activeMethod = method
      clock.start()
    }
    if (!session.turns.length) return
    if (session.done) clock.reset()
    const result: Attempt = {
      ...(active ? { sequence: sequenceId(active) } : {}),
      method: activeMethod ?? method,
      title: active ? 'Physical solve' : course.lesson.title,
      start: session.target,
      turns: session.turns,
      physical: !!active,
      stage: course.stage,
      lesson: course.index
    }
    return result
  }
  const display = $derived({
    active,
    session,
    activeMethod,
    recorded,
    interrupted,
    generating,
    generationError,
    running: !interrupted && !session.done && session.turns.length > 0,
    time: session.done ? duration(session) : clock.text
  })
  return {
    queue,
    reset,
    skip,
    interrupt,
    takeTurn,
    complete(a: Attempt) {
      recorded = a
    },
    get display() {
      return display
    }
  }
}
