import type { Deck } from '../book.ts'
import { reviewSkills, updateDeck, type Result, type Stats } from '../spaced.ts'
import { range, read, setKey, transaction, type HistoryState } from './history.ts'

type Cache = { signature: string; epoch: number; after?: IDBValidKey; stats: Stats }
type Run = { owner: string; key: string; id: string; order: number; results: Result[] }

// Only the selected set is projected. Preserve the reducer and its position
// atomically with its reports. Late evidence or a changed skill list requires
// chronological replay because every following EMA can change.
export function loadDeck(owner: string, set: Deck, limit: number, selected: string) {
  const key = setKey(set.course, set.id)
  // Regrade free-face sessions using the net opening rotation.
  const signature = JSON.stringify(
    set.cases.map((l) => [
      l.freeFace && (l.flexibleInsert ? 'insert-' : 'net-') + l.freeFace,
      reviewSkills(l)
    ])
  )
  return transaction(['attempts', 'profiles', 'decks', 'runs'], 'readwrite', async (tx) => {
    const profiles = tx.objectStore('profiles'),
      decks = tx.objectStore('decks'),
      runs = tx.objectStore('runs')
    const index = tx.objectStore('attempts').index('reviews')
    const id = [owner, key]
    const state: HistoryState | undefined = await read(profiles.get(owner))
    const epoch = state?.epochs.get(key) ?? 0
    let cache: Cache = await read(decks.get(id))
    if (!cache || cache.signature !== signature || cache.epoch !== epoch) {
      runs.delete(range(...id))
      cache = { signature, epoch, stats: updateDeck([], set)! }
    }
    // A bounded batch keeps long sessions out of the in-memory projection.
    for (;;) {
      const bounds = cache.after ? IDBKeyRange.bound(cache.after, [...id, []], true) : range(...id)
      const batch = await read(index.getAll(bounds, 100))
      if (!batch.length) break
      const stats = updateDeck(
        batch.map((r) => r.attempt),
        set,
        cache.stats
      )!
      for (const [run, results] of stats.runs) {
        const previous: Run | undefined = await read(runs.get([...id, run]))
        runs.put({
          owner,
          key,
          id: run,
          order: previous?.order ?? -results[0].attempt.occurredAtMs!,
          results: [...(previous?.results ?? []), ...results]
        })
      }
      stats.runs.clear()
      cache.stats = stats
      const last = batch.at(-1)!
      cache.after = [...id, last.time, last.run, last.number, last.serial]
      if (batch.length < 100) break
    }
    decks.put(cache, id)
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
