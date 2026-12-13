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
