import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  apply,
  faceMoves,
  inverse,
  inverseTurn,
  move,
  moveNames,
  pieces,
  solved
} from '../src/lib/cube.ts'
import {
  adjustments,
  countedMoves,
  lessonConstraints,
  lessonFocus,
  spacedRoutes,
  remapPreferences,
  movesFrom,
  resolve,
  satisfies,
  trainingStart,
  withinSpacedLimit,
  type Lesson
} from '../src/lib/book.ts'
import { answersFor, drillTurn, matches, listed, matchedAnswer } from '../src/lib/spaced.ts'
import { quarters } from '../src/lib/sequence.ts'
import { bundled } from '../src/lib/lessons.ts'
import { mixedLabels } from '../src/lib/facelets.ts'
import { validate } from '../src/lib/validateBook.ts'
import { routePicks } from '../src/lib/training/routePicks.ts'
import { newReview } from '../src/lib/review.ts'

const book = bundled.find((b) => b.id === 'alex-f2l')!
const cases = resolve(book).courses.flat()
const faces = ['R', 'F', 'U'].flatMap(faceMoves)
const project = (s: number[]) => s.map((v, i) => (pieces[i].some((j) => s[j] === 0) ? -1 : v))
const turns = (moves: string[]) => quarters(moves).map((token, time) => ({ token, time }))
const length = (moves: string[]) => moves.length - Number(moves[0][0] === 'U')

test('The F2L benchmarks are shortest across all six faces with free initial U alignment', () => {
  // Store the first four layers from solved once. Last-layer cubies are interchangeable.
  const key = (s: number[]) => String.fromCharCode(...s)
  let layer = [project(solved)]
  const distance = new Map([[key(layer[0]), 0]])
  for (let depth = 1; depth <= 4; depth++) {
    const next = []
    for (const s of layer)
      for (const t of moveNames) {
        const state = move(s, t)
        const k = key(state)
        if (distance.has(k)) continue
        distance.set(k, depth)
        next.push(state)
      }
    layer = next
  }
  // Every state closer than four turns is already in the table. Beyond that
  // the first intersection at each increasing forward depth is optimal.
  function intersects(s: number[], depth: number, last: string): boolean {
    if (!depth) return distance.has(key(s))
    return moveNames.some((t) => t[0] !== last && intersects(move(s, t), depth - 1, t[0]))
  }
  for (const c of cases) {
    const starts = adjustments('U').map((t) => project(t ? move(c.start, t) : c.start))
    let best = Math.min(...starts.map((s) => distance.get(key(s)) ?? Infinity))
    for (let d = 1; d <= 5 && !Number.isFinite(best); d++)
      if (starts.some((s) => intersects(s, d, 'U'))) best = 4 + d
    assert.equal(c.optimalMoves, best, c.id)
  }
})

// Work backwards from each allowed finish, then meet the prefix search in
// the middle. The state includes the next face so the two halves cannot
// collapse into a different finish at the join.
test('Picks cover the shortest R/F/U insert finish and every short R/U case', () => {
  function minimum(turns: string[], finishes: string[][], depth: number) {
    const tails = new Map<string, number>()
    const key = (s: number[], face: string) => face + String.fromCharCode(...s)
    function back(s: number[], first: string, n: number) {
      const k = key(s, first)
      if ((tails.get(k) ?? Infinity) <= n) return
      tails.set(k, n)
      if (n < depth)
        for (const t of turns) {
          if (t[0] !== first) back(move(s, inverseTurn(t)), t[0], n + 1)
        }
    }
    for (const m of finishes) back(apply(inverse(m), project(solved)), m[0]?.[0] ?? '', m.length)
    return (c: Lesson, max: number) => {
      let best = Infinity
      function visit(s: number[], last: string, n: number) {
        for (const face of ['', 'U', 'R', 'F']) {
          if (face === last) continue
          const d = tails.get(key(s, face))
          if (d !== undefined) best = Math.min(best, n + d)
        }
        if (n < max - depth && n < best)
          for (const t of turns) {
            if (t[0] !== last) visit(move(s, t), t[0], n + 1)
          }
      }
      for (const u of adjustments('U')) visit(project(u ? move(c.start, u) : c.start), 'U', 0)
      return best
    }
  }
  const finishes = ['R', "F'"].flatMap((t) => faceMoves('U').map((u) => [t, u, inverseTurn(t)]))
  const insert = minimum(faces, finishes, 7)
  const right = minimum(['R', 'U'].flatMap(faceMoves), [[]], 6)
  for (const c of cases) {
    const picks = [...routePicks(c).keys()]
    assert.equal(picks[0], c.moves)
    const shortest = (filter: (m: string[]) => boolean) =>
      Math.min(...picks.filter(filter).map((m) => countedMoves(m, 'U')))
    assert.equal(
      shortest((m) => finishes.some((f) => m.slice(-3).join() === f.join())),
      insert(c, 11),
      c.id
    )
    assert.equal(
      shortest((m) => m.every((t) => 'RU'.includes(t[0]))),
      right(c, 12),
      c.id
    )
  }
})

