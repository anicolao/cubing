import { isTauri, invoke, Channel } from '@tauri-apps/api/core'
import type { Attempt, Turn } from './session.ts'
export const native = isTauri()
export type Device = { name: string; id: string }
export function scan(receive: (device: Device) => void) {
  const channel = new Channel<Device>(receive)
  return invoke<void>('scan', { channel })
}
export function stopScan() {
  return invoke<void>('stop_scan')
}
type CubeUpdate = { kind: 'ready' } | { kind: 'activity' } | ({ kind: 'turn' } & Turn)
export function connect(device: Device, address: string, receive: (update: CubeUpdate) => void) {
  const channel = new Channel<CubeUpdate>()
  channel.onmessage = receive
  return invoke<void>('connect', { id: device.id, address, channel })
}
export function disconnect() {
  return invoke('disconnect')
}
export async function history(record?: Attempt): Promise<Attempt[]> {
  const value = JSON.stringify(record)
  if (native) return JSON.parse(await invoke<string>('history', { value: value ?? null }))
  if (record)
    localStorage.setItem(
      'attempts',
      JSON.stringify([record, ...JSON.parse(localStorage.getItem('attempts') ?? '[]')])
    )
  return JSON.parse(localStorage.getItem('attempts') ?? '[]')
}
