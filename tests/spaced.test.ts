import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  updateDeck,
  algorithmSets,
  buildDeck,
  chooseProblem,
  timedTurn,
  type Drill
} from '../src/lib/spaced.ts'
import { quarters } from '../src/lib/sequence.ts'
import { newReview, reviewTurn } from '../src/lib/review.ts'
import { reached } from '../src/lib/cube.ts'

import { initialContent } from '../src/lib/lessons.ts'
import { evidence, skill } from '../src/lib/book.ts'
const run = 'a'.repeat(32)
function drill(number: number, lesson: number, recognition = 500, execution = 1000, stage = 1): Drill {
  const c = algorithmSets[stage].cases[lesson]
  const moves = quarters(c.moves)
  return {
    physical: false,
    learning: evidence(
      initialContent.book,
      algorithmSets[stage].name,
      c,
      'review',
      false,
      algorithmSets[stage].id
    ),
    stage,
    lesson,
    title: c.title,
    start: c.start,
    occurredAtMs: 10000 * number,
    spaced: { run, number, assisted: false },
    turns: moves.map((token, i) =>
      timedTurn(
        token,
        123456 + (moves.length > 1 ? Math.round((execution * i) / (moves.length - 1)) : 0),
        123456,
        recognition
      )
    )
  }
}
const first = () => 0

test('Every case finishes on the last quarter turn, with either half-turn direction', () => {
  for (const [stage, set] of algorithmSets.entries())
    for (const [lesson, c] of set.cases.entries()) {
      for (const reverse of [false, true]) {
        const a = drill(20, lesson, 500, 1000, stage)
        let review = newReview(c.start)
        let i = 0
        for (const move of c.moves) {
          for (const token of quarters([move])) {
            assert.ok(!reached(review.state, c.goal), c.title)
            const direction = reverse && move.endsWith('2') ? token + "'" : token
            a.turns[i++].token = direction
            review = reviewTurn(review, c.moves, direction, false)
          }
        }
        assert.ok(reached(review.state, c.goal), c.title)
        assert.equal(review.cursor, c.moves.length)
        assert.equal(buildDeck([a], stage).runs.get(run)![0].failed, false)
        assert.equal(a.learning!.skill, skill(c))
      }
    }
  const a = drill(1, 0)
  a.learning!.course = 'independent-fork'
  assert.equal(buildDeck([a], 1).count, 0)
})

test('Measure recognition and execution independently against only earlier correct answers from this set', () => {
  const wrong = drill(3, 2, 10000, 6000)
  wrong.turns.unshift({ token: 'D', time: 9998 }, { token: "D'", time: 9999 })
  const assisted = drill(4, 2, 100, 100)
  assisted.spaced.assisted = true
  const history = [
    drill(1, 0),
    drill(2, 1, 1000, 1000),
    wrong,
    assisted,
    drill(5, 3, 600, 1500),
    drill(6, 2, 900, 2000)
  ]
  const deck = buildDeck([drill(1, 0, 8000, 300, 2), ...history.toReversed()], 1)
  const rows = deck.runs.get(run)!
  assert.equal(rows.length, 6)
  assert.deepEqual(
    rows.map((r) => [r.failed, r.slowRecognition, r.slowExecution]),
    [
      [false, false, false],
      [false, true, false],
      [true, false, false],
      [true, false, false],
      [false, false, true],
      [false, true, true]
    ]
  )
  assert.deepEqual(rows[4].prior, { recognition: 600, execution: 1000 })
  assert.deepEqual(deck.average, { recognition: 660, execution: 1280 })
  assert.equal(deck.cards[2].failures, 2)
  assert.deepEqual(deck.cards[2].average, { recognition: 900, execution: 2000 })
})

test('A mistake outranks slow recognition or execution, which outranks fluent cases across sessions', () => {
  for (const [r, e] of [
    [900, 900],
    [500, 1400]
  ]) {
    const slow = drill(2, 1, r, e)
    const miss = drill(3, 2)
    miss.turns[0].token = 'D'
    const records = [drill(1, 0), slow, miss]
    assert.equal(chooseProblem(buildDeck(records, 1), first), 3)
    records.push(drill(4, 3))
    assert.equal(chooseProblem(buildDeck(records, 1), first), 2)
    const next = drill(1, 2, 400, 800)
    next.occurredAtMs = 50000
    next.spaced.run = 'b'.repeat(32)
    records.push(next)
    const deck = buildDeck(records, 1)
    assert.equal(chooseProblem(deck, first), 1)
    assert.equal(deck.runs.size, 2)
    assert.equal(deck.runs.get(run)!.length, 4)
    assert.ok(deck.cards[2].interval > deck.cards[1].interval)
  }
})

test('Repeated misses still leave room for new cases and never repeat back to back', () => {
  const history: Drill[] = []
  for (let n = 1; n <= 20; n++) {
    const next = chooseProblem(buildDeck(history, 2), first)
    assert.notEqual(next, history.at(-1)?.lesson)
    const a = drill(n, next, 500, 1000, 2)
    a.spaced.assisted = true
    history.push(a)
  }
  assert.equal(new Set(history.map((a) => a.lesson)).size, 10)
})

test('Incremental review matches full replay and detects out-of-order input', () => {
  const set = algorithmSets[1]
  const rows = Array.from({ length: 237 }, (_, i) => drill(i + 1, i % 3, 100 + i, 200 + i))
  const first = updateDeck(rows.slice(0, 100), set)!
  const next = updateDeck(rows.slice(100, 200), set, first)!
  assert.deepEqual(updateDeck(rows.slice(200), set, next), buildDeck(rows, 1))
  assert.equal(updateDeck([rows[10]], set, next), undefined)
  assert.deepEqual(updateDeck([{ ...rows[4], interrupted: 'reset' }], set, next), next)
})
