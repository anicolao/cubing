import type { Page } from '@playwright/test'

export async function simulateRadio(page: Page, reconnect = false, delayHistory = false) {
  await page.addInitScript(
    ({ reconnect, delayHistory }) => {
      const resumed = new Promise<void>((resolve) =>
        window.addEventListener('resume-history', () => resolve(), { once: true })
      )
      let attempts = 0
      if (reconnect) {
        localStorage.setItem('device', JSON.stringify({ name: 'MG3iXXX [MG3iabc]', id: 'monster' }))
        localStorage.setItem('address:monster', 'AA:BB:CC:DD:EE:FF')
      }
      let send: (event: unknown) => void, drop: (e: string) => void
      let index = 0
      let stopScan: () => void
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          transformCallback(cb: typeof send) {
            send = cb
            return 1
          },
          invoke(command: string, args: { value: string; id: string; address: string }) {
            if (command === 'history') {
              if (delayHistory) {
                delayHistory = false
                return resumed.then(() => '[]')
              }
              if (args.value)
                localStorage.setItem(
                  'db',
                  JSON.stringify([
                    JSON.parse(args.value),
                    ...JSON.parse(localStorage.getItem('db') ?? '[]')
                  ])
                )
              return Promise.resolve(localStorage.getItem('db') || '[]')
            }
            if (command === 'scan') {
              sessionStorage.setItem('scans', String(Number(sessionStorage.getItem('scans')) + 1))
              const found = send
              const device = sessionStorage.getItem('sensor-name') ?? 'GAN iCarry'
              queueMicrotask(() => found({ index: 0, message: { name: device, id: 'test' } }))
              const later = () =>
                found({ index: 1, message: { name: 'MG3iXXX [MG3iabc]', id: 'monster' } })
              window.addEventListener('wake-monster', later, { once: true })
              window.addEventListener('scan-ended', () => stopScan(), { once: true })
              return new Promise<void>(
                (resolve) =>
                  (stopScan = () => {
                    window.removeEventListener('wake-monster', later)
                    resolve()
                  })
              )
            }
            if (command === 'stop_scan') {
              stopScan()
              return Promise.resolve()
            }
            if (command === 'connect') {
              sessionStorage.setItem(
                'connections',
                String(Number(sessionStorage.getItem('connections')) + 1)
              )
              if (reconnect) {
                if (args.id !== 'monster' || args.address !== 'AA:BB:CC:DD:EE:FF')
                  throw Error('Wrong cube or address')
                attempts++
                if (attempts <= 2) return Promise.reject('Connection timed out.')
                if (attempts === 3) return new Promise((_, reject) => (drop = reject))
              }
              index = 0
              send({
                index: index++,
                message: { kind: 'ready', ...JSON.parse(sessionStorage.getItem('sensor-start') ?? '{}') }
              })
              return new Promise((_, reject) => (drop = reject))
            }
            if (command === 'disconnect') {
              drop('Cancelled')
              return Promise.resolve()
            }
            throw Error(command)
          }
        }
      })
      window.addEventListener('cube', (e) => {
        const message = (e as CustomEvent).detail
        if (message.token === 'drop') drop('Cube disconnected')
        else send({ index: index++, message })
      })
    },
    { reconnect, delayHistory }
  )
}
export const emit = (page: Page, token: string, time = 0, position?: number[]) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('cube', { detail })), {
    kind: 'turn',
    token,
    time,
    position
  })
