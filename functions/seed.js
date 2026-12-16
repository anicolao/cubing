import { getFirestore } from 'firebase-admin/firestore'
import { readFileSync } from 'node:fs'
import { release } from './publish.js'
if (
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18312' ||
  process.env.GCLOUD_PROJECT !== 'demo-cubing'
)
  throw Error('This seed script only writes to the local demo emulator.')
const db = getFirestore()
for (const name of ['fridrich', 'roux', 'petrus']) {
  const book = JSON.parse(readFileSync(new URL('../src/lib/catalog/' + name + '.json', import.meta.url)))
  await db.runTransaction(async (tx) => {
    if (!(await tx.get(db.doc('catalog/' + book.id + '/releases/' + book.version))).exists)
      release(tx, book, 'system', true)
  })
}
const entries = JSON.parse(readFileSync(new URL('../src/lib/catalog/algorithms.json', import.meta.url)))
await db.doc('system/algorithms').set({ entries })
