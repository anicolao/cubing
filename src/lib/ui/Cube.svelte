<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import {
    stickers,
    colors,
    faceColours,
    dot,
    camera,
    faceNames,
    rotate,
    add,
    normals,
    faces,
    type Vec
  } from '../cube.ts'
  import { paint } from '../focus.ts'
  import { mirrorLayout } from '../mirrors.ts'
  import { visibleTiles } from '../phase.ts'
  import { onDestroy } from 'svelte'
  const clip = $props.id()
  interface Props {
    palette?: number[]
    state: number[]
    thumbnail?: boolean
    focus?: Set<number>
    background?: number[]
    yaw?: number
    pitch?: number
    motion?: { from: number[]; token: string } | null
  }
  let {
    state: raw,
    palette = undefined,
    thumbnail = false,
    background,
    focus,
    yaw = 45,
    pitch = 30,
    motion = null
  }: Props = $props()
  const pigments = $derived(palette ?? facing().palette)
  const tiles = $derived(paint(raw, background))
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
  const view = $derived(camera(yaw, pitch))
  const layout = $derived(thumbnail ? { mirrors: [], viewBox: '-2.28 -2.5 4.56 5' } : mirrorLayout(view))
  const colorNames = faceColours.map((name) => name.toLowerCase())
  const source = $derived(motion && progress < 1 ? paint(motion.from, background) : tiles)
  const visible = $derived(focus ? visibleTiles(source, focus) : null)
  const grey = '#505d70'
  const geometry = $derived.by(() => {
    const active = motion && progress < 1 ? motion : null
    const axis = active ? normals[faces.indexOf(active.token[0])] : normals[0]
    const angle =
      (-Math.PI / 2) *
      (active?.token[1] === '2' ? 2 : active?.token[1] === "'" ? -1 : 1) *
      progress *
      progress *
      (3 - 2 * progress)
    return stickers.map(({ pos, normal, right, down }, i) => {
      const turn = (v: Vec) => (active && dot(pos, axis) === 1 ? rotate(v, axis, angle) : v)
      return {
        center: turn(add(pos, normal, 0.5)),
        normal: turn(normal),
        right: turn(right),
        down: turn(down),
        color: visible && !visible[i] ? grey : colors[pigments[source[i]]]
      }
    })
  })

  // The main view and all mirrors use the same animated sticker geometry.
  // Clip the reflected face to its frame as stickers enter or leave a layer.
  function project({ right, down, eye }: ReturnType<typeof camera>, mirror = false) {
    const project2 = (v: Vec) => [dot(v, right), dot(v, down)]
    return geometry
      .flatMap(({ center, normal, right: r, down: d, color }) => {
        if (dot(normal, eye) < 0.0001) return []
        const transform =
          'matrix(' + [...project2(r), ...project2(d), ...project2(center)].join(' ') + ')'
        return [
          {
            transform,
            z: dot(center, eye),
            color,
            shade: mirror ? 0 : (1 - normal[1]) * 0.045 + Math.max(normal[0], 0) * 0.06
          }
        ]
      })
      .sort((a, b) => a.z - b.z)
  }
</script>

{#snippet surface(tileset: ReturnType<typeof project>, mirror: boolean)}
  {#each tileset as tile}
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
      <rect
        class="sticker"
        class:muted={tile.color === grey}
        x="-.455"
        y="-.455"
        width=".91"
        height=".91"
        rx=".12"
        fill={tile.color}
      />
      {#if !mirror}
        <rect
          x="-.455"
          y="-.455"
          width=".91"
          height=".91"
          rx=".12"
          fill="#080e1d"
          opacity={tile.shade}
        />
      {/if}
      <path
        d="M-.42 .3 V-.3 Q-.42 -.42 -.3 -.42 H.31"
        fill="none"
        stroke="white"
        stroke-opacity=".27"
        stroke-width=".025"
      />
    </g>
  {/each}
{/snippet}

<svg
  viewBox={layout.viewBox}
  aria-label={thumbnail ? 'Starting cube' : 'Virtual cube with mirrored faces'}
  data-thumbnail={thumbnail ? '1' : undefined}
  role="group"
  data-palette={pigments.join('')}
  data-state={tiles.join('')}
  data-yaw={yaw}
  data-pitch={pitch}
  data-focus={focus ? [...focus].join(',') : undefined}
  data-motion={motion ? paint(motion.from, background).join('') + motion.token : undefined}
>
  <defs>
    <clipPath id={clip}><rect x="-1.5" y="-1.5" width="3" height="3" rx=".13" /></clipPath>
  </defs>
  {#each layout.mirrors as mirror (mirror.face)}
    {@const face = mirror.face}
    {@const { right, down, normal } = stickers[face * 9]}
    <g
      transform={'matrix(' + mirror.matrix.join(' ') + ')'}
      data-face={faces[face]}
      role="img"
      aria-label={faceNames[face] +
        ' mirror. Face colours, viewed directly: ' +
        source
          .slice(face * 9, face * 9 + 9)
          .map((c, i) => (visible && !visible[face * 9 + i] ? 'grey' : colorNames[pigments[c]]))
          .join(', ')}
    >
      <rect
        x="-1.55"
        y="-1.55"
        width="3.1"
        height="3.1"
        rx=".18"
        fill="#0a0e18"
        stroke="#829bb4"
        stroke-width=".032"
      />
      <g clip-path={'url(#' + clip + ')'} opacity=".9">
        {@render surface(project({ right, down, eye: normal }, true), true)}
      </g>
    </g>
  {/each}
  {@render surface(project(view), false)}
</svg>

<style>
  svg {
    width: 100%;
    height: 100%;
    display: block;
    filter: drop-shadow(0 8px 10px #04071155);
  }
  svg[data-thumbnail] {
    overflow: visible;
  }
</style>
