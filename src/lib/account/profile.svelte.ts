import { Books } from './books.svelte.ts'
import * as store from '@firebase/firestore'
import { claws, robotKey, motorSelection } from '../robotHealth.ts'
import { elapsedMs, type Attempt } from '../session.ts'
import type { backup } from './backup.ts'
import { description } from '../task.ts'
export type ResultRow = {
  alias: string
  ms: number
  turns: number
  attempt: string
  start: string
  user: string
}

// User-scoped Firestore data. The signed-out profile uses device storage.
export class Profile {
  books = new Books()
  owner = $state('')
  email = $state('')
  error = $state('')
  db!: store.Firestore
  sync?: ReturnType<typeof backup>
  unsub: (() => void)[] = []
  report = (e: unknown) => {
    if (this.owner) this.error = description(e)
  }
  watchRobot(name: string, id: string, ready: (value: string) => void, fail: (reason: string) => void) {
    const apply = (selection: string) => {
      try {
        ready(motorSelection(selection))
      } catch (e) {
        fail(description(e))
      }
    }
    if (!this.owner) return apply(localStorage.getItem('robot-health:' + id) ?? claws)
    const owner = this.owner
    return store.onSnapshot(
      store.doc(this.db, 'users', owner, 'robots', robotKey(name)),
      { includeMetadataChanges: true },
      (snap) => {
        // Never interpret an empty cache as permission to use every motor.
        if (this.owner !== owner || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
        apply(snap.exists() ? snap.data().enabled : claws)
      },
      (e) => fail(description(e))
    )
  }
  async saveRobot(name: string, id: string, enabled: string) {
    motorSelection(enabled)
    if (!this.owner) {
      localStorage.setItem('robot-health:' + id, enabled)
      return
    }
    await store.setDoc(store.doc(this.db, 'users', this.owner, 'robots', robotKey(name)), {
      enabled,
      version: 1
    })
  }
  watchResults(position: string, render: (rows: ResultRow[]) => void, fail: (message: string) => void) {
    const rows = store.collection(this.db, 'scrambles', position, 'results')
    const owner = this.owner
    let top: ResultRow[] = [],
      mine: ResultRow | undefined
    const display = () => render(mine ? [...top, mine].sort((a, b) => a.ms - b.ms) : top)
    const off = store.onSnapshot(
      store.query(rows, store.orderBy('ms'), store.limit(100)),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.hasPendingWrites) return
        top = snap.docs
          .filter((d) => d.id !== owner)
          .map((d) => ({ ...d.data(), user: d.id }) as ResultRow)
        display()
      },
      (e) => fail(description(e))
    )
    // Keep the solver's own entry removable even outside the first 100.
    const offMine = store.onSnapshot(
      store.doc(rows, owner),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.hasPendingWrites) return
        mine = snap.exists() ? ({ ...snap.data(), user: owner } as ResultRow) : undefined
        display()
      },
      (e) => fail(description(e))
    )
    return () => {
      off()
      offMine()
    }
  }
  async shareResult(a: Attempt, alias: string | null) {
    if (a.interrupted || !this.owner || !a.sequence || !a.id)
      throw Error('Sign in to share a recorded solve.')
    const ref = store.doc(this.db, 'scrambles', a.sequence, 'results', this.owner)
    if (alias === null) return store.deleteDoc(ref)
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(alias))
      throw Error('Use letters, digits, underscores or hyphens for your alias.')
    if (
      !(await store.getDocFromServer(store.doc(this.db, 'users', this.owner, 'events', a.id))).exists()
    )
      throw Error('Wait for this solve to finish backing up, then try again.')
    await store.setDoc(ref, {
      alias,
      attempt: a.id,
      start: a.start.join(''),
      ms: elapsedMs(a),
      turns: a.turns.length
    })
  }
}
