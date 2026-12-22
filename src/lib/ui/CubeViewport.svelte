<script lang="ts">
  import type { Snippet } from 'svelte'
  import { ArrowLeft, RotateCcw, Maximize2, Minimize2, EyeOff, Eye, Move3d } from '@lucide/svelte'
  import Cube from './Cube.svelte'
  import { viewState, viewTurn, type Breakdown } from '../phase.ts'
  import type { Appearance } from '../focus.ts'
  import type { Playback } from './playback.svelte.ts'
  interface Props {
    player: Playback
    position: number[]
    appearance?: Appearance
    physical: boolean
    physicalView?: number[]
    lessonView?: number[]
    replayAnalysis?: Breakdown
    children: Snippet
  }
  let { player, position, appearance, physical, physicalView, lessonView, replayAnalysis, children }: Props =
    $props()
  const { state, phase, home, selectPhase } = $derived(player)
  const { pitch, yaw, cursor, showAll, expanded, motion } = $derived(state)
  function rotate(dx: number, dy: number) {
    state.yaw += dx * 0.5
    state.pitch = Math.max(-89, Math.min(89, pitch + dy * 0.5))
  }
  function sharedCamera(scene: HTMLElement) {
    const drag = (e: Event) => {
      const [dx, dy] = (e as CustomEvent<[number, number]>).detail
      rotate(dx, dy)
    }
    scene.addEventListener('cube-rotate', drag)
    return { destroy: () => scene.removeEventListener('cube-rotate', drag) }
  }
  let drag: { x: number; y: number } | null = null
  const grip = $derived(
    (phase ? replayAnalysis?.rows[phase.index] : replayAnalysis?.rows.find((row) => cursor <= row.end))
      ?.view ?? physicalView ?? lessonView
  )
  const displayedMotion = $derived(
    motion && grip ? { from: viewState(motion.from, grip), token: viewTurn(motion.token, grip) } : motion
  )
</script>

<svelte:window
  onpointerup={() => (drag = null)}
  onpointermove={(e) => {
    if (drag) {
      rotate(e.clientX - drag.x, e.clientY - drag.y)
      drag = { x: e.clientX, y: e.clientY }
    }
  }}
/>
<div bind:this={state.visual} class="visual" class:expanded>
  <div class="topline">
    {#if phase}
      <button class="label full-solve" onclick={() => selectPhase(null)}>
        <ArrowLeft size={15} /> Full solve
      </button>
    {:else}
      <span class="label"><i></i>{physical ? 'Physical cube' : 'Virtual cube'}</span>{/if}
    <div class="cluster">
      <button title="Reset view" onclick={home}><RotateCcw size={17} /></button><button
        title={expanded ? 'Exit full screen' : 'Full screen'}
        onclick={() => (state.expanded = !expanded)}
      >
        {#if expanded}<Minimize2 size={17} />{:else}<Maximize2 size={17} />{/if}
      </button>
    </div>
  </div>
  <div
    class="scene"
    use:sharedCamera
    role="application"
    aria-label="Drag to rotate the cube"
    onpointerdown={(e) => (drag = { x: e.clientX, y: e.clientY })}
  >
    <Cube
      state={viewState(position, grip)}
      palette={physical || physicalView ? [0, 1, 2, 3, 4, 5] : undefined}
      focus={phase ? (showAll ? undefined : phase.focus) : appearance?.focus}
      background={phase ? undefined : appearance?.background}
      {yaw}
      {pitch}
      motion={displayedMotion}
    />
  </div>
  {#if phase}
    <div class="phase-caption" class:suggested={phase.suggested}>
      <b>{phase.name} · {phase.suggested ? 'Suggested' : 'Yours'}</b>
      <button aria-pressed={!showAll} onclick={() => (state.showAll = !showAll)}>
        {#if showAll}<EyeOff size={15} />{:else}<Eye size={15} />{/if} Focus pieces
      </button>
    </div>
  {:else}
    <div class="under"><Move3d size={16} /> Drag to rotate</div>
  {/if}
  {@render children()}
</div>
