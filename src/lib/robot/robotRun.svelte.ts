import { onDestroy } from 'svelte'
import { robotRoute, prepareRobot } from '../platform/native.ts'
import type { Recording } from '../platform/recording.ts'
import { type Attempt } from '../session.ts'
import { solveClock } from '../ui/solveClock.svelte.ts'
import { initial, receive, other, type Round, type Slot, type RobotEvent } from '../relay.ts'
import { apply } from '../cube.ts'
import { sequenceId, quarters, type Sequence } from '../sequence.ts'
import type { Plan } from '../robotPlan.ts'
import type { Method } from '../method.ts'
import type { scrambleQueue } from '../workers/scrambleQueue.ts'

export const label = (slot: Slot) => (slot === 0 ? 'Cube A' : 'Cube B')
interface Options {
  sequence: Sequence
  positions: Map<string, number>
  method: Method
  journal: Recording
  queue: ReturnType<typeof scrambleQueue>
  enabled: string
  authorized: boolean
  fast: boolean
}

export function robotRun(read: () => Options) {
  const options = $derived(read())
  let generation = 0
  let key = ''
  const clock = solveClock()
  let round = $state.raw(initial())
  // Bind a position to its cube when planning starts. Changing the picker
  // cannot relabel the active solve, a queued cube or a recovery attempt.
  let assigned = $state.raw<Partial<Record<Slot, Sequence>>>({})
  function availablePosition(current: Sequence | undefined): Sequence {
    const { sequence } = options
    if (current?.seed !== sequence.seed) return sequence
    return {
      seed: sequence.seed,
      number: Math.max(sequence.number, current.number + 1, options.positions.get(sequence.seed) ?? 1)
    }
  }
  let times = $state.raw<Attempt[]>([])
  let basePlan: Plan | null = null
  let canonical: string[] = []
  let routeRequest: number | undefined
  let plan = $state.raw<Plan | null>(null)
  let planning = $state(false)
  let worker: Worker | undefined
  // Keep the planner off the rendering and Bluetooth event thread. One
  // preparation at a time, with the same plan retained across recovery.
  function transition(next: Round, confirm = false) {
    const start = round.preparing === null && next.preparing !== null
    const recoverable = !!round.recovery
    const retry = recoverable || !!round.blocked
    round = next
    if (!start || next.preparing === null) return
    const id = generation,
      cube = next.preparing
    const undo = next.recovery === 'undoing'
    const fail = (error: unknown) => {
      if (id !== generation) return
      planning = false
      update({ kind: 'blocked', cube, reason: String(error), recoverable })
    }
    const send = () => {
      if (id !== generation || !plan) return
      if (!options.authorized)
        return fail('Robot health changed. Reconnect before sending more commands.')
      planning = false
      void prepareRobot(key, cube, undo ? [] : plan.motors, confirm, undo, options.fast && !undo).catch(
        fail
      )
    }
    if (retry && basePlan) {
      plan = basePlan
      return send()
    }
    basePlan = plan = null
    planning = true
    const seq = assigned[cube] ?? availablePosition(assigned[other(cube)])
    assigned = { ...assigned, [cube]: seq }
    void options.queue
      .get(seq)
      .then((moves) => {
        if (id !== generation) return
        canonical = quarters(moves)
        route(
          'URFDLB',
          (data) => {
            basePlan = plan = data
            send()
          },
          fail
        )
      })
      .catch(fail)
  }
  function route(mount: string, done: (data: Plan) => void, fail: (e: unknown) => void) {
    try {
      worker ??= new Worker(new URL('../workers/robotPlan.worker.ts', import.meta.url), {
        type: 'module'
      })
      worker.onmessage = ({ data }: MessageEvent<Plan | string>) => {
        if (typeof data === 'string') return fail(data)
        done(data)
      }
      worker.onerror = () => {
        worker?.terminate()
        worker = undefined
        fail('Could not plan the scramble. No moves sent.')
      }
      worker.postMessage({ target: canonical, enabled: options.enabled, mount })
    } catch (e) {
      fail(e)
    }
  }
  function update(event: Exclude<RobotEvent, { kind: 'ready' | 'linking' }>) {
    if (event.kind === 'mounted') {
      if (event.cube !== round.preparing || !plan || round.recovery === 'undoing') return
      planning = true
      const { request, frame } = event
      routeRequest = request
      const id = generation
      const respond = (data: Plan | null) => {
        if (id !== generation || routeRequest !== request) return
        routeRequest = undefined
        planning = false
        if (!options.authorized) data = null
        if (data) plan = data
        void robotRoute(key, request, data?.motors ?? null).catch(() => {})
      }
      route(frame, respond, () => respond(null))
      return
    }
    if (event.kind === 'blocked') {
      planning = false
      if (routeRequest !== undefined) {
        worker?.terminate()
        worker = undefined
        routeRequest = undefined
      }
    }
    const result = receive(round, event, plan)
    if (event.kind === 'prepared' && event.cube === round.preparing) {
      const prepared = round.current ? result.round.next : result.round.current
      if (prepared && apply(canonical).some((v, i) => v !== prepared.target[i])) {
        update({
          kind: 'blocked',
          cube: event.cube,
          reason: 'Scramble does not match the sequence. Solve the cube and retry.'
        })
        return
      }
    }
    if (!round.current?.turns.length && result.round.current?.turns.length) clock.start()
    const solve = result.finished ?? result.round.current
    if (solve?.turns.length && solve.turns !== round.current?.turns) {
      const active = round.active
      const record = options.journal.track(
        {
          sequence: sequenceId(assigned[active]!),
          title: 'Robot session · ' + label(active),
          method: options.method,
          start: solve.target,
          turns: solve.turns,
          physical: true,
          stage: 0,
          lesson: 0
        },
        !!result.finished
      )
      if (record) {
        clock.reset()
        assigned = { ...assigned, [active]: undefined }
        times = [...times, record]
      }
    }
    transition(result.round)
  }

  function reset(session = '') {
    if (round.current?.turns.length) options.journal.finish('disconnect')
    generation++
    key = session
    worker?.terminate()
    worker = undefined
    routeRequest = undefined
    planning = false
    plan = basePlan = null
    assigned = {}
    times = []
    round = initial()
    clock.reset()
  }
  onDestroy(reset)
  const display = $derived({ round, assigned, times, plan, planning })
  return {
    reset,
    transition,
    update,
    availablePosition,
    clock,
    get display() {
      return display
    }
  }
}