// Search only for audit purposes. At runtime the course lists each permitted answer.
// Keep different paths into the same position because we are grading the moves.
function audit(c: Lesson) {
  const longest = Math.max(...listed(c).map(length))
  // One trigger, two triggers plus adjustments, or three triggers with two joins.
  const limit = longest <= 3 ? 3 : longest <= 8 ? 8 : 11
  const half = Math.floor((limit - 3) / 2)
  const tails = new Map<string, string[][]>()
  function backward(s: number[], tail: string[]) {
    const key = s.join()
    const paths = tails.get(key) ?? []
    paths.push(tail)
    tails.set(key, paths)
    if (tail.length === limit - half) return
    for (const t of faces) {
      if (t[0] === tail[0][0]) continue
      backward(move(s, inverseTurn(t)), [t, ...tail])
    }
  }
  for (const open of ['R', "F'"]) {
    // Search the folded form so a setup ending with R2 followed by R
    // costs one turn (R′) at the join. F2 followed by F′ works likewise.
    for (const first of faceMoves(open[0])) {
      const finish = [first, 'U2', inverseTurn(open)]
      backward(apply(inverse(finish), project(solved)), finish)
    }
  }
  const results = new Map<string, string[]>()
  function record(moves: string[]) {
    const body = moves.slice(moves.length - length(moves)).join(' ')
    if (results.has(body)) return
    let state = c.start
    const done = (s: number[]) => satisfies(s, c.target!)
    for (const t of moves) {
      if (done(state)) return
      if (t.endsWith('2') && [t[0], t[0] + "'"].some((q) => done(move(state, q)))) return
      state = move(state, t)
    }
    assert.ok(done(state), c.id + ' ' + body)
    results.set(body, moves)
  }
  function forward(s: number[], prefix: string[], depth: number) {
    for (const tail of tails.get(s.join()) ?? []) {
      if (tail[0][0] === (prefix.at(-1)?.[0] ?? 'U')) continue
      const moves = [...prefix, ...tail]
      record(moves)
      const last = moves.at(-1)!
      if (moves.at(-3) === last) {
        // Also accept executing the setup and insert separately. The
        // R R and F′ F′ forms already match the folded R2 and F2.
        record([...moves.slice(0, -3), last[0] + '2', inverseTurn(last), 'U2', last])
      }
    }
    if (depth === half) return
    for (const t of faces) {
      if (t[0] === (prefix.at(-1)?.[0] ?? 'U')) continue
      forward(move(s, t), [...prefix, t], depth + 1)
    }
  }
  for (const u of adjustments('U')) {
    forward(project(u ? move(c.start, u) : c.start), u ? [u] : [], 0)
  }
  return [...results.values()].sort((a, b) => length(a) - length(b))
}

test('All 41 cases accept efficient U2 finishes and reject overlong ones, including compressed joins', () => {
  assert.equal(cases.length, 41)
  for (const c of cases) {
    for (const moves of audit(c)) {
      const extra = length(moves) - c.optimalMoves!
      assert.equal(
        !!matchedAnswer(c, c.start, turns(moves)),
        extra <= 2 || (extra === 3 && moves.every((t) => 'RU'.includes(t[0]))),
        c.id + ' ' + moves.join(' ')
      )
    }
  }
})

