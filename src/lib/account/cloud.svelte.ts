import { Algorithms } from './algorithms.svelte.ts'
import { initializeApp, deleteApp, type FirebaseApp } from '@firebase/app'
import * as authSDK from '@firebase/auth'
import * as store from '@firebase/firestore'
import * as rt from '@firebase/database'
import { invoke } from '@tauri-apps/api/core'
import config from '../../../src-tauri/firebase-config.json'
import { uid, validId } from '../ids.ts'
import { history, native } from '../platform/native.ts'
import { Library } from './library.svelte.ts'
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
  busy = $state('')
  status = $state('')
  private app?: FirebaseApp
  private auth?: authSDK.Auth
  private render: (rows: Attempt[]) => void
  constructor(render: (rows: Attempt[]) => void) {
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
    const rows = await history(undefined, user.uid, claim)
    this.db = store.initializeFirestore(this.app!, { experimentalForceLongPolling: true })
    const live = rt.getDatabase(this.app!)
    if (demo) {
      store.connectFirestoreEmulator(this.db, '127.0.0.1', 18312)
      rt.connectDatabaseEmulator(live, '127.0.0.1', 19012)
    }
    this.owner = user.uid
    this.progress.openPositions(rows)
    const positionsReady = this.progress.watchPositions()
    this.methods.open(user.uid, this.db, claim)
    this.algorithms.open(user.uid, this.db, claim)
    this.books.open(user.uid, this.db, claim, () => user.getIdToken())
    this.render(rows)
    this.status = 'Checking backup…'
    this.sync = backup(this.db, user.uid, rows, (all, status) => {
      if (this.owner !== user.uid) return
      this.progress.restoreAttempts(all)
      this.render(all)
      this.status = status
    })
    this.rooms.open(live)
    if (claim) await positionsReady
  }
  async save(a: Attempt) {
    const sync = this.sync
    await history(a, this.owner)
    sync?.add(a)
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
    const rows = await history()
    this.progress.openPositions(rows)
    this.render(rows)
  }
}
