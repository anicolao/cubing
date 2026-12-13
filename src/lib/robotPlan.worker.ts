import { plan } from './robotPlan.ts'

self.onmessage = ({ data }: MessageEvent<{ target: string[]; enabled: string }>) => {
  try {
    self.postMessage(plan(data.target, data.enabled))
  } catch (error) {
    self.postMessage(String(error))
  }
}
