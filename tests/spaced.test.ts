import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  answersFor,
  updateDeck,
  algorithmSets,
  buildDeck,
  chooseProblem,
  timedTurn,
  executionSpeed,
  sessionMean,
  missedCases,
  type Stats,
  type Drill
} from '../src/lib/spaced.ts'
import { assess, badgeKey, coverage, estimate, plan, day } from '../src/lib/badges.ts'
import { gradingModes, type Grading, type Variant } from '../src/lib/grading.ts'
import { observe, combine } from '../src/lib/schedule.ts'
import { quarters } from '../src/lib/sequence.ts'
import { newReview, reviewTurn } from '../src/lib/review.ts'
import { apply, reached, move, faces } from '../src/lib/cube.ts'

import { initialContent } from '../src/lib/lessons.ts'
import { evidence, skill, trainingStart, movesFrom, satisfies } from '../src/lib/book.ts'
const run = 'a'.repeat(32)
function drill(number: number, lesson: number, recognition = 500, execution = 1000, stage = 1): Drill {
  const c = algorithmSets[stage].cases[lesson]
  const moves = quarters(c.moves)
  return {
    physical: false,
    learning: evidence(
      initialContent.book,
      algorithmSets[stage].name,
      c,
      'review',
      false,
      algorithmSets[stage].id
    ),
    stage,
    lesson,
    title: c.title,
    start: c.start,
    occurredAtMs: 10000 * number,
    spaced: { run, number, assisted: false },
    turns: moves.map((token, i) =>
      timedTurn(
        token,
        123456 + (moves.length > 1 ? Math.round((execution * i) / (moves.length - 1)) : 0),
        123456,
        recognition
      )
    )
  }
}
const first = () => 0
function credits(stats: Stats, mode: Grading, variant: Variant = 'plain') {
  return stats.badges.get(badgeKey(mode, variant))?.count ?? 0
}

test('Every case finishes on the last quarter turn, with either half-turn direction', () => {
  for (const [stage, set] of algorithmSets.entries())
    for (const [lesson, c] of set.cases.entries()) {
      for (const reverse of [false, true]) {
        const a = drill(20, lesson, 500, 1000, stage)
        let review = newReview(c.start)
        let i = 0
        for (const move of c.moves) {
          for (const token of quarters([move])) {
            assert.ok(!reached(review.state, c.goal), c.title)
            const direction = reverse && move.endsWith('2') ? token + "'" : token
            a.turns[i++].token = direction
            review = reviewTurn(review, c.moves, direction, false)
          }
        }
        assert.ok(reached(review.state, c.goal), c.title)
        assert.equal(review.cursor, c.moves.length)
        assert.equal(buildDeck([a], stage).runs.get(run)![0].failed, false)
        assert.equal(a.learning!.skill, skill(c))
      }
    }
  const a = drill(1, 0)
  a.learning!.course = 'independent-fork'
  assert.equal(buildDeck([a], 1).count, 0)
})

test('Measure recognition and execution independently against only earlier correct answers from this set', () => {
  const wrong = drill(3, 2, 10000, 6000)
  wrong.turns.unshift({ token: 'D', time: 9998 }, { token: "D'", time: 9999 })
  const assisted = drill(4, 2, 100, 100)
  assisted.spaced.assisted = true
  const history = [
    drill(1, 0),
    drill(2, 1, 1000, 1000),
    wrong,
    assisted,
    drill(5, 3, 600, 1500),
    drill(6, 2, 900, 2000)
  ]
  const deck = buildDeck([drill(1, 0, 8000, 300, 2), ...history.toReversed()], 1)
  const rows = deck.runs.get(run)!
  assert.equal(rows.length, 6)
  assert.deepEqual(
    rows.map((r) => [r.failed, r.slowRecognition, r.slowExecution]),
    [
      [false, false, false],
      [false, true, false],
      [true, false, false],
      [true, false, false],
      [false, false, true],
      [false, true, true]
    ]
  )
  assert.deepEqual(
    rows.slice(2, 4).map((r) => [r.recognition, r.tps]),
    [
      [undefined, undefined],
      [undefined, undefined]
    ]
  )
  assert.deepEqual(deck.legacy, { recognition: 660, execution: 1280 })
  assert.equal(deck.cards[2].failures, 2)
  assert.deepEqual(deck.cards[2].average, {
    recognition: 900,
    tps: (history.at(-1)!.turns.length - 1) / 2
  })
})

