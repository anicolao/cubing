import type { Comparison } from '../optimizer.ts'
import type { Search } from '../method.ts'

export type Result = Comparison | null | number
let idle: Worker | undefined

// Run one phase at a time. Only finished workers can return to the cache.
// Leaving replay or changing the target aborts synchronous work immediately.
export function comparePhases(
  requests: Search[],
  pending: number[],
  selected: () => number | undefined,
  update: (i: number, r: Result) => void
) {
  if (!pending.length) return
  let worker: Worker | undefined
  let current: number
  function cancel() {
    worker?.terminate()
    worker = undefined
  }
  function failure() {
    cancel()
    update(current, null)
    for (const i of pending) update(i, null)
  }
  function next() {
    if (!pending.length) {
      if (worker) {
        worker.onmessage = null
        worker.onerror = null
        idle?.terminate()
        idle = worker
        worker = undefined
      }
      return
    }
    const preferred = selected()
    const position = preferred === undefined ? -1 : pending.indexOf(preferred)
    current = pending.splice(Math.max(0, position), 1)[0]
    try {
      worker ??=
        idle ?? new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' })
      idle = undefined
      worker.onerror = failure
      worker.onmessage = (e: MessageEvent<Result>) => {
        if (!worker) return
        update(current, e.data)
        if (typeof e.data !== 'number') next()
      }
      worker.postMessage(requests[current])
    } catch {
      failure()
    }
  }
  next()
  return cancel
}
