<script lang="ts">
  import { analyse, type Method } from './method.ts'
  import type { Turn } from './session.ts'
  let {
    method,
    start,
    turns,
    jump,
    cursor
  }: {
    method: Method
    start: number[]
    turns: Turn[]
    jump?: (n: number) => void
    cursor?: number
  } = $props()
  let rows = $derived(analyse(method, start, turns))
</script>

<section class="splits" aria-label="Stage analysis">
  <div class="head"><b>{method.name}</b><span>Turns</span><span>Time</span><span>TPS</span></div>
  {#each rows as row}
    <button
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
  {/each}
</section>

<style>
  .splits {
    margin: 14px 0 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .head,
  .splits button {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 41px 70px 40px;
    gap: 5px;
    align-items: center;
    text-align: right;
    width: 100%;
    padding: 9px 12px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  b {
    text-align: left;
    overflow-wrap: anywhere;
  }
  .head {
    background: #111925;
    color: var(--muted);
  }
  .head b,
  .here {
    color: var(--mint);
  }
  .splits button {
    border-top: 1px solid var(--line);
    border-radius: 0;
  }
  .splits button:disabled {
    opacity: 1;
    background: none;
  }
  .status {
    grid-column: 2/-1;
    color: var(--muted);
  }
</style>