test('A mistake outranks slow recognition or execution, which outranks fluent cases across sessions', () => {
  for (const [r, e] of [
    [900, 900],
    [500, 1400]
  ]) {
    const slow = drill(2, 1, r, e)
    const miss = drill(3, 2)
    miss.turns[0].token = 'D'
    const records = [drill(1, 0), slow, miss]
    assert.equal(chooseProblem(buildDeck(records, 1), first, { now: 40000, position: 3 }), 3)
    records.push(drill(4, 3))
    assert.equal(chooseProblem(buildDeck(records, 1), first, { now: 40000, position: 3 }), 2)
    const next = drill(1, 2, 400, 800)
    next.occurredAtMs = 50000
    next.spaced.run = 'b'.repeat(32)
    records.push(next)
    const deck = buildDeck(records, 1)
    assert.equal(chooseProblem(deck, first, { now: 50000, targets: { ms: 500, tps: 100 } }), 1)
    assert.equal(deck.runs.size, 2)
    assert.equal(deck.runs.get(run)!.length, 4)
    assert.deepEqual(
      deck.cards[2].practice.plain?.map((a) => a.failed),
      [true, false]
    )
  }
})

test('Repeated misses still leave room for new cases and never repeat back to back', () => {
  const history: Drill[] = []
  for (let n = 1; n <= 20; n++) {
    const next = chooseProblem(buildDeck(history, 2), first)
    assert.notEqual(next, history.at(-1)?.lesson)
    const a = drill(n, next, 500, 1000, 2)
    a.spaced.assisted = true
    history.push(a)
  }
  assert.equal(new Set(history.map((a) => a.lesson)).size, 10)
})

test('Incremental review matches full replay and detects out-of-order input', () => {
  const set = algorithmSets[1]
  const rows = Array.from({ length: 237 }, (_, i) => drill(i + 1, i % 3, 100 + i, 200 + i))
  const first = updateDeck(rows.slice(0, 100), set)!
  const next = updateDeck(rows.slice(100, 200), set, first)!
  assert.deepEqual(updateDeck(rows.slice(200), set, next), buildDeck(rows, 1))
  assert.equal(updateDeck([rows[10]], set, next), undefined)
  assert.deepEqual(updateDeck([{ ...rows[4], interrupted: 'reset' }], set, next), next)
})

test('Full F2L gives credit for Fridrich 5b and 14b when the deck presents 5a and 14a', () => {
  const set = algorithmSets[5]
  for (const n of [5, 14]) {
    const i = set.cases.findIndex((c) => c.title.startsWith('F2L ' + n + 'a ·'))
    const other = initialContent.courses[1].find((c) => c.title.startsWith('F2L ' + n + 'b ·'))!
    const a = drill(1, i, 500, 1000, 5)
    a.turns = quarters(other.moves).map((token, j) => ({ token, time: 500 + j * 100 }))
    const result = buildDeck([a], 5)
    assert.equal(result.cards[i].failures, 0)
    assert.equal(result.cards[i].average?.recognition, 500)
    assert.equal(result.runs.get(run)![0].failed, false)
  }
})

