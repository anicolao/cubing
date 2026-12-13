import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, move, solved, faces } from '../src/lib/cube.ts'
import {
  cfop,
  roux,
  moveNames,
  analyseInFrame,
  frame,
  frameChoices,
  readMethod,
  matches,
  allowedMoves,
  splitSearch,
  type Stage
} from '../src/lib/method.ts'
import { compare } from '../src/lib/optimizer.ts'
import { pace } from '../src/lib/pace.ts'
import { blueBlock } from './roux.ts'
import { courses } from '../src/lib/lessons.ts'

const timed = (s: string) => s.split(' ').map((token, i) => ({ token, time: i * 100 }))
const restrict = (tokens: string, goal = cfop.stages[3]) => ({
  ...goal,
  allowed: moveNames.map((m) => (tokens.split(' ').includes(m) ? '1' : '0')).join('')
})
function request(start: number[], goal: Stage, input = "R'") {
  const actual = timed(input)
  return { start, goal, up: 'U', actual, ms: actual.at(-1)!.time, history: [actual] }
}

test('Blue cross takes ten recorded face moves and has a six-move optimum', () => {
  const start = apply("F' B' U' R' D U' B' D' R' B U' R' B F R B F' L U' R".split(' '))
  const actual = timed("R R' F F' U R' B B U U B U U")
  const a = analyseInFrame(cfop, start, actual, 'auto')
  assert.equal(a.down, 'B')
  assert.equal(a.up, 'F')
  assert.equal(a.rows[0].count, 13)
  const goal = a.method.stages[0]
  const result = compare(splitSearch(start, actual, a.rows[0], goal, a.up, [actual]))
  assert.equal(result.original.length, 10)
  assert.equal(result.status, 'shortest')
  assert.equal(result.alternative?.length, 6)
  assert.equal(result.estimate, 500)
  const end = apply(result.alternative!, start)
  assert.ok(matches(end, goal))
  assert.notDeepEqual(end, apply(result.original, start))
  assert.equal(analyseInFrame(cfop, start, actual, 'D').down, 'D')
  for (const face of faces) {
    const oriented = frame(cfop, face)
    const cross = oriented.method.stages[0]
    assert.ok(matches(move(solved, oriented.up), cross))
    assert.ok(!matches(move(solved, face), cross))
  }
})

test('A later split starts at the actual preceding boundary and includes its incoming interval', () => {
  const start = apply(['U', 'R2'])
  const turns = timed('R R U U U')
  const a = analyseInFrame(cfop, start, turns, 'D')
  const req = splitSearch(start, turns, a.rows[3], a.method.stages[3], a.up, [turns])
  assert.deepEqual(req.start, move(solved, 'U'))
  assert.equal(req.previous, turns[1])
  assert.deepEqual(req.actual, turns.slice(2))
  const result = compare(req)
  assert.deepEqual(result.alternative, ["U'"])
  assert.equal(result.estimate, 100)
})

test('One-way moves reverse only during backward expansion, and unreachable is distinct from a limit', () => {
  const start = move(solved, 'R')
  const req = request(start, restrict('R'))
  const result = compare(req)
  assert.deepEqual(result.alternative, ['R', 'R', 'R'])
  assert.deepEqual(result.outside, ["R'"])
  assert.equal(result.estimate, null)
  assert.equal(compare(request(start, restrict('U'))).status, 'unreachable')
  const capped = compare(request(start, cfop.stages[3], "R'"), 1)
  assert.equal(capped.status, 'shortest')
  const limit = compare(request(apply(['R', 'F', 'B']), cfop.stages[3], "B' F' R'"), 1)
  assert.equal(limit.status, 'limit')
  assert.equal(limit.alternative, null)
})

test('Legacy methods and stage restrictions round-trip independently, including the final stage', () => {
  assert.deepEqual(readMethod(cfop), cfop)
  assert.equal(allowedMoves(cfop.stages[3]).length, 18)
  const method = readMethod(cfop)
  method.stages[3] = restrict("U R' F2")
  assert.deepEqual(allowedMoves(readMethod(method).stages[3]), ['U', "R'", 'F2'])
  for (const bad of ['0'.repeat(18), '1'.repeat(17), 'x'.repeat(18)]) {
    method.stages[3].allowed = bad
    assert.throws(() => readMethod(method))
  }
})

