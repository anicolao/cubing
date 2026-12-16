import type { Turn } from './cube.ts'
export function recentTurns(records: { turns: Turn[]; interrupted?: string }[], remaining = 10000) {
  const history: Turn[][] = []
  for (const record of records) {
    if (!remaining) break
    if (record.interrupted) continue
    const sample = record.turns.slice(-remaining)
    history.push(sample)
    remaining -= sample.length
  }
  return history
}

// A GAN records quarter turns. Treat a double as two timed gestures even
// when it is written as one face turn in the search.
export function notation(turns: string[]) {
  const moves: string[] = []
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i]
    if (t === turns[i + 1]) {
      moves.push(t[0] + '2')
      i++
    } else moves.push(t)
  }
  return moves
}

function median(samples: number[]) {
  const sorted = samples.toSorted((a, b) => a - b)
  const half = sorted.length >> 1
  return (sorted[half] + sorted[(sorted.length - 1) >> 1]) / 2
}

export function pace(history: Turn[][], actual: Turn[], previous: Turn | undefined, ms: number) {
  const samples = new Map<string, number[]>()
  const all: number[] = []
  for (const turns of history) {
    for (let i = 1; i < turns.length; i++) {
      const a = turns[i - 1],
        b = turns[i]
      const dt = b.time - a.time
      if (!(dt > 0 && Number.isFinite(dt))) continue
      all.push(dt)
      for (const key of [b.token, a.token + ' ' + b.token]) {
        if (!samples.has(key)) samples.set(key, [])
        samples.get(key)!.push(dt)
      }
    }
  }
  const typical = all.length ? median(all) : 1
  const costs = new Map<string, number>()
  function interval(a: string, b: string) {
    const pair = a + ' ' + b
    const cached = costs.get(pair)
    if (cached !== undefined) return cached
    let cost = typical
    // Shrink sparse observations toward the solver's usual pace.
    for (const key of [b, pair]) {
      const times = samples.get(key)
      if (times) cost = (times.length * median(times) + 3 * cost) / (times.length + 3)
    }
    costs.set(pair, cost)
    return cost
  }
  function duration(tokens: string[], expand: boolean) {
    let last = previous?.token
    let total = 0
    for (const token of tokens) {
      const t = expand && token.endsWith('2') ? token[0] : token
      if (last) total += interval(last, t)
      if (t !== token) total += interval(t, t)
      last = t
    }
    return total
  }
  const base = duration(
    actual.map((t) => t.token),
    false
  )
  return {
    samples: all.length,
    estimate: (moves: string[]) =>
      all.length && ms > 0 && base > 0 ? Math.round((ms * duration(moves, true)) / base) : null
  }
}
