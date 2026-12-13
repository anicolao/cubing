import { inverse, move, solved, stickers } from './cube.ts'
import { moveNames, type Target } from './method.ts'

const indices = solved.map((_, i) => i)
const pieces = indices.map((i) =>
  indices.filter((j) => stickers[i].pos.join() === stickers[j].pos.join())
)
const key = (state: number[], i: number) =>
  pieces[i]
    .map((j) => state[j])
    .sort()
    .join('')
// The inverse sticker permutation sends each old location to its new one.
const forward = moveNames.map((m) => move(indices, inverse([m])[0]))

type Group = { from: number[]; to: number[] }
function project(start: number[], mask: string) {
  const groups: Group[] = []
  const singles = new Map<string, number[]>()
  const fixed = new Set<number>()
  for (const i of indices) {
    const piece = pieces[i]
    if (i !== piece[0]) continue
    const selected = piece.filter((j) => mask[j] === '1')
    if (!selected.length) continue
    const j = selected[0]
    if (selected.length >= 2) {
      // Two colours determine the cubie and orientation. Just one labelled
      // sticker location is enough to follow this entire edge or corner.
      const pos = indices.find((k) => start[k] === solved[j] && key(start, k) === key(solved, j))
      if (pos === undefined) throw Error('Missing target piece')
      groups.push({ from: [pos], to: [j] })
      for (const k of pieces[pos]) fixed.add(k)
    } else {
      const id = solved[j] + '-' + piece.length
      if (!singles.has(id)) singles.set(id, [])
      singles.get(id)!.push(j)
    }
  }
  // Unlabelled stickers of the same colour and kind are interchangeable.
  // A custom mask may request only a subset of the available stickers.
  for (const to of singles.values()) {
    const j = to[0]
    const from = indices.filter(
      (k) => !fixed.has(k) && start[k] === solved[j] && pieces[k].length === pieces[j].length
    )
    groups.push({ from, to })
  }
  return groups
}

// Both kinds of cubie have 24 oriented locations. Four base-24 digits
// fit in a small direct-index table. Never sum costs of different tables:
// a single move can make progress in several of them.
const locations = [2, 3].map((n) => indices.filter((i) => pieces[i].length === n))
const inverseMove = moveNames.map((t) => moveNames.indexOf(inverse([t])[0]))
const pairs = 24 * 24
type Pattern = Group & { unordered: boolean }
function patterns(groups: Group[]) {
  const basic: Pattern[] = []
  const extra: Pattern[] = []
  const seen = new Set<string>()
  for (const size of [2, 3]) {
    const labelled = groups.filter((g) => g.from.length === 1 && pieces[g.to[0]].length === size)
    function include(subset: Group[], into: Pattern[]) {
      const to = subset.map((g) => g.to[0])
      if (seen.has(to.join())) return
      seen.add(to.join())
      into.push({ from: subset.map((g) => g.from[0]), to, unordered: false })
    }
    for (let i = 0; i < labelled.length; i += 4) include(labelled.slice(i, i + 4), basic)
    // On large stages, overlapping groups around each face rule out
    // branches that the disjoint groups alone would leave open.
    if (labelled.length >= 8) {
      for (let axis = 0; axis < 3; axis++) {
        for (const side of [-1, 1]) {
          const face = labelled.filter((g) => stickers[g.to[0]].pos[axis] === side)
          if (face.length === 4) include(face, extra)
        }
      }
    }
  }
  for (const g of groups) if (g.from.length > 1) basic.push({ ...g, unordered: true })
  return { basic, extra }
}

// Map every permutation of a set of like-coloured stickers to one code.
// This lookup is independent of piece kind, target and allowed moves.
const sortedCodes = new Map<number, Uint32Array>()
function sortedCodesFor(n: number) {
  let sorted = sortedCodes.get(n)
  if (!sorted) {
    sorted = new Uint32Array(24 ** n)
    const digits = new Uint8Array(n)
    for (let i = 0; i < sorted.length; i++) {
      let code = i
      for (let j = 0; j < n; j++) {
        digits[j] = code % 24
        code = Math.floor(code / 24)
      }
      digits.sort()
      let ordered = 0
      for (let j = 0; j < n; j++) ordered = ordered * 24 + digits[j]
      sorted[i] = ordered
    }
    sortedCodes.set(n, sorted)
  }
  return sorted
}

