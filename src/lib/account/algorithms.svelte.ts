import {
  collection,
  doc,
  getDocsFromServer,
  limit,
  startAfter,
  type QueryDocumentSnapshot,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Firestore
} from '@firebase/firestore'
import { PendingWrites } from './pending.ts'
import { validAlgorithm, type Algorithm } from '../algorithms.ts'
import bundled from '../catalog/algorithms.json'
import { uid } from '../ids.ts'

const pageSize = 100
function published(rows: QueryDocumentSnapshot[]) {
  return rows.flatMap((row) => {
    const { author, publishedAt, ...a } = row.data()
    return a.id === row.id && validAlgorithm(a as Algorithm) ? [a as Algorithm] : []
  })
}
const key = (owner: string) => 'algorithms:' + owner
function cached(owner: string): Algorithm[] {
  return (JSON.parse(localStorage.getItem(key(owner)) ?? '[]') as Algorithm[]).filter(validAlgorithm)
}

export class Algorithms {
  system = $state.raw<Algorithm[]>(bundled)
  mine = $state.raw<Algorithm[]>([])
  community = $state.raw<Algorithm[]>([])
  message = $state('')
  older = $state.raw<QueryDocumentSnapshot>()
  loading = $state(false)
  async loadOlder() {
    const db = this.db,
      after = this.older
    if (!db || !after || this.loading) return
    this.loading = true
    try {
      const page = await getDocsFromServer(
        query(
          collection(db, 'algorithms'),
          orderBy('publishedAt', 'desc'),
          startAfter(after),
          limit(pageSize)
        )
      )
      if (this.older !== after) return
      const known = new Set(this.community.map((a) => a.id))
      this.community = [...this.community, ...published(page.docs).filter((a) => !known.has(a.id))]
      this.older = page.size === pageSize ? page.docs.at(-1) : undefined
      this.message = ''
    } catch (e) {
      if (this.older === after)
        this.message = 'Could not load older algorithms · ' + (e as Error).message
    } finally {
      if (db === this.db) this.loading = false
    }
  }
  private pending = new PendingWrites()
  get pendingCount() {
    return this.pending.ids.size
  }
  retry = () => {
    for (const a of this.mine) if (this.pending.ids.has(a.id)) this.push(a)
  }
  private push(a: Algorithm) {
    const db = this.db
    if (!db || !this.pending.start(a.id)) return
    void setDoc(doc(db, 'users', this.owner, 'algorithms', a.id), a)
      .then(() => {
        if (db === this.db) this.pending.finish(a.id, true)
      })
      .catch((e) => {
        if (db !== this.db) return
        this.pending.finish(a.id, false)
        this.message = 'Saved locally · ' + e.message
      })
  }
  private owner = ''
  private db?: Firestore
  private stops: (() => void)[] = []
  private cache(rows: Algorithm[]) {
    localStorage.setItem(key(this.owner), JSON.stringify(rows))
    this.mine = rows
  }
  open(owner = '', db?: Firestore, claim = false) {
    this.stops.splice(0).forEach((stop) => stop())
    this.pending.open(owner && 'pending-algorithms:' + owner)
    this.db = db
    this.owner = owner
    this.message = ''
    this.system = bundled
    this.community = []
    this.older = undefined
    this.loading = false
    this.mine = cached(owner)
    if (!db || !owner) return
    window.addEventListener('online', this.retry)
    this.stops.push(() => window.removeEventListener('online', this.retry))
    if (claim) {
      this.cache([...cached(''), ...this.mine])
      localStorage.removeItem(key(''))
    }
    const fail = (e: Error) => {
      if (this.db === db) this.message = 'Algorithm sync paused · ' + e.message
    }
    // One reconciliation per session. The SDK queues transient failures itself.
    let reconciled = false,
      paged = false
    const personal = collection(db, 'users', owner, 'algorithms')
    this.stops.push(
      onSnapshot(
        doc(db, 'system', 'algorithms'),
        (snap) => {
          if (db !== this.db || !snap.exists()) return
          const rows = snap.data().entries
          if (Array.isArray(rows) && rows.length && rows.every(validAlgorithm)) this.system = rows
        },
        fail
      ),
      onSnapshot(
        personal,
        { includeMetadataChanges: true },
        (snap) => {
          if (db !== this.db || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
          // Editions are append-only. Reconcile offline additions after a restart.
          const known = new Map(this.mine.map((a) => [a.id, a]))
          const remote = new Set<string>()
          for (const row of snap.docs) {
            const a = row.data() as Algorithm
            if (a.id === row.id && validAlgorithm(a)) {
              known.set(row.id, a)
              remote.add(row.id)
              this.pending.finish(row.id, true)
            }
          }
          this.cache([...known.values()])
          if (!reconciled) {
            reconciled = true
            for (const a of this.mine) if (!remote.has(a.id)) this.push(a)
          }
        },
        fail
      ),
      onSnapshot(
        query(collection(db, 'algorithms'), orderBy('publishedAt', 'desc'), limit(pageSize)),
        { includeMetadataChanges: true },
        (snap) => {
          if (db !== this.db || this.owner !== owner) return
          // Published editions are immutable. Keep older entries when new
          // publications push them off the live first page.
          const first = published(snap.docs)
          const ids = new Set(first.map((a) => a.id))
          this.community = [...first, ...this.community.filter((a) => !ids.has(a.id))]
          if (!paged && !snap.metadata.fromCache && snap.size === pageSize) {
            this.older = snap.docs.at(-1)
            paged = true
          }
        },
        fail
      )
    )
  }
  save(fields: Omit<Algorithm, 'id'>) {
    const a = { ...fields, id: uid() }
    if (!validAlgorithm(a)) throw Error('Enter a name, category and 1–200 face turns.')
    this.cache([a, ...this.mine])
    this.push(a)
    return a
  }
  async publish(a: Algorithm) {
    if (!this.db || !this.mine.includes(a)) throw Error('Select one of your algorithms to publish.')
    await setDoc(doc(this.db, 'algorithms', a.id), {
      ...a,
      author: this.owner,
      publishedAt: serverTimestamp()
    })
  }
}
