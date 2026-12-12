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
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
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
