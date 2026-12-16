import { following, sequenceId, maxNumber, type Sequence } from '../sequence.ts'

// Keep one set of solver tables alive across manual and robot sessions.
export function scrambleQueue() {
  let worker: Worker | undefined
  const pending = new Map<string, { resolve: (m: string[]) => void; reject: (e: Error) => void }>()
  const cache = new Map<string, Promise<string[]>>()
  function close() {
    worker?.terminate()
    worker = undefined
    for (const req of pending.values()) req.reject(Error('Scramble worker stopped. Try again.'))
    pending.clear()
    cache.clear()
  }
  function request(seq: Sequence) {
    const id = sequenceId(seq)
    const prior = cache.get(id)
    if (prior) return prior
    if (!worker) {
      worker = new Worker(new URL('./scramble.worker.ts', import.meta.url), { type: 'module' })
      worker.onerror = close
      worker.onmessage = ({ data: { id, moves, error } }) => {
        const req = pending.get(id)
        pending.delete(id)
        for (const key of cache.keys()) {
          if (cache.size <= 4) break
          if (!pending.has(key)) cache.delete(key)
        }
        if (error) {
          cache.delete(id)
          req?.reject(Error(error))
        } else req?.resolve(moves)
      }
    }
    const result = new Promise<string[]>((resolve, reject) => {
      pending.set(id, { resolve, reject })
      worker!.postMessage(id)
    })
    cache.set(id, result)
    return result
  }
  async function get(seq: Sequence) {
    const moves = await request(seq)
    if (worker && seq.number < maxNumber) void request(following(seq)).catch(() => {})
    return moves
  }
  return { get, close }
}
