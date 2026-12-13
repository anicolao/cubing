import { apply, inverse, move, solved, stickers } from './cube.ts'
import { allowedMoves, matches, moveNames, type Search } from './method.ts'
import { notation, pace } from './pace.ts'

export type Comparison = {
  original: string[]
  alternative: string[] | null
  estimate: number | null
  samples: number
  depth: number
  status: 'shortest' | 'unreachable' | 'limit'
  outside: string[]
}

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
const backward = moveNames.map((m) => move(indices, m))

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
  return groups.sort(
    (a, b) => Number(a.from.length !== a.to.length) - Number(b.from.length !== b.to.length)
  )
}

type Span = { offset: number; size: number }
function normalize(state: Uint8Array, spans: Span[]) {
  for (const { offset, size } of spans) {
    for (let i = offset + 1; i < offset + size; i++) {
      const value = state[i]
      let j = i
      while (j > offset && state[j - 1] > value) {
        state[j] = state[j - 1]
        j--
      }
      state[j] = value
    }
  }
}
function hash(state: Uint8Array, length: number) {
  let h = 2166136261
  for (let i = 0; i < length; i++) h = Math.imul(h ^ state[i], 16777619)
  return (h ^ (h >>> 16)) >>> 0
}

// Store projected states densely, with an index into chains of bucket
// entries. A hash is only an index. Every match compares actual locations.
class Frontier {
  width: number
  moves: number[][]
  sorted: Span[] = []
  spans: Span[] = []
  states: Uint8Array
  links: Uint32Array
  parents: Uint32Array
  tokens: Uint8Array
  heads: Uint32Array
  first = 1
  count = 0
  constructor(groups: Group[], reverse: boolean, limit: number) {
    this.moves = reverse ? backward : forward
    let width = 0
    for (const g of groups) {
      const size = (reverse ? g.to : g.from).length
      const span = { offset: width, size }
      if (size > 1) this.sorted.push(span)
      if (g.from.length !== g.to.length) this.spans.push(span)
      width += size
    }
    this.width = width
    this.states = new Uint8Array((limit + 1) * width)
    this.links = new Uint32Array(limit + 1)
    this.parents = new Uint32Array(limit + 1)
    this.tokens = new Uint8Array(limit + 1)
    this.heads = new Uint32Array(2 ** Math.ceil(Math.log2(limit + 1)))
  }
  bucket(h: number) {
    return h & (this.heads.length - 1)
  }
  equal(i: number, state: Uint8Array, n: number) {
    for (let k = 0; k < n; k++) if (this.states[i * this.width + k] !== state[k]) return false
    return true
  }
  insert(state: Uint8Array, h: number, parent = 0, token = 0) {
    const slot = this.bucket(h)
    for (let i = this.heads[slot]; i; i = this.links[i]) {
      if (this.equal(i, state, this.width)) return
    }
    const i = ++this.count
    this.links[i] = this.heads[slot]
    this.heads[slot] = i
    this.parents[i] = parent
    this.tokens[i] = token
    this.states.set(state, i * this.width)
  }
  path(i: number) {
    const path = []
    for (; this.parents[i]; i = this.parents[i]) path.push(moveNames[this.tokens[i]])
    return path
  }
}

// The packed prefix is exact. For asymmetric groups, every location
// demanded by the reverse mask must occur in the forward colour group.
function covers(f: Frontier, fs: Uint8Array, fo: number, b: Frontier, bs: Uint8Array, bo: number) {
  for (let k = 0; k < b.spans.length; k++) {
    const a = f.spans[k],
      z = b.spans[k]
    let j = 0
    for (let i = 0; i < z.size; i++) {
      const target = bs[bo + z.offset + i]
      while (j < a.size && fs[fo + a.offset + j] < target) j++
      if (j === a.size || fs[fo + a.offset + j] !== target) return false
      j++
    }
  }
  return true
}

// Stream one extra BFS layer per side when a full layer won't fit.
// Two sets of move bits can only add false positives on a hash collision.
// Reconstruct and check the exact parent before accepting a meeting.
class MoveIndex {
  low: Uint32Array
  high: Uint32Array
  shift: number
  constructor(limit: number) {
    const bits = Math.min(21, Math.ceil(Math.log2(3 * limit)))
    this.low = new Uint32Array(1 << bits)
    this.high = new Uint32Array(1 << bits)
    this.shift = 32 - bits
  }
  add(h: number, m: number) {
    this.low[h & (this.low.length - 1)] |= 1 << m
    this.high[h >>> this.shift] |= 1 << m
  }
  get(h: number) {
    return this.low[h & (this.low.length - 1)] & this.high[h >>> this.shift]
  }
}

