import { labels, solved } from './cube.ts'
import { cs, es, corners, edges } from './twoPhase.ts'

export const slots = [...cs, ...es]
export const names = [...corners, ...edges]
export const slotAt = labels.map((j) => slots.findIndex((slot) => slot.includes(j)))
export const validFocus = (s: unknown): s is string =>
  typeof s === 'string' && /^(?:[01]{20}|(?:[01]{4}0[01]{4}){6})$/.test(s) && s.includes('1')

// Expand whole-piece selections into the same URFDLB order as method targets.
export function facelets(mask: string) {
  return mask.length === 54 ? mask : slotAt.map((i) => mask[i] ?? '0').join('')
}
export function partial(mask: string) {
  return (
    mask.length === 54 &&
    slots.some((slot) => slot.some((j) => mask[j] === '1') && slot.some((j) => mask[j] === '0'))
  )
}
export function union(...masks: string[]) {
  const bits = masks.map(facelets)
  return labels.map((j) => (bits.some((s) => s[j] === '1') ? '1' : '0')).join('')
}

// Assign real pieces to slots. A selected facelet fixes a colour, not a serial
// number. E.g. four yellow edges may still permute, but may not flip.
function assignments(group: number[][], mask: string) {
  const n = group[0].length
  const choices = group.map((slot) =>
    group.flatMap((piece, i) =>
      piece.flatMap((_, twist) => {
        const source = piece.map((_, k) => piece[(k + twist) % n])
        return slot.every((j, k) => mask[j] !== '1' || solved[j] === solved[source[k]])
          ? [{ bit: 1 << i, twist, source }]
          : []
      })
    )
  )
  // Count completions by unused pieces, orientation sum and permutation
  // parity. Counts for either piece type fit exactly in a JS number.
  const size = 1 << group.length
  const bits = new Uint8Array(size)
  for (let i = 1; i < size; i++) bits[i] = bits[i >> 1] + (i & 1)
  const memo = new Float64Array(size * n * 2).fill(-1)
  function count(left: number, sum: number, parity: number): number {
    if (!left) return sum === 0 && parity === 0 ? 1 : 0
    const key = (left * n + sum) * 2 + parity
    if (memo[key] >= 0) return memo[key]
    let total = 0
    for (const { bit, twist } of choices[group.length - bits[left]]) {
      if (left & bit)
        total += count(left ^ bit, (sum + twist) % n, parity ^ (bits[left & (bit - 1)] & 1))
    }
    return (memo[key] = total)
  }
  function place(out: number[], parity: number, rank: number) {
    let left = size - 1,
      sum = 0
    for (const [i, slot] of group.entries()) {
      for (const { bit, twist, source } of choices[i]) {
        if (!(left & bit)) continue
        const next = (sum + twist) % n
        const odd = parity ^ (bits[left & (bit - 1)] & 1)
        const ways = count(left ^ bit, next, odd)
        if (rank >= ways) {
          rank -= ways
          continue
        }
        slot.forEach((j, k) => (out[j] = source[k]))
        left ^= bit
        sum = next
        parity = odd
        break
      }
    }
  }
  return { place, ways: [count(size - 1, 0, 0), count(size - 1, 0, 1)] }
}

function plan(mask: string) {
  const c = assignments(cs, mask),
    e = assignments(es, mask)
  // Rank zero in each even table is the identity. Skip that one
  // combination without rejection sampling, even for very tight masks.
  const even = c.ways[0] * e.ways[0] - 1
  const total = even + c.ways[1] * e.ways[1]
  return { c, e, even, total }
}
let last: { mask: string; table: ReturnType<typeof plan> } | undefined
function table(mask: string) {
  if (mask !== last?.mask) last = { mask, table: plan(facelets(mask)) }
  return last.table
}
export function canShuffle(mask: string) {
  return table(mask).total > 0
}
export function mixedLabels(mask: string, random = Math.random) {
  const { c, e, even, total } = table(mask)
  const out = labels.slice()
  if (!total) return out
  const odd = random() * total < even ? 0 : 1
  const first = odd ? 0 : 1
  // Draw separately to keep the ranks exact even on a fully free cube.
  const edgeCount = e.ways[odd]
  const cornerCount = c.ways[odd]
  const zero = random() * (edgeCount * cornerCount - first) < edgeCount - first
  const corner = zero ? 0 : 1 + Math.floor(random() * (cornerCount - 1))
  const skip = zero ? first : 0
  c.place(out, odd, corner)
  e.place(out, odd, skip + Math.floor(random() * (edgeCount - skip)))
  return out
}