test('OLL drills vary U, record the displayed case and grade the same skill in every alignment', () => {
  for (const [i, c] of algorithmSets[2].cases.entries()) {
    assert.equal(c.freeFace, 'U')
    const samples = ['', 'U', 'U2', "U'"].map((offset, j) => {
      const a = drill(j + 1, i, 500, 1000, 2)
      a.start = trainingStart(c, () => j / 4)
      assert.deepEqual(a.start, offset ? move(c.start, offset) : c.start)
      const moves = movesFrom(c, a.start.slice())
      assert.ok(satisfies(apply(moves, a.start), c.target ?? c.goal))
      a.turns = quarters(moves).map((token, k) => ({ token, time: 500 + k * 80 }))
      return a
    })
    const deck = buildDeck(samples, 2)
    assert.equal(deck.cards[i].count, 4)
    assert.equal(deck.cards[i].failures, 0)
    // Following the written solution from the unadjusted position would miss the real start.
    const wrong = samples[1]
    wrong.turns = samples[0].turns
    if (!satisfies(apply(c.moves, wrong.start), c.target ?? c.goal))
      assert.equal(buildDeck([wrong], 2).cards[i].failures, 1)
  }
})

test('All six free faces work and a setup that already reaches the goal is skipped', () => {
  const c = algorithmSets[4].cases[0]
  assert.deepEqual(
    trainingStart(c, () => 0.5),
    c.start
  )
  for (const freeFace of faces) {
    const item = { ...c, freeFace }
    const start = trainingStart(item, () => 0.5)
    assert.deepEqual(start, move(c.start, freeFace + '2'))
    assert.ok(satisfies(apply(movesFrom(item, start), start), item.goal))
  }
  const one = { ...c, freeFace: 'U', start: apply(["U'"]), moves: ['U'] }
  for (const r of [0, 0.25, 0.5, 0.75]) {
    const start = trainingStart(one, () => r)
    assert.equal(reached(start, 'solve'), false)
    assert.equal(reached(apply(movesFrom(one, start), start), 'solve'), true)
  }
})

test('Free-face alignment may be separate or combined with the first written turn', () => {
  const lesson = {
    ...algorithmSets[4].cases[0],
    freeFace: 'U',
    moves: ['U', 'R'],
    start: apply(["R'", "U'"])
  }
  const aligned = answersFor(lesson, move(lesson.start, 'U'))
  assert.deepEqual(aligned, [['R'], ["U'", 'U', 'R']])
})

test('Replay legacy grades with their original moving thresholds and exclude failures', () => {
  const modes = ['correctness', 'recognition', 'execution', 'combined'] as const
  for (const grading of modes) {
    const slow = drill(1, 1, 1500, 3000)
    Object.assign(slow.spaced, { grading, run: 'slow' })
    slow.occurredAtMs = 20000
    const deck = buildDeck([drill(1, 0), slow], 1)
    const result = deck.runs.get('slow')![0]
    const r = grading === 'combined' || grading === 'recognition'
    const e = grading === 'combined' || grading === 'execution'
    assert.equal(result.slowRecognition, r)
    assert.equal(result.slowExecution, e)
    assert.deepEqual(deck.legacy, { recognition: r ? 700 : 500, execution: e ? 1400 : 1000 })
    const fresh = buildDeck([slow], 1)
    assert.equal(fresh.legacy?.recognition, r ? 1500 : undefined)
    assert.equal(fresh.legacy?.execution, e ? 3000 : undefined)
    for (const assisted of [true, false]) {
      const miss = drill(1, 1)
      Object.assign(miss.spaced, { grading, assisted, size: 1 })
      if (!assisted) miss.turns.unshift({ token: 'D', time: 0 }, { token: "D'", time: 1 })
      const stats = buildDeck([miss], 1, { ...algorithmSets[1], size: 1 })
      assert.equal(stats.cards[1].practice.plain?.[0].failed, true)
      assert.equal(stats.cards[1].failures, 1)
      assert.equal(credits(stats, grading), 0)
      assert.equal(stats.average, undefined)
    }
  }
})

