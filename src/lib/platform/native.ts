import { uid } from '../ids.ts'
import type { RobotEvent, Slot } from '../relay.ts'
import { isTauri, invoke, Channel } from '@tauri-apps/api/core'
import type { Attempt, Turn } from '../session.ts'

export const native = isTauri()
export type Device = { name: string; id: string }
export const addressOf = (id: string) => localStorage.getItem('address:' + id) ?? ''
export function saveAddress(id: string, value: string) {
  if (value) localStorage.setItem('address:' + id, value)
  else localStorage.removeItem('address:' + id)
}
export function scan(receive: (device: Device) => void, robots = false) {
  const channel = new Channel<Device>(receive)
  return invoke<void>('scan', { channel, robots })
}
export function stopScan() {
  return invoke<void>('stop_scan')
}
type CubeUpdate = { kind: 'ready' } | { kind: 'activity' } | ({ kind: 'turn' } & Turn)
export function connect(device: Device, address: string, receive: (update: CubeUpdate) => void) {
  const channel = new Channel<CubeUpdate>(receive)
  return invoke<void>('connect', { id: device.id, address, channel })
}
export function disconnect() {
  return invoke('disconnect')
}
export async function history(record?: Attempt, owner = '', claim = false): Promise<Attempt[]> {
  if (native)
    return JSON.parse(
      await invoke<string>('history', { value: record ? JSON.stringify(record) : null, owner, claim })
    )
  const key = owner ? 'attempts:' + owner : 'attempts'
  let rows: Attempt[] = JSON.parse(localStorage.getItem(key) ?? '[]')
  if (claim && owner) {
    const local = await history()
    rows = [...local.filter((a) => !rows.some((b) => b.id === a.id)), ...rows]
  }
  if (record && !rows.some((a) => a.id === record.id)) rows.unshift(record)
  if (record || claim || rows.some((a) => !a.id)) {
    for (const a of rows) a.id ??= uid()
    localStorage.setItem(key, JSON.stringify(rows))
    if (claim && owner) localStorage.removeItem('attempts')
  }
  return rows
}

export function connectRobot(
  session: string,
  devices: Device[],
  addresses: string[],
  enabled: string,
  receive: (e: RobotEvent) => void
) {
  const channel = new Channel<RobotEvent>(receive)
  return invoke<void>('robot_connect', {
    session,
    ids: devices.map((d) => d.id),
    addresses,
    enabled,
    channel
  })
}
export const wakeRobot = (id: string, enabled: string) => invoke<void>('robot_wake', { id, enabled })
export const prepareRobot = (
  session: string,
  cube: Slot,
  moves: string[],
  confirm: boolean,
  recover: boolean,
  burst: boolean
) => invoke<void>('robot_prepare', { session, cube, moves, confirm, recover, burst })

export const robotRoute = (session: string, request: number, moves: string[] | null) =>
  invoke<void>('robot_route', { session, request, moves })
