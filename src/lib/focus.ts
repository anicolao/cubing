import { yellowCross, alignedCorners, cfop, roux, petrus, type Method, type Stage } from './method.ts'
import { apply, labels, moveNames, solved } from './cube.ts'
import { cs, es, corners, edges } from './twoPhase.ts'

// Stable order of cubie identities, independent of where each one currently sits.
export const slots = [...cs, ...es]
export const names = [...corners, ...edges]
export const everything = '1'.repeat(20)
export const validFocus = (s: unknown): s is string =>
  typeof s === 'string' && /^[01]{20}$/.test(s) && s.includes('1')
export type DisplayMode = 'original' | 'masked' | 'scrambled'
export type PairClip = { at: number; mask: string; complete: (state: number[]) => boolean }
export type Appearance = { focus?: Set<number>; background?: number[]; clips?: PairClip[] }
export function identity(state: number[], piece: number[]) {
  return piece.reduce((bits, j) => bits | (1 << state[j]), 0)
}
const ids = slots.map((slot) => identity(solved, slot))
export function focusSet(mask: string) {
  return new Set(ids.filter((_, i) => mask[i] === '1'))
}
export function selectPieces(test: (name: string, index: number) => boolean) {
  return names.map((name, i) => (test(name, i) ? '1' : '0')).join('')
}
export const presets = {
  'All pieces': everything,
  'White cross': selectPieces((n) => n.length === 2 && n.includes('D')),
  'Front right pair': selectPieces((n) => ['DFR', 'FR'].includes(n)),
  'Last layer': selectPieces((n) => n.includes('U')),
  'Top edges': selectPieces((n) => n.length === 2 && n.includes('U')),
  'Top corners': selectPieces((n) => n.length === 3 && n.includes('U')),
  'All edges': selectPieces((n) => n.length === 2),
  'All corners': selectPieces((n) => n.length === 3)
}
const pairs = ['FR', 'FL', 'BL', 'BR'].map((edge) => [
  names.indexOf(edge),
  names.findIndex((n) => n.length === 3 && n.includes('D') && n.includes(edge[0]) && n.includes(edge[1]))
])
// The display may isolate one pair. Grading still checks every slot and the cross.
export const firstTwoLayers = selectPieces((n) => !n.includes('U'))
export function openSlots(state: number[]) {
  const home = (i: number) => slots[i].every((j) => state[j] === solved[j])
  const open = pairs.filter((pair) => !pair.every(home)).map(([edge]) => names[edge])
  if (slots.some((_, i) => presets['White cross'][i] === '1' && !home(i))) open.unshift('Cross')
  return open
}
function pairFocus(selected: number[][]) {
  return selectPieces(
    (_, i) => presets['White cross'][i] === '1' || selected.some((pair) => pair.includes(i))
  )
}

// A worked F2L route has one insert per clip. A D adjustment can leave
// corners temporarily offset, so use the newly settled middle edge to
// identify the pair. Prefer an edge with its matching corner in place.
export function insertionClips(
  setup: string[],
  moves: string[],
  clips: { at: number; length: number }[]
): PairClip[] {
  if (clips.length !== pairs.length || ![...setup, ...moves].every((m) => moveNames.includes(m)))
    return []
  let end = apply(setup)
  const remaining = new Set(pairs)
  const plan: PairClip[] = []
  for (const { at, length } of clips) {
    end = apply(moves.slice(at, at + length), end)
    const home = (i: number) => slots[i].every((j) => end[j] === solved[j])
    const candidates = [...remaining].filter(([edge]) => home(edge))
    const pair = candidates.find(([, corner]) => home(corner)) ?? candidates[0]
    if (!pair) return []
    remaining.delete(pair)
    const mask = pairFocus([pair])
    const focus = focusSet(mask)
    // In free practice, advance on the actual placement of the highlighted
    // pieces, even when the solver uses a different number of turns.
    const checkpoint = end
    const check = slots.filter((s) => focus.has(identity(checkpoint, s))).flat()
    plan.push({ at, mask, complete: (state) => check.every((j) => state[j] === checkpoint[j]) })
  }
  return plan
}
export function atMove(look: Appearance | undefined, cursor: number): Appearance | undefined {
  const clip = look?.clips?.findLast((c) => c.at <= cursor)
  return clip ? { focus: focusSet(clip.mask) } : look
}