function meetStreamed(
  index: MoveIndex,
  f: Frontier,
  b: Frontier,
  side: Frontier,
  end: number,
  moves: number[],
  candidate: (path: string[]) => void
) {
  const other = side === f ? b : f
  const state = new Uint8Array(side.width)
  const parent = new Uint8Array(side.width)
  for (let i = other.first; i <= other.count; i++) {
    for (const m of moves) {
      const perm = other.moves[m]
      for (let k = 0; k < side.width; k++) state[k] = perm[other.states[i * side.width + k]]
      normalize(state, other.sorted)
      let hints = index.get(hash(state, state.length))
      while (hints) {
        const n = 31 - Math.clz32(hints)
        hints ^= 1 << n
        const undo = other.moves[n]
        for (let k = 0; k < side.width; k++) parent[k] = undo[state[k]]
        normalize(parent, side.sorted)
        const slot = side.bucket(hash(parent, parent.length))
        for (let p = side.heads[slot]; p; p = side.links[p]) {
          if (p > end || !side.equal(p, parent, parent.length)) continue
          const prefix = f.path(side === f ? p : i).reverse()
          const suffix = b.path(side === b ? p : i)
          const middle = side === f ? [moveNames[n], moveNames[m]] : [moveNames[m], moveNames[n]]
          candidate([...prefix, ...middle, ...suffix])
        }
      }
    }
  }
}

export function compare(
  request: Search,
  limit = 750_000,
  progress?: (depth: number) => void
): Comparison {
  const { start, goal, up, actual, previous, ms, history } = request
  const original = notation(actual.map((t) => t.token))
  const allowed = allowedMoves(goal)
  const moves = allowed.map((t) => moveNames.indexOf(t))
  const outside = [...new Set(original.filter((t) => !allowed.includes(t)))]
  const model = pace(history, actual, previous, ms)
  const result: Comparison = {
    original,
    alternative: null,
    estimate: null,
    samples: model.samples,
    depth: 0,
    status: 'limit',
    outside
  }
  function candidate(path: string[]) {
    if (!matches(apply(path, start), goal, up)) throw Error('Invalid meeting')
    const time =
      path.join(' ') === original.join(' ') && ms > 0 && model.samples ? ms : model.estimate(path)
    if (!result.alternative || (time ?? Infinity) < (result.estimate ?? Infinity)) {
      result.status = 'shortest'
      result.alternative = path
      result.estimate = time
      result.depth = path.length
    }
  }
  function finish() {
    // The recording can be a faster representative of a tied shortest
    // route that merged into a previously visited state.
    if (
      result.alternative?.length === original.length &&
      !outside.length &&
      matches(apply(original, start), goal, up)
    )
      candidate(original)
    return result
  }
  if (matches(start, goal, up)) {
    candidate([])
    return result
  }
  const groups = project(start, goal.mask)
  const common = groups.reduce((n, g) => n + (g.from.length === g.to.length ? g.from.length : 0), 0)
  const f = new Frontier(groups, false, limit)
  const b = new Frontier(groups, true, limit)
  function seed(side: Frontier, locations: number[]) {
    const state = Uint8Array.from(locations)
    normalize(state, side.sorted)
    side.insert(state, hash(state, common))
  }
  seed(
    f,
    groups.flatMap((g) => g.from)
  )
  let positions = indices
  for (let i = 0; i < (goal.auf ? 4 : 1); i++) {
    if (b.count >= limit) return result
    seed(
      b,
      groups.flatMap((g) => g.to.map((j) => positions[j]))
    )
    positions = move(positions, up)
  }
  // Both balls contain every state through their current radii. Grow one
  // complete layer at a time. The first intersection has length rF+rB+1.
  // A full arena can still probe the rest of its layer for a meeting.
  let probes = 50_000_000
  while (true) {
    const side = f.count - f.first <= b.count - b.first ? f : b
    const other = side === f ? b : f
    const end = side.count
    const state = new Uint8Array(side.width)
    const mayOverflow = end + (end - side.first + 1) * moves.length > limit
    const index = common === side.width && mayOverflow ? new MoveIndex(limit) : null
    let full = false
    for (let p = side.first; p <= end; p++) {
      for (const m of moves) {
        const perm = side.moves[m]
        for (let k = 0; k < side.width; k++) state[k] = perm[side.states[p * side.width + k]]
        normalize(state, side.sorted)
        const h = hash(state, common)
        index?.add(h, m)
        for (let i = other.heads[other.bucket(h)]; i; i = other.links[i]) {
          if (--probes < 0) return result
          if (!other.equal(i, state, common)) continue
          if (
            common < side.width &&
            !(side === f
              ? covers(f, state, 0, b, b.states, i * b.width)
              : covers(f, f.states, i * f.width, b, state, 0))
          )
            continue
          const prefix = f.path(side === f ? p : i).reverse()
          const suffix = b.path(side === b ? p : i)
          candidate([...prefix, moveNames[m], ...suffix])
        }
        if (result.alternative) continue
        if (side.count >= limit) full = true
        else side.insert(state, h, p, m)
      }
    }
    if (result.alternative) return finish()
    result.depth++
    progress?.(result.depth)
    if (full) {
      if (index) {
        meetStreamed(index, f, b, side, end, moves, candidate)
        if (!result.alternative) result.depth++
      }
      return finish()
    }
    if (end === side.count) {
      result.status = 'unreachable'
      return result
    }
    side.first = end + 1
  }
}
