<script lang="ts">
  import { Play, Pause, ChevronLeft, ChevronRight, SkipBack, SkipForward } from '@lucide/svelte'
  import { untrack } from 'svelte'
  import TurnPad from '../ui/TurnPad.svelte'
  import { apply, validPrefix } from '../cube.ts'
  import { playback } from '../ui/playback.svelte.ts'
  import CubeViewport from '../ui/CubeViewport.svelte'
  import { atMove, type Appearance } from '../focus.ts'
  import type { Snippet } from 'svelte'
  let {
    setup,
    answer,
    capture,
    children,
    appearance
  }: {
    setup: string[]
    answer: string[]
    capture?: 'setup' | 'answer'
    children?: Snippet
    appearance?: Appearance
  } = $props()
  const scramble = $derived(validPrefix(setup))
  const solution = $derived(validPrefix(answer))
  const start = $derived(apply(scramble))
  let building = $state(false)
  const moves = $derived(building ? scramble : solution)
  const player = playback((): { moves: string[]; position: number[] } => ({ moves, position }))
  const { state: controls, selectPhase } = player
  // Manual exploration is a temporary branch off the current playback position.
  let trial = $state.raw<string[] | null>(null)
  const anchor = $derived(apply(moves.slice(0, controls.cursor), building ? undefined : start))
  const position: number[] = $derived(trial ? apply(trial, anchor) : anchor)
  function step(at: number) {
    trial = null
    player.step(at)
  }
  function tryMoves(next: string[] | null) {
    player.stop()
    controls.motion = null
    trial = next
  }
  export function turn(token: string) {
    if (capture) return
    player.stop()
    controls.motion = { from: position, token }
    trial = [...(trial ?? []), token]
  }
  let tracks = $state<HTMLDivElement>()
  $effect(() => {
    controls.cursor
    const active = tracks?.querySelector<HTMLElement>('.turns .active')
    if (active?.parentElement) {
      const list = active.parentElement
      if (
        active.offsetTop < list.scrollTop ||
        active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight
      )
        list.scrollTop = active.offsetTop
    }
  })
  const signature = $derived([setup.join(' '), answer.join(' ')].join('|'))
  $effect(() => {
    signature
    const track = capture
    untrack(() =>
      jump(
        track === 'setup' || scramble.length !== setup.length,
        track === 'setup' ? scramble.length : track === 'answer' ? solution.length : 0
      )
    )
  })
  function jump(first: boolean, at: number, play = false) {
    trial = null
    building = first
    selectPhase(null, at, play)
  }
</script>

