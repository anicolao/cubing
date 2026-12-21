import { combine } from '../schedule.ts'
import type { Deck } from '../book.ts'
import { reviewSkills, updateDeck, type Result, type Stats } from '../spaced.ts'
import { range, read, setKey, transaction, type HistoryState } from './history.ts'

type Cache = { signature: string; epoch: number; after?: IDBValidKey; stats: Stats }
type Run = { owner: string; key: string; id: string; order: number; results: Result[] }

// Project each set independently. Borrow only practice observations, never
// grades or awards, from shorter cumulative sets with unchanged cases.
export async function loadDeck(
  owner: string,
  set: Deck,
  limit: number,
  selected: string,
  sets: Deck[] = []
) {
  const result = await project(owner, set, limit, selected)
  const sources = sets.filter(
    (s) =>
      s.course === set.course &&
      s.cards.length < set.cards.length &&
      s.cards.every((id, i) => id === set.cards[i]) &&
      result.latest?.has(setKey(s.course, s.id))
  )
  for (const source of sources) {
    const { stats } = await project(owner, source, 0, '')
    stats.cards.forEach((card, i) => {
      const local = result.stats.cards[i]
      if (reviewSkills(source.cases[i]).some((key) => reviewSkills(set.cases[i]).includes(key)))
        local.practice = combine(local.practice, card.practice)
    })
  }
  return result
}

function project(owner: string, set: Deck, limit: number, selected: string) {
  const key = setKey(set.course, set.id)
  // Rebuild projections with separate sticker badges and recount badges when the required length changes.
  const signature = JSON.stringify([
    'personal-goals-v1',
    set.size ?? 20,
    set.cases.map((l) => [
      l.freeFace && (l.flexibleInsert ? 'insert-' : 'net-') + l.freeFace,
      reviewSkills(l)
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
    if (!limit) return { stats: cache.stats, more: false, latest: state?.latest }
    const recent: Run[] = await read(runs.index('recent').getAll(range(...id), limit + 1))
    const visible = recent.slice(0, limit)
    const stats = cache.stats
    stats.runs = new Map(visible.reverse().map((r) => [r.id, r.results]))
    if (selected && !stats.runs.has(selected)) {
      const run: Run | undefined = await read(runs.get([...id, selected]))
      if (run) stats.runs.set(selected, run.results)
    }
    return { stats, more: recent.length > limit, latest: state?.latest }
  })
}
