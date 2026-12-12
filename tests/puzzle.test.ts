import { newReview, reviewTurn } from '../src/lib/review.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  apply,
  camera,
  hiddenFaces,
  faces,
  ganTurn,
  inverse,
  move,
  reached,
  solved
} from '../src/lib/cube.ts'
import { mirrorLayout } from '../src/lib/mirrors.ts'
import { courses } from '../src/lib/lessons.ts'
import { newSession, nextTurn, duration } from '../src/lib/session.ts'
test('turns rotate the intended pieces, preserve centres and invert', () => {
  const tagged = solved.map((_, i) => i)
  for (const f of faces) {
    const after = move(tagged, f)
    assert.equal(after.filter((x, i) => x !== i).length, 20)
    for (let i = 4; i < 54; i += 9) assert.equal(after[i], i)
    assert.deepEqual(apply([f, f, f, f], tagged), tagged)
    assert.deepEqual(apply([f, f + "'"], tagged), tagged)
    assert.deepEqual(move(tagged, f + '2'), apply([f, f], tagged))
  }
  assert.equal(move(solved, 'U')[18], 1)
  assert.equal(move(solved, 'F')[9], 0)
  assert.equal(move(solved, 'R')[2], 2)
  assert.throws(() => move(solved, 'Q'))
})
test('GAN white-up frame translates both directions of all six faces', () => {
  assert.equal([...faces].map(ganTurn).join(''), 'DLFURB')
  for (const f of faces) assert.equal(ganTurn(ganTurn(f + "'")), f + "'")
})
for (const c of courses.flat()) {
  test(c.title + ' starts unsolved and accepts physical quarter turns', () => {
    const before = c.start.slice()
    assert.equal(reached(before, c.goal), false)
    if (c.goal === 'pair') assert.ok(reached(before, 'cross'))
    if (c.goal === 'edges') assert.ok(reached(before, 'pair'))
    if (c.goal === 'orient') assert.ok(reached(before, 'edges'))
    if (c.goal === 'corners') assert.ok(reached(before, 'orient'))
    if (c.goal === 'solve') assert.ok(reached(before, 'corners'))
    let session = newSession(c.start, c.goal)
    for (const token of c.moves.flatMap((t) => (t.endsWith('2') ? [t[0], t[0]] : [t]))) {
      assert.equal(session.done, false)
      session = nextTurn(session, token, session.turns.length * 120)
    }
    assert.ok(session.done)
    assert.deepEqual(c.start, before)
    assert.deepEqual(apply(inverse(c.moves), session.state), before)
  })
}
test('OLL starts with the advertised yellow edge and corner patterns', () => {
  // Read U from the back row to the front. Ignore corners during the first look.
  const yellow = (state: number[], positions: number[]) =>
    positions.map((i) => (state[i] === 0 ? 'Y' : '.')).join('')
  const edges = [1, 3, 5, 7] // back, left, right, front
  const corners = [0, 2, 6, 8] // back left, back right, front left, front right
  const oll = courses[2]
  assert.ok(oll.every((c) => !reached(c.start, 'orient')))
  assert.deepEqual(
    oll.slice(0, 3).map((c) => [c.title, yellow(c.start, edges)]),
    [
      ['Line', '.YY.'],
      ['L shape', 'YY..'],
      ['Dot', '....']
    ]
  )
  assert.deepEqual(
    oll.slice(3).map((c) => [c.title, yellow(c.start, edges), yellow(c.start, corners)]),
    [
      ['Sune', 'YYYY', '..Y.'],
      ['Anti-Sune', 'YYYY', '.Y..'],
      ['Headlights', 'YYYY', 'YY..'],
      ['Chameleon', 'YYYY', '.Y.Y'],
      ['Bow tie', 'YYYY', 'Y..Y'],
      ['Pi shape', 'YYYY', '....'],
      ['H shape', 'YYYY', '....']
    ]
  )
  // Pi and H differ only on the sides. Check the left and right headlights.
  assert.equal(yellow(oll[8].start, [36, 38, 9, 11]), 'YY..')
  assert.equal(yellow(oll[9].start, [36, 38, 9, 11]), 'YYYY')
})

