import { apply, inverse } from '../src/lib/cube.ts'
import { roux } from '../src/lib/method.ts'
import type { Attempt } from '../src/lib/session.ts'

// A synthetic blue/white block, green/white block, Sune and last six edges.
// The default red/white block first appears well after CMLL.
export function blueBlock(map = (face: string) => face): Attempt {
  const tokens = "B L F D F U F' U' F U F' U F U U F' U F F B B D D F F B B U U"
    .split(' ')
    .map((t) => map(t[0]) + t.slice(1))
  return {
    title: 'Physical solve',
    physical: true,
    method: roux,
    stage: 0,
    lesson: 0,
    start: apply(inverse(tokens)),
    turns: tokens.map((token, i) => ({ token, time: 200 * i }))
  }
}

// Insert simultaneous rolls of the two outer layers after the first
// block. A clockwise back turn carries U to L, L to D, D to R and R to U.
// Solve the second block and corners in that grip, then undo the rolls.
export function rolledBlocks(quarters = 2, map = (f: string) => f): Attempt {
  const base = blueBlock()
  const path = base.turns.map((t) => t.token)
  const roll = Array.from({ length: quarters }, () => ['B', "F'"]).flat()
  const ring = 'ULDR'
  const rotated = path.slice(4, 16).map((t) => {
    const i = ring.indexOf(t[0])
    return i < 0 ? t : ring[(i + quarters) % 4] + t.slice(1)
  })
  const moves = [...path.slice(0, 4), ...roll, ...rotated, ...inverse(roll), ...path.slice(16)].map(
    (t) => map(t[0]) + t.slice(1)
  )
  return {
    ...base,
    start: apply(inverse(moves)),
    turns: moves.map((token, i) => ({ token, time: 200 * i }))
  }
}
