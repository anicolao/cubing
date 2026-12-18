import { validFocus } from './focus.ts'
import { uid } from './ids.ts'
import { moveNames } from './cube.ts'

// One immutable ID per edition. A lesson can pin the whole record for offline use.
export type Algorithm = {
  id: string
  title: string
  category: string
  notation: string
  credit: string
  focus?: string
}
// Only pinned editions need an immutable algorithm ID.
export function pinAlgorithm(a: Algorithm) {
  return a.id.startsWith('course:') ? { ...a, id: uid() } : a
}

export function validAlgorithm(a: Algorithm) {
  const label = (s: string, n: number) => typeof s === 'string' && !!s.trim() && s.length <= n
  return (
    !!a &&
    typeof a.id === 'string' &&
    /^(?:sys-[a-z0-9-]+|[a-f0-9]{32})$/.test(a.id) &&
    a.id.length <= 64 &&
    label(a.title, 120) &&
    label(a.category, 48) &&
    typeof a.credit === 'string' &&
    a.credit.length <= 240 &&
    (a.focus === undefined || validFocus(a.focus)) &&
    label(a.notation, 599) &&
    a.notation.split(' ').length <= 200 &&
    a.notation.split(' ').every((m) => moveNames.includes(m))
  )
}
export function findAlgorithms<
  T extends Pick<Algorithm, 'title' | 'category' | 'notation'> & {
    credit?: string
    group?: string
    alternatives?: string[][]
  }
>(rows: T[], search: string, category: string, display = (title: string) => title) {
  const normalize = (text: string) =>
    text.trim().replace(/[’′]/g, "'").replace(/\s+/g, ' ').toLowerCase()
  const query = normalize(search)
  const compact = query.replaceAll(' ', '')
  return rows.filter(
    (a) =>
      (!category || a.category === category) &&
      ([a.title, display(a.title), a.category, a.credit ?? a.group ?? ''].some((v) =>
        normalize(v).includes(query)
      ) ||
        a.notation.toLowerCase().replaceAll(' ', '').includes(compact) ||
        a.alternatives?.some((turns) => turns.join('').toLowerCase().includes(compact)))
  )
}
export function recordTurn(moves: string[], token: string) {
  if (moves.at(-1) === token && !token.endsWith('2')) return [...moves.slice(0, -1), token[0] + '2']
  return moves.length < 200 ? [...moves, token] : moves
}

// Retain each edition and its credits, but list an exact move sequence only once.
export function groupAlgorithms(rows: Algorithm[]) {
  const groups = new Map<string, Algorithm[]>()
  for (const a of rows) {
    const group = groups.get(a.notation)
    if (group) group.push(a)
    else groups.set(a.notation, [a])
  }
  return [...groups.values()]
}
