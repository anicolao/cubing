// Requests are deliberately pinned to the demo emulators, even on a logged-in machine.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { apply, reached } from '../../src/lib/cube.ts'
import { publication, digest } from '../../src/lib/publication.ts'
import { copyBook } from '../../src/lib/book.ts'
import { value, systemContent } from '../../scripts/content.mjs'
import { admin } from './emulator.mjs'
import { bundled, courses } from '../../src/lib/lessons.ts'

const project = 'demo-cubing'
const db = 'projects/' + project + '/databases/(default)/documents'
const firestore = 'http://127.0.0.1:18312/v1/' + db
const id = () => randomUUID().replaceAll('-', '')

async function identity(google = true) {
  const method = google ? 'signInWithIdp' : 'signUp'
  const body = { returnSecureToken: true }
  if (google) {
    body.requestUri = 'http://localhost'
    body.postBody = new URLSearchParams({
      providerId: 'google.com',
      id_token: JSON.stringify({ sub: id(), email: id() + '@example.test', email_verified: true })
    }).toString()
  }
  const res = await fetch(
    'http://127.0.0.1:19312/identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=demo',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    }
  )
  const user = await res.json()
  if (!res.ok) throw Error(user.error?.message)
  return { uid: user.localId, token: user.idToken, email: user.email }
}

function append(uid, revision, eventId = id(), change = {}) {
  const name = db + '/users/' + uid
  const head = { version: 1, revision, lastEventId: eventId }
  const event = {
    version: 1,
    revision,
    occurredAtMs: null,
    kind: 'AttemptRecorded',
    body: {
      mode: 'drill',
      caseId: 'cross-1',
      title: courses[0][0].title,
      start: courses[0][0].start.join(''),
      turns: [
        { token: 'U', time: 100 },
        { token: "F'", time: 180 },
        { token: "F'", time: 360 }
      ]
    },
    ...change
  }
  return [
    { update: { name, ...value(head).mapValue } },
    {
      update: { name: name + '/events/' + eventId, ...value(event).mapValue },
      updateTransforms: [{ fieldPath: 'committedAt', setToServerValue: 'REQUEST_TIME' }]
    }
  ]
}

const headers = (user) => (user ? { authorization: 'Bearer ' + user.token } : {})
const commit = (user, writes) =>
  fetch(firestore + ':commit', {
    method: 'POST',
    headers: { ...headers(user), 'content-type': 'application/json' },
    body: JSON.stringify({ writes })
  })
const read = (user, path) => fetch(firestore + '/' + path, { headers: headers(user) })
async function check(request, ...statuses) {
  const res = await request
  const body = await res.text()
  assert.ok(statuses.includes(res.status), 'unexpected HTTP ' + res.status + ' ' + body.slice(0, 500))
  return body
}

test('Firestore requires Google identity and a matching UID', async () => {
  const owner = await identity(),
    other = await identity(),
    guest = await identity(false)
  await check(commit(null, append(owner.uid, 1)), 403)
  await check(commit(guest, append(guest.uid, 1)), 403)
  await check(commit(other, append(owner.uid, 1)), 403)
  await check(commit(owner, append(owner.uid, 1)), 200)
  for (const user of [other, null, guest]) {
    await check(read(user, 'users/' + owner.uid), 403)
    await check(read(user, 'users/' + owner.uid + '/events'), 403)
  }
})

test('Firestore appends exactly one immutable event per revision', async () => {
  const a = await identity(),
    eventId = id()
  const [head, event] = append(a.uid, 1, eventId)
  await check(commit(a, [head]), 403)
  await check(commit(a, [event]), 403)
  await check(commit(a, [head, event, append(a.uid, 1)[1]]), 403)
  await check(commit(a, [head, event]), 200)
  await check(commit(a, [head, event]), 403)
  await check(commit(a, [{ delete: event.update.name }]), 403)
  await check(commit(a, append(a.uid, 2, eventId)), 403)
  await check(commit(a, append(a.uid, 3)), 403)
  const malformed = append(a.uid, 2)
  malformed[1].update.fields.version = value(9)
  await check(commit(a, malformed), 403)
  await check(commit(a, append(a.uid, 2)), 200)
  const result = await check(read(a, 'users/' + a.uid + '/events'), 200)
  assert.equal(JSON.parse(result).documents.length, 2)
})

