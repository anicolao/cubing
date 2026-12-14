import { initializeApp, deleteApp, type FirebaseApp } from '@firebase/app'
import {
  initializeAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut,
  connectAuthEmulator,
  inMemoryPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  type Auth
} from '@firebase/auth'
import {
  initializeFirestore,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  collection,
  query,
  orderBy,
  limit,
  deleteDoc,
  onSnapshot,
  serverTimestamp as stamp,
  setDoc,
  runTransaction as transact,
  terminate,
  type Firestore
} from '@firebase/firestore'
import {
  getDatabase,
  connectDatabaseEmulator,
  ref,
  set,
  remove,
  onDisconnect,
  onValue,
  get,
  runTransaction,
  serverTimestamp,
  goOffline,
  type Database
} from '@firebase/database'
import { invoke } from '@tauri-apps/api/core'
import config from '../../src-tauri/firebase-config.json'
import { history, native, uid } from './native.ts'
import { claws, robotKey, motorSelection } from './robotHealth.ts'
import { Library } from './library.svelte.ts'
import {
  mergePositions,
  readPosition,
  recordedPositions,
  sequenceId,
  type Sequence
} from './sequence.ts'
import { backup } from './backup.ts'
import type { Attempt } from './session.ts'
import {
  change,
  initial,
  type Action,
  type Board,
  type Room,
  type Listing,
  type Screen
} from './room.ts'

export const demo =
  import.meta.env.VITE_FIREBASE_EMULATORS === 'true' && location.hostname === '127.0.0.1'
