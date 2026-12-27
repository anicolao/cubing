// Fixed right-handed frame. Yellow on top, green at the front.
export type Turn = { token: string; time: number }
export const faces = 'URFDLB'
export const faceColours = ['Yellow', 'Orange', 'Green', 'White', 'Red', 'Blue']
export const faceMoves = (face: string) => [face, face + "'", face + '2']
export const moveNames = [...faces].flatMap(faceMoves)
export function validPrefix(row: string[]) {
  const bad = row.findIndex((t) => !moveNames.includes(t))
  return bad < 0 ? row : row.slice(0, bad)
}
export const isQuarterTurn = (token: string) => /^[URFDLB]'?$/.test(token)
export const isFrame = (frame: string) =>
  frame.length === faces.length && [...faces].every((f) => frame.includes(f))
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
export const labels = stickers.map((_, i) => i)
// Every sticker on the same physical piece shares a position.
const positions = stickers.map(({ pos }) => pos.join())
export const pieces = positions.map((pos) => labels.filter((j) => positions[j] === pos))
export const pieceSlots = pieces.filter((piece, i) => piece[0] === i)

const address = (pos: Vec, normal: Vec) => pos.join() + ':' + normal.join()
const stickerIndex = new Map(stickers.map(({ pos, normal }, i) => [address(pos, normal), i]))
export const stickerAt = (pos: Vec, normal: Vec) => stickerIndex.get(address(pos, normal)) ?? -1

const turns = normals.map((axis) =>
  stickers.map(({ pos, normal }, i) => {
    if (dot(pos, axis) !== 1) return i
    const source = (v: Vec) => rotate(v, axis, Math.PI / 2).map(Math.round) as Vec
    return stickerAt(source(pos), source(normal))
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
export const inverseTurn = (m: string) => (m.endsWith('2') ? m : m.endsWith("'") ? m[0] : m + "'")
export const inverse = (moves: string[]) => moves.toReversed().map(inverseTurn)
export type Goal = 'cross' | 'pair' | 'edges' | 'orient' | 'corners' | 'solve'
// Lesson completion and the corresponding method masks use the same goalTests.
// Method masks omit fixed centres, while lesson checks include them.
export const goalTests: Record<Goal, (pos: Vec, face: number) => boolean> = {
  cross: ([x, y, z]) => y === -1 && x * z === 0,
  pair: ([, y]) => y < 1,
  edges: ([x, y, z], face) => y < 1 || (face === 0 && x * z === 0),
  orient: ([, y], face) => y < 1 || face === 0,
  corners: ([x, y, z], face) => y < 1 || face === 0 || x * z !== 0,
  solve: () => true
}
export function reached(state: number[], goal: Goal) {
  const required = goalTests[goal] ?? goalTests.solve
  return stickers.every(({ face, pos }, i) => !required(pos, face) || state[i] === face)
}
// GAN and MoYu use white up and green front. Rotate that reference 180° around F.
export function ganTurn(token: string) {
  const i = faces.indexOf(token[0])
  if (i < 0) throw Error('Unknown sensor face')
  return 'DLFURB'[i] + token.slice(1)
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
