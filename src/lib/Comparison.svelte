<script module lang="ts">
  // Only completed searches return their worker to the pool. Closing an
  // active search stops its synchronous work without waiting for a message.
  let idle: Worker | undefined
</script>

<script lang="ts">
  import { onMount } from 'svelte'
  import { ChevronLeft, ChevronRight, RotateCcw } from '@lucide/svelte'
  import { allowedMoves, allMoves, type Search } from './method.ts'
  import { apply } from './cube.ts'
  import type { Comparison } from './optimizer.ts'
  import Cube from './Cube.svelte'
  let { request }: { request: Search } = $props()
  let outcome = $state.raw<Comparison | null>()
  let depth = $state(0)
  let mine = $state(false)
  let cursor = $state(0)
  const route = $derived((mine ? outcome?.original : outcome?.alternative) ?? [])
  const time = (n: number) => (n / 1000).toFixed(2) + ' s'
  function select(original: boolean, step: number) {
    mine = original
    cursor = step
  }
  onMount(() => {
    let worker: Worker | undefined
    function stop() {
      worker?.terminate()
      worker = undefined
    }
    try {
      worker = idle ?? new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' })
      idle = undefined
      worker.onmessage = (e: MessageEvent<Comparison | null | number>) => {
        if (!worker) return
        if (typeof e.data === 'number') {
          depth = e.data
          return
        }
        outcome = e.data
        mine = !e.data?.alternative
        if (!e.data) return stop()
        worker.onmessage = null
        worker.onerror = null
        idle?.terminate()
        idle = worker
        worker = undefined
      }
      worker.onerror = () => {
        outcome = null
        stop()
      }
      worker.postMessage(request)
    } catch {
      stop()
      outcome = null
    }
    return stop
  })
</script>

{#snippet line(title: string, tokens: string[], duration: string, original: boolean)}
  <div class="line">
    <div class="summary">
      <b>{title}</b><span>{tokens.length} {tokens.length === 1 ? 'move' : 'moves'} · {duration}</span>
    </div>
    <div class="tokens">
      {#each tokens as token, i}
        <button
          aria-label={title + ' move ' + (i + 1) + ' ' + token}
          aria-pressed={mine === original && cursor === i + 1}
          onclick={() => select(original, i + 1)}
        >
          {token}
        </button>
      {/each}
    </div>
  </div>
{/snippet}
{#if outcome === undefined}
  <p role="status">Searching allowed moves…{depth > 0 ? ' Checked through ' + depth + ' moves.' : ''}</p>
{:else if !outcome}
  <p role="alert">Couldn’t run the move search on this device.</p>
{:else}
  {@const alt = outcome.alternative}
  {@const ms = outcome.estimate}
  {#if alt}
    {@const diff = outcome.original.length - alt.length}
    <div class="gain">
      {diff === 0
        ? 'Same move count'
        : Math.abs(diff) + (diff > 0 ? ' fewer' : ' more') + (Math.abs(diff) === 1 ? ' move' : ' moves')}
      {#if ms !== null}
        {@const saving = request.ms - ms}
        · {saving === 0
          ? 'Same estimated time'
          : 'Est. ' +
            time(Math.abs(saving)) +
            (saving > 0 ? ' saved' : ' slower') +
            ' (' +
            Math.round((100 * Math.abs(saving)) / request.ms) +
            '%)'}
      {/if}
    </div>
  {/if}
  {@render line('Your moves', outcome.original, time(request.ms), true)}
  {#if alt}
    {@render line('Shortest', alt, ms === null ? 'No timing estimate' : 'Est. ' + time(ms), false)}
  {:else if outcome.status === 'unreachable'}
    <p>This target can’t be reached with the allowed moves.</p>
  {:else}
    <p>Search limit reached. No solution in {outcome.depth} moves or fewer.</p>
  {/if}
  {#if outcome.outside.length}<p>Outside this stage’s move set · {outcome.outside.join(' ')}</p>{/if}
  <div class="preview">
    <div class="cube"><Cube state={apply(route.slice(0, cursor), request.start)} /></div>
    <div class="controls">
      <div class="switch">
        <button aria-pressed={mine} onclick={() => select(true, 0)}>Yours</button>
        {#if alt}<button aria-pressed={!mine} onclick={() => select(false, 0)}>Suggested</button>{/if}
      </div>
      <div class="steps">
        <button title="Restart sequence" onclick={() => (cursor = 0)}><RotateCcw size={16} /></button>
        <button title="Previous move" disabled={!cursor} onclick={() => cursor--}>
          <ChevronLeft size={19} />
        </button>
        <span>{cursor} / {route.length}</span>
        <button title="Next move" disabled={cursor === route.length} onclick={() => cursor++}>
          <ChevronRight size={19} />
        </button>
      </div>
    </div>
  </div>
  <p>
    Allowed · {(request.goal.allowed ?? allMoves) === allMoves
      ? 'All face turns'
      : allowedMoves(request.goal).join(' ')}. Half turns count once. Only the stage target needs to
    match.
  </p>
  {#if ms !== null}
    <p>
      Based on {outcome.samples} recorded turn intervals. Estimates use your typical speed for each turn and
      turn pair, scaled to this split.
    </p>
  {:else if alt}
    <p>There isn’t enough timing data for this split.</p>
  {/if}
{/if}

<style>
  .gain {
    margin-top: 16px;
    padding: 12px;
    border-radius: 10px;
    background: #19312f;
    color: var(--mint);
    font-weight: 650;
  }
  .line {
    margin: 16px 0;
  }
  .summary,
  .tokens,
  .preview,
  .switch,
  .steps {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .summary {
    justify-content: space-between;
    margin-bottom: 7px;
  }
  .summary span,
  .steps span {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .tokens button,
  .controls button {
    background: #242f40;
    min-width: 32px;
    height: 32px;
    border-radius: 7px;
  }
  .tokens button {
    font: 600 15px monospace;
  }
  button[aria-pressed='true'] {
    color: var(--mint);
    background: #19312f;
    box-shadow: inset 0 0 0 1px #31735e;
  }
  .preview {
    background: #101722;
    border-radius: 14px;
    justify-content: space-evenly;
    padding: 8px;
  }
  .cube {
    width: 215px;
    height: 190px;
  }
  .switch,
  .steps {
    justify-content: center;
    margin: 8px 0;
  }
  .switch button {
    font-size: 13px;
    padding: 0 12px;
  }
  .steps span {
    min-width: 55px;
    text-align: center;
  }
  p {
    margin: 10px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
</style>
