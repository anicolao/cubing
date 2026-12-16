import { description } from '../task.ts'
import {
  doc,
  collection,
  query,
  orderBy,
  startAfter,
  limit,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type Firestore
} from '@firebase/firestore'
import { parseId, sequenceId } from '../sequence.ts'
import { readMethod } from '../method.ts'
import { uid } from '../ids.ts'
import { validGrip } from '../grip.ts'
import { archive } from '../platform/native.ts'
import { applyEvents, pendingAttempt, type Entry, type HistoryState } from '../platform/history.ts'
import type { Attempt } from '../session.ts'
import { satisfies } from '../book.ts'
import { apply, isQuarterTurn } from '../cube.ts'
export function encode(a: Attempt) {
  return {
    version: 1,
    kind: 'AttemptRecorded',
    occurredAtMs: a.occurredAtMs ?? null,
    body: {
      ...(a.interrupted ? { interrupted: a.interrupted } : {}),
      ...(a.grip ? { grip: a.grip } : {}),
      ...(a.method ? { method: readMethod(a.method) } : {}),
      mode: a.physical ? 'physical' : 'drill',
      ...(a.learning ? { training: JSON.stringify([a.learning, a.stage, a.lesson, a.spaced]) } : {}),
      caseId: a.physical ? (a.sequence ?? '') : (a.learning?.step ?? ''),
      title: a.title,
      start: a.start.join(''),
      turns: a.turns.map(({ token, time }) => ({ token, time }))
    }
  }
}
export function decode(id: string, e: ReturnType<typeof encode>): Attempt {
  const b = e.body
  const physical = b.mode === 'physical'
  const saved = b.training
    ? (JSON.parse(b.training) as [Attempt['learning'], number, number, Attempt['spaced']])
    : undefined
  const learning = saved?.[0]
  const [stage, lesson] = saved ? [saved[1], saved[2]] : [0, 0]
  const goal = physical ? 'solve' : learning?.goal
  const start = Array.from(b.start, Number)
  if (
    (b.grip !== undefined && !validGrip(b.grip)) ||
    (b.interrupted !== undefined &&
      !['gap', 'paused', 'disconnect', 'restart', 'reset'].includes(b.interrupted)) ||
    !goal ||
    !/^[0-5]{54}$/.test(b.start) ||
    !b.turns.length ||
    b.turns.some(
      (t, i) =>
        !t || !isQuarterTurn(t.token) || !Number.isFinite(t.time) || t.time < (b.turns[i - 1]?.time ?? 0)
    ) ||
    (!b.interrupted &&
      !satisfies(
        apply(
          b.turns.map((t) => t.token),
          start
        ),
        goal
      ))
  )
    throw Error('Invalid saved replay')
  return {
    id,
    physical,
    ...(b.grip ? { grip: b.grip } : {}),
    ...(b.interrupted ? { interrupted: b.interrupted } : {}),
    ...(learning ? { learning } : {}),
    ...(saved?.[3] ? { spaced: saved[3] } : {}),

    ...(physical && b.caseId?.startsWith('v1.') ? { sequence: sequenceId(parseId(b.caseId)) } : {}),
    ...(b.method ? { method: readMethod(b.method) } : {}),
    stage,
    lesson,
    title: b.title,
    start,
    turns: b.turns,
    occurredAtMs: e.occurredAtMs
  }
}

