// Scope privileged test requests to the loopback demo Firestore emulator.
async function request(path, body) {
  const reply = await fetch('http://127.0.0.1:18312/v1' + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
  const result = await reply.json()
  if (!reply.ok && (body || reply.status !== 404)) throw Error(result.error?.message ?? reply.statusText)
  return { status: reply.status, body: result }
}
export const admin = { get: (path) => request(path), post: request }
