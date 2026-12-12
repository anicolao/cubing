import { move, solved, stickers, type Vec } from './cube.ts'
import type { Turn } from './session.ts'

export type Stage = { name: string; mask: string; auf: boolean }
export type Method = { id: string; name: string; stages: Stage[] }
export const maxStages = 10

// A mask selects stickers that must match the centre of their face.
// Centres are fixed in the trainer's reference frame.
function mask(matches: (pos: Vec, face: number) => boolean) {
  return stickers.map(({ pos, face }, i) => (i % 9 !== 4 && matches(pos, face) ? '1' : '0')).join('')
}
const cross = mask(([x, y, z]) => y === -1 && x * z === 0)
const f2l = mask(([, y]) => y < 1)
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
    stage(
      'First block',
      mask(([x, y]) => x === -1 && y < 1)
    ),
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
  return { id: m.id, name: m.name, stages: m.stages.map((s) => stage(s.name, s.mask, s.auf)) }
}

export function matches(state: number[], goal: Stage) {
  for (let i = 0; i < (goal.auf ? 4 : 1); i++) {
    if (state.every((c, j) => goal.mask[j] === '0' || c === solved[j])) return true
    if (i < 3 && goal.auf) state = move(state, 'U')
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
export function analyse(method: Method, start: number[], turns: Turn[]): Split[] {
  const result: Split[] = []
  let state = start
  let end = 0
  for (const goal of method.stages) {
    const begin = end
    while (end < turns.length && !matches(state, goal)) state = move(state, turns[end++].token)
    const count = end - begin
    const ms = count ? turns[end - 1].time - turns[Math.max(0, begin - 1)].time : 0
    const status = matches(state, goal)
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
