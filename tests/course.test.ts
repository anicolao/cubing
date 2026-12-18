import { validAlgorithm, findAlgorithms } from '../src/lib/algorithms.ts'
import algorithms from '../src/lib/catalog/algorithms.json' with { type: 'json' }
import lastLayer from '../data/fridrich-last-layer.json' with { type: 'json' }

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, solved, pieceSlots, inverse } from '../src/lib/cube.ts'
import {
  startingMoves,
  solution,
  achievements,
  copyBook,
  evidence,
  newBook,
  resolve,
  skill,
  tokens
} from '../src/lib/book.ts'
import { publication, readRelease, digest } from '../src/lib/publication.ts'
import { validate } from '../src/lib/validateBook.ts'
import { bundled } from '../src/lib/lessons.ts'
import { analyseInFrame, cfop, petrus, matches } from '../src/lib/method.ts'
import { buildDeck, chooseProblem } from '../src/lib/spaced.ts'
import { quarters } from '../src/lib/sequence.ts'
import { newSession, nextTurn } from '../src/lib/session.ts'
import { initial, change, project } from '../src/lib/room.ts'

test('Every bundled case solves on its final turn in timed and shared practice', () => {
  for (const b of bundled) {
    const { courses } = resolve(validate(b))
    for (const [s, steps] of courses.entries())
      for (const [i, l] of steps.entries()) {
        const turns = quarters(l.moves).map((token, time) => ({ token, time }))
        let session = newSession(l.start, l.target ?? l.goal)
        let board = change(initial(s, i), { mode: 'free' }, courses)
        for (const turn of turns) {
          assert(!session.done, l.title)
          session = nextTurn(session, turn.token, turn.time)
          board = change(board, { turn: turn.token }, courses)
        }
        assert(session.done && project(board, courses).done, l.title)
        if (l.target) {
          const analysis = analyseInFrame(b.method, l.start, turns, 'D')
          assert.equal(analysis.rows[l.stage!]?.end, turns.length, l.title)
        }
      }
  }
})
test('Petrus orientation ignores permutation and corner placement ignores twist', () => {
  const { courses } = resolve(bundled[2])
  const eo = petrus.stages[2]
  assert(matches(apply(tokens("R U R' U' R U2")), eo))
  const bad = solved.slice()
  for (const [i, j] of pieceSlots
    .filter((slot) => slot.length === 2 && slot.some((i) => solved[i] === 0))
    .slice(0, 2))
    [bad[i], bad[j]] = [bad[j], bad[i]]
  assert(!matches(bad, eo))
  for (const [i, [lesson]] of courses.entries()) {
    assert.deepEqual(
      petrus.stages.map((s) => matches(lesson.start, s)),
      petrus.stages.map((_, j) => j < i)
    )
  }
})
test('Revisions preserve skills by ID, reset altered exercises and keep forks independent', () => {
  const b = newBook(cfop)
  const step = b.chapters[0].steps[0]
  step.count = 2
  step.grade = 'exact'
  const lesson = resolve(b).courses[0][0]
  const saved = { learning: evidence(b, 'Introduction', lesson, 'solve') }
  const rows = [saved, saved]
  assert(!achievements(resolve(b), [saved]).complete)
  step.title = 'New title'
  assert(achievements(resolve(b), rows).complete)
  assert(!achievements(resolve(copyBook(b)), rows).complete)
  step.moves = tokens('R’ F R F’')
  assert(!achievements(resolve(b), rows).complete)
  assert.equal(achievements(resolve(b), rows).next?.id, step.id)
})
test('Reject broken dependencies, invalid solutions, missing stages and unsupported moves before publication', () => {
  const b = copyBook(bundled[1])
  const lesson = b.chapters[0].steps[0]
  lesson.requires = b.chapters[1].steps[0].id
  assert.throws(() => validate(b), /Prerequisites/)
  delete lesson.requires
  lesson.stage = 42
  assert.throws(() => validate(b), /stage/)
  lesson.stage = 0
  lesson.alternatives = [['U']]
  assert.throws(() => validate(b), /does not reach/)
  lesson.alternatives = [['x']]
  assert.throws(() => validate(b), /Enter moves/)
  delete lesson.alternatives
  const { moves } = lesson
  lesson.setup = inverse(moves)
  lesson.moves = [...moves, 'U']
  assert.throws(() => validate(b), /before the last/)
})
test('One-card decks repeat and alternate solutions are checked against the same start', () => {
  const b = newBook(cfop)
  const s = b.chapters[0].steps[0]
  s.moves = ['R2']
  s.alternatives = [["R'", "R'"]]
  b.sets = [{ id: 'one', name: 'One', cards: [s.id], color: '#33aaaa', size: 1, countdown: 1 }]
  const first = resolve(validate(b)).sets[0]
  const second = resolve(b, { [s.id]: 1 }).sets[0]
  assert.notEqual(skill(first.cases[0]), skill(second.cases[0]))
  assert.deepEqual(first.cases[0].start, second.cases[0].start)
  const deck = buildDeck([], 0, second)
  deck.count = 1
  deck.cards[0].count = 1
  deck.cards[0].last = 0
  assert.equal(chooseProblem(deck), 0)
})

