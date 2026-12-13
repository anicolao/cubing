import { solved, stickers, faces } from './cube.ts'
import { faceColours, splitSearch, type analyseInFrame } from './method.ts'
import { notation } from './pace.ts'
import type { Turn } from './session.ts'

// These mappings affect presentation only. Keep the recorded colours on
// each physical cubie and turn the same face in the rotated view.
export function viewState(state: number[], view?: number[]) {
  return view ? view.map((i) => state[i]) : state
}
export function viewTurn(token: string, view?: number[]) {
  if (!view) return token
  const centre = faces.indexOf(token[0]) * 9 + 4
  return faces[Math.floor(view.indexOf(centre) / 9)] + token.slice(1)
}
export function viewLabel(view: number[]) {
  const colour = (face: number) => faceColours[solved[view[face * 9 + 4]]]
  return colour(0) + ' up · ' + colour(4) + ' left'
}

export type Breakdown = ReturnType<typeof analyseInFrame>
export function phaseRequests(analysis: Breakdown, start: number[], turns: Turn[]) {
  return analysis.rows.map((row, i) =>
    splitSearch(start, turns, row, analysis.method.stages[i], analysis.up)
  )
}
export type Requests = ReturnType<typeof phaseRequests>

export function phaseRoute(
  analysis: Breakdown,
  requests: Requests,
  index: number,
  alternative?: string[]
) {
  const request = requests[index]
  return {
    index,
    name: request.goal.name,
    start: request.start,
    moves: alternative ?? notation(request.actual.map((t) => t.token)),
    suggested: alternative !== undefined,
    focus: phasePieces(request.goal.mask, analysis.method.stages[index - 1]?.mask)
  }
}
export type Phase = ReturnType<typeof phaseRoute>

const pieces = stickers.map(({ pos }) =>
  stickers.flatMap((s, j) => (s.pos.join() === pos.join() ? [j] : []))
)
// A cubie is identified by its set of colours, independent of position
// and orientation. A face turn carries the highlight with the piece.
function identity(state: number[], piece: number[]) {
  return piece.reduce((bits, j) => bits | (1 << state[j]), 0)
}
export function phasePieces(mask: string, previous?: string) {
  const focus = new Set<number>()
  for (const piece of pieces.filter((p, i) => p[0] === i && p.length > 1)) {
    const selected = piece.filter((j) => mask[j] === '1')
    if (!selected.length) continue
    const before = piece.filter((j) => previous?.[j] === '1')
    // Two stickers already fix the entire piece. For instance, keep
    // previously placed cross edges muted during F2L.
    if (before.length >= 2 || selected.every((j) => before.includes(j))) continue
    if (selected.length >= 2) {
      focus.add(identity(solved, piece))
    } else {
      // With just one required colour any matching, unlabelled cubie can
      // fill the slot, including when a custom mask requests only one.
      for (const candidate of pieces) {
        if (
          candidate.length === piece.length &&
          candidate.some((j) => solved[j] === solved[selected[0]]) &&
          candidate.filter((j) => mask[j] === '1').length < 2
        )
          focus.add(identity(solved, candidate))
      }
    }
  }
  return focus
}
export function visibleTiles(state: number[], focus: Set<number>) {
  return pieces.map((piece) => piece.length === 1 || focus.has(identity(state, piece)))
}
