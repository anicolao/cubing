import {
  countedMoves,
  endsInInsert,
  freeOpening,
  listed,
  withinSpacedLimit,
  type Step
} from '../book.ts'

// Pick contrasting ways to learn the case. Estimate finger work only to
// suggest a comparison. The solver's actual times decide which is faster.
export function routePicks(lesson: Step) {
  const picks = new Map<string[], string>()
  const options = listed(lesson)
    .filter((m) => withinSpacedLimit(lesson, m))
    .map((moves) => {
      const body = moves.slice(freeOpening({ ...lesson, moves }))
      return {
        moves,
        count: countedMoves(body),
        insert: endsInInsert(body),
        grip: body.every((t) => 'RU'.includes(t[0]))
          ? 'R/U'
          : body.every((t) => 'FU'.includes(t[0]))
            ? 'F/U'
            : '',
        doubles: body.filter((t) => t.endsWith('2')).length,
        repeated: body.some((t, i) => i && t[0] === body[i - 1][0])
      }
    })
    .sort((a, b) => a.count - b.count)
  if (!options.length) return picks
  const first = options[0]
  picks.set(first.moves, 'Start here')
  const insert = options.find((o) => o.insert && !o.repeated)
  if (insert && insert !== first) picks.set(insert.moves, 'Short insert finish')
  const right = options.find((o) => o.grip === 'R/U')
  const single = right ?? options.find((o) => o.grip === 'F/U')
  if (single && !picks.has(single.moves)) picks.set(single.moves, single.grip + ' only')
  if (right) {
    const quick = options
      .filter(
        (o) => o.grip === 'R/U' && !o.repeated && o.count > right.count && o.doubles < right.doubles
      )
      .sort((a, b) => a.doubles - b.doubles)[0]
    if (quick) picks.set(quick.moves, 'Try for speed')
  }
  if (picks.size < 2) {
    const other = options.find((o) => o !== first && !o.repeated)
    if (other) picks.set(other.moves, 'Compare')
  }
  return picks
}