<div class="sequence" role="group" aria-label="Move preview">
  <CubeViewport
    appearance={atMove(appearance, building ? 0 : controls.cursor)}
    {player}
    {position}
    physical={false}
  >
    <div class="controls">
      <button aria-label="First position" disabled={!controls.cursor} onclick={() => step(0)}>
        <SkipBack size={15} />
      </button>
      <button
        aria-label="Previous turn"
        disabled={!controls.cursor}
        onclick={() => step(controls.cursor - 1)}
      >
        <ChevronLeft size={18} />
      </button>
      <button
        class="active"
        disabled={!moves.length}
        aria-label={controls.running ? 'Pause preview' : 'Play preview'}
        onclick={() => {
          trial = null
          player.play()
        }}
      >
        {#if controls.running}<Pause size={17} />{:else}<Play size={17} />{/if}
      </button>
      <button
        aria-label="Next turn"
        disabled={controls.cursor >= moves.length}
        onclick={() => step(controls.cursor + 1)}
      >
        <ChevronRight size={18} />
      </button>
      <button
        aria-label="Last position"
        disabled={controls.cursor >= moves.length}
        onclick={() => step(moves.length)}
      >
        <SkipForward size={15} />
      </button>
    </div>
    <span>{building ? 'Scramble' : 'Solution'} · {controls.cursor} / {moves.length}</span>
    {#if !capture}
      <div class="controls">
        {#if trial}
          <button disabled={!trial.length} onclick={() => tryMoves(trial!.slice(0, -1))}>
            Undo turn
          </button>
          <button onclick={() => tryMoves(null)}>Reset preview</button>
        {:else}
          <button class="link" onclick={() => tryMoves([])}>Try moves</button>
        {/if}
      </div>
      {#if trial}
        <TurnPad rows {turn} />
        <small aria-live="polite">
          {trial.join(' ') || 'Use your cube or the buttons. Edits stay unchanged.'}
        </small>
      {/if}
    {/if}
  </CubeViewport>
  <div class="tracks" bind:this={tracks}>
    {#each [setup, answer] as row, i}
      {@const first = i === 0}
      {@const label = first ? 'Scramble' : 'Solution'}
      {@const valid = first ? scramble : solution}
      {@const blocked = !first && scramble.length !== setup.length}
      <div class="track">
        <div class="line">
          <button
            class:active={building === first}
            onclick={() => jump(first, 0, !blocked && !!valid.length)}
            disabled={blocked || !valid.length}
            aria-label={'Play ' + label.toLowerCase()}
          >
            <Play size={13} />{label}
          </button>
          <button class="link" onclick={() => jump(first, 0)} disabled={blocked}>
            {first ? 'From solved' : 'Lesson start'}
          </button>
        </div>
        <div class="turns">
          {#each row as m, j}
            <button
              class:active={first === building && controls.cursor === j + 1}
              class:bad={j === valid.length}
              aria-label={label + ' move ' + (j + 1) + ' · ' + m}
              disabled={blocked || j >= valid.length}
              onclick={() => (first === building ? step(j + 1) : jump(first, j + 1))}
            >
              {m}
            </button>
          {:else}<small>No moves yet</small>{/each}
        </div>
        {#if row.length !== valid.length}<small class="bad">
            Check {label.toLowerCase()} move {valid.length + 1} “{row[valid.length]}”. Use face turns
            such as R, U′ or F2.
          </small>{/if}
      </div>
    {/each}
    {@render children?.()}
  </div>
</div>

<style>
  .sequence {
    display: grid;
    grid-template-columns: minmax(220px, 42%) minmax(0, 1fr);
    background: #111824;
    border: 1px solid var(--line);
    border-radius: 14px;
    container-type: inline-size;
  }
  .sequence :global(.visual:not(.expanded)) {
    padding: 10px;
    gap: 6px;
    border-radius: 14px;
  }
  .sequence :global(.visual:not(.expanded) .scene) {
    height: clamp(160px, 32cqw, 256px);
    margin-top: 36px;
  }
  .sequence :global(.topline) {
    left: 14px;
    right: 10px;
    top: 8px;
  }
  .tracks {
    min-width: 0;
    padding: 14px;
    display: grid;
    gap: 15px;
    align-content: center;
  }
  .sequence :global(.keys) {
    width: 100%;
    margin: 0 auto;
  }
  .sequence small {
    overflow-wrap: anywhere;
  }
  .track + .track {
    border-top: 1px solid var(--line);
    padding-top: 10px;
  }
  .controls,
  .line,
  .turns {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
  }
  .line {
    justify-content: space-between;
    margin-bottom: 6px;
  }
  button {
    padding: 7px 8px;
    font-size: 13px;
    border-radius: 7px;
    gap: 5px;
  }
  .controls button,
  .turns button {
    background: #253044;
    min-width: 32px;
    font: 600 14px var(--display);
  }
  .turns {
    position: relative;
    max-height: 155px;
    overflow: auto;
  }
  .controls button.active,
  .turns button.active {
    background: var(--mint);
    color: #10211c;
  }
  button:hover {
    background: #35415a;
  }
  span,
  small {
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
  }
  .bad {
    color: #ffac93;
    opacity: 1;
  }
  @media (max-width: 820px) {
    .sequence {
      grid-template-columns: minmax(0, 1fr);
    }
    .sequence :global(.visual:not(.expanded)) {
      border-right: none;
      border-bottom: 1px solid var(--line);
    }
  }
</style>
