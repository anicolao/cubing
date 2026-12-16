import { bundled, initialContent } from '../lessons.ts'
import { resolve, type Book } from '../book.ts'
import type { Profile } from './profile.svelte.ts'
import * as rt from '@firebase/database'
import * as store from '@firebase/firestore'
import { uid, validId } from '../ids.ts'
import {
  change,
  initial,
  type Action,
  type Board,
  type Room,
  type Listing,
  type Screen
} from '../room.ts'

const fresh = (at: number) => Date.now() - at < 45000

export class LiveRooms {
  content = $state.raw(initialContent)
  private async load(id: string, version: string) {
    const packaged = bundled.find((b) => b.id === id && b.version === version)
    this.content = resolve(packaged ?? (await this.profile.books.fetch(id, version)))
  }
  private profile: Profile
  constructor(profile: Profile) {
    this.profile = profile
  }
  listings = $state<Listing[]>([])
  connected = $state(false)
  room = $state.raw<Room | null>(null)
  roomId = $state('')
  get hosting() {
    return !!this.room && this.room.host === this.profile.owner
  }
  onBoard = $derived(!!this.room && (!this.hosting || this.room.kind === 'practice'))
  collaborating = $derived(this.room?.kind === 'collaborate')
  approved = $derived.by(() => this.hosting || this.room?.guests?.[this.profile.owner] === true)
  get joinCode() {
    return this.profile.owner.slice(-6)
  }
  private live!: rt.Database
  private offRoom = () => {}
  private beat?: ReturnType<typeof setInterval>
  private visibility: 'public' | 'email' = 'public'
  private seq = 0
  private session = ''
  private lastActivity = 0
  private queued: Promise<void> = Promise.resolve()