test('A second writer can retry a stale revision and restore both solves by ID', async () => {
  const a = await identity()
  const ids = [id(), id()]
  const first = append(a.uid, 1, ids[0])
  const stale = append(a.uid, 1, ids[1])
  await check(commit(a, first), 200)
  await check(commit(a, stale), 403)
  await check(commit(a, append(a.uid, 2, ids[1])), 200)

  for (const [i, eventId] of ids.entries()) {
    const event = JSON.parse(await check(read(a, 'users/' + a.uid + '/events/' + eventId), 200)).fields
    assert.equal(Number(event.revision.integerValue), i + 1)
    const body = event.body.mapValue.fields
    const start = Array.from(body.start.stringValue, Number)
    const turns = body.turns.arrayValue.values.map((turn) => turn.mapValue.fields)
    const moves = turns.map((t) => t.token.stringValue)
    assert.ok(reached(apply(moves, start), 'cross'))
    assert.equal(Number(turns.at(-1).time.integerValue) - Number(turns[0].time.integerValue), 260)
  }
})

test('Firestore rejects unknown settings and permits a logical removal without editing history', async () => {
  const a = await identity(),
    eventId = id()
  await check(commit(a, append(a.uid, 1, eventId)), 200)
  const preference = (key) =>
    append(a.uid, 2, id(), { kind: 'PreferenceSet', body: { key, value: true } })
  await check(commit(a, preference('bluetoothAddress')), 403)
  await check(commit(a, preference('mirrors')), 200)
  await check(
    commit(a, append(a.uid, 3, id(), { kind: 'AttemptRemoved', body: { attemptId: eventId } })),
    200
  )
  await check(read(a, 'users/' + a.uid + '/events/' + eventId), 200)
})

function live(user, uid, session, method = 'GET', frame) {
  const url = new URL('http://127.0.0.1:19012/live/' + uid + '/' + session + '.json')
  url.searchParams.set('ns', project + '-default-rtdb')
  if (user) url.searchParams.set('auth', user.token)
  return fetch(url, { method, body: JSON.stringify(frame) })
}

test('RTDB isolates live frames, rejects stale traffic and allows owner cleanup', async () => {
  const a = await identity(),
    other = await identity(),
    guest = await identity(false),
    session = id()
  const frame = {
    version: 1,
    seq: 1,
    baseRevision: 1,
    sentAt: { '.sv': 'timestamp' },
    kind: 'turn',
    move: "R'"
  }
  const put = (changes) => live(a, a.uid, session, 'PUT', { ...frame, ...changes })
  await check(live(guest, guest.uid, session, 'PUT', frame), 401, 403)
  await check(put({}), 200)
  for (const user of [other, guest, null]) {
    await check(live(user, a.uid, session), 401, 403)
    await check(live(user, a.uid, id(), 'PUT', frame), 401, 403)
    await check(live(user, a.uid, session, 'DELETE'), 401, 403)
  }
  await check(put({}), 401, 403)
  for (const changes of [
    { move: 'Z' },
    { address: 'private' },
    { baseRevision: 0 },
    { sentAt: 1 },
    { kind: 'activity' }
  ]) {
    await check(put({ seq: 2, ...changes }), 401, 403)
  }
  await check(put({ seq: 2, kind: 'activity', move: undefined }), 200)
  await check(live(a, a.uid, session, 'DELETE'), 200)
  assert.equal(await check(live(a, a.uid, session), 200), 'null')
})

