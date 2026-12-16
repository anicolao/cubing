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
import { basics, courses } from '../src/lib/lessons.ts'
import { algorithmSets } from '../src/lib/spaced.ts'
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
