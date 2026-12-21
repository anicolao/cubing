import { day, median } from './badges.ts'
import { gradeTiming, type Targets, type Grading, type Variant } from './grading.ts'
import type { Stats, Sample, Practice } from './practice.ts'

export const practiceWindow = 12
export function observe(practice: Practice, variant: Variant, sample: Sample): Practice {
  return { ...practice, [variant]: [...(practice[variant] ?? []).slice(1 - practiceWindow), sample] }
}
export function combine(local: Practice, inherited: Practice): Practice {
  const merged = { ...local }
  for (const v of Object.keys(inherited) as Variant[])
    merged[v] = [...(local[v] ?? []), ...inherited[v]!]
      .sort((a, b) => a.at - b.at)
      .slice(-practiceWindow)
  return merged
}

type Context = {
  mode?: Grading
  variant?: Variant
  targets?: Targets
  now?: number
  addedFrom?: number
  position?: number
}
// Keep the threshold for a weak case independent of the desired mix.
const weakRisk = 0.3
const targetRisk = 0.35
const coverageInterval = 5
function risk(history: Sample[], mode: Grading, targets: Targets, now: number) {
  // A delayed success is stronger evidence than an immediate correction.
  let risk = weakRisk,
    lastSeen: number | undefined,
    days = 1
  let misses = 0
  let recovery = 0,
    newMiss = false
  for (const s of history) {
    const { slowRecognition, slowExecution } = gradeTiming(mode, targets, s.recognition, s.tps)
    const miss = s.failed || slowRecognition || slowExecution
    if (!miss && mode === 'execution' && s.tps === undefined) continue
    newMiss = miss && recovery !== 1
    if (miss) {
      misses++
      risk += 0.65 * (1 - risk)
      days = 1
      recovery = 1
    } else {
      const delayed = lastSeen === undefined || s.at - lastSeen >= day
      if (delayed) misses = 0
      risk *= delayed ? 0.25 : 0.7
      if (delayed) days = Math.min(60, days * 2)
      recovery = delayed || recovery >= 3 ? 0 : recovery ? recovery + 1 : 0
    }
    lastSeen = s.at
  }
  // A burst of immediate retries can conceal repeated errors. Keep their
  // recent frequency in view until they roll off or recall survives a day.
  risk = Math.max(risk, misses / practiceWindow)
  const last = history.at(-1)
  const age = last ? Math.max(0, now - last.at) / day : 0
  return { risk: 1 - (1 - risk) * Math.pow(0.5, age / days), newMiss, recovery, age: age / days }
}

// Pick one deal at a time. The odds of choosing the weak case interpolate
// between its predicted risk and a lower-risk review, never the actual grade.
export function chooseProblem(deck: Stats, random = Math.random, context: Context = {}) {
  const {
    mode = 'correctness',
    variant = 'plain',
    now = Date.now(),
    targets = {},
    addedFrom,
    position = deck.count
  } = context
  if (deck.cards.length === 1) return 0
  // Count intervening problems across the same sticker choice in any set.
  // Six is the longest retry gap. Fall back to set order for tied clocks.
  const recentTimes = deck.cards
    .flatMap((card) => (card.practice[variant] ?? []).map((s) => s.at))
    .sort((a, b) => b - a)
    .slice(0, 7)
  const candidates = deck.cards
    .map((card, lesson) => {
      const history = card.practice[variant] ?? []
      const { risk: chance, newMiss, recovery, age } = risk(history, mode, targets, now)
      const recent = history.slice(-5)
      const recall = median(recent.flatMap((s) => (s.recognition === undefined ? [] : [s.recognition])))
      const speed = median(recent.flatMap((s) => (s.tps === undefined ? [] : [s.tps])))
      const last = history.at(-1)?.at ?? -Infinity
      const index = recentTimes.indexOf(last)
      let gap = index < 0 ? Infinity : index
      if (index === 0 && recentTimes[1] === last)
        gap = card.count ? deck.count - card.last - 1 : Infinity
      return {
        lesson,
        chance,
        newMiss,
        age,
        recovery,
        gap,
        recall,
        speed,
        newCase: !history.length,
        last,
        tie: random()
      }
    })
    .filter((c) => c.gap > 0)
  const oldest = [...candidates].sort((a, b) => a.last - b.last || a.tie - b.tie)[0]
  const fresh = candidates.filter((c) => c.newCase).sort((a, b) => a.tie - b.tie)
  const addition = fresh.find((c) => addedFrom !== undefined && c.lesson >= addedFrom)
  if (addition && position < 3) return addition.lesson
  if (fresh.length && position % 2 === 0) return fresh[0].lesson
  // Reserve every fifth deal for coverage, even if multiple cases keep failing.
  if ((position + 1) % coverageInterval === 0) return oldest.lesson
  const ready = candidates.filter(
    (c) => !c.newCase && (c.age >= 1 || c.gap >= (c.recovery === 2 ? 3 : c.recovery === 3 ? 6 : 1))
  )
  const weak = ready
    .filter((c) => c.recovery || c.chance >= weakRisk)
    .sort(
      (a, b) =>
        Number(b.recovery === 1) - Number(a.recovery === 1) ||
        // Rotate actual misses so one repeated failure cannot starve the others.
        (a.recovery === 1 ? a.last - b.last : b.chance - a.chance) ||
        a.last - b.last ||
        a.tie - b.tie
    )[0]
  if (weak?.newMiss && weak.gap === 1) return weak.lesson
  if (fresh.length && !weak) return fresh[0].lesson
  const reviews = ready.filter((c) => c !== weak && c.chance < weakRisk)
  const pool = reviews.length ? reviews : ready.length ? ready : candidates
  let review = [...pool].sort((a, b) => b.age - a.age || a.last - b.last || a.tie - b.tie)[0]
  if (mode === 'correctness') {
    const ms =
      targets.ms ?? median(candidates.flatMap((c) => (c.recall === undefined ? [] : [c.recall])))
    const tps =
      targets.tps ?? median(candidates.flatMap((c) => (c.speed === undefined ? [] : [c.speed])))
    const slowest = [...pool].sort((a, b) => (b.recall ?? 0) - (a.recall ?? 0) || a.last - b.last)[0]
    const lowest = [...pool].sort(
      (a, b) => (a.speed ?? Infinity) - (b.speed ?? Infinity) || a.last - b.last
    )[0]
    if (slowest.recall !== undefined && ms !== undefined && slowest.recall > ms) review = slowest
    else if (lowest.speed !== undefined && tps !== undefined && lowest.speed < tps) review = lowest
  } else if (!weak) review = [...pool].sort((a, b) => b.chance - a.chance || a.last - b.last)[0]
  if (!weak) return review.lesson
  if (!reviews.length || weak.chance <= targetRisk) return weak.lesson
  // In a large set the next coverage slot is likely to go to an old case.
  // In a small set every case can rotate through before that slot.
  const desired =
    deck.cards.length > coverageInterval
      ? targetRisk + (targetRisk - oldest.chance) / (coverageInterval - 1)
      : targetRisk
  const fraction = (desired - review.chance) / (weak.chance - review.chance)
  return random() < fraction ? weak.lesson : review.lesson
}
