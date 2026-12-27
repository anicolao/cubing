import { initial, change, project } from '../src/lib/room.ts'
import { quarters } from '../src/lib/sequence.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, inverse, pieceSlots, reached, solved, stickers } from '../src/lib/cube.ts'
import source from '../src/lib/fridrich.json' with { type: 'json' }
import {
  crossDown,
  examples,
  extraction,
  mirrors,
  numbered,
  recognitionSet,
  reflect
} from '../src/lib/fridrich.ts'
import { yPrime } from '../src/lib/grip.ts'
import { viewState } from '../src/lib/phase.ts'
import { newReview } from '../src/lib/review.ts'
import {
  demonstrations,
  freeOpening,
  pairCheckpoints,
  spacedRoutes,
  countedMoves,
  withinSpacedLimit,
  movesFrom,
  resolve,
  reviewIndex,
  satisfies,
  trainingStart
} from '../src/lib/book.ts'
import { validate } from '../src/lib/validateBook.ts'
import { basics, bundled, courses } from '../src/lib/lessons.ts'
import { algorithmSets, listed, matches, matchedAnswer, drillTurn } from '../src/lib/spaced.ts'
import last from '../data/fridrich-last-layer.json' with { type: 'json' }

// Compare just the stickers on the target pair, ignoring AUF and the last layer.
function key(start: number[]) {
  return [[], ['U'], ['U2'], ["U'"]]
    .map((turns) => {
      const state = apply(turns, start)
      return pieceSlots
        .filter((slot) =>
          ['12', '123'].includes(
            slot
              .map((i) => state[i])
              .sort()
              .join('')
          )
        )
        .flatMap((slot) => slot.map((i) => i + '=' + state[i]))
        .join(',')
    })
    .sort()[0]
}
test('all numbered solutions preserve the three other slots, including both alternatives', () => {
  assert.deepEqual(courses[1].slice(0, 4), basics[1])
  assert.equal(courses[1].length, 54)
  assert.equal(new Set(courses.flat().map((c) => c.title)).size, 74)
  const ids = Array.from({ length: 22 }, (_, i) => String(i + 1)).flatMap((n) =>
    ['5', '14'].includes(n) ? [n + 'a', n + 'b'] : [n]
  )
  assert.deepEqual(
    numbered.map((c) => c.title.split(' ')[1]),
    ids
  )
  assert.equal(extraction, "F' U F")
  assert.deepEqual(crossDown(source.pairs[11]), ["R'", 'F', 'R', "F'"])
  for (const c of [...numbered, ...mirrors]) {
    for (const [
      i,
      {
        pos: [x, y, z]
      }
    ] of stickers.entries()) {
      if (y < 1 && (x !== 1 || z !== 1)) assert.equal(c.start[i], solved[i], c.title)
    }
    assert.deepEqual(apply(c.moves, c.start), solved)
    assert.deepEqual(reflect(reflect(c.moves)), c.moves)
  }
  for (const id of ['5', '14']) {
    const i = ids.indexOf(id + 'a')
    assert.equal(key(numbered[i].start), key(numbered[i + 1].start))
    assert.notDeepEqual(numbered[i].moves, numbered[i + 1].moves)
  }
})
test('Full F2L covers every reflection once per position with the old sets in place', () => {
  assert.equal(algorithmSets[1].cases, basics[1])
  assert.equal(algorithmSets[4].name, 'Triggers')
  assert.equal(algorithmSets[5].cases, recognitionSet)
  const keys = new Set(recognitionSet.map((c) => key(c.start)))
  assert.equal(keys.size, 41)
  assert.equal(recognitionSet.length, 41)
  for (const c of numbered) assert.ok(keys.has(key(apply(inverse(reflect(c.moves))))))
})
test('all seven examples start after the published cross and mark only our continuations', () => {
  assert.deepEqual(
    examples.map((c) => c.route.clips.filter((b) => b.added).length),
    [0, 0, 0, 2, 2, 1, 0]
  )
  let index = 0
  for (const { cross, routes } of source.paths) {
    const start = apply((source.scramble + ' ' + cross).split(' '))
    for (const blocks of routes) {
      const c = examples[index++]
      assert.deepEqual(c.start, start)
      assert.ok(reached(start, 'cross'))
      assert.equal(c.route.clips.length, 4)
      assert.deepEqual(
        c.route.clips
          .filter((b) => !b.added)
          .map(({ at, length }) => c.moves.slice(at, at + length).join(' ')),
        blocks
      )
      assert.ok(reached(apply(c.moves, start), 'pair'))
    }
  }
})
const setup = (alg: string) => apply(inverse(alg.split(' ')))
test('the OLL table leaves F2L intact and groups solutions by yellow stickers', () => {
  const rows = Object.values(last.oll)
  assert.equal(rows.length, 40)
  assert.equal(rows.flat().length, 81)
  const mask = (alg: string) =>
    setup(alg)
      .map((x) => Number(x === 0))
      .join('')
  for (const row of rows) {
    for (const alg of row) {
      assert.ok(reached(setup(alg), 'pair'))
      assert.ok(!reached(setup(alg), 'orient'))
      assert.equal(mask(alg), mask(row[0]))
    }
  }
  assert.equal(new Set(rows.map((row) => mask(row[0]))).size, 40)
})
test('the PLL variants agree up to final U alignment, with the suspect Z line isolated', () => {
  assert.equal(Object.keys(last.pll).length, 13)
  assert.equal(Object.values(last.pll).flat().length, 30)
  for (const [name, row] of Object.entries(last.pll)) {
    const start = setup(row[0])
    assert.ok(!reached(start, 'solve'))
    for (const [i, alg] of row.entries()) {
      assert.ok(reached(setup(alg), 'orient'))
      const end = apply(alg.split(' '), start)
      assert.deepEqual(end, name === 'N' && i > 0 ? apply(['U2']) : solved)
    }
  }
  assert.equal(last.unverified.Z.length, 1)
  assert.ok(!reached(setup(last.unverified.Z[0]), 'pair'))
})

