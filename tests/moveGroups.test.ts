import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolve } from '../src/lib/book.ts'
import { bundled, initialContent as cfop } from '../src/lib/lessons.ts'
import { moveGroups } from '../src/lib/training/moveGroups.ts'

const alex = resolve(bundled.find((b) => b.id === 'alex-f2l')!)

test('Trays preserve the displayed moves and playback offsets across all courses', () => {
  for (const book of bundled) {
    const content = resolve(book)
    for (const lesson of content.courses.flat()) {
      const groups = moveGroups(content, lesson, lesson.moves)
      assert.deepEqual(
        groups.flatMap((g) => g.moves),
        lesson.moves
      )
      let at = 0
      for (const group of groups) {
        assert.equal(group.at, at)
        at += group.moves.length
      }
    }
  }
})

test('Free setup stays outside the inserts, including when the hint changes the opening', () => {
  const lesson = resolve(alex.book,{'case-15':11}).courses[5][2]
  const groups = moveGroups(alex, lesson, ['U2', 'U', ...lesson.moves.slice(1)])
  assert.deepEqual(groups[0], { at: 0, moves: ['U2', 'U'], free: true })
  assert.deepEqual(
    groups.slice(1).map((g) => [g.at, g.name ?? g.moves.join(' ')]),
    [
      [2, 'Right Insert'],
      [5, "U'"],
      [6, 'Right Join'],
      [9, 'Front Join']
    ]
  )
})

test('Longer algorithms win over inner triggers unless that trigger is being taught', () => {
  const dot = cfop.courses[2][2]
  const groups = moveGroups(cfop, dot, dot.moves)
  assert.deepEqual(
    groups.map((g) => g.name),
    ['Line', undefined, 'L shape']
  )
  const sexy = cfop.triggers.find((t) => t.title === 'Sexy move')!
  const focused = moveGroups(cfop, dot, dot.moves, sexy)
  assert.deepEqual(
    focused.filter((g) => g.focused).map((g) => g.at),
    [1]
  )
  assert.equal(focused.at(-1)?.name, 'L shape')
})
