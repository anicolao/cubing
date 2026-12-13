<script lang="ts">
  import { faces } from './cube.ts'
  import {
    analyseInFrame,
    startsWithBlock,
    frameChoices,
    faceColours,
    splitSearch,
    type Search,
    type Method
  } from './method.ts'
  import type { Turn } from './session.ts'
  let {
    method,
    physical,
    compare,
    choice = $bindable(),
    start,
    turns,
    jump,
    cursor
  }: {
    method: Method
    physical: boolean
    compare: (r: Search) => void
    choice: string
    start: number[]
    turns: Turn[]
    jump?: (n: number) => void
    cursor?: number
  } = $props()
  const choices = $derived(frameChoices(method))
  const colours = (code: string) => [...code].map((face) => faceColours[faces.indexOf(face)]).join(' / ')
  const analysis = $derived(analyseInFrame(method, start, turns, physical ? choice : 'D'))
</script>

<section class="splits" aria-label="Stage analysis">
  {#if physical && choices.length}
    <label>
      {startsWithBlock(method) ? 'First block · side / bottom' : 'Cross colour'}
      <select bind:value={choice}>
        <option value="auto">
          Auto{choice === 'auto' && Number.isFinite(analysis.at) ? ' · ' + colours(analysis.code) : ''}
        </option>
        {#each choices as code}
          <option value={code}>{colours(code)}</option>
        {/each}
      </select>
    </label>
  {/if}
  <div class="head"><b>{method.name}</b><span>Turns</span><span>Time</span><span>TPS</span></div>
  {#each analysis.rows as row, i}
    <div class="split" class:noComparison={row.status !== 'complete'}>
      <button
        class="jump"
        disabled={!jump || row.status === 'pending'}
        class:here={cursor === row.end && row.count > 0}
        onclick={() => jump?.(row.end)}
        title={jump ? 'Go to turn ' + row.end : undefined}
      >
        <b>{row.name}{row.status === 'partial' ? ' · partial' : ''}</b>
        {#if row.count}
          <span>{row.count}</span><span>{(row.ms / 1000).toFixed(2)} s</span>
          <span>{row.ms ? ((row.count * 1000) / row.ms).toFixed(1) : '—'}</span>
        {:else}
          <span class="status">
            {row.status === 'start' ? 'At start' : row.status === 'skip' ? 'Skipped' : 'Not reached'}
          </span>
        {/if}
      </button>
      {#if row.status === 'complete'}
        <button
          class="compare"
          onclick={() => compare(splitSearch(start, turns, row, analysis.method.stages[i], analysis.up))}
        >
          Compare
        </button>
      {/if}
    </div>
  {/each}
</section>

<style>
  .splits {
    margin: 14px 0 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .split,
  label {
    display: flex;
    align-items: center;
    border-top: 1px solid var(--line);
  }
  label {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px;
    font-size: 13px;
    padding: 6px 12px;
  }
  select {
    max-width: 100%;
    background: #141e2b;
    color: var(--text);
    font: inherit;
    padding: 5px;
    border-radius: 6px;
    border: 1px solid var(--line);
  }
  .noComparison {
    padding-right: 76px;
  }
  .jump {
    min-width: 0;
  }

  .compare {
    font-size: 12px;
    flex: none;
    color: var(--mint);
    padding: 8px 6px;
    width: 76px;
  }
  .head,
  .jump {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 34px 59px 33px;
    gap: 5px;
    align-items: center;
    text-align: right;
    width: 100%;
    padding: 9px 8px 9px 10px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  b {
    text-align: left;
    overflow-wrap: anywhere;
  }
  .head {
    padding-right: 84px;
    background: #111925;
    color: var(--muted);
  }
  .head b,
  .here {
    color: var(--mint);
  }
  .jump {
    border-radius: 0;
  }
  .jump:disabled {
    opacity: 1;
    background: none;
  }
  .status {
    grid-column: 2/-1;
    color: var(--muted);
  }
</style>
