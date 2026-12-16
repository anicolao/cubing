import { initializeApp } from '@firebase/app'
import {
  connectFirestoreEmulator,
  doc,
  getFirestore,
  runTransaction,
  serverTimestamp,
  setDoc,
  terminate
} from '@firebase/firestore'
import { bundled } from '../../src/lib/lessons.ts'
import { publication } from '../../src/lib/publication.ts'
import entries from '../../src/lib/catalog/algorithms.json' with { type: 'json' }

if (
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18312' ||
  process.env.GCLOUD_PROJECT !== 'demo-cubing'
)
  throw Error('This seed script only writes to the local demo emulator.')
const db = getFirestore(initializeApp({ projectId: 'demo-cubing' }))
connectFirestoreEmulator(db, '127.0.0.1', 18312, { mockUserToken: 'owner' })
try {
  for (const book of bundled) {
    const { metadata, payload } = await publication(book, 'system', true)
    const ref = doc(db, 'catalog', book.id)
    const release = doc(ref, 'releases', book.version)
    await runTransaction(db, async (tx) => {
      const existing = (await tx.get(release)).data()
      if (existing) {
        if (existing.digest !== metadata.digest) throw Error('Update the version of ' + book.id)
        return
      }
      const listing = { ...metadata, publishedAt: serverTimestamp() }
      tx.set(ref, listing)
      tx.set(release, { ...listing, payload })
    })
  }
  await setDoc(doc(db, 'system', 'algorithms'), { entries })
} finally {
  await terminate(db)
}
