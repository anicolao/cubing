import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, faces, ganTurn, solved } from '../src/lib/cube.ts'
import {
  sequenceId,
  parseId,
  quarters,
  mergePositions,
  recordedPositions,
  resume,
  readPosition
} from '../src/lib/sequence.ts'
import { scramble, randomState } from '../src/lib/scramble.ts'
import { labels, cubies } from '../src/lib/twoPhase.ts'
import { mountedPlan } from '../src/lib/robotPlan.ts'
import { newSession, nextTurn } from '../src/lib/session.ts'

test('Versioned scramble positions are individually addressable and stable', async () => {
  const position = { seed: 'club', number: 1 }
  assert.deepEqual(parseId('v1.club.1'), position)
  for (const bad of [
    'v2.club.1',
    'v1.club.0',
    'v1.club.01',
    'v1..1',
    'v1.a/b.3',
    'v1.A.2',
    'v1.ab.1.2',
    'v1.club.1000000000'
  ])
    assert.throws(() => parseId(bad))
  assert.throws(() => sequenceId({ ...position, number: 2.5 }))
  const expected = "B2 F2 U L2 D B2 U F2 U' R2 B2 D' L2 U R' B R2 F D' F2 U' B2 R'".split(' ')
  assert.deepEqual(await randomState(position), apply(expected, labels))
  const moves = await scramble(position)
  await scramble({ ...position, number: 999999999 })
  assert.deepEqual(await scramble(position), moves)
  assert.notDeepEqual(await randomState(position), await randomState({ ...position, seed: 'other' }))
})
test('Random states reach both parities, have legal orientation sums and reproduce every labelled sticker', async () => {
  const parity = (arr: number[]) =>
    arr.reduce((n, x, i) => n + arr.slice(i + 1).filter((y) => y < x).length, 0) % 2
  let odd = 0
  const positions = new Set()
  for (let number = 1; number <= 200; number++) {
    const seq = { seed: 'group-2026', number }
    const target = await randomState(seq)
    positions.add(target.join())
    const { c, e } = cubies(target)
    assert.equal(parity(c.from), parity(e.from))
    odd += parity(c.from)
    assert.equal(c.twist.reduce((a, b) => a + b) % 3, 0)
    assert.equal(e.twist.reduce((a, b) => a + b) % 2, 0)
    const route = await scramble(seq)
    assert.ok(route.length >= 2)
    assert.ok(route.every((m, i) => m[0] !== route[i - 1]?.[0]))
    assert.deepEqual(apply(route, labels), target)
  }
  assert.equal(positions.size, 200)
  assert.ok(odd > 70 && odd < 130)
})
test('Seeded motor and manual setup match the same colours in every mount with L off', async () => {
  const grips = new Set([faces])
  for (const grip of grips)
    for (const rot of ['BRUFLD', 'UBRDFL'])
      grips.add([...grip].map((f) => rot[faces.indexOf(f)]).join(''))
  assert.equal(grips.size, 24)
  const target = quarters(await scramble({ seed: 'club', number: 12 }))
  for (const grip of grips) {
    const { motors, manual } = mountedPlan(target, 'RFDB', grip)
    assert.ok(motors.every((t) => 'RFDB'.includes(t[0])))
    const tokens = [...motors, ...manual].map((t) => ganTurn(grip[faces.indexOf(t[0])] + t.slice(1)))
    assert.deepEqual(apply(tokens, labels), apply(target, labels))
  }
})
test('Half turns accept either Bluetooth direction and mistakes stay untimed', () => {
  for (const t of ['B', "B'"]) {
    let session = newSession(solved, 'solve', ['B2', 'F'])
    for (const m of [t, 'L', "L'", t, 'F']) session = nextTurn(session, m, 100)
    assert.deepEqual(session.setup, [])
    assert.deepEqual(session.state, session.target)
    assert.deepEqual(session.turns, [])
  }
})

test('Resume cubing by default and keep each sequence at its furthest next position', () => {
  assert.deepEqual(resume(new Map()), { seed: 'cubing', number: 1 })
  const local = mergePositions(new Map(), [
    { seed: 'club', number: 9 },
    { seed: 'cubing', number: 3 }
  ])
  const restored = mergePositions(
    local,
    recordedPositions([
      { sequence: 'v1.club.4' },
      { sequence: 'v1.cubing.7' },
      { sequence: 'v1.private.9' },
      { sequence: 'v1.cubing.2' },
      {},
      { sequence: 'unsupported' },
      { sequence: 'v1.__proto__.1' }
    ])
  )
  assert.deepEqual(resume(restored), { seed: 'cubing', number: 8 })
  assert.equal(resume(restored, 'club').number, 9)
  assert.equal(resume(restored, 'private').number, 10)
  assert.equal(resume(restored, '__proto__').number, 2)
  assert.equal(resume(restored, 'new').number, 1)
  assert.equal(readPosition('corrupt'), undefined)
  assert.equal(readPosition(null), undefined)
})
