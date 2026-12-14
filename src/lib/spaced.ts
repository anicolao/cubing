import { courses, stages, type Lesson } from './lessons.ts'
import { triggers } from './triggers.ts'
import type { Attempt, Turn } from './session.ts'

export const sessionSize = 20
export const algorithmSets = [
  ...courses.map((cases, i) => ({ name: stages[i].title, color: stages[i].color, cases })),
  { name: 'Triggers', color: '#bcabff', cases: triggers.map((t) => t.steps[0].lesson) }
]

export type Drill = Attempt & { spaced: NonNullable<Attempt['spaced']> }

// The case ID identifies one presentation in a set. Keep the same drill
// event and turn stream for local storage and private Firestore backup.
export function drillId(a: Attempt, { run, number, assisted }: Drill['spaced']) {
  return ['sr1', a.stage, a.lesson, run, number, Number(assisted)].join('.')
}

export function readDrillId(id: string) {
  const match = /^sr1\.(\d+)\.(\d+)\.([a-f0-9]{32})\.([1-9]|1\d|20)\.([01])$/.exec(id)
  if (!match || !algorithmSets[+match[1]]?.cases[+match[2]]) throw Error('Invalid training case')
  return {
    stage: +match[1],
    lesson: +match[2],
    spaced: { run: match[3], number: +match[4], assisted: match[5] === '1' }
  }
}

// GAN timestamps are relative to the device clock. Measure recognition on
// the display clock and preserve device intervals between turns.
export function timedTurn(token: string, time: number, first: number, recognition: number): Turn {
  return { token, time: recognition + (time - first) }
}

function matches(lesson: Lesson, turns: Turn[]) {
  let i = 0
  for (const expected of lesson.moves) {
    const token = turns[i++]?.token
    if (expected.endsWith('2')) {
      if (token?.[0] !== expected[0] || turns[i++]?.token !== token) return false
    } else if (token !== expected) return false
  }
  return i === turns.length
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

export function buildDeck(records: Attempt[], stage: number) {
  const cards: Card[] = algorithmSets[stage].cases.map(() => ({
    count: 0,
    failures: 0,
    slowRecognition: 0,
    slowExecution: 0,
    interval: 0,
    due: 0,
    last: -1
  }))
  let average: Times | undefined
  const runs = new Map<string, Result[]>()
  const attempts = records
    .filter((a): a is Drill => !!a.spaced && a.stage === stage)
    .sort(
      (a, b) =>
        a.occurredAtMs! - b.occurredAtMs! ||
        a.spaced.run.localeCompare(b.spaced.run) ||
        a.spaced.number - b.spaced.number
    )
  for (const [i, attempt] of attempts.entries()) {
    const { lesson, turns, spaced } = attempt
    const card = cards[lesson]
    const recognition = turns[0].time
    const execution = turns.at(-1)!.time - recognition
    const failed = spaced.assisted || !matches(algorithmSets[stage].cases[lesson], turns)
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
    if (!runs.has(spaced.run)) runs.set(spaced.run, [])
    runs.get(spaced.run)!.push(result)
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
  return { cards, average, runs, count: attempts.length }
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
    .filter(({ card }) => !card.count || card.last !== count - 1)
    .sort((a, b) => rank(a.card) - rank(b.card) || a.card.due - b.card.due || a.tie - b.tie)
  return options[0].lesson
}
