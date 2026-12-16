import { compare } from '../optimizer.ts'
import type { Search } from '../method.ts'
self.onmessage = (e: MessageEvent<Search>) => {
  try {
    self.postMessage(compare(e.data, undefined, (depth) => self.postMessage(depth)))
  } catch {
    self.postMessage(null)
  }
}
