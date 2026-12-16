import * as store from '@firebase/firestore'
import type { Profile } from './profile.svelte.ts'
import type { Attempt } from '../session.ts'
import {
  fresh,
  following,
  maxNumber,
  resume,
  mergePositions,
  readPosition,
  recordedPositions,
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
  openPositions(rows: Attempt[]) {
    const ids: unknown[] = [localStorage.getItem(this.cursorKey)]
    try {
      const saved = JSON.parse(localStorage.getItem(this.progressKey) ?? '[]')
      if (Array.isArray(saved)) ids.push(...saved)
    } catch {
      /* Restore from recorded solves below. */
    }
    this.positions = mergePositions(new Map(), [
      ...ids.flatMap((id) => readPosition(id) ?? []),
      ...recordedPositions(rows)
    ])
    this.storePositions()
  }
  restoreAttempts(rows: Attempt[]) {
    for (const [seed, number] of mergePositions(new Map(), recordedPositions(rows)))
      this.checkpoint({ seed, number })
  }
  checkpoint(seq: Sequence) {
    if (seq.number <= (this.positions.get(seq.seed) ?? 0)) return
    this.positions = mergePositions(this.positions, [seq])
    this.storePositions()
    if (this.profile.owner) this.uploadPosition(seq)
  }
  private uploadPosition({ seed, number }: Sequence) {
    const owner = this.profile.owner
    const ref = store.doc(this.profile.db, 'users', owner, 'sequences', 'v1.' + seed)
    void store
      .runTransaction(this.profile.db, async (tx) => {
        const current = await tx.get(ref)
        if (owner === this.profile.owner && (current.data()?.next ?? 0) < number)
          tx.set(ref, { next: number })
      })
      .catch((e) => {
        if (this.profile.owner === owner) this.profile.report(e)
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
    this.profile.unsub.push(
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
