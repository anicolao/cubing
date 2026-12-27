import {
  addressOf,
  saveAddress,
  scan,
  stopScan,
  connect,
  disconnect,
  native,
  type Device
} from './native.ts'
import { ganTurn } from '../cube.ts'

interface Events {
  relative(token: string): string
  enabled(): boolean
  robotOpen(): boolean
  pairing(): boolean
  signal(kind: 'ready' | 'activity' | 'turn' | 'disconnected', token?: string): void
  ready(automatic: boolean): void
  lost(): void
  turn(token: string, time: number): void
}

export function cubeRadio(events: Events) {
  const state = $state({
    busy: '',
    problem: '',
    address: '',
    scanning: false,
    quietScan: false,
    activity: 0,
    position: '',
    reference: '',
    calibrated: false,
    lastTurn: null as { token: string } | null,
    device: null as Device | null,
    devices: [] as Device[],
    remembered: [] as Device[]
  })

  function loadDevices() {
    try {
      const previous = localStorage.getItem('device')
      const saved = JSON.parse(localStorage.getItem('cubes:v1') ?? '[]')
      if (previous) saved.unshift(JSON.parse(previous))
      const known = new Map<string, Device>()
      for (const d of saved) {
        if (typeof d?.id === 'string' && d.id && typeof d.name === 'string' && !known.has(d.id))
          known.set(d.id, d)
      }
      state.remembered = [...known.values()]
      if (previous) rememberDevices(state.remembered)
    } catch {
      // Corrupt preferences must never authorize a connection.
      state.remembered = []
    }
  }
  function rememberDevices(list: Device[]) {
    state.remembered = list
    localStorage.setItem('cubes:v1', JSON.stringify(list))
    localStorage.removeItem('device')
  }
  let nextScan = 0
  const retryAfter = new Map<string, number>()
  // Only one scan can own the native adapter. Yield to the pairing dialog
  // and robot session, and request a fresh advertisement after every failure.
  $effect(() => {
    if (
      !native ||
      !events.enabled() ||
      state.device ||
      state.busy ||
      state.scanning ||
      events.robotOpen() ||
      events.pairing()
    )
      return
    const timer = setTimeout(() => void discover(null, true), Math.max(0, nextScan - Date.now()))
    return () => clearTimeout(timer)
  })
  let scanId = 0
  function cancelScan() {
    if (!state.scanning) return
    const silent = state.quietScan
    state.scanning = false
    state.quietScan = false
    scanId++
    void stopScan().catch((e) => {
      if (!silent) state.problem = String(e)
    })
  }
  async function discover(target: Device | null = null, silent = false) {
    if (
      state.scanning ||
      state.device ||
      state.busy ||
      events.robotOpen() ||
      (silent && events.pairing())
    )
      return
    const id = ++scanId
    state.devices = []
    state.scanning = true
    state.quietScan = silent
    if (!silent) state.problem = ''
    try {
      await scan((d) => {
        if (id !== scanId || !state.scanning) return
        if (silent) {
          if (state.remembered.some((c) => c.id === d.id) && Date.now() >= (retryAfter.get(d.id) ?? 0))
            void pair(d, true)
          return
        }
        if (!state.devices.some((item) => item.id === d.id)) state.devices.push(d)
        if (target?.id === d.id) void pair(d)
      })
      if (!silent && id === scanId && (target || !state.devices.length))
        state.problem = target
          ? `Could not find ${target.name}. Turn the cube and try again.`
          : 'No cubes found in 15 seconds. Turn the cube during the scan and disconnect other cube apps.'
    } catch (e) {
      if (id === scanId && !silent) state.problem = String(e)
    } finally {
      if (id === scanId) {
        if (silent) nextScan = Date.now() + 1500
        state.scanning = false
        state.quietScan = false
      }
    }
  }
  let connection = 0
  async function pair(d: Device, automatic = false) {
    if (state.device || state.busy || events.robotOpen()) return
    cancelScan()
    state.devices = []
    const id = ++connection
    state.busy = 'Connecting to ' + d.name + '…'
    if (!automatic) state.problem = ''
    const savedAddress = (!automatic && state.address) || addressOf(d.id)
    try {
      await connect(d, savedAddress, (update) => {
        if (id !== connection) return
        if (update.kind === 'ready') {
          events.signal('ready')
          state.busy = ''
          state.lastTurn = null
          state.position = update.position?.join(',') ?? ''
          state.reference = update.solved?.join(',') ?? ''
          state.calibrated = false
          state.device = d
          state.problem = ''
          retryAfter.delete(d.id)
          rememberDevices([d, ...state.remembered.filter((c) => c.id !== d.id)])
          if (savedAddress && update.solved !== null) saveAddress(d.id, savedAddress)
          state.address = ''
          events.ready(automatic)
        } else if (state.device && update.kind === 'activity') {
          events.signal('activity')
          state.activity++
        } else if (state.device && update.kind === 'turn') {
          // Show every received turn, even if this mode has no action for it.
          const token = events.relative(ganTurn(update.token))
          events.signal('turn', token)
          state.lastTurn = { token }
          events.turn(token, update.time)
          state.position = update.position?.join(',') ?? ''
        }
      })
    } catch (e) {
      if (id !== connection) return
      if (state.device || !automatic) state.problem = String(e)
    } finally {
      if (id === connection) {
        nextScan = Date.now() + (state.device ? 1500 : 3000)
        // Allow one prompt retry, then give other remembered cubes a window.
        if (!state.device) retryAfter.set(d.id, retryAfter.has(d.id) ? Date.now() + 10000 : nextScan)
        if (state.device) events.signal('disconnected')
        if (state.device) events.lost()
        state.device = null
        state.busy = ''
      }
    }
  }
  async function detach(forget: boolean) {
    events.signal('disconnected')
    connection++
    const current = state.device
    state.busy = 'Disconnecting…'
    state.device = null
    if (forget && current) {
      saveAddress(current.id, '')
      rememberDevices(state.remembered.filter((d) => d.id !== current.id))
      state.address = ''
    }
    if (current) events.lost()
    try {
      await disconnect()
    } catch (e) {
      state.problem = String(e)
    } finally {
      state.busy = ''
    }
  }

  return { state, loadDevices, cancelScan, discover, pair, detach }
}
export type CubeRadio = ReturnType<typeof cubeRadio>
