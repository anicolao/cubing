<script lang="ts">
  import { grip } from '../grip.ts'
  import { faces } from '../cube.ts'
  import { analyseInFrame, startsWithBlock, frameChoices, faceColours, type Method } from '../method.ts'
  import Analysis from './Analysis.svelte'
  import type { Playback } from '../ui/playback.svelte.ts'
  import { splitSummary, phaseRoute, phaseRequests, type Phase, type Breakdown } from '../phase.ts'
  import { seconds, type Attempt, type Turn } from '../session.ts'
  let {
    attempt,
    method,
    compare,
    choice = $bindable(),
    player,
    history = [],
    breakdown
  }: {
    attempt: Attempt
    method: Method
    compare?: (r: Phase) => void
    choice: string
    player?: Playback
    history?: Turn[][]
    breakdown?: Breakdown
  } = $props()
  const { start, turns, physical } = $derived(attempt)
  const choices = $derived(frameChoices(method))
  const colours = (code: string) => [...code].map((face) => faceColours[faces.indexOf(face)]).join(' / ')
  const analysis = $derived(breakdown ?? analyseInFrame(method, start, turns, physical ? choice : 'D'))
  const requests = $derived(phaseRequests(analysis, start, turns))
</script>

<section class="splits" class:analysis={!!player} aria-label="Stage analysis">
  {#if physical && choices.length}
    <label>
      {startsWithBlock(method)
        ? 'First block · side / bottom'
        : choices.length === 24
          ? 'Side / bottom'
          : 'Cross colour'}
      <select bind:value={choice} onchange={() => player?.selectPhase(null)}>
        <option value="auto">
          Auto{choice === 'auto' && Number.isFinite(analysis.at) ? ' · ' + colours(analysis.code) : ''}
        </option>
        {#each choices as code}
          <option value={code}>{colours(code)}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#if player}
    <Analysis
      physicalView={physical ? grip(attempt.grip).view : undefined}
      {player}
      {analysis}
      {requests}
      {history}
    />
  {:else}
    <div class="head"><b>{method.name}</b><span>Turns</span><span>Time</span><span>TPS</span></div>
    {#each analysis.rows as row, i}
      {@const summary = splitSummary(row)}
      <div class="split" class:noComparison={row.status !== 'complete'}>
        <div class="jump">
          <b>{summary.name}</b>
          {#if row.count}
            <span>{row.count}</span><span>{seconds(row.ms)}</span>
            <span>{summary.tps}</span>
          {:else}
            <span class="status">{summary.status}</span>
          {/if}
        </div>
        {#if row.status === 'complete'}
          <button class="compare" onclick={() => compare?.(phaseRoute(analysis, requests, i))}>
            Compare
          </button>
        {/if}
      </div>
    {/each}
  {/if}
</section>

<style>
  .splits {
    margin: 14px 0 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .analysis {
    margin: 8px 0 18px;
    border: none;
    border-radius: 0;
    overflow: visible;
  }
  .analysis label {
    padding: 0 0 12px;
    border: none;
    color: var(--muted);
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
    font-weight: 550;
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
  .head b {
    color: var(--mint);
  }
  .status {
    grid-column: 2/-1;
    color: var(--muted);
  }
</style>