test('The independent library contains all verified variants and no suspect Z line', () => {
  assert.deepEqual(tokens('R′FRF’'), ["R'", 'F', 'R', "F'"])
  assert.equal(new Set(algorithms.map((a) => a.id)).size, algorithms.length)
  for (const a of algorithms) assert.ok(validAlgorithm(a), a.id)
  const sequences = new Set(algorithms.map((a) => a.notation))
  for (const table of [lastLayer.oll, lastLayer.pll])
    for (const moves of Object.values(table).flat()) assert.ok(sequences.has(moves))
  assert.ok(!sequences.has(lastLayer.unverified.Z[0]))
  assert.equal(findAlgorithms(algorithms, 'r′ f r f’', 'Triggers')[0].title, 'Sledgehammer')
})
test('The displayed scramble reproduces each lesson, including fixed routes and alternate demos', () => {
  for (const book of bundled)
    for (const lesson of resolve(book).courses.flat())
      assert.deepEqual(apply(startingMoves(lesson)), lesson.start)
  const book = newBook(cfop)
  const step = book.chapters[0].steps[0]
  step.moves = ['R2']
  step.alternatives = [['R', 'R']]
  const alt = resolve(validate(book), { [step.id]: 1 }).courses[0][0]
  assert.deepEqual(startingMoves(alt), ['R2'])
  assert.deepEqual(alt.moves, ['R', 'R'])
  step.setup = ['U', 'R2']
  assert.throws(() => validate(book), /after move 1.*target stickers/)
  step.goal = 'cross'
  validate(book)
})
test('Reusable algorithms pin an edition independently of the goal and detach on edit', () => {
  const a = { ...algorithms[0] }
  const book = newBook(cfop),
    step = book.chapters[0].steps[0]
  solution(step, 0, tokens(a.notation), a)
  a.title = 'Changed elsewhere'
  assert.notEqual(step.sources?.[0]?.title, a.title)
  validate(book)
  step.moves = ['U']
  assert.throws(() => validate(book), /source does not match/)
  solution(step, 0, ['U'])
  assert.equal(step.sources, undefined)
  validate(book)
})

test('A release must match its digest, requested edition, summary and cube goals', async () => {
  const book = copyBook(bundled[0])
  const { metadata, payload } = await publication(book, 'author')
  const data = { ...metadata, payload }
  const read = (changes: Record<string, unknown>) =>
    readRelease({ ...data, ...changes }, book.id, book.version)
  assert.deepEqual(await read({}), book)
  await assert.rejects(read({ payload: payload + ' ' }), /incomplete/)
  await assert.rejects(read({ steps: 1 }), /details/)
  await assert.rejects(readRelease(data, book.id, 'different'), /details/)
  book.chapters[0].steps[0].moves = ['X']
  const invalid = JSON.stringify(book)
  await assert.rejects(read({ payload: invalid, digest: await digest(invalid) }), /Enter moves/)
  await assert.rejects(publication(book, 'author'), /Enter moves/)
})

test('A free face survives course publication and rejects move sequences', async () => {
  const b = newBook(cfop)
  const s = b.chapters[0].steps[0]
  s.freeFace = 'B'
  const { metadata, payload } = await publication(b, 'author')
  const restored = await readRelease({ ...metadata, payload }, b.id, b.version)
  assert.equal(resolve(restored).courses[0][0].freeFace, 'B')
  for (const invalid of ['U2', 'RU', 'x', '']) {
    s.freeFace = invalid
    assert.throws(() => validate(b), /free face/)
  }
})

test('Course authors can supply a badge goal for each review set', async () => {
  const book = copyBook(bundled[0])
  for (const value of [0, -1, 1.5, 101]) {
    book.sets[0].badgeGoal = value
    assert.throws(() => validate(book), /perfect sessions/)
  }
  book.sets[0].badgeGoal = 3
  const { metadata, payload } = await publication(book, 'author')
  const restored = await readRelease({ ...metadata, payload }, book.id, book.version)
  assert.equal(resolve(restored).sets[0].badgeGoal, 3)
})
