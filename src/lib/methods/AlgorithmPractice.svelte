<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { untrack } from 'svelte'
  import { apply, move, reached } from '../cube.ts'
  import { newReview, reviewTurn } from '../review.ts'
  import { playback } from '../ui/playback.svelte.ts'
  import CubeViewport from '../ui/CubeViewport.svelte'
  import TurnPad from '../ui/TurnPad.svelte'
  import { openSlots, type Appearance } from '../focus.ts'
  let {
    f2l,
    setup,
    answer,
    appearance,
    retry,
    close
  }: {
    f2l: boolean
    setup: string[]
    answer: string[]
    appearance: Appearance
    retry: () => void
    close: () => void
  } = $props()
  let review = $state.raw(newReview(apply(untrack(() => setup))))
  const player = playback(() => ({ moves: answer, position: review.state }))
  let free = $state(false)
  const done = $derived(free ? reached(review.state, 'pair') : review.cursor === answer.length)
  let hints = $state(false)
  function restart() {
    player.state.motion = null
    review = newReview(apply(setup))
    retry()
  }
  export function turn(token: string) {
    if (done) return
    player.state.motion = { from: review.state, token }
    review = free
      ? { ...review, state: move(review.state, token) }
      : reviewTurn(review, answer, token, false)
  }
</script>

<div class="drill">
  <CubeViewport {player} position={review.state} {appearance} physical={false}>
    <div role="status">
      {#if done}Solved!
      {:else if free}To finish · {openSlots(review.state).join(' · ')}
      {:else if review.undo.length}Undo with {review.undo.at(-1)}
      {:else if review.half}Repeat {review.half}
      {:else}{review.cursor} / {answer.length} moves{/if}
    </div>
  </CubeViewport>
  <div class="tools">
    {#if f2l}
      <div class="toggle" role="group" aria-label="Practice goal">
        <button
          class:active={!free}
          aria-pressed={!free}
          onclick={() => {
            free = false
            restart()
          }}
        >
          Exact moves
        </button>
        <button
          class:active={free}
          aria-pressed={free}
          onclick={() => {
            free = true
            restart()
          }}
        >
          Any solution
        </button>
      </div>
    {/if}
    <p>
      {#if free}Insert the pair your way. Restore the cross and all four slots, including hidden pieces.
      {:else}Follow the algorithm with your connected cube or the buttons.{/if} Keep {facing().hold}.
    </p>
    <TurnPad rows {turn} disabled={done} />
    <button class="link" onclick={() => (hints = !hints)}>
      {hints ? 'Hide solution' : 'Show solution'}
    </button>
    {#if hints}<p>{answer.join(' ')}</p>{/if}
    <div class="buttons">
      <button class="outline" onclick={close}>Back to preview</button>
      <button class="primary" onclick={restart}>Try again</button>
    </div>
  </div>
</div>

<style>
  .drill {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border: 1px solid var(--line);
    border-radius: 14px;
    overflow: hidden;
  }
  .drill :global(.visual:not(.expanded) .scene) {
    height: 235px;
  }
  .tools {
    padding: 12px;
    align-self: center;
  }
  p {
    margin: 0 0 7px;
    font-size: 13px;
  }
  .buttons {
    display: flex;
    gap: 6px;
  }
  .buttons button {
    padding: 6px;
    font-size: 12px;
  }
  [role='status'] {
    color: var(--mint);
    font-weight: 600;
  }
  @media (max-width: 900px) {
    .drill {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
