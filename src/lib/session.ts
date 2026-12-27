import type { Challenge, Grading, RecordedVariant } from './grading.ts'
import { uid } from './ids.ts'
import type { Method } from './method.ts'
import { satisfies, type Evidence } from './book.ts'
import type { Stage } from './method.ts'
import { move, solved, apply, inverseTurn, type Goal, type Turn } from './cube.ts'
export type { Turn }
export type Attempt = {
  grip?: string
  interrupted?: 'disconnect' | 'restart' | 'reset' | 'paused' | 'gap'
  learning?: Evidence
  spaced?: {
    run: string
    number: number
    assisted: boolean
    grading?: Grading
    variant?: RecordedVariant
    size?: number
    badgeGoal?: number
    challenge?: Challenge
  }
  sequence?: string
  method?: Method
  id?: string
  occurredAtMs?: number | null
  title: string
  turns: Turn[]
  start: number[]
  stage: number
  lesson: number
  physical: boolean
}
export function attempt(data: Omit<Attempt, 'id' | 'occurredAtMs'>): Attempt {
  return { id: uid(), occurredAtMs: Date.now(), ...data }
}

export function elapsedMs({ turns }: Pick<Attempt, 'turns'>) {
  return turns.at(-1)!.time - turns[0].time
}
const formatMs = (ms: number) => (ms / 1000).toFixed(2)
export const seconds = (ms?: number) => (ms === undefined ? '—' : formatMs(ms) + ' s')
export const duration = (a: Pick<Attempt, 'turns'>) => formatMs(elapsedMs(a))

export function newSession(start: number[], goal: Goal | Stage, scramble: string[] = []) {
  return {
    goal,
    target: scramble.length ? apply(scramble) : start,
    state: scramble.length ? solved : start,
    setup: scramble,
    turns: [] as Turn[],
    done: false
  }
}
export function nextTurn(session: ReturnType<typeof newSession>, token: string, time: number) {
  if (session.done) return session
  const state = move(session.state, token)
  if (session.setup.length) {
    const correction =
      session.setup[0] === token[0] + '2'
        ? [token, ...session.setup.slice(1)]
        : token === session.setup[0]
          ? session.setup.slice(1)
          : [inverseTurn(token), ...session.setup]
    const setup = state.every((x, i) => x === session.target[i]) ? [] : correction
    return { ...session, state, setup }
  }
  return {
    ...session,
    state,
    turns: [...session.turns, { token, time }],
    done: satisfies(state, session.goal)
  }
}

// Input is chronological. Trim 5% at each end, rounding the number of
// solves up. Average the original milliseconds before rounding to hundredths.
export function rollingAverage(attempts: readonly (Attempt | number)[], n: 5 | 12 | 100) {
  if (attempts.length < n) return null
  const drop = Math.ceil(n / 20)
  const times = attempts
    .slice(-n)
    .map((a) => (typeof a === 'number' ? a : elapsedMs(a)))
    .sort((a, b) => a - b)
  const sum = times.slice(drop, -drop).reduce((a, b) => a + b, 0)
  return (Math.round(sum / ((n - 2 * drop) * 10)) / 100).toFixed(2)
}
