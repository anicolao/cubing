import { attempt, type Attempt } from '../session.ts'
import { archive } from './native.ts'
import { addLocal } from './history.ts'

type Reason = NonNullable<Attempt['interrupted']>
const prefix = (owner: string) => 'recording:' + owner + ':'

// Write through on every timed turn. The same ID crosses the crash window
// between committing to SQLite and retiring the webview journal.
export function recording(
  read: () => { owner: string; grip: string; save: (a: Attempt) => void; error: (e: unknown) => void }
) {
  let pending: Attempt | undefined
  let owner = ''
  function track(data: Omit<Attempt, 'id' | 'occurredAtMs'>, done: boolean) {
    const profile = read()
    if (!pending || owner !== profile.owner) {
      owner = profile.owner
      pending = attempt({ ...data, grip: profile.grip })
    } else pending = { ...pending, ...data, id: pending.id, occurredAtMs: pending.occurredAtMs }
    if (done) return finish()
    journal({
      ...pending,
      interrupted: 'restart',
      ...(pending.learning ? { learning: { ...pending.learning, passed: false } } : {})
    })
  }
  function journal(a: Attempt) {
    try {
      localStorage.setItem(prefix(owner) + a.id, JSON.stringify(a))
    } catch (e) {
      read().error(e)
    }
  }
  function finish(reason?: Reason) {
    if (!pending) return
    const a = pending
    pending = undefined
    if (reason) {
      a.interrupted = reason
      if (a.learning) a.learning = { ...a.learning, passed: false }
    }
    journal(a)
    if (owner === read().owner) read().save(a)
    return a
  }
  return { track, finish }
}
export type Recording = ReturnType<typeof recording>

export async function commit(a: Attempt, owner: string) {
  const row: Attempt = JSON.parse(JSON.stringify(a))
  const cursor = await archive(owner, row)
  const state = await addLocal(owner, row, cursor)
  localStorage.removeItem(prefix(owner) + a.id)
  return state
}
export async function recover(owner: string) {
  const keys = Object.keys(localStorage).filter((key) => key.startsWith(prefix(owner)))
  for (const key of keys) {
    const a: Attempt = JSON.parse(localStorage.getItem(key)!)
    if (key !== prefix(owner) + a.id || !a.turns?.length) throw Error('Incomplete recovery data')
    await commit(a, owner)
  }
}
