import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { createHash } from 'node:crypto'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { validate } from './validator.js'
initializeApp()
const db = getFirestore()

export function release(tx, book, author, system = false) {
  const ref = db.collection('catalog').doc(book.id)
  const payload = JSON.stringify(validate(book))
  const digest = createHash('sha256').update(payload).digest('hex')
  const metadata = {
    id: book.id,
    title: book.title,
    version: book.version,
    author,
    system,
    digest,
    chapters: book.chapters.length,
    steps: book.chapters.reduce((n, c) => n + c.steps.length, 0),
    publishedAt: FieldValue.serverTimestamp()
  }
  tx.create(ref.collection('releases').doc(book.version), { ...metadata, payload })
  tx.set(ref, metadata)
}
export const publishCourse = onCall({ maxInstances: 4 }, async ({ auth, data }) => {
  if (!auth?.token.email_verified || auth.token.firebase?.sign_in_provider !== 'google.com')
    throw new HttpsError('unauthenticated', 'Sign in with Google.')
  const { id, version } = data ?? {}
  if (![id, version].every((x) => typeof x === 'string' && /^[a-f0-9]{32}$/.test(x)))
    throw new HttpsError('invalid-argument', 'Choose a saved draft.')
  return db.runTransaction(async (tx) => {
    const ref = db.collection('catalog').doc(id)
    const current = (await tx.get(ref)).data()
    if (current && (current.author !== auth.uid || current.system))
      throw new HttpsError('permission-denied', 'Copy this course first.')
    if (current?.version === version) return { id, version }
    const draft = (await tx.get(db.doc('users/' + auth.uid + '/drafts/' + id))).data()
    if (!draft || draft.version !== version)
      throw new HttpsError('failed-precondition', 'Wait for the latest draft to sync.')
    if ((await tx.get(ref.collection('releases').doc(version))).exists)
      throw new HttpsError('already-exists', 'Save a new revision first.')
    try {
      const book = JSON.parse(draft.payload)
      if (book.id !== id || book.version !== version) throw Error('Mismatched draft.')
      release(tx, book, auth.uid)
    } catch (e) {
      throw new HttpsError('invalid-argument', e.message)
    }
    return { id, version }
  })
})