function pathRequest(user, path, method = 'GET', data) {
  const url = new URL('http://127.0.0.1:19012/' + path + '.json')
  url.searchParams.set('ns', project + '-default-rtdb')
  if (user) url.searchParams.set('auth', user.token)
  return fetch(url, { method, body: JSON.stringify(data) })
}
test('Availability requires the verified email and allows exact lookup only', async () => {
  const host = await identity(),
    guest = await identity()
  const path = 'availability/' + host.email
  const ad = {
    update: { name: db + '/' + path, ...value({ id: id(), host: host.uid }).mapValue },
    updateTransforms: [{ fieldPath: 'updated', setToServerValue: 'REQUEST_TIME' }]
  }
  await check(commit(host, [ad]), 200)
  await check(read(guest, path), 200)
  await check(read(null, path), 403)
  await check(read(guest, 'availability'), 403)
  await check(
    commit(guest, [
      { ...ad, update: { ...ad.update, fields: { ...ad.update.fields, host: value(guest.uid) } } }
    ]),
    403
  )
  await check(commit(guest, [{ delete: ad.update.name }]), 403)
  await check(commit(host, [{ delete: ad.update.name }]), 200)
})
test('Practice guests share one board but cannot publish, hijack, or delete an unlisted room', async () => {
  const host = await identity(),
    guest = await identity(),
    room = id()
  const path = 'rooms/' + room
  const board = { stage: 0, index: 0, seq: 0, mode: 'follow', round: 0, trail: '-' }
  const meta = {
    kind: 'practice',
    release: { id: 'fridrich', version: '1', limits: { s0: 4, s1: 54, s2: 10, s3: 6 } },
    host: host.uid,
    listed: false,
    label: 'Friends',
    beat: { '.sv': 'timestamp' }
  }
  await check(pathRequest(host, path, 'PUT', { ...meta, board }), 200)
  await check(pathRequest(guest, 'rooms'), 401, 403)
  await check(pathRequest(null, path), 401, 403)
  await check(pathRequest(guest, path), 200)
  await check(
    pathRequest(guest, 'lobby/' + guest.uid, 'PUT', {
      id: room,
      kind: meta.kind,
      label: meta.label,
      beat: meta.beat
    }),
    401,
    403
  )
  await check(pathRequest(guest, path + '/host', 'PUT', guest.uid), 401, 403)
  await check(pathRequest(guest, path + '/board', 'PUT', { ...board, seq: 1, trail: '-U' }), 200)
  await check(pathRequest(guest, path + '/board', 'PUT', { ...board, seq: 1, trail: '-F' }), 401, 403)
  await check(pathRequest(guest, path + '/board', 'PUT', { ...board, seq: 2, trail: '-bad' }), 401, 403)
  const selectF2L = (index) =>
    pathRequest(guest, path + '/board', 'PUT', { ...board, stage: 1, index, seq: 2 })
  await check(selectF2L(courses[1].length), 401, 403)
  await check(selectF2L(courses[1].length - 1), 200)
  await check(pathRequest(guest, path + '/board', 'DELETE'), 401, 403)
  await check(pathRequest(guest, path, 'DELETE'), 401, 403)
  await check(pathRequest(host, path, 'DELETE'), 200)
  await check(pathRequest(guest, path + '/board', 'PUT', board), 401, 403)
})
test('Watch-only room rejects all viewer controls and screen writes', async () => {
  const host = await identity(),
    guest = await identity(),
    path = 'rooms/' + id()
  const screen = { stickers: '0'.repeat(54), title: 'Cross', status: 'Ready', count: 0 }
  await check(
    pathRequest(host, path, 'PUT', {
      kind: 'watch',
      host: host.uid,
      listed: true,
      label: 'Live',
      beat: { '.sv': 'timestamp' },
      screen
    }),
    200
  )
  await check(pathRequest(guest, path + '/screen'), 200)
  await check(pathRequest(guest, path + '/screen', 'PUT', { ...screen, count: 12 }), 401, 403)
  await check(
    pathRequest(guest, path + '/board', 'PUT', {
      stage: 0,
      index: 0,
      seq: 0,
      mode: 'follow',
      round: 0,
      trail: '-'
    }),
    401,
    403
  )
  await check(pathRequest(host, path, 'DELETE'), 200)
})

