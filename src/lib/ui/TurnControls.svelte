<script lang="ts">
  import type { Grip } from '../grip.ts'
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { Check, RotateCcw, ChevronLeft, ChevronRight, Play, Pause } from '@lucide/svelte'
  import TurnPad from './TurnPad.svelte'
  import type { Playback } from './playback.svelte.ts'
  import type { Review } from '../review.ts'
  import type { Device } from '../platform/native.ts'
  interface Props {
    player: Playback
    regrip?: Grip
    review?: Review
    moves: string[]
    guided: boolean
    free?: number
    device: Device | null
    restartReview: () => void
    turn: (token: string, time: number) => void
    disabled: boolean
  }
  let {
    player,
    review,
    regrip,
    moves,
    guided,
    device,
    restartReview,
    turn,
    disabled,
    free = 0
  }: Props = $props()
  const { play, step } = $derived(player)
  const { running, cursor } = $derived(player.state)
  const shown = (token: string) => regrip?.relative(token) ?? token
</script>

{#if review}
  <div class="review-controls">
    <div role="status" class:correction={review.undo.length > 0}>
      {#if review.undo.length}
        Undo with <strong>{shown(review.undo.at(-1)!)}</strong>
      {:else if review.half}
        Repeat <strong>{shown(review.half)}</strong> to finish {shown(moves[review.cursor])}
      {:else if review.cursor === moves.length}
        <Check size={17} /> Sequence complete
      {:else}
        Next <strong>{shown(moves[review.cursor])}</strong>
      {/if}
    </div>
    <button class="outline" onclick={restartReview}>
      <RotateCcw size={15} /> Reset to start
    </button>
  </div>
{/if}
{#if guided}
  <div class="transport">
    <button title="Restart demonstration" onclick={() => step(0)}>
      <RotateCcw size={17} />
    </button>
    <button title="Previous move" disabled={!cursor} onclick={() => step(cursor - 1)}>
      <ChevronLeft />
    </button>
    <button class="play" title={running ? 'Pause' : 'Play moves'} onclick={play}>
      {#if running}<Pause size={17} fill="currentColor" />{:else}<Play
          size={17}
          fill="currentColor"
        />{/if}
    </button>
    <button title="Next move" disabled={cursor === moves.length} onclick={() => step(cursor + 1)}>
      <ChevronRight />
    </button>
    <span>{Math.max(0, cursor - free)} / {moves.length - free}</span>
  </div>
{:else if !review || !device}
  {#if device}
    <div class="entry"><small>{device.name} · {regrip ? facing().name(0) + ' up · ' + facing().name(4) + ' front' : facing().label}</small></div>
  {:else}
    <TurnPad {turn} {disabled} />
  {/if}
{/if}
