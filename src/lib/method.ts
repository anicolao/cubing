import {
  apply,
  move,
  solved,
  stickers,
  faces,
  normals,
  cross as vectorCross,
  dot,
  type Vec
} from './cube.ts'
import type { Turn } from './session.ts'

export const moveNames = [...faces].flatMap((f) => [f, f + "'", f + '2'])
export const allMoves = '1'.repeat(moveNames.length)
export type Stage = { name: string; mask: string; auf: boolean; allowed?: string }
export const allowedMoves = (s: Stage) => moveNames.filter((_, i) => (s.allowed ?? allMoves)[i] === '1')
export const validAllowed = (bits: unknown) =>
  typeof bits === 'string' && /^[01]{18}$/.test(bits) && bits.includes('1')
export type Method = { id: string; name: string; stages: Stage[] }
export const maxStages = 10

// A mask selects stickers that must match the centre of their face.
// Centres are fixed in the trainer's reference frame.
function mask(matches: (pos: Vec, face: number) => boolean) {
  return stickers.map(({ pos, face }, i) => (i % 9 !== 4 && matches(pos, face) ? '1' : '0')).join('')
}
const cross = mask(([x, y, z]) => y === -1 && x * z === 0)
const f2l = mask(([, y]) => y < 1)
const firstBlock = mask(([x, y]) => x === -1 && y < 1)
const blocks = mask(([x, y]) => x !== 0 && y < 1)
export const full = mask(() => true)
export const blank = mask(() => false)
const stage = (name: string, mask: string, auf = false): Stage => ({ name, mask, auf })
export const cfop: Method = {
  id: 'cfop',
  name: 'CFOP',
  stages: [
    stage('Cross', cross),
    stage('F2L', f2l),
    stage(
      'OLL',
      mask(([, y], face) => y < 1 || face === 0)
    ),
    stage('PLL', full)
  ]
}
export const roux: Method = {
  id: 'roux',
  name: 'Roux',
  stages: [
    stage('First block', firstBlock),
    stage('Second block', blocks),
    stage(
      'CMLL',
      mask(([x, y, z]) => x !== 0 && (y < 1 || z !== 0)),
      true
    ),
    stage('Last six edges', full)
  ]
}
export const presets = [
  ...cfop.stages.slice(0, -1),
  ...roux.stages.slice(0, -1),
  stage(
    'Yellow cross',
    mask(([x, y, z], face) => y < 1 || (face === 0 && x * z === 0))
  ),
  stage(
    'Last layer corners',
    mask(([x, y, z], face) => y < 1 || face === 0 || x * z !== 0),
    true
  ),
  stage('All stickers', full)
]

export function methodError(m: Method): string {
  if (!m || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 48)
    return 'Give the method a name of up to 48 characters.'
  if (!Array.isArray(m.stages) || !m.stages.length || m.stages.length > maxStages)
    return 'Choose 1–10 stages.'
  const names = new Set<string>()
  for (const [i, s] of m.stages.entries()) {
    if (!s || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 32)
      return 'Name stage ' + (i + 1) + '.'
    if (s.allowed !== undefined && !validAllowed(s.allowed))
      return 'Choose at least one allowed move for stage ' + (i + 1) + '.'
    const key = s.name.trim().toLowerCase()
    if (names.has(key)) return 'Give each stage a different name.'
    names.add(key)
    if (
      typeof s.mask !== 'string' ||
      !/^(?:[01]{4}0[01]{4}){6}$/.test(s.mask) ||
      s.mask === blank ||
      typeof s.auf !== 'boolean'
    )
      return 'Select target stickers for stage ' + (i + 1) + '.'
  }
  const last = m.stages.at(-1)!
  if (last.mask !== full || last.auf) return 'The last stage must solve the cube.'
  return ''
}

// Rebuild in a stable key order for Firestore retry comparisons.
export function readMethod(m: Method): Method {
  if (methodError(m) || typeof m.id !== 'string' || !/^(cfop|roux|(?:draft-)?[0-9a-f]{32})$/.test(m.id))
    throw Error('Invalid method')
  return {
    id: m.id,
    name: m.name,
    stages: m.stages.map((s) => ({
      ...stage(s.name, s.mask, s.auf),
      ...(s.allowed !== undefined ? { allowed: s.allowed } : {})
    }))
  }
}

export function matches(state: number[], goal: Stage, up = 'U') {
  for (let i = 0; i < (goal.auf ? 4 : 1); i++) {
    if (state.every((c, j) => goal.mask[j] === '0' || c === solved[j])) return true
    if (i < 3 && goal.auf) state = move(state, up)
  }
  return false
}

