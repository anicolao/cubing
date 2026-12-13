import { apply, faces, inverse, move } from './cube.ts'
import { labels, cs, es, build } from './twoPhase.ts'
import { sequenceId, type Sequence } from './sequence.ts'

const trivial = new Set([
  labels.join(),
  ...[...faces].flatMap((f) => ['', "'", '2'].map((s) => move(labels, f + s).join()))
])

// v1 uses SHA-256 in counter mode. Every index is independent, including
// rejection draws. Keep the ordering of the slots and draws stable.
export async function randomState(sequence: Sequence) {
  const id = sequenceId(sequence)
  let block = new Uint8Array(0),
    offset = 0,
    counter = 0
  async function draw(n: number) {
    for (;;) {
      if (offset === block.length) {
        block = new Uint8Array(
          await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + '.' + counter++))
        )
        offset = 0
      }
      const byte = block[offset++]
      if (byte < 256 - (256 % n)) return byte % n
    }
  }
  for (;;) {
    const state = labels.slice()
    let parity = 0
    for (const slots of [cs, es]) {
      const pieces = slots.slice()
      for (let i = pieces.length - 1; i > 0; i--) {
        const j = await draw(i + 1)
        if (i !== j) parity ^= 1
        ;[pieces[i], pieces[j]] = [pieces[j], pieces[i]]
      }
      // Each legal permutation pair has exactly two preimages.
      if (slots === es && parity) [pieces[0], pieces[1]] = [pieces[1], pieces[0]]
      const base = slots[0].length
      let sum = 0
      for (let i = 0; i < pieces.length; i++) {
        const twist = i === pieces.length - 1 ? (base - (sum % base)) % base : await draw(base)
        sum += twist
        for (let j = 0; j < base; j++) state[slots[i][(j + twist) % base]] = pieces[i][j]
      }
    }
    if (!trivial.has(state.join())) return state
  }
}

let solve: ReturnType<typeof build> | undefined
export async function scramble(sequence: Sequence) {
  const target = await randomState(sequence)
  solve ??= build(faces)
  const solution = solve(target)
  if (!solution) throw Error('Could not solve the selected position.')
  // Adjacent turns at the phase boundary can be on the same face.
  const moves: string[] = []
  const powers = ['', '', '2', "'"]
  for (const token of inverse(solution)) {
    const prev = moves.at(-1)
    if (prev?.[0] !== token[0]) {
      moves.push(token)
      continue
    }
    moves.pop()
    const n = (powers.lastIndexOf(prev.slice(1)) + powers.lastIndexOf(token.slice(1))) % 4
    if (n) moves.push(token[0] + powers[n])
  }
  if (apply(moves, labels).some((v, i) => v !== target[i])) throw Error('Incorrect scramble route.')
  return moves
}
