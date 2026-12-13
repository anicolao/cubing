import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, faces, move, solved } from '../src/lib/cube.ts'
import { analyseInFrame, matches, roux } from '../src/lib/method.ts'
import { phaseRequests, viewState, viewTurn } from '../src/lib/phase.ts'
import { compare } from '../src/lib/optimizer.ts'
import { rolledBlocks } from './roux.ts'

test('Two blocks and CMLL survive all four middle slice positions in all 24 grips', () => {
  const grips = new Set([faces])
  for (const grip of grips) {
    for (const rotation of ['BRUFLD', 'UBRDFL'])
      grips.add([...grip].map((f) => rotation[faces.indexOf(f)]).join(''))
  }
  assert.equal(grips.size, 24)
  for (const grip of grips) {
    const map = (f: string) => grip[faces.indexOf(f)]
    for (let n = 0; n < 4; n++) {
      const { start, turns } = rolledBlocks(n, map)
      const a = analyseInFrame(roux, start, turns, 'auto')
      assert.equal(a.code, map('B') + map('D'))
      assert.deepEqual(
        a.rows.map((r) => r.end),
        [4, 7 + 2 * n, 16 + 2 * n, 29 + 4 * n]
      )
      assert.equal(a.rows[2].ms, 1800)
      const requests = phaseRequests(a, start, turns)
      for (const [i, req] of requests.entries()) {
        const row = a.rows[i]
        const path = req.actual.map((t) => t.token)
        const end = apply(path, req.start)
        assert.ok(matches(end, req.goal, req.up))
        assert.equal(Boolean(req.goal.alignment), n !== 0 && (i === 1 || i === 2))
        assert.equal(matches(apply(path.slice(0, -1), req.start), req.goal, req.up), false)
        assert.deepEqual(
          viewState(end, row.view),
          apply(
            path.map((t) => viewTurn(t, row.view)),
            viewState(req.start, row.view)
          )
        )
        if (i === 1 || i === 2) {
          assert.equal(viewTurn(map('ULDR'[n]), row.view), 'U')
          assert.ok(!matches(end, roux.stages[3]))
        }
      }
    }
  }
})

test('Only a shared roll can finish the second block, and true CMLL skips remain skips', () => {
  const { start, turns } = rolledBlocks()
  const a = analyseInFrame(roux, start, turns, 'BD')
  const end = apply(
    turns.slice(0, a.rows[1].end).map((t) => t.token),
    start
  )
  const oneSide = move(end, 'F')
  const check = analyseInFrame(
    roux,
    oneSide,
    ['B2', 'B2', "F'"].map((token, time) => ({ token, time })),
    'BD'
  )
  // With only the first block back at the bottom, its mate is still offset.
  assert.equal(check.rows[0].end, 1)
  assert.equal(check.rows[1].end, 3)
  const already = apply(['B2', 'F2'], solved)
  const skipped = analyseInFrame(
    roux,
    move(already, 'B2'),
    ['B2', 'B2', 'F2'].map((token, time) => ({ token, time })),
    'BD'
  )
  assert.deepEqual(
    skipped.rows.map((r) => r.status),
    ['start', 'complete', 'skip', 'complete']
  )
  assert.deepEqual(
    skipped.rows.map((r) => r.end),
    [0, 1, 1, 3]
  )
})

test('Suggested routes target the recorded roll and apply the corner adjustment in that grip', () => {
  for (const n of [1, 2, 3]) {
    const { start, turns } = rolledBlocks(n)
    const a = analyseInFrame(roux, start, turns, 'BD')
    const requests = phaseRequests(a, start, turns)
    for (const req of requests.slice(1, 3)) {
      const result = compare(req)
      assert.equal(result.status, 'shortest')
      const end = apply(result.alternative!, req.start)
      assert.ok(matches(end, req.goal, req.up))
      assert.ok(!matches(end, { ...req.goal, alignment: undefined }, req.up))
    }
    const cmll = requests[2]
    const end = apply(
      cmll.actual.map((t) => t.token),
      cmll.start
    )
    for (const suffix of ['', "'", '2']) {
      assert.ok(matches(move(end, 'ULDR'[n] + suffix), cmll.goal, cmll.up))
    }
  }
})
