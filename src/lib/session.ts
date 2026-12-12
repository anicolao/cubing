import type { Method } from './method.ts'
import { move, reached, solved, apply, inverse, type Goal } from './cube.ts'
export type Turn = { token: string; time: number }
export type Attempt = {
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
export function duration(a: Pick<Attempt, 'turns'>) {
  return ((a.turns.at(-1)!.time - a.turns[0].time) / 1000).toFixed(2)
}
export function newSession(start: number[], goal: Goal, scramble: string[] = []) {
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
      token === session.setup[0] ? session.setup.slice(1) : [...inverse([token]), ...session.setup]
    const setup = state.every((x, i) => x === session.target[i]) ? [] : correction
    return { ...session, state, setup }
  }
  return {
    ...session,
    state,
    turns: [...session.turns, { token, time }],
    done: reached(state, session.goal)
  }
}
