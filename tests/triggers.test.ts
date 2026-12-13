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
      ["R U2 R'", 4]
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
      assert.ok(source)
      assert.equal(lesson, courses[source.stage][source.index])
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