type Context = {
  method?: Method
  stage?: number
  title?: string
  setup?: string[]
  source?: { category: string; focus?: string }
}

// Recognition depends on every member of the group, including stationary
// pieces. Ignore incidental changes to pieces outside the goal.
const edgeLook = selectPieces((_, i) => slots[i].some((j) => yellowCross[j] === '1'))
const cornerLook = selectPieces((_, i) => slots[i].every((j) => alignedCorners[j] === '1'))
export function recognitionFocus(category: string, target?: Stage, source?: Context['source']) {
  if (target?.test) return
  if (target ? target.mask === cfop.stages[0].mask : /^(?:(?:basic|white) )?cross$/i.test(category))
    return presets['White cross']
  if (target?.mask === yellowCross || (!target && category === 'edges')) return edgeLook
  if (target?.mask === alignedCorners || (!target && category === 'corners')) return cornerLook

  // A library edition can teach one look within a broader OLL or PLL stage.
  // The same moves in a different method use that method's own target.
  const oll = target ? target.mask === cfop.stages[2].mask : /^(?:2-look )?oll$|^orient$/i.test(category)
  const pll = target
    ? target.mask === cfop.stages[3].mask && /^pll$/i.test(target.name)
    : /^(?:2-look )?pll$/i.test(category)
  if (oll) return source?.category === 'OLL' && source.focus === edgeLook ? edgeLook : everything
  if (pll) return source?.category === 'PLL' && source.focus === cornerLook ? cornerLook : everything
}

function earlierStages(category: string, context: Context): Stage[] {
  if (context.method && context.stage !== undefined)
    return context.method.stages.slice(0, Math.max(0, context.stage))
  // A standalone algorithm has a category, but no enclosing lesson.
  if (/^(2-look )?(oll|pll)$|^(edges|orient|corners)$/i.test(category)) {
    const goal = /pll|corners/i.test(category) ? 'PLL' : 'OLL'
    const method = context.method ?? cfop
    const at = method.stages.findIndex((s) => s.name.toUpperCase() === goal)
    return at < 0 ? cfop.stages.slice(0, goal === 'PLL' ? 3 : 2) : method.stages.slice(0, at)
  }
  const method = [roux, petrus].find((m) => m.name.toLowerCase() === category.toLowerCase())
  const at = method?.stages.findIndex((s) => s.name === context.title) ?? -1
  return method && at >= 0 ? method.stages.slice(0, at) : []
}

export function isF2L(category: string, target?: Stage, title?: string) {
  const f2l = /^(basic )?f2l$|^pair$|^first two layers$/i
  return target
    ? f2l.test(target.name) || (!target.test && target.mask === cfop.stages[1].mask)
    : f2l.test(category) || (category === 'Petrus' && title === 'F2L')
}

