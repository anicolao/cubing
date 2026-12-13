import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, reached, solved } from '../src/lib/cube.ts'
import { courses } from '../src/lib/lessons.ts'
import { newReview, reviewTurn } from '../src/lib/review.ts'
import { triggers, occurrences } from '../src/lib/triggers.ts'

test('count exact triggers once per case, including repeated sequences', () => {
  assert.deepEqual(
    triggers.map((t) => [t.moves.join(' '), t.cases]),
    [
      ["R U R'", 10],
      ["R U' R'", 10],
      ["U R U' R'", 6],
      ["R U R' U'", 5],
      ["R U2 R'", 4],
      ["R' F R F'", 1]
    ]
  )
  assert.deepEqual(occurrences(courses[2][6].moves, triggers[4].moves), [4, 8])
  assert.deepEqual(occurrences(['R', 'U2', "R'"], triggers[0].moves), [])
})

for (const trigger of triggers) {
  test(trigger.title + ' in isolation and two complete algorithms', () => {
    const [first, ...examples] = trigger.steps
    assert.equal(first.source, null)
    assert.notDeepEqual(first.lesson.start, solved)
    assert.deepEqual(apply(trigger.moves, first.lesson.start), solved)
    assert.equal(examples.length, 2)
    assert.notEqual(examples[0].lesson, examples[1].lesson)
    for (const { source, lesson, offsets } of examples) {
      if (source) assert.equal(lesson, courses[source.stage][source.index])
      else assert.equal(lesson.title, 'OLL 33 · T shape')
      assert.ok(lesson.moves.length > trigger.moves.length)
      assert.ok(offsets.length > 0)
      for (const i of offsets)
        assert.deepEqual(lesson.moves.slice(i, i + trigger.moves.length), trigger.moves)
    }
    for (const { lesson } of trigger.steps) {
      let review = newReview(lesson.start)
      for (const token of lesson.moves) {
        const turns = token.endsWith('2') ? [token[0] + "'", token[0] + "'"] : [token]
        for (const turn of turns) review = reviewTurn(review, lesson.moves, turn)
      }
      assert.equal(review.cursor, lesson.moves.length)
      assert.ok(reached(review.state, lesson.goal))
      for (const turn of ['D', 'D']) review = reviewTurn(review, lesson.moves, turn)
      assert.deepEqual(review, newReview(lesson.start))
    }
  })
}

test('OLL 33 and the Y permutation share the same Sledgehammer finish', () => {
  const [isolation, oll, pll] = triggers.find((t) => t.title === 'Sledgehammer')!.steps
  assert.equal(oll.source, null)
  assert.equal(oll.lesson.goal, 'orient')
  assert.ok(reached(oll.lesson.start, 'pair'))
  assert.deepEqual(
    oll.lesson.start
      .slice(0, 9)
      .map((c) => (c === 0 ? 'Y' : '.'))
      .join(''),
    '..YYYY..Y'
  )
  assert.equal(pll.lesson, courses[3][1])
  assert.deepEqual(pll.lesson.moves.slice(-8), oll.lesson.moves)
  for (const example of [oll, pll]) {
    const { moves, start } = example.lesson
    assert.deepEqual(example.offsets, [moves.length - 4])
    assert.deepEqual(apply(moves.slice(0, -4), start), isolation.lesson.start)
  }
})
