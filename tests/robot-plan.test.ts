import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, stickers } from '../src/lib/cube.ts'
import { claws } from '../src/lib/robotHealth.ts'
import { plan } from '../src/lib/robotPlan.ts'

const target = "U' R B L' U F R D F' R L' B R' F' U' B' D U' R F".split(' ')
const identity = stickers.map((_, i) => i)

test('All 32 health profiles preserve the full scramble on labelled stickers', () => {
  for (let mask = 0; mask < 32; mask++) {
    const enabled = [...claws].filter((f, i) => mask & (1 << i)).join('')
    const { motors, manual } = plan(target, enabled)
    assert.ok(motors.every((m) => enabled.includes(m[0]) && /^[RFDBL]'?$/.test(m)))
    assert.deepEqual(apply([...motors, ...manual], identity), apply(target, identity), enabled)
    assert.ok(manual.length <= 20)
    if (enabled.length >= 3) assert.ok(manual.length < 10, enabled)
    if (enabled === claws) assert.deepEqual(manual, [])
    if (!enabled) assert.deepEqual(manual, target)
  }
})
test('A disabled first move does not force a manual scramble', () => {
  const { motors, manual } = plan(target, 'RFDB')
  assert.ok(motors.length > 0)
  assert.equal(manual.length, 1)
  assert.equal(manual[0], "L'")
  assert.deepEqual(plan(['U', 'D', "U'", 'F'], 'RFDB').manual, [])
  assert.throws(() => plan(target, 'RU'))
  assert.throws(() => plan(target, 'RR'))
})
test('A zero motor prefix is valid and an available route stays unchanged', () => {
  assert.deepEqual(plan(['L'], 'RFDB').motors, [])
  assert.deepEqual(plan(['R', 'F'], 'RF').motors, ['R', 'F'])
  assert.deepEqual(plan(['U', 'D'], 'D').manual, ['U'])
})
