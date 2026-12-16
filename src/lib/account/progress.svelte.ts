import { PendingWrites } from './pending.ts'
import * as store from '@firebase/firestore'
import type { Profile } from './profile.svelte.ts'
import {
  fresh,
  following,
  maxNumber,
  resume,
  mergePositions,
  readPosition,
  sequenceId,
  type Sequence
} from '../sequence.ts'

// A local cursor selects the seed. Each owner keeps a monotonic checkpoint per seed.
export class Progress {
  private profile: Profile
  constructor(profile: Profile) {
    this.profile = profile
  }
  upcoming = $state.raw<Sequence>()
  private get cursorKey() {
    return 'scramble:' + this.profile.owner
  }
  remember(seq: Sequence) {
    this.checkpoint(seq)
    this.upcoming = seq
    localStorage.setItem(this.cursorKey, sequenceId(resume(this.positions, seq.seed)))
  }
  nextSequence() {
    const saved = readPosition(localStorage.getItem(this.cursorKey))
    if (saved) this.checkpoint(saved)
    return resume(this.positions, saved?.seed)
  }
  advanceSequence(seq: Sequence) {
    if (seq.number < maxNumber) this.checkpoint(following(seq))
    if (this.upcoming?.seed === seq.seed)
      this.remember(seq.number < maxNumber ? resume(this.positions, seq.seed) : fresh())
  }
  positions = $state.raw(new Map<string, number>())
  private get progressKey() {
    return 'scramble-positions:' + this.profile.owner
  }
  private storePositions() {
    localStorage.setItem(
      this.progressKey,
      JSON.stringify(Array.from(this.positions, ([seed, number]) => sequenceId({ seed, number })))
    )
  }
  // Load the old single cursor as well as the per-seed list. The current
  // selection stays device-local, independent of the saved numbers.
  openPositions(positions: Map<string, number>) {
    this.pending.open(this.profile.owner && 'pending-sequences:' + this.profile.owner)
    const ids: unknown[] = [localStorage.getItem(this.cursorKey)]
    try {
      const saved = JSON.parse(localStorage.getItem(this.progressKey) ?? '[]')
      if (Array.isArray(saved)) ids.push(...saved)
    } catch {
      /* Restore from recorded solves below. */
    }
    this.positions = mergePositions(
      positions,
      ids.flatMap((id) => readPosition(id) ?? [])
    )
    this.storePositions()
  }
  restoreAttempts(positions: Map<string, number>) {
    for (const [seed, number] of positions) this.checkpoint({ seed, number })
  }
  checkpoint(seq: Sequence) {
    if (seq.number <= (this.positions.get(seq.seed) ?? 0)) return
    this.positions = mergePositions(this.positions, [seq])
    this.storePositions()
    if (this.profile.owner) this.uploadPosition(seq)
  }
  private pending = new PendingWrites()
  get pendingCount() {
    return this.pending.ids.size
  }
  retry = () => {
    for (const seed of this.pending.ids) {
      const number = this.positions.get(seed)
      if (number) this.uploadPosition({ seed, number })
    }
  }
  private uploadPosition({ seed, number }: Sequence) {
    if (!this.pending.start(seed)) return
    const db = this.profile.db
    const owner = this.profile.owner
    const ref = store.doc(db, 'users', owner, 'sequences', 'v1.' + seed)
    void store
      .runTransaction(db, async (tx) => {
        const current = await tx.get(ref)
        if (owner === this.profile.owner && (current.data()?.next ?? 0) < number)
          tx.set(ref, { next: number })
      })
      .then(() => {
        if (this.profile.db !== db) return
        const latest = this.positions.get(seed) ?? number
        this.pending.finish(seed, latest <= number)
        if (latest > number) this.uploadPosition({ seed, number: latest })
      })
      .catch((e) => {
        if (this.profile.db !== db) return
        this.pending.finish(seed, false)
        this.profile.report(e)
      })
  }
  watchPositions() {
    // Restore the account before closing sign-in. Later snapshots only
    // affect future selections, never the cube currently being solved.
    let ready!: () => void
    const initial = new Promise<void>((resolve) => {
      ready = resolve
    })
    // If Firestore is offline, keep local practice available.
    const fallback = setTimeout(ready, 5000)
    const owner = this.profile.owner
    const positions = store.collection(this.profile.db, 'users', owner, 'sequences')
    window.addEventListener('online', this.retry)
    this.profile.unsub.push(
      () => window.removeEventListener('online', this.retry),
      store.onSnapshot(
        positions,
        { includeMetadataChanges: true },
        (snap) => {
          if (this.profile.owner !== owner || snap.metadata.hasPendingWrites) return
          if (snap.metadata.fromCache) {
            if (!navigator.onLine) ready()
            return
          }
          const remote = snap.docs.flatMap((d) => readPosition(d.id + '.' + d.data().next) ?? [])
          this.positions = mergePositions(this.positions, remote)
          this.storePositions()
          const confirmed = mergePositions(new Map(), remote)
          for (const [seed, number] of this.positions) {
            if (number > (confirmed.get(seed) ?? 0)) this.uploadPosition({ seed, number })
            else this.pending.finish(seed, true)
          }
          ready()
        },
        (error) => {
          ready()
          this.profile.report(error)
        }
      )
    )
    return initial.finally(() => clearTimeout(fallback))
  }
}
