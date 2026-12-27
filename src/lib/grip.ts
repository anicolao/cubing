import { cross, dot, faceColours, faces, normals } from './cube.ts'
import { positions } from './method.ts'

// The code names the two centre colours in the canonical URFDLB frame.
// Virtual exercises keep the authored directions and change the palette.
// Physical positions keep their colours, rotating the sticker slots instead.
export const defaultGrip = 'UF'
export function fronts(up: string) {
  const axis = normals[faces.indexOf(up)]
  return axis ? [...faces].filter((_, i) => !dot(axis, normals[i])) : []
}
export function validGrip(code: unknown): code is string {
  return typeof code === 'string' && code.length === 2 && fronts(code[0]).includes(code[1])
}
function createGrip(code: string) {
  if (!validGrip(code)) throw Error('Choose adjacent Up and Front colours.')
  const up = faces.indexOf(code[0]),
    front = faces.indexOf(code[1])
  const right = cross(normals[up], normals[front])
  const side = normals.findIndex((n) => dot(right, n) === 1)
  const palette = [up, side, front, ...[up, side, front].map((i) => (i + 3) % 6)]
  const view =
    code === defaultGrip
      ? undefined
      : positions(faces[palette[3]], faces[palette[4]]).map((_, i, p) => p.indexOf(i))
  const name = (i: number) => faceColours[palette[i]]
  const label = name(0) + ' up · ' + name(2) + ' front'
  const hold = name(0).toLowerCase() + ' up and ' + name(2).toLowerCase() + ' in front'
  const relative = (m: string) => faces[palette.indexOf(faces.indexOf(m[0]))] + m.slice(1)
  const absolute = (m: string) => faces[palette[faces.indexOf(m[0])]] + m.slice(1)
  const cue = (text: string) =>
    code === defaultGrip
      ? text
      : text
          .replace(/\b(yellow|orange|green|white|red|blue)\b/gi, (word) => {
            const colour = name(faceColours.findIndex((c) => c.toLowerCase() === word.toLowerCase()))
            return word[0] === word[0].toUpperCase() ? colour : colour.toLowerCase()
          })
          .replace(/\ba orange\b/g, 'an orange')
          .replace(/\ban (yellow|green|white|red|blue)\b/g, 'a $1')
  return { code, view, palette, name, label, hold, relative, absolute, cue }
}
export type Grip = ReturnType<typeof createGrip>
const grips = new Map<string, Grip>()
export function grip(code = defaultGrip) {
  const cached = grips.get(code)
  if (cached) return cached
  const value = createGrip(code)
  grips.set(code, value)
  return value
}

// y′ leaves U on top and brings the original F to the right.
export const yPrime = grip('UL')
export const demoNotation = ({ moves, rotated }: { moves: string[]; rotated?: boolean }) =>
  rotated ? "y' " + moves.map(yPrime.relative).join(' ') : moves.join(' ')
export const yPrimeTitle = (title: string) =>
  title.replace(/\bU[RFLB]\b/g, (slot) => 'U' + yPrime.relative(slot[1]))
    .replace(/\bFR\b/g, 'BR')
    .replace(/→ Right (Join|Insert)$/, '→ Back-right slot')
    .replace(/\bFront (Join|Insert|U2)\b/g, 'Back-right $1')
