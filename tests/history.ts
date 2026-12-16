import type { Page } from '@playwright/test'
import type { Attempt } from '../src/lib/session.ts'

// Observe persisted data separately from the UI under test.
export async function firstRecording(page: Page): Promise<Attempt> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('cubing-history')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const query = db.transaction('attempts').objectStore('attempts').openCursor()
          query.onsuccess = () => resolve(query.result?.value.attempt)
          query.onerror = () => reject(query.error)
          db.close()
        }
      })
  )
}

export async function clearHistory(page: Page, projectionsOnly = false) {
  return page.evaluate(async (only) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('cubing-history')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const names = only ? ['runs', 'decks', 'profiles'] : Array.from(db.objectStoreNames)
        const tx = db.transaction(names, 'readwrite')
        for (const name of names) tx.objectStore(name).clear()
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        db.close()
      }
    })
  }, projectionsOnly)
}
