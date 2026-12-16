// Regenerate from the published tables, or pass a directory of saved HTML pages.
// Only move data and the source's case identifiers go into the app.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { apply, inverse, reached, faces } from '../src/lib/cube.ts'

const root = 'https://ws2.binghamton.edu/fridrich/'
async function page(path) {
  if (process.argv[2]) return readFileSync(process.argv[2] + '/' + basename(path), 'latin1')
  const response = await fetch(root + path)
  if (!response.ok) throw Error(path + ' returned ' + response.status)
  return response.text()
}

function normalize(text) {
  // The notation legend uses s and a for opposite-face pairs. U3 means U'.
  const compact = text
    .replace(/&#178;?/g, '2')
    .replace(/\s|[()[\]]/g, '')
    .replaceAll('U3', "U'")
    .replaceAll('U1', 'U')
  const tokens = compact.match(/[URFDLB][sa]?['2]?/g) ?? []
  assert(compact && tokens.join('') === compact, 'Unknown notation: ' + text)
  return tokens
    .flatMap((t) => {
      const f = t[0],
        suffix = t.match(/['2]$/)?.[0] ?? ''
      if (!/[sa]/.test(t)) return [t]
      const opposite = 'DLBURF'[faces.indexOf(f)]
      const other = t.includes('a') || suffix === '2' ? suffix : suffix ? '' : "'"
      return [f + suffix, opposite + other]
    })
    .join(' ')
}
const plain = (html) => html.replace(/<[^>]+>/g, '')
const middle = await page('Mike/middle.html')
const pairs = {}
for (const [, id, text] of plain(
  middle.split('<center><table').slice(1).join('\n').split('Some final notes')[0]
).matchAll(/(\d+[ab]?)\) (.+)/g)) {
  pairs[id] = normalize(text)
}
assert.equal(Object.keys(pairs).length, 24)
const extract = normalize(middle.match(/3 twist sequence:<pre><i>([^<]+)/)[1])
const examples = plain(await page('examples.html'))
const scramble = normalize(examples.match(/scrambling algorithm: (.+)/)[1])
const paths = examples
  .split('Cross Option ')
  .slice(1)
  .map((section) => {
    const [intro, ...options] = section.split(/\s+[123]\. /)
    const cross = normalize(intro.split(': ')[1].split(/\r?\n/)[0])
    const routes = options.map((text) =>
      [...text.matchAll(/\b[URFDLB]['2]?(?: [URFDLB]['2]?){2,}/g)].map((m) => normalize(m[0]))
    )
    return { cross, routes }
  })
assert.deepEqual(
  paths.map((p) => p.routes.map((r) => r.length)),
  [[4, 4, 4], [2, 2, 3], [4]]
)

async function table(path) {
  const html = (await page(path)).split('</table>')[0]
  const names = [...html.matchAll(/size=7>(.)</g)].map((m) => m[1])
  return Object.fromEntries(
    [...html.matchAll(/<pre>(.*?)<\/pre>/gs)].map(([, block], i) => {
      // Some O labels are printed with zeros or the wrong row number.
      const moves = plain(block)
        .trim()
        .split(/\r?\n/)
        .map((line) =>
          normalize(
            line
              .trim()
              .replace(/^[O0]\d+[abc]?\)\s*/, '')
              .replace(/^\([0-9, ]+\)/, '')
          )
        )
      return [names[i] ?? 'O' + (i + 1), moves]
    })
  )
}
const oll = await table('Mike/orient.html')
const pll = await table('Mike/permute.html')
assert.equal(Object.keys(oll).length, 40)
assert.equal(Object.values(oll).flat().length, 81)
assert.equal(Object.keys(pll).length, 13)
assert.equal(Object.values(pll).flat().length, 31)
// The uncounted third line under Z disturbs F2L. Preserve it for review,
// outside the usable algorithms. Keep the original final adjustments for N.
const [unverified] = pll.Z.splice(2, 1)
const start = (alg) => apply(inverse(alg.split(' ')))
assert(!reached(start(unverified), 'pair'))
for (const alg of Object.values(oll).flat()) assert(reached(start(alg), 'pair'), alg)
for (const alg of Object.values(pll).flat()) assert(reached(start(alg), 'orient'), alg)
const write = (file, data) =>
  writeFileSync(new URL('../' + file, import.meta.url), JSON.stringify(data, null, 2) + '\n')
write('src/lib/fridrich.json', {
  pairs: Object.fromEntries(Object.entries(pairs).sort(([a], [b]) => parseInt(a) - parseInt(b))),
  extract,
  scramble,
  paths
})
write('data/fridrich-last-layer.json', { oll, pll, unverified: { Z: [unverified] } })
