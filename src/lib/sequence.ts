export type Sequence = { seed: string; number: number }
export const maxNumber = 999999999
export function sequenceId({ seed, number }: Sequence) {
  if (!/^[a-z0-9_-]{1,40}$/.test(seed) || !Number.isInteger(number) || number < 1 || number > maxNumber)
    throw Error('Use 1–40 letters, digits, underscores or hyphens and a positive solve number.')
  return 'v1.' + seed + '.' + number
}
export function parseId(id: string): Sequence {
  const [, seed, index] = id.split('.')
  const value = { seed, number: Number(index) }
  if (sequenceId(value) !== id) throw Error('Unknown scramble sequence.')
  return value
}
export function fresh(): Sequence {
  const seed = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('')
  return { seed, number: 1 }
}
export const following = (s: Sequence) => ({ ...s, number: s.number + 1 })
export const quarters = (tokens: string[]) =>
  tokens.flatMap((t) => (t.endsWith('2') ? [t[0], t[0]] : [t]))

export const defaultSeed = 'cubing'

// An older replay or a late backup is never allowed to rewind a sequence.
export function mergePositions(saved: Map<string, number>, candidates: Iterable<Sequence>) {
  const merged = new Map(saved)
  for (const { seed, number } of candidates) {
    if (number > (merged.get(seed) ?? 0)) merged.set(seed, number)
  }
  return merged
}
export function readPosition(id: unknown) {
  if (typeof id !== 'string') return
  try {
    return parseId(id)
  } catch {
    return
  }
}
export function recordedPositions(rows: { sequence?: string }[]) {
  const next: Sequence[] = []
  for (const row of rows) {
    const seq = readPosition(row.sequence)
    if (seq && seq.number < maxNumber) next.push(following(seq))
  }
  return next
}
export function resume(positions: Map<string, number>, seed = defaultSeed): Sequence {
  return { seed, number: positions.get(seed) ?? 1 }
}
