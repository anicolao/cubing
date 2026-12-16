import { SvelteSet } from 'svelte/reactivity'

// The data lives in the owner's local library or sequence positions. Persist
// just the outstanding keys so counts also work on an offline restart.
export class PendingWrites {
  readonly ids = new SvelteSet<string>()
  private running = new Set<string>()
  private key = ''
  open(key: string) {
    this.key = key
    this.running.clear()
    this.ids.clear()
    if (key) for (const id of JSON.parse(localStorage.getItem(key) ?? '[]')) this.ids.add(id)
  }
  private persist() {
    if (this.ids.size) localStorage.setItem(this.key, JSON.stringify([...this.ids]))
    else localStorage.removeItem(this.key)
  }
  start(id: string) {
    if (!this.key || this.running.has(id)) return false
    if (!this.ids.has(id)) {
      this.ids.add(id)
      this.persist()
    }
    if (!navigator.onLine) return false
    this.running.add(id)
    return true
  }
  finish(id: string, confirmed: boolean) {
    this.running.delete(id)
    if (confirmed && this.ids.delete(id)) this.persist()
  }
}
