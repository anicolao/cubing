import { test } from 'node:test'
import assert from 'node:assert/strict'
import { faces, move, moveNames, solved, apply, ganTurn } from '../src/lib/cube.ts'
import { grip, validGrip } from '../src/lib/grip.ts'
import { viewState, viewTurn } from '../src/lib/phase.ts'

test('24 grips agree on stickers, GAN input and every face turn in both directions', () => {
  const codes = [...faces].flatMap((u) => [...faces].map((f) => u + f)).filter(validGrip)
  assert.equal(codes.length, 24)
  const start = apply(['F', 'D', 'L2', "B'", 'U', 'R'])
  for (const code of codes) {
    const g = grip(code)
    assert.deepEqual(
      viewState(solved, g.view),
      solved.map((i) => g.palette[i])
    )
    for (const token of moveNames) {
      assert.equal(g.relative(g.absolute(token)), token)
      assert.equal(g.relative(token), viewTurn(token, g.view))
      assert.deepEqual(
        viewState(move(start, token), g.view),
        move(viewState(start, g.view), g.relative(token))
      )
    }
  }
  assert.equal(grip('DF').relative(ganTurn('U')), 'U')
  assert.equal(
    grip('DF').cue('White–green with orange on the right'),
    'Yellow–green with red on the right'
  )
  assert.throws(() => grip('UD'))
})
