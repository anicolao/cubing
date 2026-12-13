import { apply, faces } from './cube.ts'
import { maxDepth, pruningTables, step, unreachable, type Stats, type Table } from './pruning.ts'
import { allowedMoves, matches, moveNames, type Search } from './method.ts'
import { notation, pace } from './pace.ts'

export type Comparison = {
  original: string[]
  alternative: string[] | null
  estimate: number | null
  samples: number
  depth: number
  status: 'shortest' | 'unreachable' | 'limit'
  stats: Stats
  outside: string[]
}

// These bound CPU and stack usage. The search can stop immediately after
// proving the minimum, but allow a little more work to rank equal lengths.
const maxVisits = 60_000_000
const tieVisits = 50_000
const root = moveNames.length

function successors(moves: number[]) {
  const bits = (ids: number[]) => ids.reduce((n, m) => n | (1 << m), 0)
  const next = new Uint32Array(root + 1)
  next[root] = bits(moves)
  // Each face has three consecutive entries: clockwise, inverse, half.
  const powers = [1, 3, 2]
  for (const m of moves) {
    const a = Math.floor(m / 3)
    next[m] = bits(
      moves.filter((k) => {
        const b = Math.floor(k / 3)
        if (a === b) {
          // Two turns on one face can be necessary in a directed move set.
          const power = (powers[m % 3] + powers[k % 3]) % 4
          return power !== 0 && !moves.includes(3 * a + powers.indexOf(power))
        }
        // Opposite faces commute. Keep one order (U before D, R before L, F before B).
        return a !== b + 3
      })
    )
  }
  return next
}

export function compare(
  request: Search,
  limit = maxVisits,
  progress?: (depth: number) => void
): Comparison {
  const { start, goal, up, actual, previous, ms, history } = request
  const original = notation(actual.map((t) => t.token))
  const allowed = allowedMoves(goal)
  const moves = allowed.map((t) => moveNames.indexOf(t))
  const outside = [...new Set(original.filter((t) => !allowed.includes(t)))]
  const model = pace(history, actual, previous, ms)
  const stats = { nodes: 0, states: 0, hits: 0, builds: 0 }
  const result: Comparison = {
    stats,
    original,
    alternative: null,
    estimate: null,
    samples: model.samples,
    depth: 0,
    status: 'limit',
    outside
  }
  function candidate(path: string[]) {
    if (!matches(apply(path, start), goal, up)) return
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
    // Always consider a legal recording tied for shortest, even if
    // its particular move order was pruned.
    if (result.alternative?.length === original.length && !outside.length) candidate(original)
    // Canonical ordering saves work during search. Check whether reversing
    // a commuting pair improves the suggested sequence for this solver.
    if (result.alternative && model.samples) {
      for (let i = 1; i < result.alternative.length; i++) {
        const path = result.alternative.slice()
        const a = path[i - 1],
          b = path[i]
        if (Math.abs(faces.indexOf(a[0]) - faces.indexOf(b[0])) === 3) {
          path[i - 1] = b
          path[i] = a
          candidate(path)
        }
      }
    }
    return result
  }
  if (matches(start, goal, up)) {
    candidate([])
    return result
  }
  const next = successors(moves)
  let stopped = false
  for (const batch of pruningTables(start, goal, up, moves, stats)) {
    search(batch.tables, batch.through)
    if (result.alternative || stopped || result.status === 'unreachable') break
  }
  return finish()

  function search(tables: Table[], through: number) {
    const width = tables.length
    const states = new Uint32Array(width * maxDepth)
    const path = new Uint8Array(maxDepth)
    let lower = result.depth + 1
    for (let j = 0; j < width; j++) {
      const t = tables[j]
      states[j] = t.start
      const distance = t.distance[t.start]
      if (distance === unreachable) {
        result.status = 'unreachable'
        return
      }
      lower = Math.max(lower, distance)
    }
    if (lower > through) {
      result.depth = through
      return
    }

    // A bounded memo of fully searched failures. The previous move matters
    // because it affects the successors. Compare every code on a hash hit:
    // collisions cost a cache miss, never a missing solution.
    const slots = 16384
    const failed = new Uint32Array(slots * (width + 2))
    function memoSlot(base: number, previous: number) {
      let hash = previous
      for (let j = 0; j < width; j++) hash = Math.imul(hash ^ states[base + j], 16777619)
      return ((hash ^ (hash >>> 16)) & (slots - 1)) * (width + 2)
    }
    function knownFailure(slot: number, base: number, previous: number, left: number) {
      if (failed[slot] < left || failed[slot + 1] !== previous) return false
      for (let j = 0; j < width; j++) if (failed[slot + 2 + j] !== states[base + j]) return false
      return true
    }

    function visit(d: number, left: number) {
      if (stats.nodes >= limit) {
        stopped = true
        return
      }
      stats.nodes++
      const base = d * width
      const previous = d ? path[d - 1] : root
      let mask = next[previous]
      for (let j = 0; j < width; j++) {
        const t = tables[j]
        const x = d ? step(t.trans, states[base - width + j], previous) : states[j]
        states[base + j] = x
        const gap = left - t.distance[x]
        if (gap < 0) return
        if (gap === 0) mask &= t.down[x]
        if (gap === 1) mask &= t.nonIncreasing[x]
        if (!mask) return
      }
      // Close to the leaves, checking the move masks is cheaper than hashing.
      const slot = left >= 7 ? memoSlot(base, previous) : -1
      if (slot >= 0 && knownFailure(slot, base, previous, left)) return
      while (mask) {
        const m = 31 - Math.clz32(mask)
        mask ^= 1 << m
        path[d] = m
        if (left === 1) {
          // Separate patterns may each accept a different top adjustment.
          // Replay on the original stickers to require one common adjustment.
          candidate(Array.from(path.subarray(0, d + 1), (i) => moveNames[i]))
          if (result.alternative) limit = Math.min(limit, stats.nodes + tieVisits)
        } else {
          visit(d + 1, left - 1)
          if (stopped) return
        }
      }
      if (slot >= 0 && !result.alternative) {
        failed[slot] = left
        failed[slot + 1] = previous
        for (let j = 0; j < width; j++) failed[slot + 2 + j] = states[base + j]
      }
    }
    // The maximum of the pattern distances is an admissible lower bound.
    // Finish every shorter depth before considering a candidate optimal.
    for (let depth = lower; depth <= through; depth++) {
      result.depth = depth - 1
      progress?.(result.depth)
      visit(0, depth)
      if (result.alternative || stopped) return
      result.depth = depth
    }
  }
}
