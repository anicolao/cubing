// Plan in the robot's frame. A handoff is an exact cube state, not a
// count of how many turns of the original scramble happened to be usable.
import { claws } from './robotHealth.ts'
import { apply, cross, faces, inverse, move, normals, ganTurn } from './cube.ts'

import { labels, corners, edges, cs, es, cubies, build } from './twoPhase.ts'
import { quarters as expand } from './sequence.ts'
export type Plan = { target: string[]; motors: string[]; manual: string[] }
const quarters = [...faces].flatMap((f) => [f, f + "'"])
const same = (a: number[], b: number[]) => a.every((v, i) => v === b[i])
// Choose a frame with the most working motors on U/D and fewest on F/B.
// Rotating the labels preserves clockwise turns. F/B are the only moves
// that flip edges in these cubie coordinates.
function frame(enabled: string) {
  const axes = [0, 1, 2].map((i) =>
    [i, i + 3].sort((a, b) => Number(enabled.includes(faces[b])) - Number(enabled.includes(faces[a])))
  )
  const count = (axis: number[]) => axis.filter((i) => enabled.includes(faces[i])).length
  const [[u, d], [r, l]] = axes.sort((a, b) => count(b) - count(a))
  const front = cross(normals[d], normals[r])
  const f = normals.findIndex((n) => same(n, front))
  return [u, r, f, d, l, (f + 3) % 6].map((i) => faces[i]).join('')
}
function translate(turns: string[], from: string, to: string) {
  return turns.map((m) => to[from.indexOf(m[0])] + m.slice(1))
}

const reverseSteps = quarters.map((token) => {
  const p = move(labels, token)
  const { e } = cubies(p)
  return { dest: move(labels, inverse([token])[0]), e }
})

// A working face moves every cubie that touches it. The remaining pieces
// must be home at handoff. With no F/B, edge orientation must also be solved.
// BFS from the requested target over these invariants only. Losing track of
// other stickers here is safe because the motor solver checks the full state.
function backward(target: number[], enabled: string) {
  const trackFlip = !/[FB]/.test(enabled)
  const fixed = [...corners, ...edges].flatMap((name, i) => {
    if ([...name].some((f) => enabled.includes(f))) return []
    return [(i < 8 ? cs[i] : es[i - 8])[0]]
  })
  const mask = (flips: number[]) => flips.reduce((n, v, i) => n | (v << i), 0)
  const home = fixed.reduce((n, j) => n * 54 + j, 0)
  const begin = fixed.reduce(
    (n, j) => n * 54 + target.indexOf(j),
    trackFlip ? mask(cubies(target).e.twist) : 0
  )
  if (begin === home) return []
  const keys = [begin],
    parents = [-1],
    steps = [-1]
  const seen = new Set(keys)
  const positions = Array<number>(fixed.length)
  for (let i = 0; i < keys.length; i++) {
    let flip = keys[i]
    for (let k = fixed.length - 1; k >= 0; k--) {
      positions[k] = flip % 54
      flip = Math.floor(flip / 54)
    }
    for (let j = 0; j < reverseSteps.length; j++) {
      const { dest, e } = reverseSteps[j]
      let next = 0
      if (trackFlip) for (let k = 0; k < 12; k++) next |= (((flip >> e.from[k]) & 1) ^ e.twist[k]) << k
      for (const pos of positions) next = next * 54 + dest[pos]
      if (next === home) {
        const manual = [inverse([quarters[j]])[0]]
        for (let k = i; k > 0; k = parents[k]) manual.push(inverse([quarters[steps[k]]])[0])
        return manual
      }
      if (seen.has(next)) continue
      keys.push(next)
      parents.push(i)
      steps.push(j)
      seen.add(next)
    }
  }
  throw Error('Unreachable handoff')
}

let cache: { enabled: string; solve: ReturnType<typeof build> } | undefined

// With fewer than three claws, keep a guaranteed exact split and search
// backwards for a better join to the small forward orbit.
function limited(target: string[], enabled: string) {
  const first = target.findIndex((t) => !enabled.includes(t[0]))
  const cut = first < 0 ? target.length : first
  let best = { motors: target.slice(0, cut), manual: target.slice(cut) }
  if (!enabled || enabled.length > 2 || !best.manual.length) return best
  const key = (p: number[]) => String.fromCharCode(...p)
  const forward = new Map<string, string[]>([[key(labels), []]])
  const allowed = quarters.filter((t) => enabled.includes(t[0]))
  for (const [k, path] of forward) {
    if (path.length >= 9) break
    const p = Array.from(k, (s) => s.charCodeAt(0))
    for (const t of allowed) {
      const next = key(move(p, t))
      if (!forward.has(next)) forward.set(next, [...path, t])
    }
  }
  // Walk back along the original scramble. At each prefix try up to four
  // extra backward moves to join a known forward state.
  for (let n = target.length; n > cut; n--) {
    const depth = Math.min(4, best.manual.length - target.length + n - 1)
    if (depth < 0) break
    const queue = [{ p: apply(target.slice(0, n), labels), path: [] as string[] }]
    const seen = new Set<string>()
    for (const { p, path } of queue) {
      const k = key(p)
      if (seen.has(k)) continue
      seen.add(k)
      const motors = forward.get(k)
      if (motors) {
        best = { motors, manual: [...inverse(path), ...target.slice(n)] }
        break
      }
      if (path.length < depth)
        for (const t of quarters) queue.push({ p: move(p, t), path: [...path, t] })
    }
  }
  return best
}

export function plan(target: string[], enabled: string): Plan {
  if (
    !target.length ||
    target.some((t) => !quarters.includes(t)) ||
    [...enabled].some((f) => !claws.includes(f)) ||
    new Set(enabled).size !== enabled.length
  )
    throw Error('Invalid scramble or motor selection')
  const basis = frame(enabled)
  const available = [...faces].filter((_, i) => enabled.includes(basis[i])).join('')
  const rotated = translate(target, basis, faces)
  const finish = (motors: string[], manual: string[]) => {
    if (
      !same(apply([...motors, ...manual], labels), apply(target, labels)) ||
      motors.some((t) => !enabled.includes(t[0]))
    )
      throw Error('Robot plan did not reproduce the requested scramble')
    return { target, motors, manual }
  }
  if (target.every((t) => enabled.includes(t[0]))) return finish(target, [])
  if (enabled.length >= 3) {
    const manual = backward(apply(rotated, labels), available)
    // Prefer the original route when it already attains the lower bound.
    const cut = target.length - manual.length
    if (target.slice(0, cut).every((m) => enabled.includes(m[0])))
      return finish(target.slice(0, cut), target.slice(cut))
    const handoff = [...rotated, ...inverse(manual)]
    if (cache?.enabled !== available) cache = { enabled: available, solve: build(available) }
    const route = cache.solve(apply(inverse(handoff), labels))
    const motors = route && expand(route)
    if (motors && motors.length <= 80)
      return finish(translate(motors, faces, basis), translate(manual, faces, basis))
  }
  const fallback = limited(target, enabled)
  return finish(fallback.motors, fallback.manual)
}

// A scramble is in the app's fixed colour frame. Invert the measured
// motor -> GAN mapping before restricting the available faces.
export function mountedPlan(target: string[], enabled: string, mount: string) {
  if (mount.length !== 6 || ![...faces].every((f) => mount.includes(f))) throw Error('Invalid mount')
  return plan(translate(target.map(ganTurn), mount, faces), enabled)
}
