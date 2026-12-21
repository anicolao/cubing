import {
  gradingOf,
  gradeTiming,
  variantOf,
  timed,
  defaultBadgeGoal,
  validBadgeGoal,
  type Challenge,
  type Grading,
  type TrainingOptions,
  type Variant
} from './grading.ts'
import type { Result, Stats, Round, Progress } from './practice.ts'
export type { Progress } from './practice.ts'
import type { Deck } from './book.ts'

export const day = 86_400_000
export function badgeKey(mode: Grading, variant: Variant, challenge?: Challenge) {
  return [mode, variant, mode === 'correctness' ? '' : (challenge?.id ?? 'legacy')].join('/')
}

export function perfectSession(row: Result[], size: number) {
  if (!row.length || row.length !== size) return false
  const first = row[0].attempt.spaced
  const mode = gradingOf(first)
  // A single-turn case neither helps nor hurts TPS. An entire round with
  // no measured speed cannot demonstrate an execution target.
  if (first.challenge && timed(mode, 'execution') && !row.some((r) => r.tps !== undefined)) return false
  return row.every(
    ({ attempt: { spaced }, failed, slowRecognition, slowExecution, invalidTiming }, i) =>
      !failed &&
      !invalidTiming &&
      !slowRecognition &&
      !slowExecution &&
      spaced.number === i + 1 &&
      (spaced.size ?? size) === size &&
      gradingOf(spaced) === mode &&
      variantOf(spaced) === variantOf(first) &&
      spaced.challenge?.id === first.challenge?.id &&
      spaced.challenge?.ms === first.challenge?.ms &&
      spaced.challenge?.tps === first.challenge?.tps &&
      spaced.badgeGoal === first.badgeGoal
  )
}

// Retain bounded evidence even when the report itself is on an older history page.
export function recordProgress(badges: Map<string, Progress>, row: Result[], size: number) {
  if (row.length !== size && row.length !== size + 1) return
  const added = row.length === size
  const complete = added ? row : row.slice(0, size)
  if (!perfectSession(complete, size)) return
  const spaced = row[0].attempt.spaced
  const mode = gradingOf(spaced),
    variant = variantOf(spaced)
  const key = badgeKey(mode, variant, spaced.challenge)
  const prev = badges.get(key)
  const rounds = prev?.rounds.filter((r) => r.run !== spaced.run) ?? []
  if (added) {
    const speeds = complete.flatMap((r) => (r.tps === undefined ? [] : [r.tps]))
    rounds.push({
      run: spaced.run,
      at: complete.at(-1)!.attempt.occurredAtMs ?? 0,
      cases: [...new Set(complete.map((r) => r.attempt.lesson))],
      slowestMs: Math.max(...complete.map((r) => r.recognition!)),
      lowestTps: speeds.length ? Math.min(...speeds) : undefined
    })
  }
  const count = (prev?.count ?? 0) + (added ? 1 : -1)
  if (!count) badges.delete(key)
  else
    badges.set(key, {
      mode,
      variant,
      challenge: spaced.challenge,
      goal: spaced.badgeGoal,
      count,
      rounds: rounds.slice(-100)
    })
}

export function median(values: number[]) {
  if (!values.length) return
  const ordered = values.toSorted((a, b) => a - b)
  const mid = Math.floor(ordered.length / 2)
  return (ordered[mid] + ordered[Math.floor((ordered.length - 1) / 2)]) / 2
}

export function estimate(rounds: Round[]) {
  const sample = rounds.slice(-5)
  const ms = median(sample.map((r) => r.slowestMs))
  const speeds = sample.flatMap((r) => (r.lowestTps === undefined ? [] : [r.lowestTps]))
  const tps = median(speeds)
  return {
    ms: ms === undefined ? undefined : Math.max(1, Math.ceil(ms)),
    tps: tps === undefined ? undefined : Math.max(0.01, Math.floor(tps * 100) / 100),
    count: sample.length,
    timed: speeds.length,
    cases: new Set(sample.flatMap((r) => r.cases)).size
  }
}

export function coverage(progress: Progress, goal: number) {
  const sample = progress.rounds.slice(-goal)
  const first = new Map<number, number>(),
    delayed = new Set<number>()
  for (const r of sample)
    for (const id of r.cases) {
      if (!first.has(id)) first.set(id, r.at)
      if (r.at - first.get(id)! >= day) delayed.add(id)
    }
  return {
    seen: first.size,
    delayed: delayed.size,
    days: new Set(sample.map((r) => Math.floor(r.at / day))).size
  }
}

export function assess(progress: Progress, goal: number, stats: Stats) {
  const evidence = coverage(progress, goal)
  const missed = stats.cards.filter((card) => {
    const last = card.practice[progress.variant]?.at(-1)
    if (!last) return false
    const { slowRecognition, slowExecution } = gradeTiming(
      progress.mode,
      progress.challenge,
      last.recognition,
      last.tps
    )
    return last.failed || slowRecognition || slowExecution
  }).length
  const gaps = stats.cards.length - evidence.seen
  return {
    ...evidence,
    gaps,
    missed,
    ready: progress.count >= goal && missed === 0 && !gaps && evidence.delayed === evidence.seen
  }
}

export function plan(stats: Stats, set: Deck, options: TrainingOptions | undefined, variant: Variant) {
  const goal = validBadgeGoal(options?.badgeGoal)
    ? options.badgeGoal
    : (set.badgeGoal ?? defaultBadgeGoal)
  const progress = stats.badges.get(badgeKey('correctness', variant))
  const unlocked = (progress?.count ?? 0) >= goal
  const challenge = options?.challenges?.[variant]
  const allowed = (mode: Grading) =>
    mode === 'correctness' ||
    (unlocked &&
      (!timed(mode, 'recognition') || !!challenge?.ms) &&
      (!timed(mode, 'execution') || !!challenge?.tps))
  const requested = options?.grading ? gradingOf(options) : 'correctness'
  const mode = allowed(requested) ? requested : 'correctness'
  return { mode, goal, unlocked, challenge, allowed, suggestion: estimate(progress?.rounds ?? []) }
}
