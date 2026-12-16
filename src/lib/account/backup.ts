import { description } from '../task.ts'
import {
  doc,
  collection,
  query,
  orderBy,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type Firestore
} from '@firebase/firestore'
import { parseId, sequenceId } from '../sequence.ts'
import { readMethod } from '../method.ts'
import { history } from '../platform/native.ts'
import type { Attempt } from '../session.ts'
import { satisfies } from '../book.ts'
import { apply, isQuarterTurn } from '../cube.ts'
function encode(a: Attempt) {
  return {
    version: 1,
    kind: 'AttemptRecorded',
    occurredAtMs: a.occurredAtMs ?? null,
    body: {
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
function decode(id: string, e: ReturnType<typeof encode>): Attempt {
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
    !goal ||
    !/^[0-5]{54}$/.test(b.start) ||
    !b.turns.length ||
    b.turns.some(
      (t, i) =>
        !t || !isQuarterTurn(t.token) || !Number.isFinite(t.time) || t.time < (b.turns[i - 1]?.time ?? 0)
    ) ||
    !satisfies(
      apply(
        b.turns.map((t) => t.token),
        start
      ),
      goal
    )
  )
    throw Error('Invalid saved replay')
  return {
    id,
    physical,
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

// Local attempts are the durable outbox. A server-confirmed event ID retires a row.
export function backup(
  db: Firestore,
  owner: string,
  initial: Attempt[],
  render: (rows: Attempt[], status: string) => void
) {
  let closed = false,
    online = false,
    writing = false,
    revision = 0,
    failure = '',
    retry: ReturnType<typeof setTimeout> | undefined
  const rows = new Map(initial.filter((a) => a.physical || a.learning).map((a) => [a.id!, a]))
  const order = new Map<string, number>()
  const removed = new Set<string>()
  const events = collection(db, 'users', owner, 'events')
  const head = doc(db, 'users', owner)
  let refresh = Promise.resolve()
  function display() {
    if (closed) return
    const all = [...rows.values()].filter((a) => !removed.has(a.id!))
    all.sort((a, b) => (order.get(b.id!) ?? Infinity) - (order.get(a.id!) ?? Infinity))
    const count = all.filter((a) => !order.has(a.id!)).length
    render(all, failure || (!online ? 'Waiting for network' : count ? count + ' pending' : 'Backed up'))
  }
  function fail(e: unknown) {
    if (closed) return
    failure = 'Backup paused · ' + description(e)
    display()
    clearTimeout(retry)
    retry = setTimeout(() => {
      failure = ''
      listen()
    }, 15000)
  }
  async function flush() {
    if (closed || writing || !online || failure) return
    writing = true
    try {
      for (const a of [...rows.values()].reverse()) {
        if (closed || !online) break
        const id = a.id!
        if (order.has(id)) continue
        const event = doc(events, id),
          data = encode(a)
        decode(id, data)
        const n = await runTransaction(db, async (tx) => {
          const prior = await tx.get(event)
          if (prior.exists()) {
            if (JSON.stringify(encode(decode(id, prior.data() as typeof data))) !== JSON.stringify(data))
              throw Error('Conflicting attempt ID')
            return prior.data().revision as number
          }
          const next = ((await tx.get(head)).data()?.revision ?? 0) + 1
          if (closed) throw Error('Signed out')
          tx.set(event, { ...data, revision: next, committedAt: serverTimestamp() })
          tx.set(head, { version: 1, revision: next, lastEventId: id })
          return next
        })
        order.set(id, n)
        display()
      }
    } catch (e) {
      fail(e)
    } finally {
      writing = false
    }
    if (!failure && online && !closed && [...rows.keys()].some((id) => !order.has(id))) void flush()
  }
  let off = () => {}
  function listen() {
    if (closed) return
    off()
    off = onSnapshot(
      query(events, orderBy('revision')),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.hasPendingWrites) return
        if (snap.metadata.fromCache) {
          online = false
          display()
          return
        }
        refresh = refresh
          .then(async () => {
            if (closed) return
            for (let i = revision; i < snap.docs.length; i++) {
              const entry = snap.docs[i],
                e = entry.data()
              if (closed) return
              if (e.version !== 1 || e.revision !== i + 1) throw Error('Unexpected backup revision')
              if (e.kind === 'AttemptRecorded') {
                if (e.body.mode === 'drill' && !e.body.training) {
                  revision = i + 1
                  continue
                }
                const restored = decode(entry.id, e as ReturnType<typeof encode>)
                const prev = rows.get(entry.id)
                if (prev && JSON.stringify(encode(prev)) !== JSON.stringify(encode(restored)))
                  throw Error('Conflicting replay')
                if (!prev) {
                  await history(restored, owner)
                  rows.set(entry.id, restored)
                }
                order.set(entry.id, i + 1)
              } else if (e.kind === 'AttemptRemoved') removed.add(e.body.attemptId)
              else if (e.kind !== 'PreferenceSet') throw Error('Unknown event')
              revision = i + 1
            }
            online = true
            display()
            void flush()
          })
          .catch(fail)
      },
      fail
    )
  }
  listen()
  return {
    get revision() {
      return revision
    },
    add(a: Attempt) {
      if (closed) return
      const old = [...rows]
      rows.clear()
      rows.set(a.id!, a)
      for (const [id, row] of old) rows.set(id, row)
      display()
      void flush()
    },
    close() {
      closed = true
      clearTimeout(retry)
      off()
    }
  }
}