test('the shared board accepts the written D2, then allows a D2 restart', () => {
  const c = examples[0]
  let board = initial(1, courses[1].indexOf(c))
  for (const turn of quarters(c.moves)) board = change(board, { turn })
  assert.equal(project(board).done, true)
  assert.equal(board.round, 0)
  board = change(change(board, { turn: "D'" }), { turn: "D'" })
  assert.equal(board.round, 1)
  assert.deepEqual(project(board).state, c.start)
})

test("Alex's F2L introduces each position once in cumulative mirror groups", () => {
  const book = bundled.find((b) => b.id === 'alex-f2l')!
  validate(book)
  const { courses, sets } = resolve(book)
  const cases = courses.flat()
  const expected = new Map(
    recognitionSet.map((c) => [
      c.title.split(' ·')[0].slice(4).replace('a', '').replace(' mirror', 'm'),
      key(c.start)
    ])
  )
  assert.equal(sets.length, 22)
  assert.deepEqual(
    sets[0].cases.map((c) => c.moves.join(' ')),
    ["R U R'", "F' U' F"]
  )
  let seen = 0
  const body = (m: string[]) => (m[0][0] === 'U' ? m.slice(1) : m)
  assert.deepEqual(
    courses.map((c) => c.length),
    [4, 8, 10, 6, 5, 8]
  )
  assert.deepEqual(
    courses[0].map((c) => c.title.split(' · ')[1]),
    ['Right Join', 'Front Join', 'Right Insert', 'Front Insert']
  )
  for (const [i, chapter] of courses.entries()) {
    let size = 0
    for (const c of chapter) {
      const length = c.moves.length - Number(c.moves[0][0] === 'U')
      if (i !== 5) assert.ok(length >= size, c.title)
      size = length
      if (!i || i === 5) continue
      const piece = (id: string) =>
        pieceSlots.find(
          (p) =>
            p
              .map((j) => c.start[j])
              .sort()
              .join('') === id
        )!
      const e = stickers[piece('12')[0]].pos
      const corner = stickers[piece('123')[0]].pos
      const adjacent = e[0] * corner[0] + e[2] * corner[2] === 1
      assert.equal(corner[1] < 1 ? 3 : e[1] < 1 ? 4 : adjacent ? 1 : 2, i, c.title)
    }
  }
  for (const [index, set] of sets.entries()) {
    const added = set.cases.slice(seen)
    assert.deepEqual(set.cases, cases.slice(0, set.cases.length))
    assert.equal(added.length, ['case-2', 'case-5', 'case-7'].includes(added[0].id) ? 1 : 2)
    const mirrored = reflect(added[0].moves)
    assert.ok(
      listed(added[1] ?? added[0]).some((m) => m.join(' ') === mirrored.join(' ')),
      added[0].title
    )
    for (const c of added) {
      assert.equal(c.group, set.name)
      assert.equal(reviewIndex(sets, c), index)
      const id = c.id.slice(5)
      assert.equal(key(c.start), expected.get(id), c.title)
      expected.delete(id)
      assert.equal(c.flexibleInsert, undefined)
      assert.equal(countedMoves(c.moves,'U'), Math.min(...listed(c).map(m=>countedMoves(m,'U'))))
      assert.ok(withinSpacedLimit(c,c.moves))
      assert.ok(listed(c).some(m=>/^(R U[2']? R'|F' U[2']? F)$/.test(m.slice(-3).join(' '))))
      seen++
    }
  }
  assert.equal(expected.size, 0)
  assert.equal(seen, 41)
  assert.equal(
    cases.reduce((n, c) => n + c.moves.length - Number(c.moves[0][0] === 'U'), 0),
    278
  )
})