// Permute two digits per lookup so a move doesn't need a separate
// 24^4-entry transition table for every combination of face and power.
type Transition = { hi: Uint32Array; lo: Uint32Array; sorted?: Uint32Array }
const transitions = new Map<string, Transition>()
function transition(kind: number, n: number, unordered: boolean) {
  const key = [kind, n, unordered].join(':')
  const found = transitions.get(key)
  if (found) return found
  const hi = new Uint32Array(moveNames.length * pairs),
    lo = new Uint32Array(hi.length)
  const slots = locations[kind]
  for (let m = 0; m < moveNames.length; m++) {
    const perm = slots.map((i) => slots.indexOf(forward[m][i]))
    for (let i = 0; i < pairs; i++) {
      const one = perm[i % 24]
      const pair = perm[Math.floor(i / 24)] * 24 + one
      hi[m * pairs + i] = (n < 3 ? 0 : n === 3 ? one : pair) * pairs
      lo[m * pairs + i] = n === 1 ? one : pair
    }
  }
  const trans = { hi, lo, sorted: unordered ? sortedCodesFor(n) : undefined }
  transitions.set(key, trans)
  return trans
}
export function step(t: Transition, x: number, m: number) {
  const base = m * pairs
  const code = t.hi[base + Math.floor(x / pairs)] + t.lo[base + (x % pairs)]
  return t.sorted ? t.sorted[code] : code
}

// Distances beyond the search's stack limit can safely saturate. Keep a
// distinct value for states never reached by the complete reverse BFS.
export const maxDepth = 128
export const unreachable = 255
type Distances = { distance: Uint8Array; down: Uint32Array; nonIncreasing: Uint32Array }
export type Stats = { hits: number; builds: number; states: number; nodes: number }
const cache = new Map<string, Distances>()
const cacheBudget = 48 * 1024 * 1024
let bytes = 0
const sizeOf = (t: Distances) => t.distance.byteLength + t.down.byteLength + t.nonIncreasing.byteLength

export type Table = ReturnType<typeof prepare>
function prepare(p: Pattern, targets: number[][], moves: number[], stats: Stats) {
  const n = p.from.length,
    kind = pieces[p.to[0]].length - 2,
    slots = locations[kind]
  const trans = transition(kind, n, p.unordered)
  function encode(a: number[]) {
    const code = a.reduce((x, i) => 24 * x + slots.indexOf(i), 0)
    return trans.sorted ? trans.sorted[code] : code
  }
  const start = encode(p.from)
  const goals = targets.map((t) => p.to.map((i) => t[i]))
  const key = JSON.stringify([kind, n, p.unordered, goals, moves])
  const found = cache.get(key)
  if (found) {
    stats.hits++
    cache.delete(key)
    cache.set(key, found)
    return { trans, start, ...found }
  }
  stats.builds++
  const distance = new Uint8Array(24 ** n).fill(unreachable)
  const down = new Uint32Array(distance.length),
    nonIncreasing = new Uint32Array(distance.length)
  const queue = new Uint32Array(distance.length)
  let count = 0
  // A mask can require fewer stickers of a colour than remain in play.
  // Seed every possible completion, including all accepted top adjustments.
  function seed(a: number[], lo: number) {
    if (a.length === n) {
      const x = encode(a)
      if (distance[x] === unreachable) {
        distance[x] = 0
        queue[count++] = x
      }
      return
    }
    for (let i = lo; i < slots.length; i++) {
      if (!a.includes(slots[i])) seed([...a, slots[i]], i + 1)
    }
  }
  for (const a of goals) seed(a, 0)
  // Reverse BFS visits each code once, even for one-way move sets.
  // Store *forward* moves that reduce or preserve the distance. These
  // masks let the search rule out multiple children in a single operation.
  for (let i = 0; i < count; i++) {
    const x = queue[i]
    for (let k = 0; k < moves.length; k++) {
      const m = moves[k],
        y = step(trans, x, inverseMove[m])
      if (distance[y] === unreachable) {
        distance[y] = Math.min(maxDepth + 1, distance[x] + 1)
        queue[count++] = y
      }
      if (distance[y] > distance[x]) down[y] |= 1 << m
      if (distance[y] >= distance[x]) nonIncreasing[y] |= 1 << m
    }
  }
  stats.states += count
  const entry = { distance, down, nonIncreasing }
  cache.set(key, entry)
  bytes += sizeOf(entry)
  while (bytes > cacheBudget) {
    const oldest = cache.keys().next().value!
    bytes -= sizeOf(cache.get(oldest)!)
    cache.delete(oldest)
  }
  return { trans, start, ...entry }
}

export function* pruningTables(
  start: number[],
  goal: Target,
  up: string,
  moves: number[],
  stats: Stats
) {
  const targets = [goal.alignment ?? indices]
  if (goal.auf) for (let i = 1; i < 4; i++) targets.push(move(targets[i - 1], up))
  const { basic, extra } = patterns(project(start, goal.mask))
  const build = (p: Pattern) => prepare(p, targets, moves, stats)
  const tables = basic.map(build)
  // Short splits rarely recover the cost of building the overlapping
  // patterns. Only build those if the first eight depths fail.
  yield { tables, through: extra.length ? 8 : maxDepth }
  if (extra.length) yield { tables: [...tables, ...extra.map(build)], through: maxDepth }
}
