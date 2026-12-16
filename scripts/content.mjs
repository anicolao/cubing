import { isDeepStrictEqual } from 'node:util'
import { bundled } from '../src/lib/lessons.ts'
import { publication } from '../src/lib/publication.ts'
import entries from '../src/lib/catalog/algorithms.json' with { type: 'json' }

export const value = (v) => {
  if (v === null) return { nullValue: null }
  if (typeof v === 'number') return { integerValue: String(v) }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } }
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } }
}
async function plan(firestore, root) {
  const writes = []
  async function check(path, fields, immutable = false) {
    const name = root + '/' + path
    const reply = await firestore.get('/' + name, { resolveOnHTTPError: true })
    if (![200, 404].includes(reply.status))
      throw Error('Could not read ' + path + ' (' + reply.status + ')')
    const existing = reply.status === 200 ? reply.body : undefined
    const desired = value(fields).mapValue.fields
    const { publishedAt, ...actual } = existing?.fields ?? {}
    const dated = path.startsWith('catalog/')
    if (isDeepStrictEqual(actual, desired) && (!dated || publishedAt?.timestampValue)) return
    if (existing && immutable) throw Error('Immutable release differs. Bump the version of ' + path)
    if (
      existing &&
      dated &&
      (!actual.system?.booleanValue || !(Number(fields.version) > Number(actual.version?.stringValue)))
    )
      throw Error('Refusing to replace a community entry or rewind ' + path)
    writes.push({
      update: { name, fields: desired },
      currentDocument: existing ? { updateTime: existing.updateTime } : { exists: false },
      ...(dated
        ? { updateTransforms: [{ fieldPath: 'publishedAt', setToServerValue: 'REQUEST_TIME' }] }
        : {})
    })
  }
  for (const book of bundled) {
    const { metadata, payload } = await publication(book, 'system', true)
    const path = 'catalog/' + book.id
    await check(path, metadata)
    await check(path + '/releases/' + book.version, { ...metadata, payload }, true)
  }
  await check('system/algorithms', { entries })
  return writes
}

// No implicit target or credentials. The caller supplies a project-scoped client.
export async function systemContent(firestore, root, install = false) {
  let writes = await plan(firestore, root)
  const count = writes.length
  if (count && install) {
    await firestore.post('/' + root + ':commit', { writes })
    console.log('Installed', writes.length, 'system documents atomically')
    writes = await plan(firestore, root)
  }
  if (writes.length)
    throw Error('System content mismatch: ' + writes.map((w) => w.update.name).join(', '))
  console.log(
    'Verified',
    bundled.length,
    'course listings and immutable releases, and',
    entries.length,
    'algorithm entries.'
  )
  return count
}