test('Personal intervals pick the quicker of opposite-face orderings and can predict a slower shorter route', () => {
  const actual = timed("L' R'")
  const history = Array.from({ length: 12 }, () => [
    { token: "L'", time: 0 },
    { token: "R'", time: 400 },
    { token: "L'", time: 440 }
  ])
  const result = compare({ ...request(apply(['L', 'R']), cfop.stages[3], "L' R'"), history })
  assert.deepEqual(result.alternative, ["R'", "L'"])
  assert.ok(result.estimate! < 100)
  const reverseHistory = history.map((turns) =>
    turns.map((t) => ({ ...t, token: t.token === "L'" ? "R'" : "L'" }))
  )
  const detour = compare({
    ...request(apply(['L', 'R']), cfop.stages[3], "F F' R' L'"),
    history: reverseHistory
  })
  assert.deepEqual(detour.alternative, ["L'", "R'"])
  const model = pace(history, timed("R' L' L'"), undefined, 200)
  assert.ok(model.estimate(["L'", "R'"])! > 200)
  assert.equal(pace([], actual, undefined, 0).estimate(['U']), null)
  const prime = compare(request(move(solved, 'F2'), cfop.stages[3], "F' F'"))
  assert.equal(prime.estimate, 100)
})

test('Pruned search agrees with exhaustive facelet BFS for partial masks, AUF and directed moves', () => {
  const single = {
    ...cfop.stages[0],
    mask: solved.map((_, i) => (i === 0 || i === 3 ? '1' : '0')).join('')
  }
  const goals = [single, roux.stages[2], cfop.stages[0], cfop.stages[2], cfop.stages[3]]
  const starts = ['U R F', 'R U R', 'F R U', 'F F R', 'U R R', 'R F F']
  for (const raw of goals) {
    const goal = restrict("R' F' U'", raw)
    for (const scramble of starts) {
      const start = apply(scramble.split(' '))
      let layer = [start],
        depth = 0
      while (!layer.some((s) => matches(s, goal)) && depth < 4) {
        layer = layer.flatMap((state) => allowedMoves(goal).map((token) => move(state, token)))
        depth++
      }
      assert.ok(depth <= 3)
      const result = compare(request(start, goal), 1000)
      assert.equal(result.status, 'shortest')
      assert.equal(result.alternative?.length, depth)
      assert.ok(result.alternative?.every((m) => allowedMoves(goal).includes(m)))
      assert.ok(matches(apply(result.alternative!, start), goal))
    }
  }
})

test('The OLL target preserves F2L while ignoring last-layer permutation', () => {
  const lesson = courses[2].find((l) => l.title === 'Chameleon')!
  const req = request(lesson.start, cfop.stages[2], lesson.moves.join(' '))
  const result = compare(req)
  assert.equal(result.alternative?.length, 8)
  assert.ok(matches(apply(result.alternative!, lesson.start), req.goal))
})

test('Cross tables are reused across scrambles and kept separate for different move sets and AUF', () => {
  const cross = cfop.stages[0]
  const first = compare(request(move(solved, 'F'), cross))
  const next = compare(request(move(solved, 'R'), cross))
  assert.deepEqual(first.alternative, ["F'"])
  assert.deepEqual(next.alternative, ["R'"])
  assert.equal(next.stats.hits, 1)
  assert.equal(next.stats.states, 0)
  const directed = restrict('R', cross)
  const restricted = compare(request(move(solved, 'R'), directed))
  assert.deepEqual(restricted.alternative, ['R', 'R', 'R'])
  assert.equal(restricted.stats.builds, 1)
  const adjusted = compare({ ...request(apply(['D', 'R']), { ...directed, auf: true }), up: 'D' })
  assert.deepEqual(adjusted.alternative, ['R', 'R', 'R'])
  assert.equal(adjusted.stats.builds, 1)
  assert.equal(compare(request(apply(['D', 'R']), directed)).status, 'unreachable')
})