test('Badge credit requires a complete perfect run in one mode and is stable on replay', () => {
  const set = algorithmSets[1]
  let n = 0
  const rows = Array.from({ length: 9 }, (_, j) =>
    Array.from({ length: j === 2 ? 19 : 20 }, (_, i) => {
      const a = drill(i + 1, 0, 500, 1000)
      a.occurredAtMs = ++n
      a.spaced.run = 'run-' + j
      // The original format implies combined grading.
      if (j !== 0) {
        a.spaced.size = 20
        a.spaced.grading = j === 4 ? 'recognition' : j === 6 ? 'execution' : 'correctness'
      }
      if (j === 4 && i === 2) a.turns = drill(3, 0, 800).turns
      if (j === 6 && i === 2) a.turns = drill(3, 0, 5000).turns
      return a
    })
  ).flat()
  const stats = buildDeck(rows, 1)
  assert.deepEqual(
    gradingModes.map((mode) => credits(stats, mode)),
    [5, 0, 1, 1]
  )
  const first = updateDeck(rows.slice(0, 100), set)!
  assert.deepEqual(updateDeck(rows.slice(100), set, first), stats)
  const tail = rows.slice(-20)
  for (const invalid of [
    tail.slice(1),
    [...tail.slice(0, -1), { ...tail[19], spaced: { ...tail[19].spaced, variant: 'masked' as const } }],
    [...tail, tail[19]],
    [...tail.slice(0, -1), { ...tail[19], interrupted: 'paused' as const }],
    [...tail.slice(0, -1), { ...tail[19], spaced: { ...tail[19].spaced, number: 19 } }],
    [
      ...tail.slice(0, -1),
      { ...tail[19], spaced: { ...tail[19].spaced, grading: 'execution' as const } }
    ]
  ])
    assert.equal(credits(buildDeck(invalid, 1), 'correctness'), 0)
  assert.equal(credits(buildDeck(tail.slice(0, 3), 1, { ...set, size: 3 }), 'correctness'), 0)
  assert.equal(buildDeck(tail, 0).count, 0)
})

test('All twelve badges earn credit separately, including across projection batches', () => {
  const variants: Variant[] = ['masked', 'plain', 'shuffled']
  const set = { ...algorithmSets[1], size: 2 }
  let stats = updateDeck([], set)!
  const records: Drill[] = []
  for (const grading of gradingModes) {
    for (const variant of variants) {
      const run = grading + '-' + variant
      assert.equal(credits(stats, grading, variant), 0)
      for (const number of [1, 2]) {
        const attempt = drill(number, 0)
        attempt.occurredAtMs = records.length + 1
        Object.assign(attempt.spaced, { run, grading, variant, size: 2 })
        records.push(attempt)
        stats = updateDeck([attempt], set, stats)!
        assert.equal(credits(stats, grading, variant), number - 1)
      }
    }
  }
  assert.deepEqual(buildDeck(records, 1, set), stats)
  for (const mode of gradingModes)
    for (const variant of variants) assert.equal(credits(stats, mode, variant), 1)
  const extra = { ...records.at(-1)!, occurredAtMs: records.length + 1 }
  const replay = updateDeck([extra], set, stats)!
  assert.equal(credits(replay, 'combined', 'shuffled'), 0)
  assert.equal(credits(stats, 'combined', 'shuffled'), 1)
})

test('Older masked and shuffled sessions contribute to the masked badge on replay', () => {
  const records = (['masked', 'both'] as const).map((variant) => {
    const a = drill(1, 0)
    a.spaced = { ...a.spaced, run: variant, variant, size: 1 }
    return a
  })
  const stats = buildDeck(records, 1, { ...algorithmSets[1], size: 1 })
  assert.equal(credits(stats, 'combined', 'masked'), 2)
  assert.equal(stats.badges.size, 1)
})

