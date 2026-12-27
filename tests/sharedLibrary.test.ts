import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupAlgorithms, pinAlgorithm, validAlgorithm } from '../src/lib/algorithms.ts'
import { availableListing, bundled, initialContent } from '../src/lib/lessons.ts'
import { copyBook, courseAlgorithms, resolve } from '../src/lib/book.ts'
import { sharedTriggers } from '../src/lib/triggers.ts'
import { moveGroups } from '../src/lib/training/moveGroups.ts'
import catalog from '../src/lib/catalog/algorithms.json' with { type: 'json' }

test('A stale catalog cannot downgrade the bundled system course or offer it as an update', () => {
  const alex = bundled.find((b) => b.id === 'alex-f2l')!
  const row = { system: true, id: alex.id, version: alex.version }
  assert.ok(availableListing(row))
  assert.ok(!availableListing({ ...row, version: '5' }))
  assert.ok(availableListing({ ...row, version: String(Number(alex.version) + 1) }))
  assert.ok(availableListing({ ...row, system: false, version: 'draft-id' }))
})

test('Every course solution can be pinned as a valid edition without adding duplicate cards', () => {
  const entries = bundled.flatMap(courseAlgorithms)
  assert.equal(new Set(entries.map((a) => a.id)).size, entries.length)
  for (const a of entries) assert.ok(validAlgorithm(pinAlgorithm(a)), a.title)
  const groups = groupAlgorithms([...catalog, ...entries])
  assert.equal(groups.length, 413)
  for (const book of bundled) {
    const sequences = new Set(courseAlgorithms(book).map((a) => a.notation))
    for (const s of book.chapters.flatMap((c) => c.steps))
      for (const moves of [s.moves, ...(s.alternatives ?? [])]) assert.ok(sequences.has(moves.join(' ')))
  }
})
test('Course copies share trigger lessons and local names take priority in trays', () => {
  const copy = copyBook(initialContent.book)
  const alex = resolve(bundled.find((b) => b.id === 'alex-f2l')!)
  const all = sharedTriggers(alex, [...bundled, copy])
  assert.equal(all.length, 6)
  assert.equal(all[0].origin.book.id, initialContent.book.id)
  const lesson = resolve(alex.book,{'case-15':11}).courses[5][2]
  const groups = moveGroups(alex, lesson, lesson.moves, undefined, all)
  assert.deepEqual(
    groups.flatMap((g) => g.name ?? []),
    ['Right Insert', 'Right Join', 'Front Join']
  )
  const roux = resolve(bundled[1])
  const sledge = all.find((t) => t.title === 'Sledgehammer')!
  assert.equal(
    moveGroups(roux, roux.courses[0][0], sledge.moves, undefined, all)[0].name,
    'Sledgehammer'
  )
})
