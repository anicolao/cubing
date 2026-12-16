import { scramble } from '../scramble.ts'
import { parseId } from '../sequence.ts'

self.onmessage = async ({ data: id }: MessageEvent<string>) => {
  try {
    self.postMessage({ id, moves: await scramble(parseId(id)) })
  } catch (error) {
    self.postMessage({ id, error: String(error) })
  }
}