test('PLL begins with an oriented top and the T and Y permutations', () => {
  assert.ok(courses[3].every((c) => reached(c.start, 'orient')))
  // Side rows in F, R, B, L order. T swaps opposite edges, Y swaps adjacent edges.
  const sideRows = (s: number[]) =>
    [2, 1, 5, 4].map((f) =>
      s
        .slice(f * 9, f * 9 + 3)
        .map((x) => faces[x])
        .join('')
    )
  assert.deepEqual(sideRows(courses[3][0].start), ['FFR', 'BLF', 'RBB', 'LRL'])
  assert.deepEqual(sideRows(courses[3][1].start), ['FFB', 'LRR', 'BLF', 'RBL'])
})

test('accept a different solution without completing unrelated layers', () => {
  const c = courses[0][0]
  let s = newSession(c.start, c.goal)
  for (const t of ['U', "F'", "F'"]) s = nextTurn(s, t, 0)
  assert.ok(s.done)
  assert.ok(!reached(s.state, 'pair'))
})
test('setup errors are corrected before the first timed turn, and completion freezes the result', () => {
  let s = newSession(solved, 'solve', ['F', 'R'])
  s = nextTurn(s, 'B', 0)
  assert.deepEqual(s.setup, ["B'", 'F', 'R'])
  for (const t of s.setup) s = nextTurn(s, t, 100)
  assert.deepEqual(s.turns, [])
  assert.deepEqual(s.setup, [])
  s = nextTurn(s, "R'", 1000)
  assert.equal(s.done, false)
  s = nextTurn(s, "F'", 2230)
  assert.equal(duration(s), '1.23')
  assert.equal(s.done, true)
  assert.equal(nextTurn(s, 'L', 2300), s)
})

test('mirrors cover occluded and edge-on stickers as the camera rotates', () => {
  const panels = (yaw: number, pitch: number) =>
    hiddenFaces(camera(yaw, pitch).eye)
      .map((f) => faces[f])
      .join('')
  assert.equal(panels(34, 27), 'LBD')
  assert.equal(panels(-34, 27), 'RBD')
  assert.equal(panels(214, -27), 'FRU')
  assert.equal(panels(0, 0), 'LRBUD')
  assert.equal(panels(34, 89), 'LFRBD')
})

test('reflections are reversed and sit beyond the left, back and bottom of the cube', () => {
  const { mirrors } = mirrorLayout(camera(45, 30))
  const [left, back, down] = mirrors
  assert.deepEqual(
    mirrors.map((m) => faces[m.face]),
    ['L', 'B', 'D']
  )
  // Left and Back both reverse the left-to-right order. Down reverses front-to-back.
  assert.ok(left.matrix[0] < 0 && back.matrix[0] < 0 && down.matrix[3] < 0)
  assert.ok(left.corners.every(([x]) => x < -2.12))
  assert.ok(back.corners.every(([x]) => x > 2.12))
  assert.ok(down.corners.every(([, y]) => y > 2.35))
})
test('mirrors retain their handedness and fit the viewport throughout a drag', () => {
  for (let yaw = 0; yaw < 360; yaw += 10)
    for (const pitch of [-89, -45, -10, 0, 10, 30, 70, 89]) {
      const { mirrors, viewBox } = mirrorLayout(camera(yaw, pitch))
      const [x, y, w, h] = viewBox.split(' ').map(Number)
      for (const {
        matrix: [a, b, c, d],
        corners
      } of mirrors) {
        assert.ok(a * d - b * c < -0.15)
        assert.ok(corners.every(([u, v]) => u > x && u < x + w && v > y && v < y + h))
      }
    }
})