test("Case 21's rotated route changes the grip and keeps the same graded answer", () => {
  const book = bundled.find((b) => b.id === 'alex-f2l')!
  const [left, right] = resolve(book).courses[2]
  const front = "F' U F U2 F' U' F"
  const back = "R' U R U2 R' U' R"
  assert.deepEqual(listed(left).map((m) => m.join(' ')), [
    "U2 R U R' F' U' F", front, "U2 F' U' F U' F' U F", "U2 F' U' F U2 F' U2 F"
  ])
  assert.deepEqual(listed(right).map((m) => m.join(' ')), [
    "U2 F' U' F R U R'", "R U' R' U2 R U R'", "U2 R U R' U R U' R'", "U2 R U R' U2 R U2 R'"
  ])
  assert.equal(demonstrations(left).length, 7)
  const rotated = resolve(book, { 'case-21': 2 }).courses[2][0]
  assert.ok(rotated.rotated)
  assert.deepEqual(rotated.start, left.start)
  assert.equal(listed(rotated).length, 4)
  assert.equal(rotated.moves.map(yPrime.relative).join(' '), back)
  const turns = (moves: string[]) => quarters(moves).map((token, time) => ({ token, time }))
  const physical = back.split(' ').map(yPrime.absolute)
  assert.ok(matchedAnswer(rotated, left.start, turns(physical)))
  assert.equal(matchedAnswer(rotated, left.start, turns(back.split(' '))), undefined)
  for (let i = 0; i <= physical.length; i++) {
    assert.deepEqual(
      apply(back.split(' ').slice(0, i), viewState(left.start, yPrime.view)),
      viewState(apply(physical.slice(0, i), left.start), yPrime.view)
    )
  }
})

test('21 and 21m accept Join first with the correct free alignment, even on a U2 deal', () => {
  const book = bundled.find((b) => b.id === 'alex-f2l')!
  const [left, right] = resolve(book).courses[2]
  const body = "R U R' U R U' R'".split(' ')
  const turns = (moves: string[]) => quarters(moves).map((token, time) => ({ token, time }))
  for (const c of [left, right]) {
    const join = c === left ? reflect(body) : body
    assert.equal(matchedAnswer(c, c.start, turns(join)), undefined)
    for (const [offset, prefix] of [[[], ['U2']], [['U'], ['U']], [['U2'], []], [["U'"], ["U'"]]]) {
      const start = apply(offset, c.start)
      const answer = [...prefix, ...join]
      assert.ok(satisfies(apply(answer, start), c.target ?? c.goal))
      assert.ok(matchedAnswer(c, start, turns(answer)))
    }
  }
  const rotated = resolve(book, { 'case-21': 4 }).courses[2][0]
  assert.ok(rotated.rotated)
  assert.deepEqual(rotated.start, left.start)
  assert.equal(rotated.moves.map(yPrime.relative).join(' '), "U2 R' U' R U' R' U R")
  assert.equal(freeOpening(rotated), 1)
})

test('10 and 10m mirror both one-grip routes and keep all answers when practising after y′', () => {
  const book = bundled.find((b) => b.id === 'alex-f2l')!
  const [front, right] = resolve(book).courses[3]
  assert.deepEqual(listed(front).map((m) => m.join(' ')), [
    "U2 R U' R' F' U' F", "F' U' F U F' U' F", "U F' U2 F U2 F' U' F", "R' F R F' U2 R U2 R'"
  ])
  assert.deepEqual(listed(right), listed(front).map((m) => reflect(m)))
  assert.equal(demonstrations(front).length, 6)
  assert.equal(demonstrations(right).length, 4)
  for (const [index, notation] of [[2, "R' U' R U R' U' R"], [4, "U R' U2 R U2 R' U' R"]] as const) {
    const rotated = resolve(book, { 'case-10': index }).courses[3][0]
    assert.ok(rotated.rotated)
    assert.deepEqual(rotated.start, front.start)
    assert.equal(rotated.moves.map(yPrime.relative).join(' '), notation)
    for (const answer of listed(front)) {
      const turns = quarters(answer).map((token, time) => ({ token, time }))
      assert.ok(matchedAnswer(rotated, front.start, turns))
    }
  }
})

