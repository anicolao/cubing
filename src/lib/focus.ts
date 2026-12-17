import { yellowCross, alignedCorners, cfop, roux, petrus, type Method, type Stage } from './method.ts'
import { apply, labels, moveNames, solved } from './cube.ts'
import { facelets, partial, union, mixedLabels, names, slots, validFocus } from './facelets.ts'
export { canShuffle, mixedLabels, names, slots, validFocus } from './facelets.ts'

export const everything = '1'.repeat(20)
export type DisplayMode = 'original' | 'masked' | 'scrambled'
export type PairClip = { at: number; mask: string; complete: (state: number[]) => boolean }
export type Appearance = { focus?: Set<number>; background?: number[]; clips?: PairClip[] }
export function identity(state: number[], piece: number[]) {
  return piece.reduce((bits, j) => bits | (1 << state[j]), 0)
}
const ids = slots.map((slot) => identity(solved, slot))
// Whole pieces use the six-bit colour set. A partial selection includes
// the sticker colour in the higher bits and travels with that sticker.
export const stickerKey = (id: number, colour: number) => id + 64 * (colour + 1)
export function focusSet(mask: string, test?: Stage['test']) {
  const bits = facelets(mask)
  const focus = new Set<number>()
  slots.forEach((slot, i) => {
    // Stage-wide orientation and placement tests also depend on stationary pieces.
    const tested = test === (slot.length === 2 ? 'edges' : 'corners')
    if (tested || slot.every((j) => bits[j] === '1')) focus.add(ids[i])
    else for (const j of slot) if (bits[j] === '1') focus.add(stickerKey(ids[i], solved[j]))
  })
  return focus
}
export function selectPieces(test: (name: string, index: number) => boolean) {
  return names.map((name, i) => (test(name, i) ? '1' : '0')).join('')
}
const top = (mask: string) => mask.slice(0, 9) + '0'.repeat(45)
export const orientation = top(cfop.stages[2].mask)
export const edgeOrientation = top(yellowCross)
export const presets = {
  'OLL · U facelets': orientation,
  'OLL · U edge facelets': edgeOrientation,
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
  if (target?.mask === yellowCross || (!target && category === 'edges')) return edgeOrientation
  if (target?.mask === alignedCorners || (!target && category === 'corners')) return cornerLook

  // A library edition can teach one look within a broader OLL or PLL stage.
  // The same moves in a different method use that method's own target.
  const oll = target ? target.mask === cfop.stages[2].mask : /^(?:2-look )?oll$|^orient$/i.test(category)
  const pll = target
    ? target.mask === cfop.stages[3].mask && /^pll$/i.test(target.name)
    : /^(?:2-look )?pll$/i.test(category)
  if (oll)
    return source?.category === 'OLL' && (source.focus === edgeLook || source.focus === edgeOrientation)
      ? edgeOrientation
      : orientation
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
  if (recognition?.length === 54) return recognition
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
  // Preserve a custom stage's partial constraints, including single colours.
  if (target && !target.test && partial(target.mask)) return target.mask
  const mask = selectPieces((_, i) => changed(i) || previouslySolved(i))
  return validFocus(mask) ? mask : everything
}

// A library exercise also keeps the layers assumed by its category.
export function algorithmMask(mask: string, category = '', title?: string) {
  if (isF2L(category, undefined, title) || /^(?:2-look )?oll$/i.test(category))
    return union(mask, firstTwoLayers)
  if (/^(?:2-look )?pll$/i.test(category)) return union(mask, cfop.stages[2].mask)
  return facelets(mask)
}
export function appearance(
  mask: string,
  mode: DisplayMode,
  clips: PairClip[] = [],
  protect?: string
): Appearance {
  if (mode === 'masked') return { focus: focusSet(mask), clips }
  if (mode === 'scrambled') {
    const fixed = union(mask, protect ?? mask, ...clips.map((c) => c.mask))
    return { background: mixedLabels(fixed) }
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
