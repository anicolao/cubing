import { resolve, type Content, type Book } from './book.ts'
import { initialContent } from './lessons.ts'
export { occurrences } from './book.ts'
export const triggers = initialContent.triggers

// A trigger's examples, goals and review decks belong to its source course.
// Copies of a course often teach exactly the same sequence.
export function sharedTriggers(current: Content, books: Book[]) {
  const seen = new Set<string>()
  const sources = [
    current,
    ...books
      .filter((b) => b.id !== current.book.id && b.triggers.length)
      .map((b) => (b === initialContent.book ? initialContent : resolve(b))),
    initialContent
  ]
  return sources.flatMap((origin) =>
    origin.triggers.flatMap((t) => {
      const key = t.moves.join(' ')
      if (seen.has(key)) return []
      seen.add(key)
      return [{ ...t, origin }]
    })
  )
}
