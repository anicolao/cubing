// Fixed right-handed frame. Yellow on top, green at the front.
export const faces = 'URFDLB'
export const colors = ['#ffda47', '#ff853a', '#2bd7a0', '#f3f7ff', '#ff5364', '#518bfd']
export type Vec = [number, number, number]
export const normals: Vec[] = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1]
]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = ([x, y, z]: Vec, [i, j, k]: Vec): Vec => [
  y * k - z * j,
  z * i - x * k,
  x * j - y * i
]
export const add = (a: Vec, b: Vec, t = 1) => a.map((v, i) => v + b[i] * t) as Vec
export function rotate(p: Vec, n: Vec, angle: number) {
  const c = Math.cos(angle)
  return add(add(p.map((x) => x * c) as Vec, cross(n, p), Math.sin(angle)), n, dot(n, p) * (1 - c))
}
export const stickers = normals.flatMap((normal, face) => {
  const down: Vec = face === 0 ? [0, 0, 1] : face === 3 ? [0, 0, -1] : [0, -1, 0]
  const right = cross(normal, down)
  return Array.from({ length: 9 }, (_, i) => ({
    face,
    normal,
    right,
    down,
    pos: add(add(normal, right, (i % 3) - 1), down, Math.floor(i / 3) - 1)
  }))
})
export const solved = stickers.map((s) => s.face)
const turns = normals.map((axis) =>
  stickers.map(({ pos, normal }, i) => {
    if (dot(pos, axis) !== 1) return i
    const source = (v: Vec) =>
      rotate(v, axis, Math.PI / 2)
        .map(Math.round)
        .join()
    return stickers.findIndex((s) => s.pos.join() === source(pos) && s.normal.join() === source(normal))
  })
)
export function move(state: number[], token: string) {
  if (!/^[URFDLB]['2]?$/.test(token)) throw new Error('Invalid turn ' + token)
  const perm = turns[faces.indexOf(token[0])]
  for (let i = token.endsWith("'") ? 3 : token.endsWith('2') ? 2 : 1; i; i--)
    state = perm.map((k) => state[k])
  return state
}
export const apply = (moves: string[], start = solved) => moves.reduce(move, start)
export const inverse = (moves: string[]) =>
  moves.toReversed().map((m) => (m.endsWith('2') ? m : m.endsWith("'") ? m[0] : m + "'"))
export type Goal = 'cross' | 'pair' | 'edges' | 'orient' | 'corners' | 'solve'
export function reached(state: number[], goal: Goal) {
  return stickers.every(({ face, pos: [x, y, z] }, i) => {
    const matched = state[i] === face
    if (goal === 'cross') return y !== -1 || x * z !== 0 || matched
    if (goal === 'pair') return y === 1 || matched
    if (goal === 'edges') return (y === 1 && (face !== 0 || x * z !== 0)) || matched
    if (goal === 'orient') return (y === 1 && face !== 0) || matched
    if (goal === 'corners') return (y === 1 && face !== 0 && x * z === 0) || matched
    return matched
  })
}
// GAN uses white up and green front. Rotate that reference 180° around F.
export function ganTurn(token: string) {
  const i = faces.indexOf(token[0])
  if (i < 0) throw Error('Unknown GAN face')
  return 'DLFURB'[i] + token.slice(1)
}
export function scramble() {
  const result: string[] = []
  for (let i = 0; i < 20; i++) {
    const pool = [...faces].filter((f) => f !== result.at(-1)?.[0] && f !== result.at(-2)?.[0])
    result.push(pool[Math.floor(Math.random() * pool.length)] + ['', "'"][Math.floor(Math.random() * 2)])
  }
  return result
}

// Use the same camera for visibility tests and the main projection.
export function camera(yaw: number, pitch: number) {
  const a = (yaw * Math.PI) / 180
  const b = (pitch * Math.PI) / 180
  const right: Vec = [Math.cos(a), 0, -Math.sin(a)]
  const eye: Vec = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
  return { eye, right, down: cross(right, eye) }
}

export const faceNames = ['Up', 'Right', 'Front', 'Down', 'Left', 'Back']

// A grazing face is technically visible but its stickers are hard to read.
// Keep the side views in a consistent order, with Up or Down last.
export function hiddenFaces(eye: Vec) {
  return [4, 2, 1, 5, 0, 3].filter((face) => dot(normals[face], eye) < 0.16)
}
