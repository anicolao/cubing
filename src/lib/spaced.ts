import { initialContent } from './lessons.ts'
import {
  adjustedMoves,
  adjustments,
  movesFrom,
  satisfies,
  skill,
  type Deck,
  type Lesson
} from './book.ts'
import { apply, inverseTurn } from './cube.ts'
import { elapsedMs, type Attempt, type Turn } from './session.ts'

export const algorithmSets = initialContent.sets
export type Drill = Attempt & { spaced: NonNullable<Attempt['spaced']> }

// GAN timestamps are relative to the device clock. Measure recognition on
// the display clock and preserve device intervals between turns.
export function timedTurn(token: string, time: number, first: number, recognition: number): Turn {
  return { token, time: recognition + (time - first) }
}

export function matches(moves: string[], turns: Turn[]) {
  let i = 0
  for (const expected of moves) {
    const token = turns[i++]?.token
    if (expected.endsWith('2')) {
      if (token?.[0] !== expected[0] || turns[i++]?.token !== token) return false
    } else if (token !== expected) return false
  }
  return i === turns.length
}

export function listed(lesson: Lesson) {
  return [lesson.moves, ...(lesson.alternatives ?? [])]
}

// A symmetric pattern (e.g. Line) may have more than one valid alignment.
// Only allow a single face adjustment before a listed algorithm.
export function answersFor(lesson: Lesson, start: number[]) {
  const choices = listed(lesson)
  if (!lesson.freeFace) return choices
  const goal = lesson.target ?? lesson.goal
  return choices.flatMap((moves) => {
    const aligned = movesFrom(lesson, start, moves)
    const answers = [aligned]
    for (const turn of adjustments(lesson.freeFace)) {
      const adjusted = adjustedMoves(moves, turn)
      const same = adjusted.join(' ') === aligned.join(' ')
      if (!same && !satisfies(apply(adjusted, start), goal)) continue
      if (!same) answers.push(adjusted)
      // Accept aligning first and performing the written moves literally, too.
      if (turn && moves[0][0] === turn[0]) answers.push([inverseTurn(turn), ...moves])
    }
    return answers
  })
}

export function reviewSkills(lesson: Lesson) {
  return listed(lesson).map((moves) => skill({ ...lesson, moves }))
}

type Times = { recognition: number; execution: number }
type Card = {
  count: number
  failures: number
  slowRecognition: number
  slowExecution: number
  average?: Times
  interval: number
  due: number
  last: number
}
export type Result = Times & {
  attempt: Drill
  prior?: Times
  failed: boolean
  slowRecognition: boolean
  slowExecution: boolean
}
function update(old: Times | undefined, sample: Times): Times {
  const { recognition, execution } = sample
  if (!old) return { recognition, execution }
  return {
    recognition: old.recognition + (recognition - old.recognition) / 5,
    execution: old.execution + (execution - old.execution) / 5
  }
}

export type Stats = {
  cards: Card[]
  average: Times | undefined
  runs: Map<string, Result[]>
  count: number
  last?: Drill
}
function compare(a: Drill, b: Drill) {
  return (
    a.occurredAtMs! - b.occurredAtMs! ||
    a.spaced.run.localeCompare(b.spaced.run) ||
    a.spaced.number - b.spaced.number
  )
}
export function updateDeck(records: Attempt[], set: Deck, previous?: Stats): Stats | undefined {
  const cards: Card[] =
    previous?.cards.map((card) => ({ ...card })) ??
    set.cases.map(() => ({
      count: 0,
      failures: 0,
      slowRecognition: 0,
      slowExecution: 0,
      interval: 0,
      due: 0,
      last: -1
    }))
  let average = previous?.average
  const runs = new Map<string, Result[]>(previous?.runs)
  const bySkill = new Map<string, number>()
  set.cases.forEach((l, i) => reviewSkills(l).forEach((key) => bySkill.set(key, i)))
  const attempts = records
    .flatMap((a): Drill[] => {
      if (a.interrupted || !a.spaced) return []
      const e = a.learning
      if (!e) return []
      const lesson = bySkill.get(e.skill)
      if (e.course !== set.course || e.set !== set.id || lesson === undefined) return []
      return [{ ...a, lesson, spaced: a.spaced }]
    })
    .sort(compare)
  if (previous?.last && attempts.length && compare(previous.last, attempts[0]) > 0) return
  const count = previous?.count ?? 0
  for (const [offset, attempt] of attempts.entries()) {
    const i = count + offset
    const { lesson, turns, spaced } = attempt
    const card = cards[lesson]
    const recognition = turns[0].time
    const execution = elapsedMs(attempt)
    const failed =
      spaced.assisted || !answersFor(set.cases[lesson], attempt.start).some((m) => matches(m, turns))
    const slowRecognition = !failed && !!average && recognition > average.recognition
    const slowExecution = !failed && !!average && execution > average.execution
    const result: Result = {
      attempt,
      recognition,
      execution,
      failed,
      slowRecognition,
      slowExecution,
      prior: average
    }
    runs.set(spaced.run, [...(runs.get(spaced.run) ?? []), result])
    card.last = i
    card.count++
    if (failed) card.failures++
    else {
      if (slowRecognition) card.slowRecognition++
      if (slowExecution) card.slowExecution++
      card.average = update(card.average, result)
      average = update(average, result)
    }
    // Intervals count other problems in this set, including across sessions.
    card.interval = failed
      ? 1
      : slowRecognition || slowExecution
        ? 2
        : Math.min(cards.length * 4, Math.max(cards.length, card.interval * 2))
    card.due = i + 1 + card.interval
  }
  return {
    cards,
    average,
    runs,
    count: count + attempts.length,
    last: attempts.at(-1) ?? previous?.last
  }
}

export function buildDeck(records: Attempt[], stage: number, set: Deck = algorithmSets[stage]) {
  return updateDeck(records, set)!
}

export function chooseProblem({ cards, count }: ReturnType<typeof buildDeck>, random = Math.random) {
  // Due mistakes first, then slow responses, unseen cases, then fluent ones.
  // Fall back to the earliest upcoming review when nothing is due.
  const rank = (c: Card) => {
    // Avoid cycling through the same two misses indefinitely.
    if (count - c.due >= cards.length) return 0
    if (!c.count) return 3
    if (c.due > count) return 5
    return c.interval <= 2 ? c.interval : 4
  }
  const options = cards
    .map((card, lesson) => ({ card, lesson, tie: random() }))
    .filter(({ card }) => cards.length === 1 || !card.count || card.last !== count - 1)
    .sort((a, b) => rank(a.card) - rank(b.card) || a.card.due - b.card.due || a.tie - b.tie)
  return options[0].lesson
}
