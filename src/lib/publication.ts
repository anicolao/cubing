import type { Book } from './book.ts'
import { validate } from './validateBook.ts'

export async function digest(payload: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export function summary(book: Book) {
  return {
    id: book.id,
    version: book.version,
    title: book.title,
    chapters: book.chapters.length,
    steps: book.chapters.reduce((n, c) => n + c.steps.length, 0)
  }
}

export async function publication(book: Book, author: string, system = false) {
  const payload = JSON.stringify(validate(book))
  const metadata = { ...summary(book), author, system, digest: await digest(payload) }
  return { metadata, payload }
}

// Rules can compare an opaque draft with its release, but cannot interpret cube notation.
export async function readRelease(data: Record<string, unknown>, id: string, version: string) {
  const { payload } = data
  if (typeof payload !== 'string' || (await digest(payload)) !== data.digest)
    throw Error('Release unavailable or incomplete.')
  const book = validate(JSON.parse(payload))
  if (
    book.id !== id ||
    book.version !== version ||
    Object.entries(summary(book)).some(([key, value]) => data[key] !== value)
  )
    throw Error('Course details do not match the release.')
  return book
}