test('The new longer alternatives reach 21 or 21m after three counted turns', () => {
  const { courses } = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  for (const c of courses[5].slice(0, 4)) {
    const next = courses[2][Number(c.id.endsWith('m'))]
    const moves = listed(c).find((m) => m.slice(-7).join(' ') === next.setup?.join(' '))!
    const after = apply(moves.slice(0, 3 + Number(moves[0][0] === 'U')), c.start)
    assert.equal(key(after), key(next.start))
    assert.deepEqual(moves.slice(-7), next.setup)
  }
})

test('A checkpoint continuation must fit the move budget for the entire case', () => {
  const { courses } = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  const flat = courses.flat()
  const covered = new Set<string>()
  for (const c of courses[5]) {
    const earlier = flat.slice(0, flat.indexOf(c))
    for (const moves of listed(c)) {
      for (const { at, lesson } of pairCheckpoints({ ...c, moves }, [earlier])) {
        const prefix = moves.slice(0, at)
        const state = apply(prefix, c.start)
        covered.add(c.id + '/' + lesson.id)
        for (const finish of spacedRoutes(lesson)) {
          const sequence = [...prefix, ...movesFrom(lesson, state, finish)]
          const turns = quarters(sequence).map((token, time) => ({ token, time }))
          assert.ok(satisfies(apply(sequence, c.start), c.target!))
          assert.equal(!!matchedAnswer(c, c.start, turns), withinSpacedLimit(c, sequence),
            c.id + ' via ' + lesson.id + ' ' + sequence.join(' '))
        }
      }
    }
  }
  for (const [c, sub] of [['3','21'], ['3m','21m'], ['15','21'], ['15m','21m'], ['15','7'],
    ['15m','7'], ['5','9'], ['5','9m'], ['5','10'], ['5','10m']])
    assert.ok(covered.has('case-' + c + '/case-' + sub))
})

test('F/U answers get exactly one y′ view without renumbering existing choices', () => {
  const book = bundled.find((b) => b.id === 'alex-f2l')!
  for (const c of resolve(book).courses.flat()) {
    const demos = demonstrations(c)
    for (const [index, moves] of listed(c).entries()) {
      if (!c.showYPrime) assert.deepEqual(demos[index], { index, moves, rotated: false })
      const rotated = demos.filter((d) => d.index === index && d.rotated)
      const front = moves.some((m) => m[0] === 'F') && moves.every((m) => 'FU'.includes(m[0]))
      assert.equal(rotated.length, Number(front), c.id)
      if (!front) continue
      const relative = rotated[0].moves.map(yPrime.relative)
      assert.ok(relative.every((t) => 'RU'.includes(t[0])))
      assert.deepEqual(relative.map(yPrime.absolute), moves)
    }
    assert.equal(demonstrations({ ...c, showYPrime: false }).length, listed(c).length)
  }
})

test('Spaced accepts the new single-grip routes and both half-turn directions', () => {
  const { courses } = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  const byId = new Map(courses.flat().map((c) => [c.id.slice(5), c]))
  for (const [id, text] of [
    ['9', "R U' R' U2 R U2 R'"], ['4', "U F' U F U F' U2 F"],
    ['8', "F U F U F U' F' U' F'"], ['15', "U2 F2 U2 F U F' U F2"],
    ['15', "F U F' U F U2 F2 U2 F"], ['1', "R U2 R U R' U R U2 R2"],
    ['1', "F2 U2 F U F' U F U2 F"], ['5', 'R2 U R2 U R2 U2 R2']
  ]) {
    const sequence = text.split(' ')
    for (const mirror of [false, true]) {
      const c = byId.get(mirror && id !== '5' ? id + 'm' : id)!
      const moves = mirror ? reflect(sequence) : sequence
      assert.ok(listed(c).some((answer) => answer.join(' ') === moves.join(' ')), c.id)
      for (const prime of [false, true]) {
        const tokens = moves.flatMap((t) => t.endsWith('2') ? Array(2).fill(t[0] + (prime ? "'" : '')) : [t])
        assert.ok(matchedAnswer(c, c.start, tokens.map((token, time) => ({ token, time }))), c.id)
      }
    }
  }
})

