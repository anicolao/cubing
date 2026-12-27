import { variantOf } from '../grading.ts'
import { recentTurns } from '../pace.ts'
import { uid } from '../ids.ts'
import { recordedPositions, mergePositions } from '../sequence.ts'
import { elapsedMs, type Attempt } from '../session.ts'
import { archived, native } from './native.ts'

// SQLite is the desktop archive. This query index is also the browser's
// durable store. Rows, counters and the contiguous cloud head commit together.
let database: Promise<IDBDatabase> | undefined
function open() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('cubing-history', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        db.createObjectStore('profiles')
        const rows = db.createObjectStore('attempts', { keyPath: ['owner', 'id'] })
        rows.createIndex('kind', ['owner', 'kind', 'rank'])
        rows.createIndex('pending', ['owner', 'pending', 'serial'])
        rows.createIndex('pace', ['owner', 'pace', 'rank'])
        rows.createIndex('sequence', ['owner', 'attempt.sequence', 'rank'])
        rows.createIndex('reviews', ['owner', 'set', 'time', 'run', 'number', 'serial'])
        db.createObjectStore('decks')
        db.createObjectStore('runs', { keyPath: ['owner', 'key', 'id'] }).createIndex('recent', [
          'owner',
          'key',
          'order'
        ])
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          database = undefined
        }
        resolve(db)
      }
    })
  return database
}

export const read = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
export async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<T>
) {
  const db = await open()
  const tx = db.transaction(stores, mode)
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? Error('History transaction cancelled'))
  })
  try {
    const result = await work(tx)
    await done
    return result
  } catch (e) {
    try {
      tx.abort()
    } catch {
      /* Already aborted by IndexedDB. */
    }
    await done.catch(() => {})
    throw e
  }
}
export const range = (...keys: IDBValidKey[]) => IDBKeyRange.bound(keys, [...keys, []])
export function emptyHistory(owner = '') {
  return {
    owner,
    serial: 0,
    cursor: 0,
    count: 0,
    partial: 0,
    finished: 0,
    physicalTimes: [] as number[],
    pending: 0,
    credits: new Map<string, Map<string, number>>(),
    positions: new Map<string, number>(),
    revision: 0,
    last: '',
    grip: '',
    version: 0,
    epochs: new Map<string, number>(),
    latest: new Map<string, number>()
  }
}
export type HistoryState = ReturnType<typeof emptyHistory>
type Row = {
  owner: string
  id: string
  attempt: Attempt
  kind: string
  serial: number
  pending: number
  rank: number
  pace?: number
  set?: string
  time?: number
  run?: string
  number?: number
}
export type Entry = { id: string; cursor?: number[]; attempt?: Attempt; removed?: string; grip?: string }
export const setKey = (course: string, id: string) => JSON.stringify([course, id])

// Keep this secondary index alongside the rebuildable deck projections. It
// points to the original turns, including for review sets since removed.
function indexCase(store: IDBObjectStore, row: Row, remove = false) {
  if (!row.set) return
  const { owner, id, attempt, serial, time, set } = row
  const key = [owner, 'case', attempt.learning!.skill, variantOf(attempt.spaced), -time!, -serial]
  if (remove) store.delete(key)
  else store.put({ id, set }, key)
}

export async function ensureCaseIndex(tx: IDBTransaction, owner: string) {
  const store = tx.objectStore('decks')
  const marker = [owner, 'case']
  if (await read(store.get(marker))) return
  // One lazy backfill for profiles created before per-case history.
  let cursor = await read(tx.objectStore('attempts').index('reviews').openCursor(range(owner)))
  while (cursor) {
    indexCase(store, cursor.value)
    const request = cursor.request
    cursor.continue()
    cursor = await read(request)
  }
  store.put(true, marker)
}

function project(state: HistoryState, row: Row, direction: 1 | -1) {
  const { attempt: a } = row
  state.version++
  state.count += direction
  if (row.pending) state.pending += direction
  if (row.kind === 'partial') state.partial += direction
  if (row.kind === 'finished') state.finished += direction
  if (a.interrupted) return
  const e = a.learning
  if (e?.passed && e.kind !== 'review') {
    const scores = state.credits.get(e.course) ?? new Map<string, number>()
    const n = (scores.get(e.skill) ?? 0) + direction
    if (n) scores.set(e.skill, n)
    else scores.delete(e.skill)
    if (scores.size) state.credits.set(e.course, scores)
    else state.credits.delete(e.course)
  }
  if (a.sequence && direction === 1)
    state.positions = mergePositions(state.positions, recordedPositions([a]))
  if (row.set) {
    const last = state.latest.get(row.set) ?? -1
    if (direction < 0 || row.time! <= last)
      state.epochs.set(row.set, (state.epochs.get(row.set) ?? 0) + 1)
    state.latest.set(row.set, Math.max(row.time!, last))
  }
}

