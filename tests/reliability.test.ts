import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decode, encode } from '../src/lib/account/backup.ts'
import { attempt, type Attempt } from '../src/lib/session.ts'
import { recordedPositions } from '../src/lib/sequence.ts'
import { recentTurns } from '../src/lib/pace.ts'
import { apply } from '../src/lib/cube.ts'
import { achievements, evidence } from '../src/lib/book.ts'
import { initialContent } from '../src/lib/lessons.ts'

const partial = attempt({
  title: 'Physical solve',
  stage: 0,
  lesson: 0,
  physical: true,
  start: apply(['U', 'F']),
  turns: [{ token: "F'", time: 15 }],
  interrupted: 'gap',
  sequence: 'v1.cubing.3',
  grip: 'DF'
})

test('Partial records replay without advancing the scramble, pace or course', () => {
  assert.deepEqual(decode(partial.id!, encode(partial)), partial)
  assert.throws(() => decode(partial.id!, encode({ ...partial, interrupted: undefined })))
  assert.deepEqual(recordedPositions([partial]), [])
  assert.deepEqual(recentTurns([partial]), [])
  const lesson = initialContent.courses[0][0]
  const learning = evidence(initialContent.book, 'Cross', lesson, 'solve')
  assert.equal(achievements(initialContent, [{ learning, interrupted: 'disconnect' }]).done.size, 0)
})