test("Alex's free U accepts searching for the angle, then requires a listed solution", () => {
  const { courses } = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  const turns = (moves: string[]) => quarters(moves).map((token, time) => ({ token, time }))
  for (const c of courses.flat()) {
    assert.equal(c.freeFace, 'U')
    for (const [i, offset] of [[], ['U'], ['U2'], ["U'"]].entries()) {
      const start = trainingStart(c, () => i / 4)
      assert.deepEqual(start, apply(offset, c.start))
      for (const written of listed(c)) {
        const answer = movesFrom(c, start, written)
        assert.ok(satisfies(apply(answer, start), c.target ?? c.goal), c.title)
        const search = turns(['U', "U'", 'U', 'U', 'U', 'U', ...inverse(offset), ...written])
        assert.equal(!!matchedAnswer(c, start, search), withinSpacedLimit(c, written), c.title)
        const detour = turns([...answer.slice(0, -1), 'L', "L'", ...answer.slice(-1)])
        assert.equal(matchedAnswer(c, start, detour), undefined, c.title)
      }
    }
  }
  const right = courses[0][0].moves
  assert.ok(!matches(right, turns(['U', ...right]), 'U'))
  assert.ok(!matches(right, turns(['U', "U'", ...right])))
})

test('Insert routes can stop at previously taught positions even when the primary changes', () => {
  const { courses } = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  for (const [index, chapter] of courses.entries())
    for (const lesson of chapter) {
      const stops = pairCheckpoints(lesson, courses)
      if (!index) {
        assert.deepEqual(stops, [])
        continue
      }
      if (['case-1','case-1m','case-15','case-15m','case-5'].includes(lesson.id)) continue
      assert.equal(
        stops.at(-1)!.lesson,
        courses[0].find((c) => key(c.start) === key(apply(lesson.moves.slice(0, -3), lesson.start)))
      )
      if (index === 5 && lesson.id !== 'case-15m') {
        assert.equal(stops.length, 2)
        assert.equal(stops[0].at - freeOpening(lesson), 3)
        assert.ok(!courses[0].includes(stops[0].lesson))
      }
      for (const { lesson: known, at } of stops) {
        assert.equal(key(apply(lesson.moves.slice(0, at), lesson.start)), key(known.start))
        assert.ok(courses.flat().indexOf(known) < courses.flat().indexOf(lesson))
      }
    }
  const alternate = resolve(
    bundled.find((b) => b.id === 'alex-f2l')!,
    { 'case-15m': 2 }
  )
  const combined = alternate.courses.flat().find((c) => c.id === 'case-15m')!
  assert.equal(combined.moves.length, 9)
  assert.deepEqual(pairCheckpoints(combined, alternate.courses), [])
})

test('Efficient inserts accept U2 in either direction and reject redundant U turns', () => {
  const { courses } = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  for (const c of courses[0].slice(2)) {
    const start = apply(['U2'], c.start)
    const [open, , close] = c.moves.slice(-3)
    const turns = (moves: string[]) => moves.map((token, time) => ({ token, time }))
    const accepted = [open, "U'", "U'", close]
    const redundant = turns([open, 'U', "U'", "U'", "U'", close])
    assert.equal(matchedAnswer(c, start, redundant), undefined)
    assert.ok(matchedAnswer({ ...c, flexibleInsert:true, optimalMoves: undefined }, start, redundant))
    assert.ok(matchedAnswer(c, start, turns([open, 'U', 'U', close])))
    const actual = matchedAnswer(c, start, turns(accepted))!
    assert.deepEqual(actual, [open, 'U2', close])
    assert.ok(listed(c).some((m) => m.includes('U2')))
    assert.equal(matchedAnswer({ ...c, alternatives: [] }, start, turns(accepted)), undefined)
    assert.equal(matchedAnswer(c, c.start, turns(accepted)), undefined)
    assert.equal(matchedAnswer(c, start, turns([open, 'U', close])), undefined)
    assert.equal(matchedAnswer(c, start, turns(['L', "L'", ...accepted])), undefined)
    let review = newReview(start)
    for (const token of accepted) {
      review = drillTurn(review, actual, token, c)
      assert.deepEqual(review.undo, [])
    }
    assert.equal(review.cursor, actual.length)
    assert.ok(reached(review.state, 'pair'))
  }
})