  open(live: rt.Database) {
    this.live = live
    this.profile.unsub.push(
      rt.onValue(rt.ref(this.live, '.info/connected'), (s) => {
        this.connected = s.val() === true
        if (this.connected) {
          this.session = uid()
          const session = this.session
          void rt
            .onDisconnect(this.privatePath())
            .remove()
            .then(() => {
              if (this.connected && session === this.session) this.signal('heartbeat')
            })
            .catch(this.profile.report)
        } else {
          this.session = ''
          if (this.roomId) {
            this.profile.error = 'Room connection lost. Rejoin when back online.'
            void this.leave()
          }
        }
      })
    )
    this.profile.unsub.push(
      rt.onValue(
        rt.ref(this.live, 'lobby'),
        (s) => {
          this.listings = Object.entries<Listing>(s.val() ?? {})
            .filter(([host, r]) => host !== this.profile.owner && fresh(r.beat) && validId(r.id))
            .map(([, r]) => r)
        },
        this.profile.report
      )
    )
    const sweep = setInterval(() => {
      this.listings = this.listings.filter((r) => fresh(r.beat))
      if (this.room && !this.hosting && !fresh(this.room.beat)) {
        void this.leave()
        this.profile.error = 'The room expired.'
      }
    }, 10000)
    this.profile.unsub.push(() => clearInterval(sweep))
  }
  close() {
    if (this.connected && this.session) void rt.remove(this.privatePath()).catch(() => {})
    if (this.live) rt.goOffline(this.live)
    this.session = ''
    this.connected = false
    this.listings = []
    this.live = undefined!
  }
  private privatePath() {
    return rt.ref(this.live, 'live/' + this.profile.owner + '/' + this.session)
  }
  signal(kind: 'ready' | 'turn' | 'activity' | 'heartbeat' | 'disconnected', move?: string) {
    if (!this.connected || !this.session) return
    if (kind === 'activity' && Date.now() - this.lastActivity < 500) return
    this.lastActivity = Date.now()
    void rt
      .set(this.privatePath(), {
        version: 1,
        seq: ++this.seq,
        kind,
        baseRevision: this.profile.sync?.revision ?? 0,
        sentAt: rt.serverTimestamp(),
        ...(move ? { move } : {})
      })
      .catch(this.profile.report)
  }
  private roomPath(id = this.roomId) {
    return rt.ref(this.live, 'rooms/' + id)
  }
  private lobby() {
    return rt.ref(this.live, 'lobby/' + this.profile.owner)
  }
  private lookup(email = this.profile.email) {
    if (!/^[^/@\s]+@[^/@\s]+$/.test(email)) throw Error('Enter an exact Google email address.')
    return store.doc(this.profile.db, 'availability', email)
  }
  async host(
    kind: Room['kind'],
    visibility: 'public' | 'email',
    label: string,
    stage: number,
    index: number,
    book: Book
  ) {
    if (!this.connected) throw Error('Waiting for a live connection')
    const id = uid(),
      path = this.roomPath(id)
    const name = label.trim() || 'Cubing practice'
    if (kind === 'practice') await this.load(book.id, book.version)
    const room: Room = {
      kind,
      listed: visibility === 'public',
      label: name,
      host: this.profile.owner,
      beat: Date.now(),
      ...(kind === 'practice'
        ? {
            board: initial(stage, index),
            release: {
              id: book.id,
              version: book.version,
              limits: Object.fromEntries(book.chapters.map((c, i) => ['s' + i, c.steps.length]))
            }
          }
        : {})
    }
    this.visibility = visibility
    if (kind === 'collaborate') await rt.onDisconnect(this.workspace(id)).remove()
    await rt.onDisconnect(path).remove()
    await rt.set(path, { ...room, beat: rt.serverTimestamp() })
    this.attach(id, room)
    const publish = async () => {
      if (this.roomId !== id || !this.connected) return
      await rt.set(rt.ref(this.live, 'rooms/' + id + '/beat'), rt.serverTimestamp())
      if (this.roomId !== id) return
      if (visibility === 'public')
        await rt.set(this.lobby(), { id, label: name, kind, beat: rt.serverTimestamp() })
      else
        await store.setDoc(this.lookup(), {
          id,
          host: this.profile.owner,
          updated: store.serverTimestamp()
        })
    }
    try {
      if (visibility === 'public') await rt.onDisconnect(this.lobby()).remove()
      await publish()
      this.beat = setInterval(() => {
        void publish().catch(this.profile.report)
      }, 20000)
    } catch (e) {
      await this.leave()
      throw e
    }
  }
  async find(address: string) {
    const match = await store
      .getDocFromServer(this.lookup(address.trim().toLowerCase()))
      .catch(() => null)
    if (!match?.exists()) throw Error('No open room for that address.')
    await this.join(match.data().id, match.data().host)
  }
  async join(id: string, expected?: string) {
    if (!this.connected || !validId(id)) throw Error('Room unavailable')
    const room: Room = (await rt.get(this.roomPath(id))).val()
    if (!room || !fresh(room.beat) || (expected && room.host !== expected)) throw Error('Room closed')
    if (room.host === this.profile.owner) throw Error('Use a different account to join your room.')
    if (room.kind === 'practice') {
      if (!room.release) throw Error('Missing course release.')
      await this.load(room.release.id, room.release.version)
      if (!room.board || !this.content.courses[room.board.stage]?.[room.board.index])
        throw Error('Unknown lesson.')
    }
    const presence = rt.ref(this.live, 'rooms/' + id + '/guests/' + this.profile.owner)
    await rt.onDisconnect(presence).remove()
    await rt.set(presence, room.kind === 'collaborate' ? 'waiting' : true)
    this.attach(id, {
      ...room,
      guests: { ...room.guests, [this.profile.owner]: room.kind === 'collaborate' ? 'waiting' : true }
    })
  }
  private attach(id: string, room: Room) {
    this.roomId = id
    this.room = room
    this.offRoom = rt.onValue(
      this.roomPath(id),
      (s) => {
        if (this.roomId !== id) return
        const next: Room | null = s.val()
        if (!next || !fresh(next.beat) || next.host !== room.host) {
          void this.leave()
          this.profile.error = 'The host closed the room.'
          return
        }
        if (
          next.kind === 'collaborate' &&
          next.host !== this.profile.owner &&
          !next.guests?.[this.profile.owner]
        ) {
          void this.leave()
          this.profile.error = 'The host closed your access.'
          return
        }
        if (
          next.board &&
          (!this.content.courses[next.board.stage]?.[next.board.index] ||
            next.release?.id !== room.release?.id ||
            next.release?.version !== room.release?.version)
        ) {
          void this.leave()
          this.profile.error = 'The shared course changed.'
          return
        }
        this.room = next
      },
      (e) => {
        void this.leave()
        this.profile.report(e)
      }
    )
  }
  async leave() {
    const id = this.roomId,
      owner = this.hosting,
      shared = this.collaborating
    this.offRoom()
    this.offRoom = () => {}
    clearInterval(this.beat)
    this.roomId = ''
    this.room = null
    if (!id || !this.connected) return
    if (!owner) {
      await rt
        .remove(rt.ref(this.live, 'rooms/' + id + '/guests/' + this.profile.owner))
        .catch(this.profile.report)
      return
    }
    const path = this.roomPath(id)
    if (shared) await rt.remove(this.workspace(id)).catch(this.profile.report)
    await rt.remove(path).catch(this.profile.report)
    if (this.visibility === 'public') {
      await rt.onDisconnect(this.lobby()).cancel().catch(this.profile.report)
      await rt
        .runTransaction(this.lobby(), (old) => (old?.id === id ? null : undefined))
        .catch(this.profile.report)
    } else {
      const key = this.lookup()
      await store
        .runTransaction(this.profile.db, async (tx) => {
          if ((await tx.get(key)).data()?.id === id) tx.delete(key)
        })
        .catch(this.profile.report)
    }
  }
  private workspace(id: string) {
    return rt.ref(this.live, 'workspaces/' + id)
  }
  admit(user: string, allow: boolean) {
    if (!this.hosting || !this.collaborating || !this.room?.guests?.[user]) return
    const ref = rt.child(this.roomPath(), 'guests/' + user)
    void rt
      .runTransaction(ref, (current) => (current ? (allow ? true : null) : undefined))
      .catch(this.profile.report)
  }
  // Bind listeners and writes to this room only. Commands are consumed once,
  // in arrival order, by the client that owns the running session.
  workspaceLink() {
    const id = this.roomId
    const root = this.workspace(id)
    const frame = rt.child(root, 'frame')
    const actions = rt.child(root, 'actions')
    const active = () => this.connected && this.roomId === id && this.collaborating && this.approved
    const report = (e: Error) => {
      if (active()) this.profile.report(e)
    }
    return {
      publish: (patch: Record<string, string | null>) => {
        if (active()) void rt.update(frame, patch).catch(report)
      },
      follow: (render: (frame: Record<string, string>) => void) =>
        rt.onValue(
          frame,
          (s) => {
            if (active() && s.exists()) render(s.val())
          },
          report
        ),
      send: (command: unknown) => {
        if (active())
          void rt
            .push(actions, { from: this.profile.owner, body: JSON.stringify(command) })
            .catch(report)
      },
      isGuest: (user: string) => this.room?.guests?.[user] === true,
      listen: (receive: (body: string, from: string) => void) =>
        rt.onChildAdded(
          actions,
          (s) => {
            if (!active()) return
            void rt.remove(s.ref).catch(report)
            const { from, body } = s.val()
            if (this.room?.guests?.[from] === true) receive(body, from)
          },
          report
        )
    }
  }
  act(action: Action) {
    const board = this.room?.board
    if (!board || !this.connected) return
    const id = this.roomId
    this.queued = this.queued
      .then(async () => {
        if (id !== this.roomId || !this.connected) return
        const res = await rt.runTransaction(
          rt.ref(this.live, 'rooms/' + id + '/board'),
          (current: Board | null) => {
            if (!current || current.round !== board.round) return
            return change(current, action, this.content.courses)
          }
        )
        if (!res.committed && this.roomId === id) this.profile.error = 'The case changed. Try again.'
      })
      .catch(this.profile.report)
  }
  broadcast(read: () => Screen) {
    let previous = ''
    const timer = setInterval(() => {
      const frame = read()
      const key = JSON.stringify(frame)
      if (key === previous) return
      previous = key
      this.screen(frame)
    }, 100)
    return () => clearInterval(timer)
  }
  private screen(frame: Screen) {
    if (this.connected && this.hosting && this.room?.kind === 'watch')
      void rt
        .set(rt.ref(this.live, 'rooms/' + this.roomId + '/screen'), frame)
        .catch(this.profile.report)
  }
}