export type Split = {
  name: string
  end: number
  count: number
  ms: number
  status: 'complete' | 'skip' | 'start' | 'partial' | 'pending'
}
export function analyse(method: Method, start: number[], turns: Turn[], up = 'U'): Split[] {
  const result: Split[] = []
  let state = start
  let end = 0
  for (const goal of method.stages) {
    const begin = end
    while (end < turns.length && !matches(state, goal, up)) state = move(state, turns[end++].token)
    const count = end - begin
    const ms = count ? turns[end - 1].time - turns[Math.max(0, begin - 1)].time : 0
    const status = matches(state, goal, up)
      ? count
        ? 'complete'
        : end
          ? 'skip'
          : 'start'
      : count
        ? 'partial'
        : 'pending'
    result.push({ name: goal.name, end, count, ms, status })
    if (status === 'pending' || status === 'partial') break
  }
  return result
}

// Rotate the targets as one rigid frame. Keep move notation and allowed
// twists in the recorded grip, including when the first cross is on B.
export const faceColours = ['Yellow', 'Orange', 'Green', 'White', 'Red', 'Blue']
export const startsWithCross = (m: Method) => m.stages[0]?.mask === cross
export const startsWithBlock = (m: Method) => m.stages[0]?.mask === firstBlock
const opposite = (face: string) => faces[(faces.indexOf(face) + 3) % 6]
const downs = [...'DURFLB']
// The colour of the solid 2×3 face and its adjacent bottom centre
// determine a Roux frame. Prefer the original red/white grip on ties.
const blocksByFrame = [...'LRFBUD'].flatMap((left) =>
  downs.filter((down) => down !== left && down !== opposite(left)).map((down) => left + down)
)
export function frameChoices(method: Method) {
  if (startsWithBlock(method)) return blocksByFrame
  return startsWithCross(method) ? downs : []
}

const permutations = new Map<string, number[]>()
export function frame(method: Method, down: string, left?: string) {
  const up = opposite(down)
  if (down === 'D' && (!left || left === 'L')) return { method, up }
  const code = (left ?? '') + down
  let from = permutations.get(code)
  if (!from) {
    const y = normals[faces.indexOf(up)]
    const z = left
      ? vectorCross(normals[faces.indexOf(opposite(left))], y)
      : normals[up === 'F' ? 3 : up === 'B' ? 0 : 2]
    const x = vectorCross(y, z)
    const original = (v: Vec) => [dot(v, x), dot(v, y), dot(v, z)].join()
    from = stickers.map((t) =>
      stickers.findIndex(
        (s) => s.pos.join() === original(t.pos) && s.normal.join() === original(t.normal)
      )
    )
    permutations.set(code, from)
  }
  const stages = method.stages.map((s) => ({ ...s, mask: from.map((i) => s.mask[i]).join('') }))
  return { method: { ...method, stages }, up }
}

export function analyseInFrame(method: Method, start: number[], turns: Turn[], choice: string) {
  const options = frameChoices(method)
  const codes = choice === 'auto' && options.length ? options : [options.includes(choice) ? choice : 'D']
  const candidates = codes.map((code) => {
    const down = code.at(-1)!
    return { ...frame(method, down, code.length === 2 ? code[0] : undefined), down, code }
  })
  // Walk the recording once to select the first completed opening.
  // Keep that same frame for subsequent stages, AUF and comparisons.
  let state = start
  let selected = candidates[0]
  if (candidates.length > 1) {
    for (let i = 0; i <= turns.length; i++) {
      const hit = candidates.find((c) => matches(state, c.method.stages[0], c.up))
      if (hit) {
        selected = hit
        break
      }
      if (i < turns.length) state = move(state, turns[i].token)
    }
  }
  const rows = analyse(selected.method, start, turns, selected.up)
  const first = rows[0]
  const at = first.status === 'partial' || first.status === 'pending' ? Infinity : first.end
  return { ...selected, rows, at }
}

export type Search = {
  start: number[]
  actual: Turn[]
  previous?: Turn
  goal: Stage
  up: string
  history: Turn[][]
  ms: number
}
export function splitSearch(
  start: number[],
  turns: Turn[],
  row: Split,
  goal: Stage,
  up: string,
  history: Turn[][] = []
): Search {
  const begin = row.end - row.count
  return {
    start: apply(
      turns.slice(0, begin).map((t) => t.token),
      start
    ),
    actual: turns.slice(begin, row.end),
    previous: turns[begin - 1],
    goal,
    up,
    history,
    ms: row.ms
  }
}