test('Method drafts stay private and publication creates a permanent shared reference', async () => {
  const writer = await identity(),
    reader = await identity(),
    guest = await identity(false)
  const method = {
    id: id(),
    name: 'Blocks',
    stages: [{ name: 'Solve', mask: '111101111'.repeat(6), auf: false }]
  }
  const path = 'users/' + writer.uid + '/methods/draft-' + method.id
  const draft = {
    update: { name: db + '/' + path, ...value({ ...method, id: 'draft-' + method.id }).mapValue }
  }
  await check(commit(writer, [draft]), 200)
  await check(read(reader, path), 403)
  await check(commit(reader, [draft]), 403)
  const publish = (m, author = writer.uid) => ({
    update: { name: db + '/methods/' + m.id, ...value({ ...m, author }).mapValue },
    updateTransforms: [{ fieldPath: 'publishedAt', setToServerValue: 'REQUEST_TIME' }]
  })
  await check(commit(reader, [publish(method)]), 403)
  await check(commit(guest, [publish(method, guest.uid)]), 403)
  await check(commit(writer, [publish({ ...method, stages: [] })]), 403)
  await check(
    commit(writer, [
      publish({ ...method, stages: [{ name: 'Bad', mask: '1', auf: false }, ...method.stages] })
    ]),
    403
  )
  await check(commit(writer, [publish({ ...method, privateEmail: 'extra' })]), 403)
  for (const allowed of ['0'.repeat(18), '1'.repeat(17), '1'.repeat(17) + 'x', true]) {
    await check(
      commit(writer, [publish({ ...method, stages: [{ ...method.stages[0], allowed }] })]),
      403
    )
  }
  await check(commit(writer, [publish(method)]), 200)
  await check(read(reader, 'methods/' + method.id), 200)
  await check(read(null, 'methods/' + method.id), 403)
  await check(read(guest, 'methods/' + method.id), 403)
  await check(commit(writer, [publish(method)]), 403)
  await check(commit(writer, [{ delete: db + '/methods/' + method.id }]), 403)
  await check(commit(writer, [{ delete: draft.update.name }]), 200)
  await check(read(reader, 'methods/' + method.id), 200)
})

test('Attempt snapshots support up to ten stages while rejecting malformed methods', async () => {
  const user = await identity()
  const writes = append(user.uid, 1)
  const fields = writes[1].update.fields.body.mapValue.fields
  const stages = Array.from({ length: 10 }, (_, i) => ({
    name: 'Stage ' + i,
    allowed: '000111000111000000',
    mask: '111101111'.repeat(6),
    auf: false
  }))
  const method = { id: id(), name: 'My method', stages }
  fields.method = value({ ...method, stages: [...stages, stages[0]] })
  await check(commit(user, writes), 403)
  fields.method = value(method)
  fields.grip = value('DF')
  fields.interrupted = value('restart')
  await check(commit(user, writes), 200)
})

test('Robot health is private, keyed by advertised name and limited to installed motors', async () => {
  const user = await identity(),
    other = await identity(),
    guest = await identity(false)
  const path = 'users/' + user.uid + '/robots/GAN-1234'
  const writes = (enabled, key = path) => [
    { update: { name: db + '/' + key, ...value({ version: 1, enabled }).mapValue } }
  ]
  for (const enabled of ['RFDLB', 'RFDB', '']) await check(commit(user, writes(enabled)), 200)
  await check(read(user, path), 200)
  for (const client of [other, guest, null]) {
    await check(read(client, path), 403)
    await check(commit(client, writes('L')), 403)
  }
  for (const enabled of ['U', 'LL', 'x', 'RFDBL', true]) await check(commit(user, writes(enabled)), 403)
  await check(commit(user, writes('R', 'users/' + user.uid + '/robots/invalid')), 403)
})

