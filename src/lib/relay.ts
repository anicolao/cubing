import type { Plan } from './robotPlan.ts'
import { apply, faces, ganTurn, solved } from './cube.ts'
import { newSession, nextTurn } from './session.ts'
export type Slot = 0 | 1
export type RelayEvent =
  | { kind: 'turn'; cube: Slot; token: string; time: number }
  | { kind: 'prepared'; cube: Slot; turns: string[]; frame: string }
  | { kind: 'progress'; cube: Slot; count: number; turns?: string[] }
  | { kind: 'blocked'; cube: Slot; reason: string; confirmable?: boolean; recoverable?: boolean }
  | { kind: 'recovered'; cube: Slot }
export type RobotEvent =
  | { kind: 'mounted'; cube: Slot; frame: string; request: number }
  | RelayEvent
  | { kind: 'linking'; label: string }
  | { kind: 'ready' }
type Solve = ReturnType<typeof newSession> & { motorCount: number; handCount: number }
export type Round = {
  active: Slot
  current: Solve | null
  next: Solve | null
  preparing: Slot | null
  partial: number[]
  progress: number
  blocked: string
  confirmable: boolean
  recovery: 'available' | 'undoing' | 'restored' | null
  solved: number
}
export const other = (slot: Slot): Slot => (slot === 0 ? 1 : 0)
export const initial = (): Round => ({
  active: 0,
  current: null,
  next: null,
  preparing: null,
  partial: solved,
  progress: 0,
  blocked: '',
  confirmable: false,
  recovery: null,
  solved: 0
})

export function prepare(round: Round, undo = false): Round {
  if (undo && round.recovery !== 'available') return round
  if (round.preparing !== null || round.next || (round.current && !round.current.turns.length))
    return round
  return {
    ...round,
    preparing: round.current ? other(round.active) : round.active,
    blocked: '',
    confirmable: false,
    recovery: undo ? 'undoing' : null,
    partial: solved,
    progress: 0
  }
}

export function receive(
  round: Round,
  event: RelayEvent,
  plan?: Plan | null
): { round: Round; finished?: Solve } {
  const { active, current, next, preparing } = round
  if (event.kind === 'turn') {
    if (event.cube !== active || !current) {
      if (round.recovery === 'restored' && event.cube === (current ? other(active) : active))
        return {
          round: { ...round, recovery: 'available', blocked: 'Cube moved. Check the position again.' }
        }
      if (round.confirmable && event.cube === (current ? other(active) : active))
        return { round: { ...round, confirmable: false } }
      if (event.cube !== active && next)
        return {
          round: { ...round, next: null, blocked: 'The waiting cube moved. Solve it and retry.' }
        }
      return { round }
    }
    const turn = { ...current, ...nextTurn(current, ganTurn(event.token), event.time) }
    const updated =
      current.setup.length || current.turns.length
        ? { ...round, current: turn }
        : prepare({ ...round, current: turn })
    if (!turn.done) return { round: updated }
    // The other cube may still be in the robot. Never start on a partial scramble.
    return {
      round: { ...updated, active: other(active), current: next, next: null, solved: round.solved + 1 },
      finished: turn
    }
  }
  if (event.cube !== preparing) return { round }
  if (event.kind === 'progress') {
    const partial = event.turns?.length === event.count ? apply(event.turns.map(ganTurn)) : round.partial
    return { round: { ...round, progress: event.count, partial } }
  }
  const idle = { ...round, preparing: null, progress: 0, recovery: null }
  if (event.kind === 'recovered')
    return round.recovery === 'undoing' ? { round: { ...idle, recovery: 'restored' } } : { round }
  if (event.kind === 'blocked')
    return {
      round: {
        ...idle,
        blocked: event.reason,
        confirmable: !!event.confirmable,
        recovery: event.recoverable ? 'available' : null
      }
    }
  if (round.recovery === 'undoing') return { round }
  const invalid = { round: { ...idle, blocked: 'Incomplete scramble. Solve this cube and retry.' } }
  const { frame, turns } = event
  if (!plan || frame?.length !== 6 || ![...faces].every((f) => frame.includes(f))) return invalid
  const sensor = (m: string) => frame[faces.indexOf(m[0])] + m.slice(1)
  if (turns.length !== plan.motors.length || plan.motors.some((m, i) => sensor(m) !== turns[i]))
    return invalid
  const state = apply(turns.map(ganTurn))
  const setup = plan.manual.map(sensor).map(ganTurn)
  const target = apply(plan.target.map(sensor).map(ganTurn))
  if (target.every((s, i) => s === solved[i]) || !apply(setup, state).every((v, i) => v === target[i]))
    return invalid
  const ready = {
    ...newSession(target, 'solve'),
    state,
    setup,
    motorCount: turns.length,
    handCount: setup.length
  }
  return { round: event.cube === active ? { ...idle, current: ready } : { ...idle, next: ready } }
}