const challenge = { id: 'first', ms: 500, tps: 2 }
test('A single-turn cross case counts for recognition and leaves exactly 19 TPS samples', () => {
  const attempts = Array.from({ length: 20 }, (_, i) => {
    const a = drill(i + 1, i === 5 ? 1 : 0, 500, 1000, 0)
    Object.assign(a.spaced, { grading: 'combined', badgeGoal: 1, challenge })
    return a
  })
  const stats = buildDeck(attempts, 0)
  const row = stats.runs.get(run)!
  assert.equal(row[5].tps, undefined)
  assert.equal(row[5].recognition, 500)
  assert.equal(row.filter((r) => r.tps !== undefined).length, 19)
  assert.equal(sessionMean(row, 'tps'), 2)
  assert.deepEqual(stats.average, { recognition: 500, tps: 2 })
  assert.equal(stats.badges.get(badgeKey('combined', 'plain', challenge))?.count, 1)
  const single = drill(1, 1, 700, 0, 0)
  Object.assign(single.spaced, { grading: 'execution', badgeGoal: 1, challenge })
  const only = buildDeck([single], 0, { ...algorithmSets[0], size: 1 })
  assert.equal(only.badges.size, 0)
  assert.equal(only.average?.tps, undefined)
  assert.equal(only.average?.recognition, 700)
  attempts[5].turns[0].time++
  assert.equal(buildDeck(attempts, 0).badges.size, 0)
})

test('Use quarter-turn intervals after opening alignment, with no speed from a single turn or tied timestamps', () => {
  const turns = [
    { token: 'U', time: 123 },
    { token: "U'", time: 1000 },
    { token: 'R', time: 2500 },
    { token: 'U', time: 2900 },
    { token: "R'", time: 3000 }
  ]
  assert.deepEqual(executionSpeed(turns, 'U'), { tps: 4 })
  assert.deepEqual(executionSpeed(turns.slice(0, 3), 'U'), {})
  assert.deepEqual(
    executionSpeed(
      turns.map((t) => ({ ...t, time: 20 })),
      'U'
    ),
    { invalid: true }
  )
})

test('Only an unaided listed solution counts towards either time, regardless of grading mode', () => {
  for (const grading of gradingModes) {
    const attempts = [drill(1, 0), drill(2, 0, 5, 50), drill(3, 0, 9000, 6000), drill(4, 0, 600, 2000)]
    for (const a of attempts)
      Object.assign(a.spaced, {
        grading,
        challenge: grading === 'correctness' ? undefined : challenge,
        badgeGoal: 1
      })
    attempts[1].spaced.assisted = true
    attempts[2].turns.unshift({ token: 'D', time: 8000 }, { token: "D'", time: 8100 })
    const deck = buildDeck(attempts, 1)
    const row = deck.runs.get(run)!
    assert.deepEqual(
      row.map((r) => [r.recognition, r.tps]),
      [
        [500, 2],
        [undefined, undefined],
        [undefined, undefined],
        [600, 1]
      ]
    )
    assert.equal(sessionMean(row, 'recognition'), 550)
    assert.equal(sessionMean(row, 'tps'), 1.5)
    assert.deepEqual(deck.average, { recognition: 520, tps: 1.8 })
    assert.deepEqual(
      deck.cards[0].practice.plain?.map((r) => r.tps),
      [2, undefined, undefined, 1]
    )
    assert.equal(row[0].slowExecution || row[0].slowRecognition, false)
    assert.equal(row[3].slowExecution, grading === 'execution' || grading === 'combined')
    assert.equal(row[3].slowRecognition, grading === 'recognition' || grading === 'combined')
  }
})

