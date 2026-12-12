import { readFileSync, cpSync, mkdirSync } from 'node:fs'
import { comparePng, StepInventory } from '@anicolao/e2e'
import suite from './suite.json' with { type: 'json' }
const env = process.platform + '-' + process.arch
const source = '.e2e/candidate/' + env
const dest = 'tests/baselines/' + env
for (const [name, ids] of Object.entries(suite)) {
  const check = new StepInventory(ids)
  const { entries, environment } = JSON.parse(readFileSync(source + '/' + name + '/manifest.json'))
  if (environment !== env) throw Error('Wrong capture environment')
  entries.forEach(({ id, image }, i) => {
    check.record(id)
    const file = String(i + 1).padStart(3, '0') + '-' + id + '.png'
    if (!comparePng(readFileSync(source + '/' + name + '/' + file), image).ok)
      throw Error('Changed capture ' + file)
  })
  check.finish()
}
mkdirSync(dest, { recursive: true })
cpSync(source, dest, { recursive: true })