const sessionKey = 'firebase-session:' + (demo ? 'demo-cubing' : config.projectId)
const description = (e: unknown) => (e instanceof Error ? e.message : String(e))
const fresh = (at: number) => Date.now() - at < 45000
const validId = (id: string) => /^[0-9a-f]{32}$/.test(id)
export type ResultRow = {
  alias: string
  ms: number
  turns: number
  attempt: string
  start: string
  user: string
}
export class Cloud {
  methods = new Library()
  positions = $state.raw(new Map<string, number>())
  private progressKey() {
    return 'scramble-positions:' + this.owner
  }
  private storePositions() {
    localStorage.setItem(
      this.progressKey(),
      JSON.stringify(Array.from(this.positions, ([seed, number]) => sequenceId({ seed, number })))
    )
  }
  // Load the old single cursor as well as the per-seed list. The current
  // selection stays device-local, independent of the saved numbers.
  openPositions(rows: Attempt[]) {
    const ids: unknown[] = [localStorage.getItem('scramble:' + this.owner)]
    try {
      const saved = JSON.parse(localStorage.getItem(this.progressKey()) ?? '[]')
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
  checkpoint(seq: Sequence) {
    if (seq.number <= (this.positions.get(seq.seed) ?? 0)) return
    this.positions = mergePositions(this.positions, [seq])
    this.storePositions()
    if (this.owner) this.uploadPosition(seq)
  }
  private uploadPosition({ seed, number }: Sequence) {
    const owner = this.owner
    const ref = doc(this.db, 'users', owner, 'sequences', 'v1.' + seed)
    void transact(this.db, async (tx) => {
      const current = await tx.get(ref)
      if (owner === this.owner && (current.data()?.next ?? 0) < number) tx.set(ref, { next: number })
    }).catch((e) => {
      if (this.owner === owner) this.report(e)
    })
  }
  private watchPositions() {
    // Restore the account before closing sign-in. Later snapshots only
    // affect future selections, never the cube currently being solved.
    let ready!: () => void
    const initial = new Promise<void>((resolve) => {
      ready = resolve
    })
    // If Firestore is offline, keep local practice available.
    const fallback = setTimeout(ready, 5000)
    const owner = this.owner
    const positions = collection(this.db, 'users', owner, 'sequences')
    this.unsub.push(
      onSnapshot(
        positions,
        { includeMetadataChanges: true },
        (snap) => {
          if (this.owner !== owner || snap.metadata.hasPendingWrites) return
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
          this.report(error)
        }
      )
    )
    return initial.finally(() => clearTimeout(fallback))
  }
  owner = $state('')
  email = $state('')
  busy = $state('')
  error = $state('')
  status = $state('')
  listings = $state<Listing[]>([])
  connected = $state(false)
  room = $state.raw<Room | null>(null)
  roomId = $state('')
  hosting = $derived(!!this.room && this.room.host === this.owner)
  onBoard = $derived(!!this.room && (!this.hosting || this.room.kind === 'practice'))
  private app?: FirebaseApp
  private auth?: Auth
  private db!: Firestore
  private live!: Database
  private sync?: ReturnType<typeof backup>
  private unsub: (() => void)[] = []
  private offRoom = () => {}
  private beat?: ReturnType<typeof setInterval>
  private visibility: 'public' | 'email' = 'public'
  private seq = 0
  private session = ''
  private lastActivity = 0
  private queued: Promise<void> = Promise.resolve()
  private render: (rows: Attempt[]) => void
  constructor(render: (rows: Attempt[]) => void) {
    this.render = render
  }
  async work(label: string, doWork: () => Promise<void>) {
    if (this.busy) return
    this.busy = label
    this.error = ''
    try {
      await doWork()
    } catch (e) {
      this.error = description(e)
    } finally {
      this.busy = ''
    }
  }
  private initAuth(name: string, restoring = false) {
    const local = {
      projectId: 'demo-cubing',
      apiKey: 'demo',
      databaseURL: 'https://demo-cubing-default-rtdb.firebaseio.com'
    }
    const app = (this.app = initializeApp(demo ? local : config, name))
    const auth = (this.auth = initializeAuth(app, {
      persistence: restoring ? browserLocalPersistence : inMemoryPersistence,
      ...(native || demo ? {} : { popupRedirectResolver: browserPopupRedirectResolver })
    }))
    if (demo) connectAuthEmulator(auth, 'http://127.0.0.1:19312', { disableWarnings: true })
    return auth
  }
  async restore() {
    const name = localStorage.getItem(sessionKey)
    if (!name || !validId(name)) return false
    try {
      const auth = this.initAuth(name, true)
      await auth.authStateReady()
      const user = auth.currentUser
      if (!user?.email || !user.emailVerified) {
        localStorage.removeItem(sessionKey)
        await this.dispose()
        return false
      }
      this.email = user.email.toLowerCase()
      await this.openProfile(false)
      return true
    } catch (e) {
      await this.dispose()
      this.error = 'Could not restore your account. ' + description(e)
      return false
    }
  }
  async login(email: string) {
    await this.dispose()
    const auth = this.initAuth(uid())
    if (demo) {
      const token = JSON.stringify({ sub: email, email, email_verified: true })
      await signInWithCredential(auth, GoogleAuthProvider.credential(token))
    } else if (native) {
      const token = await invoke<string>('google_login', { stateKey: uid() })
      await signInWithCredential(auth, GoogleAuthProvider.credential(token))
    } else await signInWithPopup(auth, new GoogleAuthProvider())
    const user = auth.currentUser
    if (!user?.email || !user.emailVerified) throw Error('Use a verified Google address.')
    this.email = user.email.toLowerCase()
  }
  async confirm() {
    // Persist only a confirmed session. The SDK owns credential storage.
    await this.auth!.setPersistence(browserLocalPersistence)
    localStorage.setItem(sessionKey, this.app!.name)
    await this.openProfile(true)
  }
  private async openProfile(claim: boolean) {
    const user = this.auth!.currentUser!
    const rows = await history(undefined, user.uid, claim)
    this.db = initializeFirestore(this.app!, { experimentalForceLongPolling: true })
    this.live = getDatabase(this.app!)
    if (demo) {
      connectFirestoreEmulator(this.db, '127.0.0.1', 18312)
      connectDatabaseEmulator(this.live, '127.0.0.1', 19012)
    }
    this.owner = user.uid
    this.openPositions(rows)
    const positionsReady = this.watchPositions()
    this.methods.open(user.uid, this.db, claim)
    this.render(rows)
    this.status = 'Checking backup…'
    this.sync = backup(this.db, user.uid, rows, (all, status) => {
      if (this.owner !== user.uid) return
      for (const [seed, number] of mergePositions(new Map(), recordedPositions(all)))
        this.checkpoint({ seed, number })
      this.render(all)
      this.status = status
    })
    this.unsub.push(
      onValue(ref(this.live, '.info/connected'), (s) => {
        this.connected = s.val() === true
        if (this.connected) {
          this.session = uid()
          const session = this.session
          void onDisconnect(this.privatePath())
            .remove()
            .then(() => {
              if (this.connected && session === this.session) this.signal('heartbeat')
            })
            .catch(this.report)
        } else {
          this.session = ''
          if (this.roomId) {
            this.error = 'Room connection lost. Rejoin when back online.'
            void this.leave()
          }
        }
      })
    )
    this.unsub.push(
      onValue(
        ref(this.live, 'lobby'),
        (s) => {
          this.listings = Object.entries<Listing>(s.val() ?? {})
            .filter(([host, r]) => host !== this.owner && fresh(r.beat) && validId(r.id))
            .map(([, r]) => r)
        },
        this.report
      )
    )
    const sweep = setInterval(() => {
      this.listings = this.listings.filter((r) => fresh(r.beat))
      if (this.room && !this.hosting && !fresh(this.room.beat)) {
        void this.leave()
        this.error = 'The room expired.'
      }
    }, 10000)
    this.unsub.push(() => clearInterval(sweep))
    if (claim) await positionsReady
  }
  private report = (e: unknown) => {
    if (this.owner) this.error = description(e)
  }
  watchRobot(name: string, id: string, ready: (value: string) => void, fail: (reason: string) => void) {
    if (!this.owner) {
      try {
        ready(motorSelection(localStorage.getItem('robot-health:' + id) ?? claws))
      } catch (e) {
        fail(description(e))
      }
      return
    }
    const owner = this.owner
    return onSnapshot(
      doc(this.db, 'users', owner, 'robots', robotKey(name)),
      { includeMetadataChanges: true },
      (snap) => {
        // Never interpret an empty cache as permission to use every motor.
        if (this.owner !== owner || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
        try {
          ready(snap.exists() ? motorSelection(snap.data().enabled) : claws)
        } catch (e) {
          fail(description(e))
        }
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
    await setDoc(doc(this.db, 'users', this.owner, 'robots', robotKey(name)), { enabled, version: 1 })
  }
  watchResults(position: string, render: (rows: ResultRow[]) => void, fail: (message: string) => void) {
    const rows = collection(this.db, 'scrambles', position, 'results')
    const owner = this.owner
    let top: ResultRow[] = [],
      mine: ResultRow | undefined
    const display = () => render(mine ? [...top, mine].sort((a, b) => a.ms - b.ms) : top)
    const off = onSnapshot(
      query(rows, orderBy('ms'), limit(100)),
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
    const offMine = onSnapshot(
      doc(rows, owner),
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
    if (!this.owner || !a.sequence || !a.id) throw Error('Sign in to share a recorded solve.')
    const ref = doc(this.db, 'scrambles', a.sequence, 'results', this.owner)
    if (alias === null) return deleteDoc(ref)
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(alias))
      throw Error('Use letters, digits, underscores or hyphens for your alias.')
    if (!(await getDocFromServer(doc(this.db, 'users', this.owner, 'events', a.id))).exists())
      throw Error('Wait for this solve to finish backing up, then try again.')
    await setDoc(ref, {
      alias,
      attempt: a.id,
      start: a.start.join(''),
      ms: a.turns.at(-1)!.time - a.turns[0].time,
      turns: a.turns.length
    })
  }
  async save(a: Attempt) {
    const sync = this.sync
    await history(a, this.owner)
    sync?.add(a)
  }
  private privatePath() {
    return ref(this.live, 'live/' + this.owner + '/' + this.session)
  }
  signal(kind: 'ready' | 'turn' | 'activity' | 'heartbeat' | 'disconnected', move?: string) {
    if (!this.connected || !this.session) return
    if (kind === 'activity' && Date.now() - this.lastActivity < 500) return
    this.lastActivity = Date.now()
    void set(this.privatePath(), {
      version: 1,
      seq: ++this.seq,
      kind,
      baseRevision: this.sync?.revision ?? 0,
      sentAt: serverTimestamp(),
      ...(move ? { move } : {})
    }).catch(this.report)
  }
  private roomPath(id = this.roomId) {
    return ref(this.live, 'rooms/' + id)
  }
  private lobby() {
    return ref(this.live, 'lobby/' + this.owner)
  }
  private lookup(email = this.email) {
    if (!/^[^/@\s]+@[^/@\s]+$/.test(email)) throw Error('Enter an exact Google email address.')
    return doc(this.db, 'availability', email)
  }
  async host(
    kind: Room['kind'],
    visibility: 'public' | 'email',
    label: string,
    stage: number,
    index: number
  ) {
    if (!this.connected) throw Error('Waiting for a live connection')
    const id = uid(),
      path = this.roomPath(id)
    const name = label.trim() || 'Cubing practice'
    const room: Room = {
      kind,
      listed: visibility === 'public',
      label: name,
      host: this.owner,
      beat: Date.now(),
      ...(kind === 'practice' ? { board: initial(stage, index) } : {})
    }
    this.visibility = visibility
    await onDisconnect(path).remove()
    await set(path, { ...room, beat: serverTimestamp() })
    this.attach(id, room)
    const publish = async () => {
      if (this.roomId !== id || !this.connected) return
      await set(ref(this.live, 'rooms/' + id + '/beat'), serverTimestamp())
      if (this.roomId !== id) return
      if (visibility === 'public')
        await set(this.lobby(), { id, label: name, kind, beat: serverTimestamp() })
      else await setDoc(this.lookup(), { id, host: this.owner, updated: stamp() })
    }
    try {
      if (visibility === 'public') await onDisconnect(this.lobby()).remove()
      await publish()
      this.beat = setInterval(() => {
        void publish().catch(this.report)
      }, 20000)
    } catch (e) {
      await this.leave()
      throw e
    }
  }
  async find(address: string) {
    const match = await getDocFromServer(this.lookup(address.trim().toLowerCase())).catch(() => null)
    if (!match?.exists()) throw Error('No open room for that address.')
    await this.join(match.data().id, match.data().host)
  }
  async join(id: string, expected?: string) {
    if (!this.connected || !validId(id)) throw Error('Room unavailable')
    const room: Room = (await get(this.roomPath(id))).val()
    if (!room || !fresh(room.beat) || (expected && room.host !== expected)) throw Error('Room closed')
    if (room.host === this.owner) throw Error('Use a different account to join your room.')
    const presence = ref(this.live, 'rooms/' + id + '/guests/' + this.owner)
    await onDisconnect(presence).remove()
    await set(presence, true)
    this.attach(id, room)
  }
  private attach(id: string, room: Room) {
    this.roomId = id
    this.room = room
    this.offRoom = onValue(
      this.roomPath(id),
      (s) => {
        if (this.roomId !== id) return
        const next: Room | null = s.val()
        if (!next || !fresh(next.beat) || next.host !== room.host) {
          void this.leave()
          this.error = 'The host closed the room.'
          return
        }
        this.room = next
      },
      (e) => {
        void this.leave()
        this.report(e)
      }
    )
  }
  async leave() {
    const id = this.roomId,
      owner = this.hosting
    this.offRoom()
    this.offRoom = () => {}
    clearInterval(this.beat)
    this.roomId = ''
    this.room = null
    if (!id || !this.connected) return
    if (!owner) {
      await remove(ref(this.live, 'rooms/' + id + '/guests/' + this.owner)).catch(this.report)
      return
    }
    const path = this.roomPath(id)
    await remove(path).catch(this.report)
    if (this.visibility === 'public') {
      await onDisconnect(this.lobby()).cancel().catch(this.report)
      await runTransaction(this.lobby(), (old) => (old?.id === id ? null : undefined)).catch(this.report)
    } else {
      const key = this.lookup()
      await transact(this.db, async (tx) => {
        if ((await tx.get(key)).data()?.id === id) tx.delete(key)
      }).catch(this.report)
    }
  }
  act(action: Action) {
    const board = this.room?.board
    if (!board || !this.connected) return
    const id = this.roomId
    this.queued = this.queued
      .then(async () => {
        if (id !== this.roomId || !this.connected) return
        const res = await runTransaction(
          ref(this.live, 'rooms/' + id + '/board'),
          (current: Board | null) => {
            if (!current || current.round !== board.round) return
            return change(current, action)
          }
        )
        if (!res.committed && this.roomId === id) this.error = 'The case changed. Try again.'
      })
      .catch(this.report)
  }
  screen(frame: Screen) {
    if (this.connected && this.hosting && this.room?.kind === 'watch')
      void set(ref(this.live, 'rooms/' + this.roomId + '/screen'), frame).catch(this.report)
  }
  async dispose(signingOut = false) {
    await this.leave()
    this.sync?.close()
    this.methods.open()
    this.sync = undefined
    this.unsub.splice(0).forEach((stop) => stop())
    if (this.connected && this.session) void remove(this.privatePath()).catch(() => {})
    if (this.app && this.live) goOffline(this.live)
    this.session = ''
    this.connected = false
    this.owner = ''
    this.email = ''
    this.listings = []
    this.status = ''
    if (signingOut && this.auth) await signOut(this.auth)
    if (this.app && this.db) await terminate(this.db)
    if (this.app) await deleteApp(this.app)
    this.app = undefined
    this.auth = undefined
    this.db = undefined!
    this.live = undefined!
  }
  async logout() {
    localStorage.removeItem(sessionKey)
    await this.dispose(true)
    const rows = await history()
    this.openPositions(rows)
    this.render(rows)
  }
}
