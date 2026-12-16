import { courses, initialContent } from './lessons.ts'
import { faces, inverseTurn } from './cube.ts'
import source from './fridrich.json' with { type: 'json' }

// The diagrams have the cross on U. A half rotation about the diagonal
// through the FR edge keeps that slot visible and puts the cross on D.
const mapFace = (move: string, frame: string) => frame[faces.indexOf(move[0])] + move.slice(1)
export const crossDown = (alg: string) => alg.split(' ').map((t) => mapFace(t, 'DFRUBL'))
export const reflect = (moves: string[]) => moves.map((t) => inverseTurn(mapFace(t, 'UFRDBL')))

export const extraction = crossDown(source.extract).join(' ')
const group = (name: string) => courses[1].filter((c) => c.group === name)
export const numbered = group('Fridrich')
export const mirrors = group('Mirrors')
export const recognitionSet = initialContent.sets[5].cases
export const examples = group('Worked solves').map((c) => Object.assign(c, { route: c.route! }))