test('review follows all 24 algorithms with either direction of half turn', () => {
  for (const { title, moves, start } of courses.flat()) {
    for (const prime of ['', "'"]) {
      let review = newReview(start)
      let state = start
      for (const [i, m] of moves.entries()) {
        assert.notEqual(m, 'D2', 'D2 is reserved for review reset')
        if (m.endsWith('2')) {
          review = reviewTurn(review, moves, m[0] + prime)
          assert.equal(review.cursor, i)
          assert.equal(review.half, m[0] + prime)
          assert.deepEqual(review.state, move(state, m[0] + prime))
        }
        review = reviewTurn(review, moves, m.endsWith('2') ? m[0] + prime : m)
        state = move(state, m)
        assert.equal(review.cursor, i + 1, title)
        assert.equal(review.half, '')
        assert.deepEqual(review.state, state)
        assert.deepEqual(review.undo, [])
      }
      assert.deepEqual(reviewTurn(review, moves, 'U').state, state)
      const down = 'D' + prime
      assert.deepEqual(reviewTurn(reviewTurn(review, moves, down), moves, down), newReview(start))
    }
  }
})
test('review corrects off-sequence turns without losing partial or completed moves', () => {
  const { start, moves } = courses[0][0]
  let r = newReview(start)
  const turn = (m: string) => (r = reviewTurn(r, moves, m))
  turn('U')
  turn("F'")
  turn('R')
  turn("U'")
  assert.deepEqual(r.undo, ["R'", 'U'])
  assert.equal(r.cursor, 1)
  assert.deepEqual(r.state, apply(['U', "F'", 'R', "U'"], start))
  turn('U')
  turn("R'")
  assert.deepEqual(r.undo, [])
  assert.equal(r.half, "F'")
  turn('F')
  assert.equal(r.half, '')
  assert.equal(r.cursor, 1)
  assert.deepEqual(r.state, move(start, 'U'))
  turn('F')
  turn('D')
  turn('D')
  assert.deepEqual(r, newReview(start))
})

import { analyse, cfop, matches, methodError, readMethod, roux, blank } from '../src/lib/method.ts'
test('CFOP stage masks match the trainer goals in the fixed frame', () => {
  const goals = ['cross', 'pair', 'orient', 'solve'] as const
  for (const state of [solved, ...courses.flat().map((l) => l.start), apply(['D']), apply(['U', 'R'])]) {
    cfop.stages.forEach((s, i) => assert.equal(matches(state, s), reached(state, goals[i])))
  }
})
test('Roux recognizes a left block, both blocks and CMLL up to a U adjustment', () => {
  assert.deepEqual(
    roux.stages.map((s) => matches(move(solved, 'R'), s)),
    [true, false, false, false]
  )
  assert.deepEqual(
    roux.stages.map((s) => matches(move(solved, 'U'), s)),
    [true, true, true, false]
  )
  assert.deepEqual(
    roux.stages.map((s) => matches(courses[2][3].start, s)),
    [true, true, false, false]
  )
})
test('Boundaries count each turn and interval once, including skips', () => {
  const start = apply(['U', 'R', 'R'])
  const turns = [
    { token: 'R', time: 100 },
    { token: 'R', time: 310 },
    { token: "U'", time: 800 }
  ]
  const result = analyse(cfop, start, turns)
  assert.deepEqual(
    result.map((r) => [r.status, r.count, r.ms, r.end]),
    [
      ['complete', 2, 210, 2],
      ['skip', 0, 0, 2],
      ['skip', 0, 0, 2],
      ['complete', 1, 490, 3]
    ]
  )
  assert.deepEqual(
    analyse(roux, start, turns).map((r) => r.status),
    ['start', 'complete', 'skip', 'complete']
  )
  assert.deepEqual(
    analyse(cfop, start, turns.slice(0, 1)).map((r) => r.status),
    ['partial']
  )
  assert.deepEqual(analyse(cfop, start, turns.slice(0, 2)).at(-1)?.status, 'pending')
})
test('Method snapshots reject blank targets, duplicate names and incomplete finish stages', () => {
  const m = readMethod(cfop)
  assert.equal(methodError(m), '')
  m.stages[0].mask = blank
  assert.throws(() => readMethod(m))
  m.stages[0] = m.stages[1]
  assert.throws(() => readMethod(m))
  m.stages.shift()
  m.stages.pop()
  assert.throws(() => readMethod(m))
  assert.equal(methodError(cfop), '')
})