// Store just the elapsed milliseconds in History order alongside the other
// rebuildable projections. Physical solves may be many pages apart.
function indexTime(store: IDBObjectStore, row: Row, remove = false) {
  if (row.kind !== 'finished' || !row.attempt.physical || !row.attempt.turns.length) return
  const key = [row.owner, 'physical', row.rank]
  if (remove) store.delete(key)
  else store.put(elapsedMs(row.attempt), key)
}

async function indexRow(
  rows: IDBObjectStore,
  state: HistoryState,
  attempt: Attempt,
  revision = 0,
  compare?: (a: Attempt, b: Attempt) => void
) {
  if (!attempt.physical && !attempt.learning) return
  const { owner } = state,
    id = attempt.id!
  const old: Row | undefined = await read(rows.get([owner, id]))
  if (old) {
    if (old.kind === 'removed') return
    compare?.(old.attempt, attempt)
    if (revision && old.pending) {
      const projections = rows.transaction.objectStore('decks')
      indexTime(projections, old, true)
      old.pending = 0
      old.rank = -revision
      indexTime(projections, old)
      state.pending--
      state.version++
      rows.put(old)
    }
    return
  }
  const serial = ++state.serial
  const kind = attempt.interrupted
    ? 'partial'
    : attempt.spaced || attempt.learning?.kind === 'follow'
      ? 'other'
      : 'finished'
  const row: Row = {
    owner,
    id,
    attempt,
    kind,
    serial,
    pending: owner && !revision ? 1 : 0,
    rank: revision ? -revision : -(2 ** 52) - serial
  }
  if (!attempt.interrupted) {
    row.pace = 1
    const e = attempt.learning
    if (attempt.spaced && e?.set) {
      row.set = setKey(e.course, e.set)
      row.time = attempt.occurredAtMs ?? 0
      row.run = attempt.spaced.run
      row.number = attempt.spaced.number
    }
  }
  project(state, row, 1)
  const projections = rows.transaction.objectStore('decks')
  indexCase(projections, row)
  indexTime(projections, row)
  rows.add(row)
}
async function write(
  owner: string,
  work: (rows: IDBObjectStore, state: HistoryState, tx: IDBTransaction) => Promise<void>
) {
  return transaction(['profiles', 'attempts', 'decks', 'runs'], 'readwrite', async (tx) => {
    const profiles = tx.objectStore('profiles')
    const rows = tx.objectStore('attempts')
    const projections = tx.objectStore('decks')
    let state: HistoryState = await read(profiles.get(owner))
    const backfill = !state?.physicalTimes
    const rebuild = !state
    if (rebuild) {
      // Losing a derived profile must not discard an offline browser outbox.
      // Recover counters from surviving rows and rescan the private event log.
      state = emptyHistory(owner)
      projections.delete(range(owner))
      tx.objectStore('runs').delete(range(owner))
    }
    if (backfill) {
      let cursor = await read(
        rebuild ? rows.openCursor(range(owner)) : rows.index('kind').openCursor(range(owner, 'finished'))
      )
      while (cursor) {
        const row: Row = cursor.value
        if (rebuild) {
          state.serial = Math.max(state.serial, row.serial)
          if (row.kind !== 'removed') project(state, row, 1)
        }
        indexTime(projections, row)
        const request = cursor.request
        cursor.continue()
        cursor = await read(request)
      }
    }
    const version = state.version
    await work(rows, state, tx)
    if (backfill || state.version !== version)
      state.physicalTimes = (await read(projections.getAll(range(owner, 'physical'), 100))).reverse()
    profiles.put(state, owner)
    return state
  })
}
// Only advance through contiguous archive writes. A crash or out-of-order
// commit leaves a suffix to import on restart, deduplicated by event ID.
function advance(state: HistoryState, cursor?: number[]) {
  if (cursor?.[0] === state.cursor) state.cursor = cursor[1]
}
export function addLocal(owner: string, a: Attempt, cursor: number[]) {
  return write(owner, async (rows, state) => {
    await indexRow(rows, state, a)
    advance(state, cursor)
  })
}
export function applyEvents(
  owner: string,
  after: number,
  events: Entry[],
  compare: (a: Attempt, b: Attempt) => void
) {
  return write(owner, async (rows, state) => {
    if (after !== state.revision) throw Error('History changed during restore. Retry backup.')
    for (const entry of events) {
      state.revision++
      state.last = entry.id
      advance(state, entry.cursor)
      if (entry.grip) state.grip = entry.grip
      if (entry.attempt) await indexRow(rows, state, entry.attempt, state.revision, compare)
      if (entry.removed) {
        const key = [owner, entry.removed]
        const old: Row | undefined = await read(rows.get(key))
        if (old && old.kind !== 'removed') {
          project(state, old, -1)
          const projections = rows.transaction.objectStore('decks')
          indexCase(projections, old, true)
          indexTime(projections, old, true)
          // Keep a tombstone so a later archive import cannot resurrect it.
          rows.put({
            owner,
            id: old.id,
            kind: 'removed',
            serial: old.serial,
            rank: old.rank,
            attempt: { id: old.id }
          })
        }
      }
    }
  })
}
export async function openHistory(owner = '', claim = false) {
  const key = owner ? 'attempts:' + owner : 'attempts'
  const legacy: Attempt[] = JSON.parse(localStorage.getItem(key) ?? '[]')
  let state = await write(owner, async (rows, state, tx) => {
    for (const a of legacy.reverse()) {
      a.id ??= uid()
      await indexRow(rows, state, a)
    }
    if (claim && owner) {
      const local = range('')
      if (!native) {
        // Browser profiles share a single transactional store.
        let cursor = await read(rows.index('pending').openCursor(range('', 0)))
        while (cursor) {
          const row: Row = cursor.value
          await indexRow(rows, state, row.attempt)
          const request = cursor.request
          cursor.continue()
          cursor = await read(request)
        }
      }
      rows.delete(local)
      tx.objectStore('decks').delete(local)
      tx.objectStore('runs').delete(local)
      tx.objectStore('profiles').delete('')
    }
  })
  if (legacy.length) localStorage.removeItem(key)
  if (native) {
    for (;;) {
      const page = await archived(owner, state.cursor, claim)
      claim = false
      if (!page.length) break
      state = await write(owner, async (rows, s) => {
        for (const { _cursor, ...a } of page) {
          await indexRow(rows, s, a)
          if (_cursor) s.cursor = Math.max(s.cursor, _cursor)
        }
      })
      if (page.length < 100 || !page.at(-1)?._cursor) break
    }
  }
  return state
}