test('Comparison summaries must match a private physical solve and only the solver can share or remove', async () => {
  const user = await identity(),
    other = await identity(),
    guest = await identity(false)
  const attempt = id(),
    position = 'v1.club.1',
    path = 'scrambles/' + position + '/results/' + user.uid
  const start = apply(['R', 'U']).join('')
  const body = {
    mode: 'physical',
    caseId: position,
    title: 'Physical solve',
    start,
    turns: [
      { token: "U'", time: 100 },
      { token: "R'", time: 500 }
    ]
  }
  const row = { alias: 'speedy', attempt, ms: 400, turns: 2, start }
  const write = (patch = {}, target = path) => [
    { update: { name: db + '/' + target, ...value({ ...row, ...patch }).mapValue } }
  ]
  await check(commit(user, write()), 403)
  await check(commit(user, append(user.uid, 1, attempt, { body })), 200)
  for (const patch of [
    { ms: 200 },
    { turns: 3 },
    { alias: 'bad@name' },
    { email: 'private' },
    { start: '0'.repeat(54) }
  ])
    await check(commit(user, write(patch)), 403)
  await check(commit(user, write({}, path.replace('club.1', 'club.2'))), 403)
  await check(commit(user, write()), 200)
  await check(read(other, path), 200)
  await check(read(other, 'users/' + user.uid + '/events/' + attempt), 403)
  for (const client of [guest, null]) await check(read(client, path), 403)
  await check(commit(other, write()), 403)
  const remove = [{ delete: db + '/' + path }]
  await check(commit(other, remove), 403)
  await check(commit(user, remove), 200)
  await check(read(other, path), 404)
  await check(read(user, 'users/' + user.uid + '/events/' + attempt), 200)
})

test('Saved sequence positions are private, validated and cannot rewind', async () => {
  const writer = await identity(),
    other = await identity()
  const path = 'users/' + writer.uid + '/sequences/v1.cubing'
  const put = (user, next, target = path) =>
    commit(user, [{ update: { name: db + '/' + target, ...value({ next }).mapValue } }])
  await check(put(writer, 2), 200)
  await check(read(writer, path), 200)
  for (const user of [other, null]) {
    await check(read(user, path), 403)
    await check(put(user, 3), 403)
  }
  await check(put(writer, 4), 200)
  for (const next of [0, 1, 1000000000, '7']) await check(put(writer, next), 403)
  await check(put(writer, 5, path.replace('v1.cubing', 'v1.Invalid')), 403)
  await check(commit(writer, [{ delete: db + '/' + path }]), 403)
})

test('Collaborators require host admission and lose workspace access on removal', async () => {
  const host = await identity(),
    guest = await identity(),
    other = await identity()
  const room = id(),
    path = 'rooms/' + room,
    space = 'workspaces/' + room
  const member = path + '/guests/' + guest.uid,
    frame = space + '/frame',
    action = space + '/actions/' + id()
  const input = { from: guest.uid, body: '["page","History"]' }
  await check(
    pathRequest(host, path, 'PUT', {
      kind: 'collaborate',
      label: 'Team',
      host: host.uid,
      listed: true,
      beat: { '.sv': 'timestamp' }
    }),
    200
  )
  await check(pathRequest(host, frame, 'PUT', { main: '[]' }), 200)
  await check(pathRequest(guest, member, 'PUT', true), 401, 403)
  await check(pathRequest(guest, member, 'PUT', 'waiting'), 200)
  await check(pathRequest(guest, frame), 401, 403)
  await check(pathRequest(guest, action, 'PUT', input), 401, 403)
  await check(pathRequest(host, member, 'PUT', true), 200)
  await check(pathRequest(guest, frame), 200)
  await check(pathRequest(other, frame), 401, 403)
  await check(pathRequest(guest, frame, 'PUT', { main: '[]' }), 401, 403)
  await check(pathRequest(guest, action, 'PUT', { ...input, from: host.uid }), 401, 403)
  await check(pathRequest(guest, action, 'PUT', input), 200)
  await check(pathRequest(guest, action, 'PUT', input), 401, 403)
  await check(pathRequest(host, action, 'DELETE'), 200)
  await check(pathRequest(host, member, 'DELETE'), 200)
  await check(pathRequest(guest, frame), 401, 403)
  await check(pathRequest(guest, action, 'PUT', input), 401, 403)
  await check(pathRequest(host, space, 'DELETE'), 200)
  await check(pathRequest(host, path, 'DELETE'), 200)
})

