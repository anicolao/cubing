import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, prepare, receive, type Slot, type Round } from '../src/lib/relay.ts'
import { ganTurn, apply, inverse, solved } from '../src/lib/cube.ts'
import { duration, rollingAverage, type Attempt } from '../src/lib/session.ts'

const scramble = 'R F D B L D F R F D L B D R F L B D F L'.split(' ')
const prepared = (round: Round, cube: Slot) =>
  receive(
    round,
    { kind: 'prepared', cube, turns: scramble, frame: 'URFDLB' },
    { target: scramble, motors: scramble, manual: [] }
  ).round
const turn = (round: Round, cube: Slot, token: string, time = 0) =>
  receive(round, { kind: 'turn', cube, token, time })
test('A → B → A alternates on the first timed turn and counts only the active cube', () => {
  let r = initial()
  assert.equal(r.preparing, null)
  r = prepared(prepare(r), 0)
  for (const slot of [0, 1, 0] as const) {
    assert.equal(r.active, slot)
    assert.deepEqual(r.current!.target, apply(scramble.map(ganTurn)))
    assert.equal(r.current!.turns.length, 0)
    assert.equal(prepare(r), r)
    const other = slot === 0 ? 1 : 0
    assert.equal(turn(r, other, 'L').round, r)
    for (const [i, m] of inverse(scramble).entries()) {
      const { round, finished } = turn(r, slot, m, 50000 + i * 100)
      r = round
      if (i === 0) {
        assert.equal(r.preparing, other)
        assert.equal(prepare(r), r)
        r = receive(r, { kind: 'progress', cube: other, count: 5 }).round
        assert.equal(r.progress, 5)
        r = prepared(r, other)
        assert.ok(r.next)
      }
      if (i === 19) {
        assert.deepEqual(finished!.state, solved)
        assert.equal(duration(finished!), '1.90')
        assert.equal(finished!.turns.length, 20)
      } else assert.equal(finished, undefined)
    }
  }
  assert.equal(r.solved, 3)
})

test('Late and failed scrambles leave the current solve and timer intact', () => {
  let r = prepared(prepare(initial()), 0)
  for (const token of inverse(scramble)) r = turn(r, 0, token).round
  assert.equal(r.active, 1)
  assert.equal(r.solved, 1)
  assert.equal(r.current, null)
  assert.equal(turn(r, 1, 'B').round, r)
  assert.equal(prepared(r, 0), r)
  r = receive(r, { kind: 'blocked', cube: 1, reason: 'Check mount' }).round
  assert.equal(r.blocked, 'Check mount')
  assert.equal(prepare(r).preparing, 1)
  r = prepared(prepare(r), 1)
  assert.equal(r.blocked, '')
  r = turn(r, 1, 'R').round
  r = prepared(r, 0)
  r = turn(r, 0, 'R').round
  assert.equal(r.next, null)
  assert.ok(r.blocked)
  assert.equal(r.current!.turns.length, 1)
  assert.equal(prepare(r).preparing, 0)
})

test('Rotated handoffs are untimed, including a correction and a background scramble', () => {
  const plan = { target: ['R', 'F', "L'", 'U'], motors: ['R', 'F'], manual: ["L'", 'U'] }
  const done = (r: Round, cube: Slot) =>
    receive(r, { kind: 'prepared', cube, turns: ['L', 'F'], frame: 'DLFURB' }, plan).round
  let r = done(prepare(initial()), 0)
  assert.deepEqual(r.current!.setup, plan.manual)
  assert.deepEqual(r.current!.target, apply(plan.target))
  assert.deepEqual(r.current!.state, apply(plan.motors))
  for (const t of ['B', "B'", "R'", 'D']) {
    r = turn(r, 0, t).round
    assert.equal(r.preparing, null)
    assert.equal(r.current!.turns.length, 0)
    if (t === 'B') assert.deepEqual(r.current!.setup, ["B'", ...plan.manual])
  }
  assert.deepEqual(r.current!.state, r.current!.target)
  const solve = inverse(plan.target.map(ganTurn))
  r = turn(r, 0, solve[0], 100).round
  assert.equal(r.preparing, 1)
  r = done(r, 1)
  assert.deepEqual(r.next!.setup, plan.manual)
  for (const [i, t] of solve.slice(1).entries()) r = turn(r, 0, t, 200 + i * 100).round
  assert.equal(r.active, 1)
  assert.equal(r.solved, 1)
  assert.deepEqual(r.current!.setup, plan.manual)
  assert.equal(r.current!.turns.length, 0)
})
test('A partial or incorrect motor result cannot arm a solve', () => {
  const plan = { target: ['R', 'F'], motors: ['R'], manual: ['F'] }
  for (const turns of [[], ['F'], ['R', 'R']]) {
    const r = receive(
      prepare(initial()),
      { kind: 'prepared', cube: 0, frame: 'URFDLB', turns },
      plan
    ).round
    assert.ok(r.blocked)
    assert.equal(r.current, null)
  }
})

test('Rolling averages trim one fastest and one slowest, with ties and sub-second precision', () => {
  const attempt = (ms: number): Attempt => ({
    stage: 0,
    lesson: 0,
    start: solved,
    title: 'Solve',
    physical: true,
    turns: [
      { token: 'F', time: 500 },
      { token: 'B', time: 500 + ms }
    ]
  })
  const times = [100, 100, 130, 225, 4000].map(attempt)
  assert.equal(rollingAverage(times, 12), null)
  assert.equal(rollingAverage(times, 5), '0.15')
  assert.equal(rollingAverage([attempt(10000), ...times], 5), '0.15')
})

test('Ao100 uses the latest 100 times and drops five at each end, including ties', () => {
  const times = [...Array(5).fill(1), ...Array(90).fill(12345), ...Array(5).fill(90000)]
  assert.equal(rollingAverage(times.slice(1), 100), null)
  assert.equal(rollingAverage([99000, ...times], 100), '12.35')
})
