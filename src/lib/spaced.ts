import { gradingOf, variantOf, timed, times, type Grading, type Variant } from './grading.ts'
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
import { apply, inverseTurn, move } from './cube.ts'
import { reviewTurn, type Review } from './review.ts'
import { elapsedMs, type Attempt, type Turn } from './session.ts'

export const algorithmSets = initialContent.sets
export type Drill = Attempt & { spaced: NonNullable<Attempt['spaced']> }

// GAN timestamps are relative to the device clock. Measure recognition on
// the display clock and preserve device intervals between turns.
export function timedTurn(token: string, time: number, first: number, recognition: number): Turn {
  return { token, time: recognition + (time - first) }
}

const amount = (token: string) => (token.endsWith('2') ? 2 : token.endsWith("'") ? -1 : 1)
function insert(moves: string[]) {
  const open = moves.at(-3)
  return (
    (open === 'R' || open === "F'") && moves.at(-2)?.[0] === 'U' && moves.at(-1) === inverseTurn(open)
  )
}
function flexible(lesson: Lesson) {
  return lesson.flexibleInsert && lesson.goal === 'pair' && lesson.freeFace === 'U'
}

// Only the opening alignment and an explicitly flexible insert use net turns.
export function matches(moves: string[], turns: Turn[], freeFace?: string, flexibleInsert = false) {
  let i = 0
  let j = 0
  if (freeFace) {
    let offset = 0
    while (turns[i]?.token[0] === freeFace) offset += amount(turns[i++].token)
    while (moves[j]?.[0] === freeFace) offset -= amount(moves[j++])
    if (offset % 4) return false
  }
  for (; j < moves.length; j++) {
    const expected = moves[j]
    if (flexibleInsert && j === moves.length - 2 && insert(moves)) {
      let offset = -amount(expected)
      while (turns[i]?.token[0] === 'U') offset += amount(turns[i++].token)
      if (offset % 4) return false
      continue
    }
    const token = turns[i++]?.token
    if (expected.endsWith('2')) {
      if (token?.[0] !== expected[0] || turns[i++]?.token !== token) return false
    } else if (token !== expected) return false
  }
  return i === turns.length
}

export function matchedAnswer(lesson: Lesson, start: number[], turns: Turn[]) {
  return answersFor(lesson, start).find((m) => matches(m, turns, lesson.freeFace, flexible(lesson)))
}

// Keep the hint in sync if the solver overshoots or reverses the top layer.
export function drillTurn(review: Review, answer: string[], token: string, lesson: Lesson) {
  const middle = answer.length - 2
  if (
    flexible(lesson) &&
    insert(answer) &&
    token[0] === 'U' &&
    !review.undo.length &&
    (review.cursor === middle || review.cursor === middle + 1)
  ) {
    const remaining = review.cursor === middle ? amount(review.half || answer[middle]) : 0
    const half = adjustments('U')[(remaining - amount(token) + 4) % 4]
    return { ...review, state: move(review.state, token), half, cursor: middle + Number(!half) }
  }
  return reviewTurn(review, answer, token, false)
}

export function listed(lesson: Lesson) {
  return [lesson.moves, ...(lesson.alternatives ?? [])]
}

// A symmetric pattern (e.g. Line) may have more than one valid alignment.
// Enumerate the distinct alignments for hints and grading.
export function answersFor(lesson: Lesson, start: number[]) {
  const choices = listed(lesson)
  if (!lesson.freeFace) return choices
  const goal = lesson.target ?? lesson.goal
  const paths = choices.flatMap((moves) => {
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
  // Extra finishes are for scoring only. They must solve the actual deal.
  if (flexible(lesson)) {
    for (const moves of choices.filter(insert)) {
      for (const u of ['U', "U'", 'U2']) {
        if (u === moves.at(-2)) continue
        for (const turn of adjustments('U')) {
          const candidate = adjustedMoves(moves.with(-2, u), turn)
          if (satisfies(apply(candidate, start), goal)) paths.push(candidate)
        }
      }
    }
  }
  return paths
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
  average?: Partial<Times>
  interval: number
  due: number
  last: number
}
export type Result = Times & {
  attempt: Drill
  prior?: Partial<Times>
  failed: boolean
  slowRecognition: boolean
  slowExecution: boolean
}
function update(old: Partial<Times> | undefined, sample: Times, mode: Grading) {
  if (mode === 'correctness') return old
  const next = { ...old }
  for (const field of times) {
    if (!timed(mode, field)) continue
    const prior = old?.[field]
    next[field] = prior === undefined ? sample[field] : prior + (sample[field] - prior) / 5
  }
  return next
}

export function perfectSession(row: Result[], size: number) {
  if (!row.length || row.length !== size) return false
  const first = row[0].attempt.spaced
  return row.every(
    ({ attempt: { spaced }, failed, slowRecognition, slowExecution }, i) =>
      !failed &&
      !slowRecognition &&
      !slowExecution &&
      spaced.number === i + 1 &&
      (spaced.size ?? size) === size &&
      gradingOf(spaced) === gradingOf(first) &&
      variantOf(spaced) === variantOf(first)
  )
}

export type Stats = {
  cards: Card[]
  average: Partial<Times> | undefined
  perfect: Record<Grading, Record<Variant, number>>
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
  const counts = (mode: Grading) => ({
    plain: 0,
    masked: 0,
    shuffled: 0,
    ...previous?.perfect[mode]
  })
  const perfect = {
    correctness: counts('correctness'),
    recognition: counts('recognition'),
    execution: counts('execution'),
    combined: counts('combined')
  }
  const size = set.size ?? 20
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
    const failed = spaced.assisted || !matchedAnswer(set.cases[lesson], attempt.start, turns)
    const mode = gradingOf(spaced)
    const slowRecognition =
      !failed &&
      timed(mode, 'recognition') &&
      average?.recognition !== undefined &&
      recognition > average.recognition
    const slowExecution =
      !failed &&
      timed(mode, 'execution') &&
      average?.execution !== undefined &&
      execution > average.execution
    const result: Result = {
      attempt,
      recognition,
      execution,
      failed,
      slowRecognition,
      slowExecution,
      prior: average
    }
    const before = runs.get(spaced.run) ?? []
    const row = [...before, result]
    const first = row[0].attempt.spaced
    if (perfectSession(before, size)) perfect[gradingOf(first)][variantOf(first)]--
    if (perfectSession(row, size)) perfect[mode][variantOf(spaced)]++
    runs.set(spaced.run, row)
    card.last = i
    card.count++
    if (failed) card.failures++
    else {
      if (slowRecognition) card.slowRecognition++
      if (slowExecution) card.slowExecution++
      card.average = update(card.average, result, mode)
      average = update(average, result, mode)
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
    perfect,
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