test('Course drafts and progress stay private and clients cannot claim system status', async () => {
  const author = await identity(),
    reader = await identity()
  const course = id(),
    version = id()
  const write = (user, path, data) =>
    commit(user, [{ update: { name: db + '/' + path, ...value(data).mapValue } }])
  for (const [folder, record] of [
    ['drafts', { version, payload: '{}' }],
    ['enrollments', { payload: '{}' }]
  ]) {
    const path = 'users/' + author.uid + '/' + folder + '/' + course
    await check(write(author, path, record), 200)
    await check(read(reader, path), 403)
    await check(write(reader, path, record), 403)
  }
  for (const path of ['catalog/' + course, 'catalog/' + course + '/releases/' + version]) {
    await check(write(author, path, { version, payload: '{}', system: true }), 403)
    await check(read(null, path), 403)
  }
})

test('Only an owner can atomically publish the exact synced version and advance it once', async () => {
  const author = await identity(),
    other = await identity()
  const book = copyBook(bundled[0])
  book.title = 'New course · 日本語'
  const first = await publication(book, author.uid)
  const root = 'catalog/' + book.id
  const writes = ({ metadata, payload }, changes = {}) => {
    const make = (path, data) => ({
      update: { name: db + '/' + path, ...value(data).mapValue },
      updateTransforms: [{ fieldPath: 'publishedAt', setToServerValue: 'REQUEST_TIME' }]
    })
    return [
      make(root, metadata),
      make(root + '/releases/' + metadata.version, { ...metadata, payload, ...changes })
    ]
  }
  const save = (account, { metadata, payload }) =>
    commit(account, [
      {
        update: {
          name: db + '/users/' + account.uid + '/drafts/' + book.id,
          ...value({ version: metadata.version, payload }).mapValue
        }
      }
    ])
  const release = writes(first)
  await check(commit(author, release), 403)
  await check(save(author, first), 200)
  await check(commit(other, release), 403)
  await check(commit(author, [release[0]]), 403)
  await check(commit(author, [release[1]]), 403)
  await check(commit(author, writes(first, { title: 'Mismatch' })), 403)
  for (const fields of [
    { system: true },
    { author: other.uid },
    { digest: '0'.repeat(64) },
    { version: id() },
    { unknown: true }
  ])
    await check(commit(author, writes({ ...first, metadata: { ...first.metadata, ...fields } })), 403)
  const changed = first.payload + ' '
  await check(
    commit(
      author,
      writes({ payload: changed, metadata: { ...first.metadata, digest: await digest(changed) } })
    ),
    403
  )
  await check(commit(author, release), 200)
  await check(read(other, root + '/releases/' + book.version), 200)
  await check(commit(author, release), 403)
  const next = { ...book, version: id(), title: 'Revision' }
  const stolen = await publication(next, other.uid)
  await check(save(other, stolen), 200)
  await check(commit(other, writes(stolen)), 403)
  const second = await publication(next, author.uid)
  await check(save(author, second), 200)
  await check(commit(author, writes(second)), 200)
  await check(commit(author, [release[0]]), 403)
  await check(read(other, root + '/releases/' + book.version), 200)
  await check(commit(author, [{ delete: db + '/' + root + '/releases/' + book.version }]), 403)
})