export function pendingAttempt(owner: string): Promise<Attempt | undefined> {
  return transaction(
    ['attempts'],
    'readonly',
    async (tx) => (await read(tx.objectStore('attempts').index('pending').get(range(owner, 1))))?.attempt
  )
}
export function listAttempts(
  owner: string,
  kind: 'partial' | 'finished' | 'sequence',
  limit: number,
  after?: number,
  sequence?: string
) {
  return transaction(['attempts'], 'readonly', async (tx) => {
    const index = tx.objectStore('attempts').index(kind === 'sequence' ? 'sequence' : 'kind')
    const prefix = [owner, sequence ?? kind]
    const keys =
      after === undefined
        ? range(...prefix)
        : IDBKeyRange.bound([...prefix, after], [...prefix, []], true)
    const rows: Row[] = await read(index.getAll(keys, limit))
    return { items: rows.map((r) => r.attempt), after: rows.at(-1)?.rank }
  })
}
export function paceSample(owner: string) {
  return transaction(['attempts'], 'readonly', async (tx) => {
    const index = tx.objectStore('attempts').index('pace')
    const turns: Attempt['turns'][] = []
    let remaining = 10000
    let after: number | undefined
    while (remaining > 0) {
      const keys: IDBKeyRange =
        after === undefined
          ? range(owner, 1)
          : IDBKeyRange.bound([owner, 1, after], [owner, 1, []], true)
      const rows: Row[] = await read(index.getAll(keys, 50))
      for (const sample of recentTurns(
        rows.map((r) => r.attempt),
        remaining
      )) {
        turns.push(sample)
        remaining -= sample.length
      }
      if (rows.length < 50) break
      after = rows.at(-1)!.rank
    }
    return turns
  })
}
