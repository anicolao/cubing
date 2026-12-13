import { apply, faces, move, normals, stickers } from './cube.ts'
export const labels = stickers.map((_, i) => i)
export const corners = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB']
export const edges = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR']
function slots(names: string[]) {
  return names.map((name) =>
    [...name].map((face) =>
      stickers.findIndex(
        (s) =>
          s.pos.filter(Boolean).length === name.length &&
          faces[s.face] === face &&
          [...name].every((f) => s.pos.some((v, i) => v * normals[faces.indexOf(f)][i] === 1))
      )
    )
  )
}
export const cs = slots(corners),
  es = slots(edges)
function permutation(p: number[], slots: number[][]) {
  const from = slots.map((group) => slots.findIndex((g) => g.includes(p[group[0]])))
  const twist = slots.map((group, i) => group.findIndex((j) => p[j] === slots[from[i]][0]))
  return { from, twist }
}
export function cubies(p: number[]) {
  return { c: permutation(p, cs), e: permutation(p, es) }
}

// Each coordinate is the orbit of its solved value under the permitted
// moves. Tables are small enough to keep in a worker across both cubes.
type Turn = ReturnType<typeof cubies> & { token: string }
function coordinate(goal: string, moves: Turn[], advance: (state: string, m: Turn) => string) {
  const ids = new Map([[goal, 0]])
  const states = [goal],
    table: number[] = []
  for (const state of states)
    for (const m of moves) {
      const next = advance(state, m)
      let id = ids.get(next)
      if (id === undefined) {
        id = states.length
        ids.set(next, id)
        states.push(next)
      }
      table.push(id)
    }
  return {
    size: states.length,
    table: Uint16Array.from(table),
    read: (m: Turn) => ids.get(advance(goal, m)) ?? -1
  }
}
type Coord = ReturnType<typeof coordinate>
function pruning(a: Coord, b: Coord, width: number) {
  const dist = new Uint8Array(a.size * b.size).fill(255)
  const queue = new Uint32Array(dist.length)
  dist[0] = 0
  let tail = 1
  for (let i = 0; i < tail; i++) {
    const key = queue[i],
      x = Math.floor(key / b.size) * width,
      y = (key % b.size) * width
    for (let j = 0; j < width; j++) {
      const k = a.table[x + j] * b.size + b.table[y + j]
      if (dist[k] !== 255) continue
      dist[k] = dist[key] + 1
      queue[tail++] = k
    }
  }
  return dist
}

// Iterative deepening with two exact pattern distances as lower bounds.
// Each phase uses only the allowed faces, counting a half turn as one move.
function search(limit: number, moves: Turn[], a: Coord, b: Coord, c: Coord) {
  const width = moves.length,
    ac = pruning(a, c, width),
    bc = pruning(b, c, width)
  const choices = [...moves, null].map((prev) =>
    moves.flatMap(({ token }, i) => {
      const f = faces.indexOf(token[0]),
        p = prev ? faces.indexOf(prev.token[0]) : -1
      return f === p || (p >= 3 && f === p - 3) ? [] : [i]
    })
  )
  return (p: number[]) => {
    const start = { ...cubies(p), token: '' }
    const x = a.read(start),
      y = b.read(start),
      z = c.read(start)
    if (x < 0 || y < 0 || z < 0) return null
    const path: string[] = []
    let nodes = 0
    function visit(x: number, y: number, z: number, left: number, last: number): boolean {
      if (ac[x * c.size + z] > left || bc[y * c.size + z] > left) return false
      if (x === 0 && y === 0 && z === 0) return true
      if (++nodes > limit) return false
      for (const j of choices[last]) {
        if (visit(a.table[x * width + j], b.table[y * width + j], c.table[z * width + j], left - 1, j)) {
          path.push(moves[j].token)
          return true
        }
      }
      return false
    }
    for (let d = Math.max(ac[x * c.size + z], bc[y * c.size + z]); d <= 30 && nodes <= limit; d++)
      if (visit(x, y, z, d, width)) return path.reverse()
    return null
  }
}

export function build(enabled: string) {
  // A restricted motor route can fall back to a handoff. Full scrambles
  // must solve the sampled state, even when the search takes longer.
  const limit = enabled === faces ? Infinity : 5_000_000
  const turns = [...enabled].flatMap((f) =>
    [f, f + "'", f + '2'].map((token) => ({ token, ...cubies(move(labels, token)) }))
  )
  const orient = (s: string, { from, twist }: Turn['c'], base: number) =>
    from.map((j, i) => (Number(s[j]) + twist[i]) % base).join('')
  const slice = /[FB]/.test(enabled) ? '000000001111' : '000000001221'
  const phase1 = search(
    limit,
    turns,
    coordinate('00000000', turns, (s, m) => orient(s, m.c, 3)),
    coordinate('000000000000', turns, (s, m) => orient(s, m.e, 2)),
    coordinate(slice, turns, (s, m) => m.e.from.map((i) => s[i]).join(''))
  )
  // Once orientations and slice membership are correct, only U/D
  // quarters and side half turns preserve them.
  const finish = turns.filter((m) => /[UD2]/.test(m.token))
  const phase2 = search(
    limit,
    finish,
    coordinate('01234567', finish, (s, m) => m.c.from.map((i) => s[i]).join('')),
    coordinate('01234567', finish, (s, m) =>
      m.e.from
        .slice(0, 8)
        .map((i) => s[i])
        .join('')
    ),
    coordinate('0123', finish, (s, m) =>
      m.e.from
        .slice(8)
        .map((i) => s[i - 8])
        .join('')
    )
  )
  return (start: number[]) => {
    const first = phase1(start)
    if (!first) return null
    const second = phase2(apply(first, start))
    return second && [...first, ...second]
  }
}
