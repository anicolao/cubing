<script lang="ts">
  import { stickers, colors, dot, cross, rotate, add, normals, faces, type Vec } from './cube.ts'
  import { onDestroy } from 'svelte'
  let {
    state: tiles,
    yaw = 34,
    pitch = 26,
    motion = null
  }: {
    state: number[]
    yaw?: number
    pitch?: number
    motion?: { from: number[]; token: string } | null
  } = $props()
  let progress = $state(1)
  let frame = 0
  $effect(() => {
    if (!motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      progress = 1
      return
    }
    const start = performance.now()
    progress = 0
    function tick(t: number) {
      progress = Math.min(1, Math.max(0, (t - start) / 240))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  })
  onDestroy(() => cancelAnimationFrame(frame))
  function project() {
    const a = (yaw * Math.PI) / 180,
      b = (pitch * Math.PI) / 180
    const right: Vec = [Math.cos(a), 0, -Math.sin(a)]
    const eye: Vec = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
    const down = cross(right, eye)
    const project2 = (v: Vec) => [dot(v, right), dot(v, down)]
    const active = motion && progress < 1 ? motion : null
    const axis = active ? normals[faces.indexOf(active.token[0])] : normals[0]
    const angle =
      (-Math.PI / 2) *
      (active?.token[1] === '2' ? 2 : active?.token[1] === "'" ? -1 : 1) *
      progress *
      progress *
      (3 - 2 * progress)
    return stickers
      .flatMap(({ pos, normal, right: r, down: d }, i) => {
        const turn = (v: Vec) => (active && dot(pos, axis) === 1 ? rotate(v, axis, angle) : v)
        const n = turn(normal)
        if (dot(n, eye) < 0.0001) return []
        const c = turn(add(pos, normal, 0.5))
        const transform =
          'matrix(' + [...project2(turn(r)), ...project2(turn(d)), ...project2(c)].join(' ') + ')'
        return [
          {
            transform,
            z: dot(c, eye),
            color: colors[(active?.from ?? tiles)[i]],
            shade: (1 - n[1]) * 0.045 + Math.max(n[0], 0) * 0.06
          }
        ]
      })
      .sort((a, b) => a.z - b.z)
  }
</script>

<svg viewBox="-2.65 -2.65 5.3 5.3" aria-label="Virtual cube" role="img" data-state={tiles.join('')}>
  {#each project() as tile}
    <g transform={tile.transform}>
      <rect
        x="-.51"
        y="-.51"
        width="1.02"
        height="1.02"
        rx=".075"
        stroke="#0a0e18"
        stroke-width=".044"
        fill="#0a0e18"
      />
      <rect x="-.455" y="-.455" width=".91" height=".91" rx=".12" fill={tile.color} />
      <rect x="-.455" y="-.455" width=".91" height=".91" rx=".12" fill="#080e1d" opacity={tile.shade} />
      <path
        d="M-.42 .3 V-.3 Q-.42 -.42 -.3 -.42 H.31"
        fill="none"
        stroke="white"
        stroke-opacity=".27"
        stroke-width=".025"
      />
    </g>
  {/each}
</svg>

<style>
  svg {
    width: 100%;
    height: 100%;
    display: block;
    filter: drop-shadow(0 16px 16px #04071170);
  }
</style>
