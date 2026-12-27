import { freeOpening, listed, type Content, type Lesson } from '../book.ts'

type Pattern = { title: string; moves: string[] }
type Group = {
  at: number
  moves: string[]
  name?: string
  focused?: boolean
  free?: boolean
}

// Match the displayed moves, including the user's preferred solution. Only
// the opening alignment can be left out of a learned pattern.
export function moveGroups(
  content: Content,
  lesson: Lesson,
  moves: string[],
  active?: Pattern,
  shared: Pattern[] = []
) {
  const groups: Group[] = []
  const patterns: Pattern[] = [...content.triggers]
  for (const chapter of content.courses) {
    const current = chapter.includes(lesson)
    for (const known of chapter) {
      const body = known.moves.slice(freeOpening(known))
      // A pair lesson teaches the short moves used in longer cases. Other
      // chapters can also compose full algorithms, e.g. Line + U2 + L shape.
      if (known.goal === 'pair' && known.freeFace && body.length === 3) {
        for (const route of listed(known)) {
          const turns = route.slice(freeOpening({ ...known, moves: route }))
          if (turns.length !== 3) continue
          const name = known.title.replace(/^\d+m? · /, '')
          patterns.push({ title: turns[1] === 'U2' ? name.replace(/Insert$/, 'U2') : name, moves: turns })
        }
      } else if (
        current &&
        known !== lesson &&
        known.goal !== 'pair' &&
        body.length >= 3 &&
        body.length < moves.length
      ) {
        patterns.push({ title: known.title, moves: body })
      }
    }
    if (current) break
  }
  patterns.sort((a, b) => b.moves.length - a.moves.length)
  if (active) patterns.unshift(active)
  const fallback = shared
    .filter((t) => !patterns.some((p) => p.moves.join(' ') === t.moves.join(' ')))
    .sort((a, b) => b.moves.length - a.moves.length)
  const matches = (p: Pattern, at: number) =>
    p.moves.length > 0 && p.moves.every((t, i) => t === moves[at + i])
  let at = 0
  while (lesson.freeFace && moves[at]?.[0] === lesson.freeFace) at++
  if (at) groups.push({ at: 0, moves: moves.slice(0, at), free: true })
  while (at < moves.length) {
    // Do not let a longer algorithm swallow the trigger being taught.
    const found =
      patterns.find(
        (p) =>
          matches(p, at) &&
          (!active || p === active || !p.moves.some((_, i) => i && matches(active, at + i)))
      ) ??
      fallback.find(
        (p) => matches(p, at) && !p.moves.some((_, i) => i && patterns.some((t) => matches(t, at + i)))
      )
    if (found) {
      groups.push({ at, moves: found.moves, name: found.title, focused: found === active })
      at += found.moves.length
    } else {
      const last = groups.at(-1)
      if (last && !last.name && !last.free) last.moves.push(moves[at])
      else groups.push({ at, moves: [moves[at]] })
      at++
    }
  }
  return groups
}
