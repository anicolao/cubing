import alex from './catalog/alex-f2l.json' with { type: 'json' }
import fridrich from './catalog/fridrich.json' with { type: 'json' }
import roux from './catalog/roux.json' with { type: 'json' }
import petrus from './catalog/petrus.json' with { type: 'json' }
import { resolve, type Book } from './book.ts'
export { goals, type Lesson } from './book.ts'

export const bundled = [fridrich, roux, petrus, alex] as Book[]
// System releases have increasing numeric versions. A cached catalog snapshot
// can lag the installed app. Community revisions use opaque IDs instead.
export function availableListing(row: { system: boolean; id: string; version: string }) {
  if (!row.system) return true
  const local = bundled.find((b) => b.id === row.id)
  return !local || Number(row.version) >= Number(local.version)
}
export const initialContent = resolve(bundled[0])
export const { stages, courses } = initialContent
export const basics = initialContent.sets.slice(0, 4).map((set) => set.cases)
