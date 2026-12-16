import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  deleteDoc,
  type Firestore,
  type QueryDocumentSnapshot
} from '@firebase/firestore'
import { SvelteSet } from 'svelte/reactivity'
import { petrus, cfop, roux, readMethod, type Method } from '../method.ts'
import { uid, validId } from '../ids.ts'

type Shelf = { drafts: Method[]; selected: Method; pending: string[] }
const key = (owner: string) => 'methods:v1:' + owner
function load(owner: string): Shelf {
  const saved = localStorage.getItem(key(owner))
  if (!saved) return { drafts: [], selected: cfop, pending: [] }
  const shelf = JSON.parse(saved)
  return {
    drafts: shelf.drafts.map(readMethod),
    selected: readMethod(shelf.selected),
    pending: shelf.pending
  }
}

export class Library {
  owner = $state('')
  drafts = $state.raw<Method[]>([])
  selected = $state.raw<Method>(cfop)
  published = $state.raw<Method[]>([])
  more = $state(false)
  error = $state('')
  builtins = [cfop, roux, petrus]
  private db?: Firestore
  private pending = new SvelteSet<string>()
  get pendingCount() {
    return this.pending.size
  }
  retry() {
    for (const id of this.pending) if (!this.requests.has(id)) this.push(id)
  }
  private unsubscribe = () => {}
  private last?: QueryDocumentSnapshot
  private requests = new Map<string, object>()

  private persist() {
    localStorage.setItem(
      key(this.owner),
      JSON.stringify({ drafts: this.drafts, selected: this.selected, pending: [...this.pending] })
    )
  }
  open(owner = '', db?: Firestore, claim = false) {
    this.unsubscribe()
    this.requests.clear()
    this.published = []
    this.more = false
    this.last = undefined
    this.error = ''
    const data = load(owner)
    this.owner = owner
    this.db = db
    this.drafts = data.drafts
    this.selected = data.selected
    this.pending.clear()
    for (const id of data.pending) this.pending.add(id)
    if (!db || !owner) return
    if (claim) {
      const local = load('')
      for (const m of local.drafts) {
        this.drafts = [m, ...this.drafts.filter((d) => d.id !== m.id)]
        this.pending.add(m.id)
      }
      if (local.drafts.some((m) => m.id === local.selected.id)) this.selected = local.selected
      this.persist()
      localStorage.removeItem(key(''))
    }
    this.retry()
    this.unsubscribe = onSnapshot(
      collection(db, 'users', owner, 'methods'),
      { includeMetadataChanges: true },
      (snap) => {
        if (this.db !== db || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
        const saved: Method[] = []
        for (const item of snap.docs) {
          if (this.pending.has(item.id)) continue
          try {
            saved.push(readMethod(item.data() as Method))
          } catch {
            this.error = 'A saved method could not be loaded.'
          }
        }
        this.drafts = [...this.drafts.filter((m) => this.pending.has(m.id)), ...saved]
        if (this.selected.id.startsWith('draft-'))
          this.selected = this.drafts.find((d) => d.id === this.selected.id) ?? cfop
        this.persist()
      },
      (e) => {
        if (this.db === db) this.error = e.message
      }
    )
  }
  private push(id: string) {
    const db = this.db
    if (!db) return
    const entry = this.drafts.find((d) => d.id === id)
    const ref = doc(db, 'users', this.owner, 'methods', id)
    const req = entry ? setDoc(ref, entry) : deleteDoc(ref)
    this.requests.set(id, req)
    req
      .then(() => {
        if (this.requests.get(id) !== req) return
        this.requests.delete(id)
        this.pending.delete(id)
        this.persist()
      })
      .catch((e) => {
        if (this.requests.get(id) !== req) return
        this.requests.delete(id)
        this.error = 'Method sync paused · ' + e.message
      })
  }
  choose(m: Method) {
    this.selected = readMethod(m)
    this.persist()
  }
  save(m: Method, select: boolean) {
    const copy = readMethod(m)
    this.drafts = [copy, ...this.drafts.filter((d) => d.id !== m.id)]
    if (this.owner) this.pending.add(m.id)
    if (select || this.selected.id === copy.id) this.selected = copy
    this.persist()
    this.push(m.id)
  }
  remove(id: string) {
    this.drafts = this.drafts.filter((d) => d.id !== id)
    if (this.selected.id === id) this.selected = cfop
    if (this.owner) this.pending.add(id)
    this.persist()
    this.push(id)
  }
  async publish(draft: Method, select: boolean) {
    const db = this.db
    if (!db) throw Error('Sign in to publish.')
    const method = readMethod({ ...draft, id: uid() })
    await setDoc(doc(db, 'methods', method.id), {
      ...method,
      author: this.owner,
      publishedAt: serverTimestamp()
    })
    if (db !== this.db) return
    this.published = [method, ...this.published]
    if (select) this.choose(method)
    return method
  }
  async browse(next = false) {
    const db = this.db
    if (!db) return
    const page = query(collection(db, 'methods'), orderBy('publishedAt', 'desc'), limit(50))
    const snap = await getDocsFromServer(next && this.last ? query(page, startAfter(this.last)) : page)
    if (db !== this.db) return
    this.last = snap.docs.at(-1)
    this.more = snap.size === 50
    const rows = next ? [...this.published] : []
    for (const item of snap.docs) {
      try {
        const method = readMethod(item.data() as Method)
        if (!rows.some((m) => m.id === method.id)) rows.push(method)
      } catch {
        /* Ignore malformed public documents without blocking the catalogue. */
      }
    }
    this.published = rows
  }
  async lookup(code: string) {
    const db = this.db
    if (!db || !validId(code)) throw Error('Enter a 32-character method ID.')
    const snap = await getDocFromServer(doc(db, 'methods', code))
    if (!snap.exists() || db !== this.db) throw Error('Method unavailable.')
    return readMethod(snap.data() as Method)
  }
}
