import { getContext, setContext } from 'svelte'
import { grip, type Grip } from '../grip.ts'

const key = Symbol('orientation')
export function provideOrientation(read: () => Grip) {
  setContext(key, read)
}
export function orientation() {
  return getContext<() => Grip>(key) ?? (() => grip())
}
