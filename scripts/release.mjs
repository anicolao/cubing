// Production only. Use the authenticated HTTP client from the pinned Firebase CLI.
// Do not pass credentials on the command line or include them in app builds.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { systemContent } from './content.mjs'
import config from '../src-tauri/firebase-config.json' with { type: 'json' }

const project = 'cubing-anicolao'
const mode = process.argv[2]
if (
  !['--verify', '--install'].includes(mode) ||
  config.projectId !== project ||
  !process.env.FIREBASE_TOOLS_LIB ||
  process.env.FIRESTORE_EMULATOR_HOST
)
  throw Error(
    'Use nix develop .#firebase -c node scripts/release.mjs --verify or --install outside the emulators.'
  )
const cli = createRequire(process.env.FIREBASE_TOOLS_LIB + '/index.js')
const account = cli('./auth').getProjectDefaultAccount(process.cwd())
await cli('./requireAuth').requireAuth({ project, ...account })
const client = (service) =>
  new (cli('./apiv2').Client)({
    urlPrefix: 'https://' + service + '.googleapis.com',
    apiVersion: 'v1',
    auth: true
  })
const rules = client('firebaserules')
const firestore = client('firestore')
const root = 'projects/' + project + '/databases/(default)/documents'
async function verifyRules() {
  const release = await rules.get('/projects/' + project + '/releases/cloud.firestore')
  const set = await rules.get('/' + release.body.rulesetName)
  const files = set.body.source.files
  if (files.length !== 1 || files[0].content !== readFileSync('firestore.rules', 'utf8'))
    throw Error('Production Firestore rules differ from this checkout.')
  console.log('Verified Firestore rules', release.body.rulesetName)
  const database = new (cli('./apiv2').Client)({
    urlPrefix: 'https://cubing-anicolao-default-rtdb.firebaseio.com',
    auth: true
  })
  const live = await database.get('/.settings/rules.json')
  if (!isDeepStrictEqual(live.body, JSON.parse(readFileSync('database.rules.json', 'utf8'))))
    throw Error('Production Realtime Database rules differ from this checkout.')
  console.log('Verified Realtime Database rules')
}
await verifyRules()
await systemContent(firestore, root, mode === '--install')
