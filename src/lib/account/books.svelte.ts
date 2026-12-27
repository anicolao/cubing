import {
  collection,
  doc,
  getDocFromServer,
  onSnapshot,
  orderBy,
  query,
  limit,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Firestore
} from '@firebase/firestore'
import type { TrainingOptions } from '../grading.ts'
import { publication, readRelease } from '../publication.ts'
import { validId } from '../ids.ts'
import { availableListing, bundled } from '../lessons.ts'
import { validate } from '../validateBook.ts'
import { copyBook, remapPreferences, type Book } from '../book.ts'

export type Listing = {
  id: string
  title: string
  version: string
  author: string
  system: boolean
  chapters: number
  steps: number
  digest: string
}
class DraftConflict extends Error {}
type Draft = { book: Book; base: string; pending: boolean; conflict?: boolean }
function remoteDraft(id: string, data?: { [key: string]: unknown }): Draft {
  if (typeof data?.payload !== 'string') throw Error('Draft unavailable.')
  const book = validate(JSON.parse(data.payload))
  if (book.id !== id || book.version !== data.version) throw Error('Invalid draft.')
  return { book, base: book.version, pending: false }
}
type Place = {
  step: string
  version: string
  preferences: Record<string, number>
  training?: Record<string, TrainingOptions>
}
type Cache = {
  pendingPlaces?: string[]
  active: string
  drafts: Draft[]
  installed: Book[]
  places: Record<string, Place>
}
const empty = (): Cache => ({ active: 'fridrich', drafts: [], installed: [], places: {} })
const key = (owner: string) => 'course-library:' + owner
function read(owner: string): Cache {
  const cache: Cache = JSON.parse(localStorage.getItem(key(owner)) ?? 'null') ?? empty()
  // Resolve upgrades at startup, never in the middle of a practice session.
  // Private copies have their own IDs. Keep newer installed releases offline.
  cache.installed = cache.installed.map((book) => {
    const next = bundled.find((b) => b.id === book.id && Number(b.version) >= Number(book.version))
    const place = cache.places[book.id]
    if (next && next.version !== book.version && place?.version === book.version) {
      place.preferences = remapPreferences(book, next, place.preferences)
      place.version = next.version
      cache.pendingPlaces = [...new Set([...(cache.pendingPlaces ?? []), book.id])]
    }
    return next ?? validate(book)
  })
  for (const draft of cache.drafts) validate(draft.book)
  return cache
}
export class Books {
  owner = $state('')
  cache = $state.raw(empty())
  listings = $state.raw<Listing[]>([])
  message = $state('')
  system = $state.raw(bundled)
  private db?: Firestore
  private stops: (() => void)[] = []
  private running = new Set<string>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private save(next: Partial<Cache>) {
    const cache = { ...this.cache, ...next }
    localStorage.setItem(key(this.owner), JSON.stringify(cache))
    this.cache = cache
  }
  get available() {
    const all = [...this.cache.drafts.map((d) => d.book), ...this.cache.installed, ...this.system]
    return all.filter((b, i) => all.findIndex((x) => x.id === b.id) === i)
  }
  get current() {
    return (
      this.cache.installed.find((b) => b.id === this.cache.active) ??
      this.available.find((b) => b.id === this.cache.active) ??
      bundled[0]
    )
  }
  place(b: Book) {
    return this.cache.places[b.id]
  }
  activate(b: Book) {
    const installed = [b, ...this.cache.installed.filter((x) => x.id !== b.id)]
    this.save({ active: b.id, installed })
  }
  configureTraining(b: Book, set: string, options: TrainingOptions) {
    const old = this.place(b)
    this.remember(b, old?.step ?? b.chapters[0].steps[0].id, old?.preferences, {
      ...old?.training,
      [set]: options
    })
  }
  remember(
    b: Book,
    step: string,
    preferences = this.place(b)?.preferences ?? {},
    training = this.place(b)?.training
  ) {
    const old = this.place(b)
    // Showing the default lesson before the first remote snapshot is not a user edit.
    // Writing it now would mask (and overwrite) the saved set settings on a new device.
    if (!old && step === b.chapters[0].steps[0].id && !training && !Object.keys(preferences).length)
      return
    if (
      old?.step === step &&
      old.version === b.version &&
      old.preferences === preferences &&
      old.training === training
    )
      return
    const place = { step, version: b.version, preferences, training }
    this.save({
      places: { ...this.cache.places, [b.id]: place },
      pendingPlaces: this.db ? [...new Set([...(this.cache.pendingPlaces ?? []), b.id])] : []
    })
    if (this.db) this.queuePlace(b.id)
  }
  private queuePlace(id: string) {
    clearTimeout(this.timers.get(id))
    const db = this.db
    if (!db) return
    const place = this.cache.places[id]
    this.timers.set(
      id,
      setTimeout(async () => {
        this.timers.delete(id)
        try {
          await setDoc(doc(db, 'users', this.owner, 'enrollments', id), {
            payload: JSON.stringify(place)
          })
          if (db === this.db && this.cache.places[id] === place)
            this.save({ pendingPlaces: this.cache.pendingPlaces?.filter((k) => k !== id) })
        } catch (e) {
          if (db === this.db) this.message = 'Progress saved locally · ' + String(e)
        }
      }, 350)
    )
  }
  retry = () => {
    for (const d of this.cache.drafts) if (d.pending && !d.conflict) void this.push(d)
    for (const id of this.cache.pendingPlaces ?? []) this.queuePlace(id)
  }
  open(owner = '', db?: Firestore, claim = false) {
    this.timers.forEach(clearTimeout)
    this.timers.clear()
    this.stops.splice(0).forEach((stop) => stop())
    this.running = new Set()
    this.owner = owner
    this.db = db
    this.listings = []
    this.system = bundled
    this.message = ''
    this.cache = read(owner)
    if (this.cache.pendingPlaces?.length) this.save({})
    if (!owner || !db) return
    if (claim) {
      const local = read('')
      const practice = Object.keys(local.places).filter((id) => local.places[id].training)
      if (local.drafts.length || practice.length) {
        const drafts = local.drafts.map((d) => ({ ...d, pending: true, base: '' }))
        const places = { ...local.places, ...this.cache.places }
        for (const id of practice) {
          const training = { ...places[id].training, ...local.places[id].training }
          places[id] = { ...places[id], training }
          delete local.places[id].training
        }
        this.save({
          drafts: [...drafts, ...this.cache.drafts],
          places,
          pendingPlaces: [...new Set([...(this.cache.pendingPlaces ?? []), ...practice])]
        })
        if (local.drafts.length) localStorage.removeItem(key(''))
        else localStorage.setItem(key(''), JSON.stringify(local))
      }
    }
    const fail = (e: Error) => {
      if (db === this.db) this.message = 'Course sync paused · ' + e.message
    }
    const retry = this.retry
    window.addEventListener('online', retry)
    this.stops.push(() => window.removeEventListener('online', retry))
    retry()
    this.stops.push(
      onSnapshot(
        collection(db, 'users', owner, 'drafts'),
        { includeMetadataChanges: true },
        (snap) => {
          if (db !== this.db || snap.metadata.hasPendingWrites || snap.metadata.fromCache) return
          const drafts = this.cache.drafts.filter((d) => d.pending)
          for (const row of snap.docs) {
            if (drafts.some((d) => d.book.id === row.id)) continue
            try {
              drafts.push(remoteDraft(row.id, row.data()))
            } catch {
              this.message = 'A draft failed validation.'
            }
          }
          this.save({ drafts })
        },
        fail
      )
    )
    this.stops.push(
      onSnapshot(
        collection(db, 'users', owner, 'enrollments'),
        (snap) => {
          if (db !== this.db || snap.metadata.hasPendingWrites) return
          const places = { ...this.cache.places }
          for (const d of snap.docs)
            try {
              const place = JSON.parse(d.data().payload)
              if (
                typeof place.step === 'string' &&
                place.preferences &&
                typeof place.preferences === 'object' &&
                !this.cache.pendingPlaces?.includes(d.id)
              )
                places[d.id] = place
            } catch {
              continue
            }
          this.save({ places })
        },
        fail
      )
    )
    this.stops.push(
      onSnapshot(
        query(collection(db, 'catalog'), orderBy('publishedAt', 'desc'), limit(50)),
        (snap) => {
          if (db !== this.db) return
          this.listings = snap.docs.map((d) => d.data() as Listing).filter(availableListing)
          // Fetch signed-in system material from the same immutable store as user courses.
          for (const row of this.listings.filter((x) => x.system)) {
            void this.fetch(row.id, row.version)
              .then((b) => {
                if (
                  this.db !== db ||
                  !this.listings.some((x) => x.system && x.id === b.id && x.version === b.version)
                )
                  return
                const known = this.system.some((x) => x.id === b.id)
                this.system = known
                  ? this.system.map((x) => (x.id === b.id ? b : x))
                  : [...this.system, b]
              })
              .catch(fail)
          }
        },
        fail
      )
    )
  }
  store(book: Book, base: string) {
    validate(book)
    const existing = this.cache.drafts.find((d) => d.book.id === book.id)
    if (existing && base !== existing.book.version)
      throw Error('This draft changed. Save a copy to keep your edits.')
    const draft = { book, base: existing?.base ?? '', pending: !!this.db }
    this.save({ drafts: [draft, ...this.cache.drafts.filter((d) => d.book.id !== book.id)] })
    void this.push(draft)
  }
  async keepBoth(book: Book) {
    const db = this.db
    if (!db) throw Error('Sign in to resolve this conflict.')
    const snap = await getDocFromServer(doc(db, 'users', this.owner, 'drafts', book.id))
    if (
      db !== this.db ||
      !this.cache.drafts.some(
        (d) => d.conflict && d.book.id === book.id && d.book.version === book.version
      )
    )
      throw Error('The draft changed. Check your edits and try again.')
    const remote = remoteDraft(book.id, snap.data())
    const copy = { book: validate(copyBook(book)), base: '', pending: true }
    // Replace the conflicted row and queue its private copy in one durable write.
    this.save({ drafts: [copy, remote, ...this.cache.drafts.filter((d) => d.book.id !== book.id)] })
    await this.push(copy)
  }
  private async push(d: Draft) {
    const db = this.db
    const { book, base } = d
    if (!db || !navigator.onLine || this.running.has(book.id)) return
    const running = this.running
    running.add(book.id)
    const ref = doc(db, 'users', this.owner, 'drafts', book.id)
    try {
      await runTransaction(db, async (tx) => {
        const remote = (await tx.get(ref)).data()
        if (remote?.version === book.version) return
        if ((remote?.version ?? '') !== base) throw new DraftConflict()
        tx.set(ref, { payload: JSON.stringify(book), version: book.version })
      })
      if (this.db !== db) return
      this.save({
        drafts: this.cache.drafts.map((x) =>
          x.book.id === book.id
            ? { ...x, base: book.version, pending: x.book.version !== book.version }
            : x
        )
      })
      running.delete(book.id)
      const next = this.cache.drafts.find((x) => x.book.id === book.id)
      if (next?.pending) void this.push(next)
    } catch (e) {
      running.delete(book.id)
      if (this.db !== db) return
      if (e instanceof DraftConflict) {
        this.save({
          drafts: this.cache.drafts.map((x) => (x.book.id === book.id ? { ...x, conflict: true } : x))
        })
      } else this.message = 'Draft saved locally · ' + String(e)
    }
  }
  async fetch(id: string, version?: string) {
    const db = this.db
    if (!db || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw Error('Choose a published course.')
    const ref = doc(db, 'catalog', id)
    const v = version ?? (await getDocFromServer(ref)).data()?.version
    if (!v || !/^[a-zA-Z0-9_-]{1,64}$/.test(v)) throw Error('Unknown course version.')
    const data = (await getDocFromServer(doc(ref, 'releases', v))).data()
    if (!data || this.db !== db) throw Error('Release unavailable or incomplete.')
    return readRelease(data, id, v)
  }
  async publish(book: Book) {
    const { db, owner } = this
    if (!db || !owner) throw Error('Sign in to publish.')
    const { id, version } = book
    if (!validId(id) || !validId(version)) throw Error('Copy this course first.')
    const { metadata, payload } = await publication(book, owner)
    const ref = doc(db, 'catalog', id)
    const release = doc(ref, 'releases', version)
    await runTransaction(db, async (tx) => {
      const current = (await tx.get(ref)).data()
      if (current && (current.author !== owner || current.system)) throw Error('Copy this course first.')
      if (current?.version === version && current.digest === metadata.digest) return
      const draft = (await tx.get(doc(db, 'users', owner, 'drafts', id))).data()
      if (draft?.version !== version || draft.payload !== payload)
        throw Error('Wait for the latest draft to sync.')
      if ((await tx.get(release)).exists()) throw Error('Save a new revision first.')
      if (this.db !== db || this.owner !== owner) throw Error('Account changed. Sign in to publish.')
      const listing = { ...metadata, publishedAt: serverTimestamp() }
      tx.set(ref, listing)
      tx.set(release, { ...listing, payload })
    })
  }
}