type Preference = { id: string; value: string; time: number }
export function backup(
  db: Firestore,
  owner: string,
  initial: HistoryState,
  render: (rows: HistoryState, status: string) => void,
  orient: (code: string) => void
) {
  let checkpoint = initial
  const pageSize = 100
  const key = 'pending-grips:' + owner
  let preferences: Preference[] = JSON.parse(localStorage.getItem(key) ?? '[]')
  const events = collection(db, 'users', owner, 'events')
  const head = doc(db, 'users', owner)
  let online = false,
    closed = false,
    working = false,
    failure = '',
    target = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let off = () => {}
  function display() {
    if (closed) return
    const count = checkpoint.pending + preferences.length
    const status = count ? count + ' pending' : ''
    render(
      checkpoint,
      failure || !online
        ? [failure || 'Waiting for network', status].filter(Boolean).join(' · ')
        : status || (target > checkpoint.revision ? 'Restoring history…' : 'Backed up')
    )
    const selected = preferences.at(-1)?.value ?? checkpoint.grip
    if (selected) orient(selected)
  }
  function fail(e: unknown) {
    if (closed) return
    failure = 'Backup paused · ' + description(e)
    display()
    clearTimeout(timer)
    timer = setTimeout(listen, 15000)
  }
  function conflict(a: Attempt, b: Attempt) {
    if (JSON.stringify(encode(a)) !== JSON.stringify(encode(b))) throw Error('Conflicting attempt ID')
  }
  async function restore() {
    const page = await getDocsFromServer(
      query(
        events,
        orderBy('revision'),
        startAfter(checkpoint.revision),
        limit(Math.min(pageSize, target - checkpoint.revision))
      )
    )
    if (closed) return
    if (page.empty) throw Error('Missing backup revision')
    const changes: Entry[] = []
    const after = checkpoint.revision
    for (const row of page.docs) {
      if (closed) return
      const e = row.data(),
        id = row.id
      if (e.version !== 1 || e.revision !== after + changes.length + 1)
        throw Error('Unexpected backup revision')
      const entry: Entry = { id }
      if (e.kind === 'AttemptRecorded') {
        if (e.body.mode !== 'drill' || e.body.training) {
          entry.attempt = decode(id, e as ReturnType<typeof encode>)
          entry.cursor = await archive(owner, entry.attempt)
        }
      } else if (e.kind === 'AttemptRemoved') {
        entry.removed = e.body.attemptId
      } else if (e.kind === 'PreferenceSet') {
        if (e.body.key === 'grip') {
          if (!validGrip(e.body.value)) throw Error('Invalid saved grip')
          entry.grip = e.body.value
        }
      } else throw Error('Unknown event')
      changes.push(entry)
    }
    checkpoint = await applyEvents(owner, after, changes, conflict)
    preferences = preferences.filter((p) => !changes.some((e) => e.id === p.id && e.grip === p.value))
    localStorage.setItem(key, JSON.stringify(preferences))
  }
  async function append() {
    const pref = preferences[0]
    const row = pref ? undefined : await pendingAttempt(owner)
    if (!pref && !row) throw Error('Missing pending attempt')
    const id = pref?.id ?? row!.id!
    if (closed) return
    const data = pref
      ? {
          version: 1,
          kind: 'PreferenceSet',
          occurredAtMs: pref.time,
          body: { key: 'grip', value: pref.value }
        }
      : encode(row!)
    if (!pref) decode(id, data as ReturnType<typeof encode>)
    const event = doc(events, id)
    const revision = await runTransaction(db, async (tx) => {
      const existing = (await tx.get(event)).data()
      if (existing) {
        if (pref) {
          if (
            existing.kind !== 'PreferenceSet' ||
            existing.body.key !== 'grip' ||
            existing.body.value !== pref.value
          )
            throw Error('Conflicting preference ID')
        } else {
          if (existing.kind !== 'AttemptRecorded') throw Error('Conflicting attempt ID')
          conflict(row!, decode(id, existing as ReturnType<typeof encode>))
        }
        return existing.revision as number
      }
      const revision = ((await tx.get(head)).data()?.revision ?? 0) + 1
      if (closed) throw Error('Signed out')
      tx.set(event, { ...data, revision, committedAt: serverTimestamp() })
      tx.set(head, { version: 1, revision, lastEventId: id })
      return revision
    })
    if (closed) return
    // A retry may discover a preference that was committed before a crash.
    if (revision <= checkpoint.revision) {
      if (!pref) throw Error('Local index differs from backup')
      preferences = preferences.filter((p) => p.id !== id)
      localStorage.setItem(key, JSON.stringify(preferences))
    }
    target = Math.max(target, revision)
  }
  async function sync() {
    if (working || closed) return
    working = true
    try {
      while (!closed && online && !failure) {
        if (checkpoint.revision < target) await restore()
        else if (preferences.length || checkpoint.pending) await append()
        else break
        display()
      }
    } catch (e) {
      fail(e)
    } finally {
      working = false
    }
  }
  function offline() {
    online = false
    display()
  }
  function listen() {
    if (closed) return
    clearTimeout(timer)
    off()
    failure = ''
    online = false
    display()
    if (!navigator.onLine) return
    off = onSnapshot(
      head,
      { includeMetadataChanges: true },
      (snap) => {
        if (closed || snap.metadata.hasPendingWrites) return
        online = navigator.onLine && !snap.metadata.fromCache
        if (online) {
          const data = snap.data()
          const revision = data?.revision ?? 0
          if (
            revision < checkpoint.revision ||
            (revision && revision === checkpoint.revision && data?.lastEventId !== checkpoint.last)
          )
            return fail(Error('Backup head differs from local index'))
          target = Math.max(target, revision)
        }
        display()
        void sync()
      },
      fail
    )
  }
  listen()
  window.addEventListener('online', listen)
  window.addEventListener('offline', offline)
  return {
    get revision() {
      return checkpoint.revision
    },
    retry: listen,
    setGrip(value: string) {
      if (closed || !validGrip(value)) return
      preferences.push({ id: uid(), time: Date.now(), value })
      localStorage.setItem(key, JSON.stringify(preferences))
      display()
      void sync()
    },
    add(next: HistoryState) {
      if (closed || next.version <= checkpoint.version) return
      checkpoint = next
      display()
      void sync()
    },
    close() {
      closed = true
      clearTimeout(timer)
      off()
      window.removeEventListener('online', listen)
      window.removeEventListener('offline', offline)
    }
  }
}