test('Suggest sustainable goals, unlock only this variant and retain history across challenge restarts', () => {
  const set = { ...algorithmSets[1], size: 2 }
  const rounds = [6000, 800, 700, 1000, 1200, 1600].flatMap((ms, i) =>
    [1, 2].map((n) => {
      const a = drill(n, n - 1, n === 1 ? 500 : ms, n === 1 ? ms : 500)
      a.occurredAtMs = i * day + n
      Object.assign(a.spaced, { grading: 'correctness', run: String(i), badgeGoal: 5 })
      return a
    })
  )
  const stats = buildDeck(rounds, 1, set)
  const p = stats.badges.get(badgeKey('correctness', 'plain'))!
  assert.deepEqual(estimate(p.rounds), { ms: 1000, tps: 2, count: 5, timed: 5, cases: 2 })
  assert.deepEqual(coverage(p, 5), { days: 5, seen: 2, delayed: 2 })
  assert.equal(assess(p, 5, stats).ready, false)
  const complete = { ...stats, cards: stats.cards.slice(0, 2) }
  assert.equal(assess(p, 5, complete).ready, true)
  const lapse = drill(1, 1)
  lapse.occurredAtMs = 8 * day
  lapse.spaced.assisted = true
  const afterMiss = updateDeck([lapse], set, complete)!
  assert.equal(assess(p, 5, afterMiss).ready, false)
  assert.equal(assess(p, 5, afterMiss).missed, 1)
  const options = { grading: 'combined' as const, challenges: { plain: challenge } }
  assert.equal(plan(stats, set, options, 'plain').mode, 'combined')
  assert.equal(plan(stats, set, options, 'masked').unlocked, false)
  assert.equal(plan(stats, set, { ...options, badgeGoal: 7 }, 'plain').mode, 'correctness')
  assert.equal(plan(stats, set, undefined, 'plain').allowed('recognition'), false)
  const timed = rounds.slice(-2).map((a, i) => ({
    ...drill(i + 1, 0),
    occurredAtMs: 6 * day + i,
    spaced: { ...a.spaced, run: 'new', challenge, grading: 'combined' as const }
  }))
  const both = updateDeck(timed, set, stats)!
  assert.equal(both.badges.get(badgeKey('combined', 'plain', challenge))?.count, 1)
  timed[1].spaced.challenge = { ...challenge, id: 'new' }
  assert.equal(updateDeck(timed, set, stats)!.badges.size, 1)
  assert.equal(both.badges.get(badgeKey('combined', 'plain', timed[1].spaced.challenge)), undefined)
  assert.equal(credits(both, 'correctness'), 6)
})

test('Correctness probes hesitation, then low TPS, then oldest recall and introduces new cases early', () => {
  const deck = buildDeck(
    [drill(1, 0, 200, 500), drill(2, 1, 900, 500), drill(3, 2, 300, 3000), drill(4, 3)],
    1
  )
  const choose = (ms: number, tps: number) =>
    chooseProblem(deck, first, { now: 40000, position: 3, targets: { ms, tps } })
  assert.equal(choose(800, 2), 1)
  assert.equal(choose(900, 2), 2)
  assert.equal(choose(900, 1), 0)
  assert.equal(chooseProblem(deck, first, { variant: 'masked', addedFrom: 2, position: 0 }), 2)
})

test('Four persistent weaknesses in 41 cases share practice, then lose priority after mastery', () => {
  const stats = buildDeck([], 5)
  assert.equal(stats.cards.length, 41)
  stats.cards.forEach((card, i) => {
    card.practice.plain = [{ at: 0, failed: i < 4 }]
  })
  let seed = 71
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function series(failureRate: number, rounds: number) {
    const counts = stats.cards.map(() => 0)
    let misses = 0
    for (let i = 0; i < 20 * rounds; i++) {
      const at = stats.count * 5000
      const index = chooseProblem(stats, random, { now: at, position: i % 20 })
      const card = stats.cards[index]
      const failed = index < 4 && random() >= 1 - failureRate
      card.practice = observe(card.practice, 'plain', {
        at,
        failed,
        recognition: failed ? undefined : 500,
        tps: failed ? undefined : 2
      })
      card.count++
      card.last = stats.count++
      if (failed) misses++
      counts[index]++
    }
    return { counts, misses: misses / rounds }
  }
  const learning = series(0.75, 60)
  assert.ok(learning.misses >= 4.5 && learning.misses <= 7.5)
  assert.ok(Math.min(...learning.counts.slice(0, 4)) > 2 * Math.max(...learning.counts.slice(4)))
  assert.ok(learning.counts.every((n) => n > 0))
  series(0, 10)
  const fluent = series(0, 10)
  assert.equal(fluent.misses, 0)
  assert.ok(Math.max(...fluent.counts) - Math.min(...fluent.counts) <= 2)
})

