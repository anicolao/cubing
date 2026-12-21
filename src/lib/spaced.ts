import type { Card, Drill, Measures, Result, Stats } from './practice.ts'
export type { Drill, Result, Stats } from './practice.ts'
import { recordProgress } from './badges.ts'
import { observe } from './schedule.ts'
export { perfectSession } from './badges.ts'
export { chooseProblem } from './schedule.ts'
import { gradeTiming, gradingOf, variantOf, timed } from './grading.ts'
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

function ema(prior: number | undefined, sample: number) {
  return prior === undefined ? sample : prior + (sample - prior) / 5
}
function update(old: Measures | undefined, sample: Measures) {
  return {
    recognition: ema(old?.recognition, sample.recognition!),
    tps: sample.tps === undefined ? old?.tps : ema(old?.tps, sample.tps)
  }
}

export function executionSpeed(turns: Turn[], freeFace?: string) {
  const first = turns.findIndex((t) => t.token[0] !== freeFace)
  if (first < 0 || first === turns.length - 1) return {}
  const span = turns.at(-1)!.time - turns[first].time
  if (span <= 0) return { invalid: true }
  return { tps: (1000 * (turns.length - first - 1)) / span }
}

export function observeAttempt(lesson: Lesson, { turns, start, spaced, occurredAtMs }: Drill) {
  const failed = spaced.assisted || !matchedAnswer(lesson, start, turns)
  const recognition = failed ? undefined : turns[0].time
  const { tps, invalid } = failed ? {} : executionSpeed(turns, lesson.freeFace)
  return { sample: { at: occurredAtMs ?? 0, failed, recognition, tps }, invalid }
}

export function missedCases(results: Result[]) {
  const counts = new Map<number, number>()
  for (const r of results)
    if (r.failed || r.invalidTiming || r.slowExecution || r.slowRecognition) {
      const id = r.attempt.lesson
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])
}

export function sessionMean(row: Result[], field: keyof Measures) {
  const values = row.flatMap((r) => (r[field] === undefined ? [] : [r[field]]))
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined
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
      practice: {},
      last: -1
    }))
  let average = previous?.average
  const runs = new Map<string, Result[]>(previous?.runs)
  let legacy = previous?.legacy
  const badges = new Map(previous?.badges)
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
    const { lesson, spaced } = attempt
    const card = cards[lesson]

    const { sample, invalid } = observeAttempt(set.cases[lesson], attempt)
    const { failed, recognition, tps } = sample
    const mode = gradingOf(spaced)
    const target = spaced.challenge
    // Preserve grades in old reports, but never use the moving time threshold
    // to evaluate a new challenge.
    const old = spaced.badgeGoal === undefined && !target
    const timing = gradeTiming(mode, old ? { ms: legacy?.recognition } : target, recognition, tps)
    const slowRecognition = timing.slowRecognition
    const slowExecution = old
      ? !failed &&
        timed(mode, 'execution') &&
        legacy?.execution !== undefined &&
        elapsedMs(attempt) > legacy.execution
      : timing.slowExecution
    const invalidTiming =
      !failed &&
      !old &&
      ((timed(mode, 'execution') && (!!invalid || !target?.tps)) ||
        (timed(mode, 'recognition') && !target?.ms))
    const result: Result = {
      attempt,
      failed,
      slowRecognition,
      slowExecution,
      invalidTiming,
      recognition,
      tps
    }
    const row = [...(runs.get(spaced.run) ?? []), result]
    recordProgress(badges, row, size)
    runs.set(spaced.run, row)
    card.last = i
    card.count++
    card.practice = observe(card.practice, variantOf(spaced), sample)
    if (failed) card.failures++
    else {
      if (slowRecognition) card.slowRecognition++
      if (slowExecution) card.slowExecution++
      if (old) {
        legacy = { ...legacy }
        if (timed(mode, 'recognition')) legacy.recognition = ema(legacy.recognition, recognition!)
        if (timed(mode, 'execution')) legacy.execution = ema(legacy.execution, elapsedMs(attempt))
      }
      card.average = update(card.average, result)
      average = update(average, result)
    }
  }
  return {
    cards,
    average,
    legacy,
    runs,
    badges,
    count: count + attempts.length,
    last: attempts.at(-1) ?? previous?.last
  }
}

export function buildDeck(records: Attempt[], stage: number, set: Deck = algorithmSets[stage]) {
  return updateDeck(records, set)!
}
