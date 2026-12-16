import { systemContent } from '../../scripts/content.mjs'
import { admin } from './emulator.mjs'

if (
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18312' ||
  process.env.GCLOUD_PROJECT !== 'demo-cubing'
)
  throw Error('This seed script only writes to the local demo emulator.')
await systemContent(admin, 'projects/demo-cubing/databases/(default)/documents', true)