test('A quick correction stays due sooner than recall a day later, and overdue cases return after a break', () => {
  const deck = buildDeck([], 1)
  const at = 3 * day
  const failure = { at: at - day, failed: true }
  const right = { at, failed: false, recognition: 500, tps: 2 }
  deck.cards[0].practice.plain = [failure, right]
  deck.cards[1].practice.plain = [{ ...failure, at: at - 5000 }, right]
  deck.cards[2].practice.plain = [right]
  deck.cards[3].practice.plain = [right]
  assert.equal(chooseProblem(deck, first, { now: at }), 1)
  deck.cards[3].practice.plain = [{ ...right, at: 0 }]
  assert.equal(chooseProblem(deck, first, { now: at }), 3)
})

test('Only the twelve most recent observations per sticker choice affect the shared schedule', () => {
  const samples = Array.from({ length: 24 }, (_, i) => ({ at: i, failed: i < 12 }))
  const local = { plain: samples.filter((s) => s.at % 2), masked: [samples[0]] }
  const merged = combine(local, { plain: samples.filter((s) => !(s.at % 2)).reverse() })
  assert.deepEqual(merged.plain, samples.slice(12))
  assert.deepEqual(merged.masked, local.masked)
  assert.equal(local.plain[0].at, 1)
})

test('Missed cases count each problem once, including dual timing failures and hints', () => {
  const attempts = [drill(1, 0), drill(2, 1, 600, 2000), drill(3, 1, 500, 2000), drill(4, 0)]
  for (const a of attempts) Object.assign(a.spaced, { grading: 'combined', challenge, badgeGoal: 1 })
  attempts[0].spaced.assisted = true
  const row = buildDeck(attempts, 1).runs.get(run)!
  assert.deepEqual(missedCases(row), [
    [1, 2],
    [0, 1]
  ])
  assert.deepEqual(missedCases(row.slice(-1)), [])
})

test('Several misses in a short burst still outweigh hesitation after quick successful retries', () => {
  const deck = buildDeck([], 1)
  const ok = { at: 100, failed: false, recognition: 500, tps: 2 }
  deck.cards.forEach((c) => (c.practice.plain = [ok]))
  deck.cards[0].practice.plain = [{ ...ok, recognition: 2000 }]
  deck.cards[2].practice.plain = Array.from({ length: 12 }, (_, i) => ({
    ...ok,
    at: 100 + i,
    failed: i < 4
  }))
  deck.cards[3].practice.plain = [{ ...ok, at: 115 }]
  const select = (now: number) => chooseProblem(deck, first, { now, targets: { ms: 900 }, position: 1 })
  assert.equal(select(120), 2)
  deck.cards[2].practice.plain.push({ ...ok, at: day + 200 })
  assert.equal(select(day + 200), 0)
})

test('Switching sets keeps the retry gap and switching sticker choice starts with its own history', () => {
  const deck = buildDeck([], 1)
  for (const [i, card] of deck.cards.entries()) card.practice.masked = [{ at: i + 1, failed: i === 3 }]
  const options = { variant: 'masked' as const, now: 10, position: 0 }
  const firstReview = chooseProblem(deck, first, options)
  assert.notEqual(firstReview, 3)
  deck.cards[firstReview].practice.masked!.push({ at: 5, failed: false })
  assert.equal(chooseProblem(deck, first, options), 3)
  assert.equal(chooseProblem(deck, first, { ...options, variant: 'plain' }), 0)
})
