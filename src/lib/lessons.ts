import alex from './catalog/alex-f2l.json' with { type: 'json' }
import fridrich from './catalog/fridrich.json' with { type: 'json' }
import roux from './catalog/roux.json' with { type: 'json' }
import petrus from './catalog/petrus.json' with { type: 'json' }
import { resolve, type Book } from './book.ts'
export { goals, type Lesson } from './book.ts'

export const bundled = [fridrich, roux, petrus, alex] as Book[]
export const initialContent = resolve(bundled[0])
export const { stages, courses } = initialContent
export const basics = initialContent.sets.slice(0, 4).map((set) => set.cases)