test('A budget interruption only reports fully ruled-out depths', () => {
  const req = request(apply(['R', 'U']), cfop.stages[3])
  const depths: number[] = []
  const limited = compare(req, 1, (depth) => depths.push(depth))
  assert.equal(limited.status, 'limit')
  assert.equal(limited.depth, 1)
  assert.deepEqual(depths, [1])
  assert.equal(limited.alternative, null)
  assert.equal(compare(req, 2).alternative?.length, 2)
})

test('Y permutation is solved beyond the former twelve-move frontier', () => {
  const lesson = courses[3].find((l) => l.title === 'Diagonal corners')!
  const req = request(lesson.start, cfop.stages[3], lesson.moves.join(' '))
  const depths: number[] = []
  const result = compare(req, undefined, (d) => depths.push(d))
  assert.equal(result.status, 'shortest')
  assert.equal(depths.at(-1), 12)
  assert.equal(result.alternative?.length, 13)
  assert.deepEqual(apply(result.alternative!, req.start), solved)
})

test('The first Roux block sets the frame for both blocks, CMLL with AUF and LSE in all 24 grips', () => {
  // Generate whole-cube rotations independently of the analyser.
  const grips = new Set([faces])
  for (const grip of grips) {
    for (const rotation of ['BRUFLD', 'UBRDFL']) {
      grips.add([...grip].map((f) => rotation[faces.indexOf(f)]).join(''))
    }
  }
  assert.equal(grips.size, 24)
  assert.equal(new Set(frameChoices(roux)).size, 24)
  for (const grip of grips) {
    const map = (f: string) => grip[faces.indexOf(f)]
    const { start, turns } = blueBlock(map)
    const a = analyseInFrame(roux, start, turns, 'auto')
    assert.equal(a.code, map('B') + map('D'))
    assert.equal(a.up, map('U'))
    assert.deepEqual(
      a.rows.map((r) => r.end),
      [4, 7, 16, 29]
    )
    assert.deepEqual(
      a.rows.map((r) => r.ms),
      [600, 600, 1800, 2600]
    )
    assert.equal(a.method.stages[3].mask, roux.stages[3].mask)
  }
})

test('Revisiting all four short Roux splits reuses their pruning tables', () => {
  const { start, turns } = blueBlock()
  const a = analyseInFrame(roux, start, turns, 'auto')
  const splits = a.rows.map((row, i) =>
    splitSearch(start, turns, row, a.method.stages[i], a.up, [turns])
  )
  const first = splits.map((req) => compare(req))
  assert.deepEqual(
    first.map((r) => r.alternative?.length),
    [4, 3, 7, 6]
  )
  for (const [i, req] of splits.entries()) {
    const next = compare(req)
    assert.equal(next.stats.builds, 0)
    assert.deepEqual(next.alternative, first[i].alternative)
    assert.ok(matches(apply(next.alternative!, req.start), req.goal, req.up))
  }
})

test('Roux comparison uses the detected block and preserves custom allowed moves and manual overrides', () => {
  const { start, turns } = blueBlock()
  const custom = readMethod(roux)
  custom.stages[0] = restrict('B L F D', { ...custom.stages[0], name: 'My block' })
  const a = analyseInFrame(custom, start, turns, 'auto')
  const goal = a.method.stages[0]
  assert.equal(a.code, 'BD')
  assert.equal(a.rows[0].name, 'My block')
  assert.equal(goal.allowed, custom.stages[0].allowed)
  assert.equal(analyseInFrame(custom, start, turns, 'LD').rows[0].end, 27)
  assert.equal(analyseInFrame(custom, start, turns, 'BD').rows[0].end, 4)
  const r = compare(splitSearch(start, turns, a.rows[0], goal, a.up, [turns]))
  assert.equal(r.status, 'shortest')
  assert.ok(r.alternative!.every((t) => allowedMoves(goal).includes(t)))
  assert.ok(matches(apply(r.alternative!, start), goal))
  assert.ok(!matches(apply(r.original, start), roux.stages[0]))
})
