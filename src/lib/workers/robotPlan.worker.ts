import { mountedPlan } from '../robotPlan.ts'

self.onmessage = ({ data }: MessageEvent<{ target: string[]; enabled: string; mount: string }>) => {
  try {
    self.postMessage(mountedPlan(data.target, data.enabled, data.mount))
  } catch (error) {
    self.postMessage(String(error))
  }
}
