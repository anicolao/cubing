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
