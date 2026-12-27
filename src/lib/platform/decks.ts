import { variants, type Variant } from '../grading.ts'
import { combine, practiceWindow } from '../schedule.ts'
import type { Deck } from '../book.ts'
import { observeAttempt, reviewSkills, updateDeck, type Result, type Stats } from '../spaced.ts'
import { ensureCaseIndex, range, read, setKey, transaction, type HistoryState } from './history.ts'

type Cache = { signature: string; epoch: number; after?: IDBValidKey; stats: Stats }
type Run = { owner: string; key: string; id: string; order: number; results: Result[] }

// Merge only scheduling evidence, after storing the set-local projection.
// Each read is bounded even if the case appears in many overlapping sets.
async function sharePractice(tx: IDBTransaction, owner: string, key: string, set: Deck, stats: Stats) {
  await ensureCaseIndex(tx, owner)
  const index = tx.objectStore('decks'),
    rows = tx.objectStore('attempts')
  await Promise.all(
    set.cases.map(async (lesson, i) => {
      const card = stats.cards[i]
      const skills = [...new Set(reviewSkills(lesson))]
      await Promise.all(
        (Object.keys(variants) as Variant[]).map(async (variant) => {
          const lists = await Promise.all(
            skills.map((skill) =>
              read(index.getAll(range(owner, 'case', skill, variant), practiceWindow))
            )
          )
          const refs = lists.flat().filter((ref) => ref.set !== key)
          if (!refs.length) return
          const samples = await Promise.all(
            refs.map(async (ref) => {
              const row = await read(rows.get([owner, ref.id]))
              return observeAttempt(lesson, row.attempt).sample
            })
          )
          card.practice = combine(card.practice, { [variant]: samples })
        })
      )
    })
  )
}

export function loadDeck(owner: string, set: Deck, limit: number, selected: string) {
  const key = setKey(set.course, set.id)
  // Rebuild projections with separate sticker badges and recount badges when the required length changes.
  const signature = JSON.stringify([
    'personal-goals-v1',
    set.size ?? 20,
    set.cases.map((l) => [
      l.freeFace && (l.flexibleInsert ? 'insert-' : 'net-') + l.freeFace,
      reviewSkills(l),
      ...(l.optimalMoves ? [l.optimalMoves] : [])
    ])
  ])
  return transaction(['attempts', 'profiles', 'decks', 'runs'], 'readwrite', async (tx) => {
    const profiles = tx.objectStore('profiles'),
      decks = tx.objectStore('decks'),
      runs = tx.objectStore('runs')
    const index = tx.objectStore('attempts').index('reviews')
    const id = [owner, key]
    const state: HistoryState | undefined = await read(profiles.get(owner))
    const epoch = state?.epochs.get(key) ?? 0
    let cache: Cache = await read(decks.get(id))
    let changed = false
    if (!cache || cache.signature !== signature || cache.epoch !== epoch) {
      changed = true
      runs.delete(range(...id))
      cache = { signature, epoch, stats: updateDeck([], set)! }
    }
    // A bounded batch keeps long sessions out of the in-memory projection.
    for (;;) {
      const bounds = cache.after ? IDBKeyRange.bound(cache.after, [...id, []], true) : range(...id)
      const batch = await read(index.getAll(bounds, 100))
      if (!batch.length) break
      changed = true
      // A run can span batches, app restarts and the report pagination boundary.
      // Bring in just the affected rows before checking for completed sessions.
      const affected = new Set<string>(batch.map((r) => r.run))
      for (const run of affected) {
        const previous: Run | undefined = await read(runs.get([...id, run]))
        if (previous) cache.stats.runs.set(run, previous.results)
      }
      const stats = updateDeck(
        batch.map((r) => r.attempt),
        set,
        cache.stats
      )!
      for (const [run, results] of stats.runs) {
        runs.put({
          owner,
          key,
          id: run,
          order: -results[0].attempt.occurredAtMs!,
          results
        })
      }
      stats.runs.clear()
      cache.stats = stats
      const last = batch.at(-1)!
      cache.after = [...id, last.time, last.run, last.number, last.serial]
      if (batch.length < 100) break
    }
    if (changed) decks.put(cache, id)
    if (state?.latest.size && (state.latest.size > 1 || !state.latest.has(key)))
      await sharePractice(tx, owner, key, set, cache.stats)
    const recent: Run[] = await read(runs.index('recent').getAll(range(...id), limit + 1))
    const visible = recent.slice(0, limit)
    const stats = cache.stats
    stats.runs = new Map(visible.reverse().map((r) => [r.id, r.results]))
    if (selected && !stats.runs.has(selected)) {
      const run: Run | undefined = await read(runs.get([...id, selected]))
      if (run) stats.runs.set(selected, run.results)
    }
    return { stats, more: recent.length > limit }
  })
}
