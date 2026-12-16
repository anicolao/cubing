import { Algorithms } from './algorithms.svelte.ts'
import { initializeApp, deleteApp, type FirebaseApp } from '@firebase/app'
import * as authSDK from '@firebase/auth'
import * as store from '@firebase/firestore'
import * as rt from '@firebase/database'
import { invoke } from '@tauri-apps/api/core'
import config from '../../../src-tauri/firebase-config.json'
import { uid, validId } from '../ids.ts'
import { openHistory, type HistoryState } from '../platform/history.ts'
import { native } from '../platform/native.ts'
import { Library } from './library.svelte.ts'
import { defaultGrip, validGrip } from '../grip.ts'
import { commit, recover } from '../platform/recording.ts'
import { backup } from './backup.ts'
import type { Attempt } from '../session.ts'
import { work, description } from '../task.ts'
import { Profile } from './profile.svelte.ts'
import { Progress } from './progress.svelte.ts'
import { LiveRooms } from './liveRooms.svelte.ts'
export const demo =
  import.meta.env.VITE_FIREBASE_EMULATORS === 'true' && location.hostname === '127.0.0.1'
const sessionKey = 'firebase-session:' + (demo ? 'demo-cubing' : config.projectId)
export class Cloud extends Profile {
  rooms = new LiveRooms(this)
  progress = new Progress(this)
  methods = new Library()
  algorithms = new Algorithms()
  facing = $state(defaultGrip)
  private loadGrip(owner: string) {
    const code = localStorage.getItem('grip:' + owner)
    this.facing = validGrip(code) ? code : defaultGrip
  }
  setGrip(code: string, remote = false) {
    if (!validGrip(code) || code === this.facing) return
    this.facing = code
    localStorage.setItem('grip:' + this.owner, code)
    if (!remote) this.sync?.setGrip(code)
  }
  get pendingDetails() {
    const { drafts, pendingPlaces } = this.books.cache
    const counts: [string, number][] = [
      ['Course drafts', drafts.filter((d) => d.pending).length],
      ['Lesson progress', pendingPlaces?.length ?? 0],
      ['Methods', this.methods.pendingCount],
      ['Algorithms', this.algorithms.pendingCount],
      ['Scramble sequences', this.progress.pendingCount]
    ]
    return counts
      .filter(([, n]) => n)
      .map(([label, n]) => label + ' (' + n + ')')
      .join(', ')
  }
  retryBackup() {
    this.sync?.retry()
    this.books.retry()
    this.methods.retry()
    this.algorithms.retry()
    this.progress.retry()
  }
  busy = $state('')
  status = $state('')
  private app?: FirebaseApp
  private auth?: authSDK.Auth
  private render: (rows: HistoryState) => void
  constructor(render: (rows: HistoryState) => void) {
    super()
    this.render = render
  }
  work = work
  private initAuth(name: string, restoring = false) {
    const local = {
      projectId: 'demo-cubing',
      apiKey: 'demo',
      databaseURL: 'https://demo-cubing-default-rtdb.firebaseio.com'
    }
    const app = (this.app = initializeApp(demo ? local : config, name))
    const auth = (this.auth = authSDK.initializeAuth(app, {
      persistence: restoring ? authSDK.browserLocalPersistence : authSDK.inMemoryPersistence,
      ...(native || demo ? {} : { popupRedirectResolver: authSDK.browserPopupRedirectResolver })
    }))
    if (demo) authSDK.connectAuthEmulator(auth, 'http://127.0.0.1:19312', { disableWarnings: true })
    return auth
  }
  async open() {
    if (await this.restore()) return
    this.methods.open()
    this.algorithms.open()
    this.books.open()
    await this.openLocal()
  }
  private async restore() {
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
    if (demo || native) {
      const token = demo
        ? JSON.stringify({ sub: email, email, email_verified: true })
        : await invoke<string>('google_login', { stateKey: uid() })
      await authSDK.signInWithCredential(auth, authSDK.GoogleAuthProvider.credential(token))
    } else await authSDK.signInWithPopup(auth, new authSDK.GoogleAuthProvider())
    const user = auth.currentUser
    if (!user?.email || !user.emailVerified) throw Error('Use a verified Google address.')
    this.email = user.email.toLowerCase()
  }
  async confirm() {
    // Persist only a confirmed session. The SDK owns credential storage.
    await this.auth!.setPersistence(authSDK.browserLocalPersistence)
    localStorage.setItem(sessionKey, this.app!.name)
    await this.openProfile(true)
  }
  private async openProfile(claim: boolean) {
    const user = this.auth!.currentUser!
    if (claim) await recover('')
    await recover(user.uid)
    const rows = await openHistory(user.uid, claim)
    this.loadGrip(user.uid)
    this.db = store.initializeFirestore(this.app!, { experimentalForceLongPolling: true })
    const live = rt.getDatabase(this.app!)
    if (demo) {
      store.connectFirestoreEmulator(this.db, '127.0.0.1', 18312)
      rt.connectDatabaseEmulator(live, '127.0.0.1', 19012)
    }
    this.owner = user.uid
    this.progress.openPositions(rows.positions)
    const positionsReady = this.progress.watchPositions()
    this.methods.open(user.uid, this.db, claim)
    this.algorithms.open(user.uid, this.db, claim)
    this.books.open(user.uid, this.db, claim)
    this.render(rows)
    this.status = 'Checking backup…'
    let previous = rows
    this.sync = backup(
      this.db,
      user.uid,
      rows,
      (all, status) => {
        if (this.owner !== user.uid) return
        if (previous !== all) {
          this.progress.restoreAttempts(all.positions)
          this.render(all)
          previous = all
        }
        this.status = status
      },
      (code) => {
        if (this.owner === user.uid) this.setGrip(code, true)
      }
    )
    this.rooms.open(live)
    if (claim) await positionsReady
  }
  async save(a: Attempt) {
    const sync = this.sync
    const state = await commit(a, this.owner)
    if (sync) sync.add(state)
    else if (!this.owner) this.render(state)
  }
  async dispose(signingOut = false) {
    await this.rooms.leave()
    this.sync?.close()
    this.methods.open()
    this.algorithms.open()
    this.books.open()
    this.sync = undefined
    this.unsub.splice(0).forEach((stop) => stop())
    this.rooms.close()
    this.owner = ''
    this.email = ''
    this.status = ''
    if (signingOut && this.auth) await authSDK.signOut(this.auth)
    if (this.app && this.db) await store.terminate(this.db)
    if (this.app) await deleteApp(this.app)
    this.app = undefined
    this.auth = undefined
    this.db = undefined!
  }
  async logout() {
    localStorage.removeItem(sessionKey)
    await this.dispose(true)
    await this.openLocal()
  }
  private async openLocal() {
    this.loadGrip('')
    await recover('')
    const rows = await openHistory()
    this.progress.openPositions(rows.positions)
    this.render(rows)
  }
}