test('Private algorithms sync only for their owner and publication locks the edition', async () => {
  const author = await identity(),
    reader = await identity(),
    alg = id()
  const a = {
    id: alg,
    title: 'Insert',
    category: 'F2L',
    notation: "R U R'",
    credit: '',
    focus: '00001000000000001000'
  }
  const privatePath = 'users/' + author.uid + '/algorithms/' + alg,
    publicPath = 'algorithms/' + alg
  const write = (who, path, row, publish = false) =>
    commit(who, [
      {
        update: { name: db + '/' + path, ...value(row).mapValue },
        ...(publish
          ? { updateTransforms: [{ fieldPath: 'publishedAt', setToServerValue: 'REQUEST_TIME' }] }
          : {})
      }
    ])
  await check(write(author, 'system/algorithms', a), 403)
  await check(write(reader, privatePath, a), 403)
  await check(write(author, privatePath, { ...a, notation: 'R x' }), 403)
  for (const focus of [
    '0'.repeat(20),
    '1'.repeat(19),
    '1'.repeat(19) + 'x',
    '0'.repeat(54),
    '1'.repeat(54),
    '1'.repeat(53),
    '111101111'.repeat(5) + '11110111x'
  ])
    await check(write(author, privatePath, { ...a, focus }), 403)
  const facelets = { ...a, id: id(), focus: '111101111' + '0'.repeat(45) }
  await check(write(author, 'users/' + author.uid + '/algorithms/' + facelets.id, facelets), 200)
  await check(write(author, 'algorithms/' + facelets.id, { ...facelets, author: author.uid }, true), 200)
  await check(write(author, privatePath, a), 200)
  await check(read(reader, privatePath), 403)
  await check(read(author, privatePath), 200)
  await check(write(author, privatePath, { ...a, title: 'Changed' }), 403)
  const shared = { ...a, author: author.uid }
  await check(write(reader, publicPath, shared, true), 403)
  await check(write(author, publicPath, shared, true), 200)
  await check(read(reader, publicPath), 200)
  await check(read(null, publicPath), 403)
  await check(write(author, publicPath, { ...shared, title: 'Changed' }, true), 403)
})

test('Grip preferences and incomplete recordings stay private and cannot publish a time', async () => {
  const user = await identity(),
    other = await identity()
  const pref = (value) =>
    append(user.uid, 1, id(), { kind: 'PreferenceSet', body: { key: 'grip', value } })
  for (const invalid of ['UD', 'RL', 'BF', 'XX', 'URF', true])
    await check(commit(user, pref(invalid)), 403)
  await check(commit(user, pref('DF')), 200)
  const attempt = id()
  const body = {
    mode: 'physical',
    title: 'Partial',
    caseId: 'v1.cubing.1',
    start: apply(['F']).join(''),
    turns: [{ token: 'U', time: 0 }],
    grip: 'DF',
    interrupted: 'disconnect'
  }
  await check(
    commit(user, append(user.uid, 2, attempt, { body: { ...body, interrupted: 'bogus' } })),
    403
  )
  await check(commit(user, append(user.uid, 2, attempt, { body })), 200)
  await check(read(other, 'users/' + user.uid + '/events/' + attempt), 403)
  await check(
    commit(user, [
      {
        update: {
          name: db + '/scrambles/v1.cubing.1/results/' + user.uid,
          ...value({ attempt, alias: 'speed', ms: 0, turns: 1, start: body.start }).mapValue
        }
      }
    ]),
    403
  )
})

test('Release verification is read-only and installation is atomic, repeatable and immutable', async () => {
  const root = 'projects/demo-cubing/databases/release-' + id() + '/documents'
  const path = root + '/catalog/' + bundled[0].id
  const release = path + '/releases/' + bundled[0].version
  await assert.rejects(systemContent(admin, root), /System content mismatch/)
  assert.equal((await admin.get('/' + path)).status, 404)
  // A concurrent write must abort the entire install, including unrelated courses.
  const race = {
    ...admin,
    post: async (url, data) => {
      await admin.post(url, { writes: [{ update: { name: root + '/system/algorithms', fields: {} } }] })
      return admin.post(url, data)
    }
  }
  await assert.rejects(systemContent(race, root, true), /exist|precondition/i)
  assert.equal((await admin.get('/' + path)).status, 404)
  assert.equal(await systemContent(admin, root, true), bundled.length * 2 + 1)
  assert.equal(await systemContent(admin, root, true), 0)
  await admin.post('/' + root + ':commit', { writes: [{ update: { name: release, fields: {} } }] })
  await assert.rejects(systemContent(admin, root, true), /Immutable release differs/)
})
