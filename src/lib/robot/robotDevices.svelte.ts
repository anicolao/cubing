import { onMount } from 'svelte'
import {
  addressOf,
  saveAddress,
  scan,
  stopScan,
  connectRobot,
  disconnect,
  wakeRobot,
  type Device
} from '../platform/native.ts'
import { uid } from '../ids.ts'
import type { RobotEvent } from '../relay.ts'
import type { Profile } from '../account/profile.svelte.ts'
import type { robotRun } from './robotRun.svelte.ts'

export function robotDevices(profile: () => Profile) {
  let generation = 0
  let devices = $state<Device[]>([])
  const state = $state({
    addresses: {} as Record<string, string>,
    robot: '',
    selectedCubes: ['', ''],
    scanning: false,
    busy: '',
    error: '',
    connected: false,
    pace: 'paced',
    selection: null as string | null,
    pinned: null as string | null,
    settingsError: ''
  })
  const [first, second] = $derived(state.selectedCubes)
  const robotName = $derived(name(state.robot))
  const enabled = $derived(state.pinned ?? state.selection ?? '')
  $effect(() => {
    const id = state.robot,
      advertised = robotName
    state.selection = null
    state.settingsError = ''
    if (!advertised) return
    return profile().watchRobot(
      advertised,
      id,
      (value) => {
        state.selection = value
      },
      (message) => {
        state.settingsError = message
        state.selection = null
      }
    )
  })
  const isRobot = (d: Device) => /(^|\[)GAN-/i.test(d.name)
  const robots = $derived(devices.filter(isRobot))
  const cubes = $derived(devices.filter((d) => !isRobot(d)))
  function name(id: string) {
    return devices.find((d) => d.id === id)?.name ?? ''
  }
  const identifiers = $derived([state.robot, first, second])
  const available = $derived(identifiers.every((id) => name(id)) && first !== second)
  async function find() {
    const id = ++generation
    devices = []
    state.error = ''
    state.scanning = true
    try {
      await scan((d) => {
        if (id !== generation || devices.some((item) => item.id === d.id)) return
        devices.push(d)
        state.addresses[d.id] ??= addressOf(d.id)
        if (isRobot(d)) {
          if (!name(state.robot)) state.robot = d.id
        } else if (!name(first) && d.id !== second) state.selectedCubes[0] = d.id
        else if (!name(second) && d.id !== first) state.selectedCubes[1] = d.id
      }, true)
      if (id === generation && !available)
        state.error = 'Wake both cubes and the robot, then scan again.'
    } catch (e) {
      if (id === generation) state.error = String(e)
    } finally {
      if (id === generation) state.scanning = false
    }
  }
  async function connect(run?: ReturnType<typeof robotRun>) {
    if (state.busy || (run && (!available || state.selection === null))) return
    const id = ++generation
    state.busy = !run ? 'Waking mounted cube…' : 'Connecting…'
    state.error = ''
    const key = !run ? '' : uid()
    if (run) {
      run.reset(key)
      state.pace = 'paced'
    }
    try {
      if (state.scanning) await stopScan()
      if (id !== generation) return
      state.scanning = false
      if (!run) {
        if (!enabled || state.selection === null) throw Error('No available claw for wake.')
        await wakeRobot(state.robot, enabled)
        if (id === generation) {
          state.busy = ''
          await find()
        }
        return
      }
      const selected = identifiers.map((id) => devices.find((d) => d.id === id)!)
      if (state.selection === null) throw Error('Robot health unavailable.')
      state.pinned = state.selection
      await connectRobot(
        key,
        selected,
        [state.addresses[first], state.addresses[second]],
        enabled,
        (event) => {
          if (id === generation) update(run, event)
        }
      )
      if (id === generation) state.error = 'Robot session ended.'
    } catch (e) {
      if (id === generation) state.error = String(e)
    } finally {
      if (id === generation) {
        state.busy = ''
        state.scanning = false
        if (run) {
          generation++
          run.reset()
          state.pinned = null
          state.connected = false
          devices = []
        }
      }
    }
  }
  function update(run: ReturnType<typeof robotRun>, event: RobotEvent) {
    if (event.kind === 'linking') {
      state.busy = event.label
      return
    }
    if (event.kind === 'ready') {
      for (const id of [first, second]) saveAddress(id, state.addresses[id])
      state.connected = true
      state.busy = ''
      return
    }
    if (state.connected) run.update(event)
  }
  onMount(() => {
    void find()
    return () => {
      generation++
      if (state.scanning) void stopScan().catch(() => {})
      if (state.busy || state.connected) void disconnect().catch(() => {})
    }
  })

  return {
    state,
    find,
    name,
    wake: () => connect(),
    link: connect,
    get display() {
      return { robots, cubes, identifiers, available, enabled, robotName }
    }
  }
}
