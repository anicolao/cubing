import { inverseTurn, move } from './cube.ts'

export function newReview(start: number[]) {
  return {
    start,
    state: start,
    cursor: 0,
    half: '',
    undo: [] as string[],
    lastDown: ''
  }
}

export type Review = ReturnType<typeof newReview>

// D2 restarts a review except when completing a written D2 in a worked solve.
export function restarts(review: Review, moves: string[], token: string) {
  return (
    token === review.lastDown &&
    !(moves[review.cursor] === 'D2' && review.half === token && !review.undo.length)
  )
}

// Unlike a timed drill, completing a review means following the exact sequence.
export function reviewTurn(review: Review, moves: string[], token: string, allowRestart = true): Review {
  const expected = moves[review.cursor]
  if (allowRestart && restarts(review, moves, token)) return newReview(review.start)
  const lastDown = token[0] === 'D' ? token : ''
  if (!expected) return { ...review, lastDown }

  const next = { ...review, lastDown, state: move(review.state, token) }
  if (review.undo.length) {
    if (token === review.undo.at(-1)) return { ...next, undo: review.undo.slice(0, -1) }
  } else if (expected.endsWith('2') && token[0] === expected[0]) {
    if (!review.half) return { ...next, half: token }
    // Reversing the first quarter turn cancels the partial move.
    return { ...next, half: '', lastDown: '', cursor: review.cursor + Number(token === review.half) }
  } else if (token === expected) {
    return { ...next, cursor: review.cursor + 1, lastDown: '' }
  }

  return { ...next, undo: [...review.undo, inverseTurn(token)] }
}
