import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, solved, stickers, faces } from '../src/lib/cube.ts'
import { cfop, roux, frame, analyseInFrame, frameChoices } from '../src/lib/method.ts'
import { phasePieces, phaseRequests, phaseRoute, visibleTiles } from '../src/lib/phase.ts'
import { blueBlock } from './roux.ts'

test('Focus follows whole cross edges through every grip, leaving centres visible', () => {
  const path = ['F', "D'", 'L2', 'R', 'U', 'B2']
  for (const down of faces) {
    const goal = frame(cfop, down).method.stages[0]
    const focus = phasePieces(goal.mask)
    assert.equal(focus.size, 4)
    const mask = solved.map((_, i) => (i % 9 === 4 || goal.mask[i] === '1' ? 1 : 0))
    const visible = visibleTiles(apply(path), focus)
    assert.deepEqual(visible, apply(path, mask).map(Boolean))
  }
})

test('Cumulative targets focus on the pieces newly constrained by this phase', () => {
  for (const [method, sizes] of [
    [cfop, [4, 8, 8, 8]],
    [roux, [5, 5, 4, 6]]
  ] as const) {
    for (const code of frameChoices(method)) {
      const stages = frame(method, code.at(-1)!, code.length === 2 ? code[0] : undefined).method.stages
      assert.deepEqual(
        stages.map((s, i) => phasePieces(s.mask, stages[i - 1]?.mask).size),
        sizes
      )
    }
  }
})

test('Single-sticker goals accept interchangeable pieces without adding unrelated cubies', () => {
  const mask = stickers.map((_, i) => (i === 1 ? '1' : '0')).join('')
  const focused = phasePieces(mask)
  assert.equal(focused.size, 4)
  assert.equal(visibleTiles(solved, focused).filter(Boolean).length, 10)
})

test('Both phase routes start at the recorded boundary and keep their own moves', () => {
  const { start, turns } = blueBlock()
  const a = analyseInFrame(roux, start, turns, 'auto')
  const requests = phaseRequests(a, start, turns)
  const recorded = phaseRoute(a, requests, 2)
  const suggested = phaseRoute(a, requests, 2, ['U2'])
  assert.deepEqual(
    recorded.start,
    apply(
      turns.slice(0, 7).map((t) => t.token),
      start
    )
  )
  assert.deepEqual(recorded.start, suggested.start)
  assert.deepEqual(recorded.focus, suggested.focus)
  assert.deepEqual(suggested.moves, ['U2'])
  assert.equal(recorded.moves.length, 8)
  assert.deepEqual(
    apply(recorded.moves, recorded.start),
    apply(
      turns.slice(0, 16).map((t) => t.token),
      start
    )
  )
})

test('A two-sticker corner target leaves its third facelet muted in replay', () => {
  const mask = stickers.map((s) => (s.pos.join() === '1,1,1' && s.face !== 2 ? '1' : '0')).join('')
  const path = ['F', 'R', 'U']
  const visible = visibleTiles(apply(path), phasePieces(mask))
  assert.deepEqual(
    visible,
    apply(
      path,
      Array.from(mask, (c, i) => (i % 9 === 4 ? 1 : Number(c)))
    ).map(Boolean)
  )
  assert.equal(visible.filter(Boolean).length, 8)
})
