import { camera, dot, hiddenFaces, normals, stickers, type Vec } from './cube.ts'

type View = ReturnType<typeof camera>
type Point = [number, number]
const half = 1.5
const tau = Math.PI * 2

// Place mirrors along the projected outward normals. When the camera is
// face-on, the opposite face has no clear direction. Give it space between
// the side mirrors instead of drawing it over the cube.
export function mirrorLayout(view: View) {
  const { right, down, eye } = view
  const hidden = hiddenFaces(eye)
  const scale = hidden.length === 3 ? 0.76 : hidden.length === 4 ? 0.64 : 0.54
  const directions = hidden.map((face) => {
    const n = normals[face]
    return { face, angle: Math.atan2(dot(n, down), dot(n, right)) }
  })
  if (directions.length > 3) {
    const ordered = [...directions].sort((a, b) => a.angle - b.angle)
    // Even angular spacing prevents neighbouring edge-on mirrors overlapping.
    const offset =
      ordered.reduce((sum, d, i) => sum + d.angle - (i * tau) / ordered.length, 0) / ordered.length
    ordered.forEach((d, i) => (d.angle = offset + (i * tau) / ordered.length))
  }
  const mirrors = directions.map(({ face, angle }) => {
    const { normal: n, right: u, down: v } = stickers[face * 9]
    const depth = dot(n, eye)
    const x = dot(n, right),
      y = dot(n, down)
    const length = Math.hypot(x, y)
    // Project the back of the face, preserving the mirror reversal. Tilt
    // grazing mirrors towards the viewer so they never collapse to a line.
    function basis(axis: Vec): Point {
      const px = dot(axis, right),
        py = dot(axis, down)
      if (length < 1e-6) return [scale * px, scale * py]
      const correction = ((Math.max(0.55, -depth) + depth) * dot(axis, eye)) / (length * length)
      return [scale * (px + x * correction), scale * (py + y * correction)]
    }
    const [a, b] = basis(u),
      [c, d] = basis(v)
    const dx = Math.cos(angle),
      dy = Math.sin(angle)
    const extent = (x: number, y: number) => Math.abs(x * dx + y * dy)
    const edge = normals
      .slice(0, 3)
      .reduce((sum, axis) => sum + extent(dot(axis, right), dot(axis, down)), 0)
    const distance = half * (edge + extent(a, b) + extent(c, d)) + 0.2
    const cx = dx * distance,
      cy = dy * distance
    const corners = [-1, 1].flatMap((i) =>
      [-1, 1].map((j) => [cx + half * (i * a + j * c), cy + half * (i * b + j * d)])
    )
    return { face, matrix: [a, b, c, d, cx, cy], corners }
  })
  const points = mirrors.flatMap((m) => m.corners)
  const bounds = [0, 1].map((i) => {
    const coords = points.map((p) => p[i])
    return [Math.min(-2.65, ...coords) - 0.14, Math.max(2.65, ...coords) + 0.14]
  })
  const [[left, r], [top, bottom]] = bounds
  return { mirrors, viewBox: [left, top, r - left, bottom - top].join(' ') }
}
