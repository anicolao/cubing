import { arch, platform, release } from 'node:os'

// Pin the host renderer as well as Chromium. macOS 15 uses Darwin 24,
// while the original Apple Silicon captures were reviewed on macOS 26.
const host = platform() + '-' + arch()
const kernel = release().split('.')[0]
export const environment =
  platform() === 'darwin' && kernel !== '25' ? host + '-kernel' + kernel : host
