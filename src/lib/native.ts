import { isTauri, invoke, Channel } from '@tauri-apps/api/core'
import type { Attempt, Turn } from './session.ts'
export const native = isTauri()
export type Device = { name: string; id: string }
export function scan() {
  return invoke<Device[]>('scan')
}
export function connect(device: Device, address: string, receive: (turn: Turn) => void) {
  const channel = new Channel<Turn>()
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
