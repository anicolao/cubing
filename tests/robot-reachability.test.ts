import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, stickers } from '../src/lib/cube.ts'

// Label stickers individually so a move sequence gives a permutation.
const identity = stickers.map((_, i) => i)

// Build a lower bound by sifting permutations through a stabilizer chain.
// At row i each representative fixes stickers 0..i-1 and maps i to a
// distinct destination. Choosing one entry per row gives distinct products.
// We only need a lower bound: reaching the legal cube count proves coverage.
function reachableLowerBound(generators: number[][]) {
  const rows = identity.map((i) => new Map([[i, identity]]))
  const reps = [...generators]
  function insert(a: number[], b: number[]) {
    let p = a.map((i) => b[i])
    for (let i = 0; i < p.length; i++) {
      if (p[i] === i) continue
      const undo = rows[i].get(p[i])
      if (!undo) {
        const inverse = Array<number>(p.length)
        p.forEach((at, j) => (inverse[at] = j))
        rows[i].set(p[i], inverse)
        reps.push(p)
        return
      }
      // Cancel this image before considering the next sticker.
      p = p.map((j) => undo[j])
    }
  }
  // Process new representatives too. Each insertion fills a vacant cell.
  for (let i = 0; i < reps.length; i++) {
    insert(identity, reps[i])
    for (let j = 0; j <= i; j++) {
      insert(reps[i], reps[j])
      insert(reps[j], reps[i])
    }
  }
  return rows.reduce((n, row) => n * BigInt(row.size), 1n)
}

test('Skipping both U and L fixes both UL stickers in the robot frame', () => {
  const ul = identity.filter((i) => stickers[i].pos.join() === '-1,1,0')
  assert.equal(ul.length, 2)
  for (const face of 'RFBD') {
    const p = apply([face], identity)
    assert.deepEqual(
      ul.map((i) => p[i]),
      ul
    )
  }
  const half = apply(['L2'], identity)
  for (const i of ul) assert.deepEqual(stickers[half[i]].pos, [-1, -1, 0])
})

test('Including L2 reaches the full cube group even with a base turn after each side', () => {
  // A subset of the proposed moves suffices. There is no length limit here.
  const generators = ['R', 'F', 'B', 'L2'].map((side) => apply([side, 'D'], identity))
  // 8! corners, 12! edges, matching permutation parity, constrained twists and flips.
  const legal = ((40320n * 479001600n) / 2n) * 3n ** 7n * 2n ** 11n
  assert.equal(reachableLowerBound(generators), legal)
})
