import { validFocus } from './focus.ts'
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
export function findAlgorithms(
  rows: Algorithm[],
  search: string,
  category: string,
  display = (title: string) => title
) {
  const query = search.trim().replace(/[’′]/g, "'").replace(/\s+/g, ' ').toLowerCase()
  return rows.filter(
    (a) =>
      (!category || a.category === category) &&
      ([a.title, display(a.title), a.category, a.credit].some((v) => v.toLowerCase().includes(query)) ||
        a.notation.toLowerCase().replaceAll(' ', '').includes(query.replaceAll(' ', '')))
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
