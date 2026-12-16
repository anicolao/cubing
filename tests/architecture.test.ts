import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'

// Modules in the same folder can collaborate. Only routes can join features.
function layer(file: string) {
  const [, area, folder, name] = file.split(sep)
  if (area === 'routes') return 4
  if (!name) return 0
  if (folder === 'platform' || folder === 'workers') return 1
  if (folder === 'account' || folder === 'ui') return 2
  return 3
}

function imports(file: string) {
  const source = readFileSync(file, 'utf8')
  const code = file.endsWith('.svelte')
    ? (source.match(/<script[^>]*>([\s\S]*?)<\/script>/g)?.join('\n') ?? '')
    : source
  const paths = ts.preProcessFile(code).importedFiles.map((ref) => ref.fileName)
  for (const match of code.matchAll(/new URL\(['"]([^'"]+\.worker\.ts)['"]/g)) paths.push(match[1])
  return paths
    .filter((p) => /\.(ts|svelte)$/.test(p) && (p.startsWith('.') || p.startsWith('$lib/')))
    .map((p) => (p.startsWith('$lib/') ? join('src/lib', p.slice(5)) : join(dirname(file), p)))
}

test('Local imports, including types and workers, follow the dependency hierarchy', () => {
  const checked = new Set<string>()
  function visit(file: string, stack: string[]) {
    if (checked.has(file)) return
    assert(!stack.includes(file), [...stack, file].join(' → '))
    for (const target of imports(file)) {
      assert(dirname(file) === dirname(target) || layer(target) < layer(file), file + ' → ' + target)
      visit(target, [...stack, file])
    }
    checked.add(file)
  }
  for (const file of globSync('src/**/*.{ts,svelte}')) visit(file, [])
})
