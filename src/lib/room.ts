import { courses } from './lessons.ts'
import { satisfies, type Lesson } from './book.ts'
import { newReview, reviewTurn, restarts } from './review.ts'
import { move, isQuarterTurn } from './cube.ts'

export type Board = {
  stage: number
  index: number
  mode: 'follow' | 'free'
  seq: number
  round: number
  trail: string
}
export type Action =
  { turn: string } | { stage: number; index: number } | { mode: Board['mode'] } | 'reset'
export type Screen = { stickers: string; title: string; status: string; count: number }
export type Room = {
  host: string
  guests?: Record<string, true | 'waiting'>
  listed: boolean
  label: string
  kind: 'practice' | 'watch' | 'collaborate'
  beat: number
  release?: { id: string; version: string; limits: Record<string, number> }
  board?: Board
  screen?: Screen
}
export type Listing = Pick<Room, 'label' | 'kind' | 'beat'> & { id: string }
export const initial = (stage = 0, index = 0): Board => ({
  stage,
  index,
  seq: 0,
  round: 0,
  mode: 'follow',
  trail: '-'
})
export const tokenOf = (m: string) => (m.toLowerCase() === m ? m.toUpperCase() + "'" : m)
export function project(b: Board, lessons: Lesson[][] = courses) {
  const lesson = lessons[b.stage]?.[b.index]
  if (!lesson || !/^-[URFDLBurfdlb]{0,512}$/.test(b.trail)) throw Error('Invalid practice position')
  let r = newReview(lesson.start)
  for (const code of b.trail.slice(1)) {
    const t = tokenOf(code)
    if (b.mode === 'follow') r = reviewTurn(r, lesson.moves, t)
    else r.state = move(r.state, t)
  }
  const done =
    b.mode === 'follow'
      ? r.cursor === lesson.moves.length
      : satisfies(r.state, lesson.target ?? lesson.goal)
  const status = done
    ? 'Case complete'
    : b.mode === 'free'
      ? 'Try the case together'
      : r.undo.length
        ? 'Undo with ' + r.undo.at(-1)
        : r.half
          ? 'Repeat ' + r.half
          : 'Next ' + lesson.moves[r.cursor]
  return { ...r, done, status, lesson }
}
export function change(b: Board, action: Action, lessons: Lesson[][] = courses): Board {
  if (action !== 'reset' && 'turn' in action) {
    const t = action.turn
    if (!isQuarterTurn(t)) throw Error('Invalid move')
    if (b.trail.length > 512) throw Error('Reset to continue practice')
    const next = { ...b, seq: b.seq + 1, trail: b.trail + (t.length === 1 ? t : t[0].toLowerCase()) }
    if (b.mode === 'follow' && next.trail.match(/DD$|dd$/)) {
      const review = project(b, lessons)
      if (restarts(review, review.lesson.moves, t)) return change(b, 'reset', lessons)
    }
    return next
  }
  return { ...b, ...(action === 'reset' ? {} : action), round: b.round + 1, seq: b.seq + 1, trail: '-' }
}