test('All eligible teaching routes work from every U angle, with shuffled stickers and either half-turn direction', () => {
  validate(book)
  for (const c of cases) {
    const mask = lessonConstraints(c, book.method, lessonFocus(c, book.method))
    const shuffled = mixedLabels(mask, () => 0.43)
    for (let i = 0; i < 4; i++) {
      for (const background of [undefined, shuffled]) {
        const start = trainingStart(c, () => i / 4, background)
        if (background)
          assert.notDeepEqual(
            start,
            trainingStart(c, () => i / 4),
            c.id
          )
        const accepted = answersFor(c, start)
        for (const written of spacedRoutes(c)) {
          const solution = movesFrom(c, start, written)
          const label = c.id + ' ' + solution.join(' ')
          assert.ok(satisfies(apply(solution, start), c.target!), label)
          for (const suffix of ['', "'"]) {
            const played = solution.flatMap((t) =>
              t.endsWith('2') ? [t[0] + suffix, t[0] + suffix] : [t]
            )
            const events = played.map((token, time) => ({ token, time }))
            assert.ok(
              accepted.some((a) => matches(a, events, c.freeFace)),
              label
            )
            const review = played.reduce((r, t) => drillTurn(r, solution, t, c), newReview(start))
            assert.deepEqual(review.undo, [], label)
            assert.equal(review.cursor, solution.length, label)
          }
        }
      }
    }
  }
})

test('Only R/U earns a third move. A long preferred demonstration never becomes a Spaced hint', () => {
  const c = cases.find((c) => c.id === 'case-15m')!
  assert.equal(c.optimalMoves, 7)
  assert.equal(countedMoves(c.moves, 'U'), 7)
  const long = "R2 U R' U R U2 R2 R U' R'".split(' ')
  assert.equal(countedMoves(long, 'U'), 10)
  assert.ok(matchedAnswer(c, c.start, turns(long)))
  const mirror = cases.find((c) => c.id === 'case-15')!
  const front = "F2 U' F U' F' U2 F2 F' U F".split(' ')
  assert.ok(satisfies(apply(front, mirror.start), mirror.target!))
  assert.equal(matchedAnswer(mirror, mirror.start, turns(front)), undefined)
  const index = listed(cases.find((c) => c.id === 'case-5')!).findIndex(
    (m) => m.join(' ') === "R U R' U' R U R' U' R U R'"
  )
  const five = resolve(book, { 'case-5': index })
    .courses.flat()
    .find((c) => c.id === 'case-5')!
  assert.equal(countedMoves(five.moves, 'U'), 11)
  assert.equal(matchedAnswer(five, five.start, turns(five.moves)), undefined)
  assert.equal(countedMoves(answersFor(five, five.start)[0], 'U'), 7)
  assert.ok(answersFor(five, five.start).every((m) => withinSpacedLimit(five, m)))
})

test('9 and 9m teach the two U2 triggers first and reject detours', () => {
  for (const [id, route] of [
    ['case-9m', "R U2 R' F' U2 F"],
    ['case-9', "F' U2 F R U2 R'"]
  ]) {
    const c = cases.find((x) => x.id === id)!
    const moves = route.split(' ')
    assert.deepEqual(c.moves, moves)
    assert.deepEqual(matchedAnswer(c, c.start, turns(moves)), moves)
    assert.equal(matchedAnswer(c, c.start, turns(['L', "L'", ...moves])), undefined)
  }
  const c = cases.find((x) => x.id === 'case-9m')!
  const other = "F' U F2 R' F' R".split(' ')
  assert.ok(satisfies(apply(other, c.start), c.target!))
  assert.equal(matchedAnswer(c, c.start, turns(other)), undefined)
})

test('Old course copies expose former extra answers for editing and validate them', () => {
  const clone = structuredClone(book)
  const c = clone.chapters.flatMap((ch) => ch.steps).find((c) => c.id === 'case-9m')!
  const extra = c.alternatives!.pop()!
  Object.assign(c, { spacedOnly: [extra] })
  validate(clone)
  assert.ok(!('spacedOnly' in c))
  assert.deepEqual(c.alternatives!.at(-1), extra)
  c.alternatives!.push(['X'])
  assert.throws(() => validate(clone), /Enter moves/)
  c.alternatives!.pop()
  c.alternatives!.push(['R'])
  assert.throws(() => validate(clone), /does not reach/)
  c.alternatives!.pop()
  c.alternatives!.push([...c.moves, 'U'])
  assert.throws(() => validate(clone), /before the last move/)
})

test('An explicitly selected rotated demo follows its moves when the menu changes', () => {
  const from = structuredClone(book)
  const c = from.chapters[5].steps[2]
  c.alternatives = [c.moves]
  c.moves = ['R', 'U', "R'"]
  const prefs = remapPreferences(from, book, { [c.id]: 2 })
  const chosen = resolve(book, prefs).courses[5][2]
  assert.deepEqual(chosen.moves, c.alternatives[0])
  assert.equal(chosen.rotated, true)
  assert.deepEqual(remapPreferences(from, book, {}), {})
})