export function suggestedFocus(moves: string[], category = '', context: Context = {}) {
  const { setup = [], stage, method, title } = context
  if (!moves.length || ![...moves, ...setup].every((m) => moveNames.includes(m))) return everything
  const target = stage === undefined ? undefined : method?.stages[stage]
  const recognition = recognitionFocus(category, target, context.source)
  const prior = earlierStages(category, context)
  const previouslySolved = (i: number) =>
    prior.some((s) => slots[i].filter((j) => s.mask[j] === '1').length >= 2)
  if (recognition) return selectPieces((_, i) => recognition[i] === '1' || previouslySolved(i))
  // Track sticker identities at the actual start. A twist or flip counts, a
  // temporary displacement that is undone by the final move does not.
  const before = apply(setup, labels)
  const after = apply(moves, before)
  const moved = new Set(before.filter((label, i) => label !== after[i]))
  const changed = (i: number) => slots[i].some((j) => moved.has(j))
  const insert = isF2L(category, target, title)
  const trigger = !target && /^triggers?$/i.test(category)
  if (insert || trigger) {
    // Ignore incidental top-layer changes. Include both the edge and
    // its matching white corner, even if one is already in place.
    const selected = pairs.filter((pair) => pair.some(changed))
    // An isolated trigger is also an insert when it works on just one
    // slot while preserving the cross. Other triggers keep their net changes.
    if (insert && selected.length) return pairFocus(selected)
    if (
      trigger &&
      selected.length === 1 &&
      !slots.some((_, i) => presets['White cross'][i] === '1' && changed(i))
    )
      return pairFocus(selected)
  }
  const mask = selectPieces((_, i) => changed(i) || previouslySolved(i))
  return validFocus(mask) ? mask : everything
}

export function freeGroups(mask: string) {
  return [cs, es].map((group) => group.filter((s) => mask[slots.indexOf(s)] === '0'))
}
export function canShuffle(mask: string) {
  return freeGroups(mask).some((group) => group.length >= 2)
}

// Apply a legal cubie permutation in the solved frame, then carry that
// relabelling through the authored setup and every turn of the attempt.
export function mixedLabels(mask: string, random = Math.random) {
  const result = labels.slice()
  const groups = freeGroups(mask)
  let odd = false
  const draw = (n: number) => Math.floor(random() * n)
  for (const group of groups) {
    const pool = group.slice()
    for (let i = pool.length - 1; i > 0; i--) {
      const j = draw(i + 1)
      if (i !== j) odd = !odd
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    let sum = 0
    group.forEach((slot, i) => {
      const n = slot.length
      // PLL starts with yellow facing up. Only vary edge permutation.
      const twist = mask === cornerLook ? 0 : i === group.length - 1 ? (n - (sum % n)) % n : draw(n)
      sum += twist
      slot.forEach((j, k) => (result[j] = pool[i][(k + twist) % n]))
    })
  }
  // Edge and corner permutations must have the same parity, even if
  // only one of the two groups contains multiple free pieces.
  const pair = groups.find((group) => group.length >= 2)
  if (pair && odd) {
    const [a, b] = pair
    a.forEach((j, k) => {
      const other = b[k]
      ;[result[j], result[other]] = [result[other], result[j]]
    })
  }
  if (pair && result.every((j, i) => j === i)) {
    // Small masks can have only one non-identity variation.
    const [a, b] = pair
    if (mask === cornerLook) {
      const c = pair[2]
      a.forEach((j, k) => {
        result[j] = b[k]
        result[b[k]] = c[k]
        result[c[k]] = j
      })
      return result
    }
    a.forEach((j, k) => (result[j] = a[(k + 1) % a.length]))
    b.forEach((j, k) => (result[j] = b[(k + b.length - 1) % b.length]))
  }
  return result
}
export function appearance(
  mask: string,
  mode: DisplayMode,
  clips: PairClip[] = [],
  protectF2L = false
): Appearance {
  if (mode === 'masked') return { focus: focusSet(mask), clips }
  if (mode === 'scrambled') {
    // Keep a single legal cube throughout the route, including future inserts.
    const fixed = selectPieces(
      (_, i) =>
        mask[i] === '1' ||
        (protectF2L && firstTwoLayers[i] === '1') ||
        clips.some((c) => c.mask[i] === '1')
    )
    if (canShuffle(fixed)) return { background: mixedLabels(fixed) }
  }
  return {}
}
export function paint(state: number[], background?: number[]) {
  if (!background) return state
  const shown = state.slice()
  for (const slot of slots) {
    const home = slots[ids.indexOf(identity(state, slot))]
    if (!home) continue
    for (const j of slot) {
      const source = home.find((i) => solved[i] === state[j])!
      shown[j] = solved[background[source]]
    }
  }
  return shown
}
