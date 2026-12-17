import { identity, stickerKey } from './focus.ts'
import { solved, pieces, pieceSlots, faces, type Turn } from './cube.ts'
import { faceColours, splitSearch, type Split, type analyseInFrame } from './method.ts'
import { notation } from './pace.ts'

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

export const splitSummary = ({ name, status, count, ms }: Split) => ({
  name: name + (status === 'partial' ? ' · partial' : ''),
  status: status === 'start' ? 'At start' : status === 'skip' ? 'Skipped' : 'Not reached',
  tps: ms ? ((count * 1000) / ms).toFixed(1) : '—'
})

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
  const test = request.goal.test
  const focus = test
    ? new Set(
        pieceSlots
          .filter((slot) => slot.length === (test === 'corners' ? 3 : 2))
          .map((slot) => identity(solved, slot))
      )
    : phasePieces(request.goal.mask, analysis.method.stages[index - 1]?.mask)
  return {
    index,
    name: request.goal.name,
    start: request.start,
    moves: alternative ?? notation(request.actual.map((t) => t.token)),
    suggested: alternative !== undefined,
    focus
  }
}
export type Phase = ReturnType<typeof phaseRoute>

export function phasePieces(mask: string, previous?: string) {
  const focus = new Set<number>()
  for (const piece of pieceSlots) {
    if (piece.length === 1) continue // Centres stay visible.
    const selected = piece.filter((j) => mask[j] === '1')
    if (!selected.length) continue
    const before = piece.filter((j) => previous?.[j] === '1')
    // Two stickers already fix the entire piece. For instance, keep
    // previously placed cross edges muted during F2L.
    if (before.length >= 2 || selected.every((j) => before.includes(j))) continue
    if (selected.length === piece.length) {
      focus.add(identity(solved, piece))
    } else if (selected.length === 2) {
      for (const j of selected) focus.add(stickerKey(identity(solved, piece), solved[j]))
    } else {
      // With just one required colour any matching, unlabelled cubie can
      // fill the slot, including when a custom mask requests only one.
      for (const candidate of pieceSlots) {
        if (
          candidate.length === piece.length &&
          candidate.some((j) => solved[j] === solved[selected[0]]) &&
          candidate.filter((j) => mask[j] === '1').length < 2
        )
          focus.add(stickerKey(identity(solved, candidate), solved[selected[0]]))
      }
    }
  }
  return focus
}
export function visibleTiles(state: number[], focus: Set<number>) {
  return pieces.map((piece, j) => {
    if (piece.length === 1) return true
    const id = identity(state, piece)
    return focus.has(id) || focus.has(stickerKey(id, state[j]))
  })
}
