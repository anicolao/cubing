<script lang="ts">
  import { ChevronDown, Play, Pause, SkipForward } from '@lucide/svelte'
  import { tick, untrack } from 'svelte'
  import { comparePhases, type Result } from '../workers/comparisons.ts'
  import { allMoves, allowedMoves } from '../method.ts'
  import {
    splitSummary,
    phaseRoute,
    viewTurn,
    viewLabel,
    type Breakdown,
    type Requests
  } from '../phase.ts'
  import { seconds, type Turn } from '../session.ts'

  import type { Playback } from '../ui/playback.svelte.ts'
  interface Props {
    physicalView?: number[]
    analysis: Breakdown
    requests: Requests
    history: Turn[][]
    player: Playback
  }
  let { analysis, physicalView, requests, history, player }: Props = $props()
  const { phase, selectPhase: select, play: toggle } = $derived(player)
  const { cursor, running } = $derived(player.state)
  const rows = $derived(analysis.rows)
  let list: HTMLDivElement
  let results = $state<(Result | undefined)[]>([])
  $effect(() => {
    const jobs = $state.snapshot(requests).map((request) => ({ ...request, history }))
    const pending = rows.flatMap((row, i) =>
      row.status === 'complete' && !jobs[i].goal.test ? [i] : []
    )
    results = []
    return untrack(() =>
      comparePhases(
        jobs,
        pending,
        () => phase?.index,
        (i, result) => (results[i] = result)
      )
    )
  })
  function outcome(i: number) {
    const r = results[i]
    return typeof r === 'number' ? undefined : r
  }
  const maximum = $derived(
    Math.max(1, ...rows.map((row, i) => Math.max(row.ms, outcome(i)?.estimate ?? 0)))
  )
  async function load(i: number, suggested = false, at = 0, autoplay = false) {
    const alternative = suggested ? outcome(i)?.alternative : undefined
    if (suggested && !alternative) return
    select(phaseRoute(analysis, requests, i, alternative ?? undefined), at, autoplay)
    if (!at && !autoplay) {
      await tick()
      list?.querySelector('.open')?.scrollIntoView({ block: 'nearest' })
    }
  }
  function status(i: number) {
    const result = outcome(i)
    if (rows[i].status === 'partial') return 'Phase incomplete'
    if (requests[i].goal.test) return 'Shortest comparison unavailable'
    if (result === null) return 'Search unavailable'
    if (result === undefined) return typeof results[i] === 'number' ? 'Searching…' : 'Queued'
    if (result.status === 'limit') return 'Search limit'
    if (result.status === 'unreachable') return 'Unreachable'
    return 'No estimate'
  }
</script>

{#snippet bar(i: number, suggested: boolean, ms: number | null | undefined)}
  {@const label = suggested ? 'Potential' : 'Actual'}
  {@const value = ms == null ? status(i) : seconds(ms)}
  <button
    class="barline"
    class:suggested
    aria-label={rows[i].name + ' · ' + label + ' · ' + value}
    title={rows[i].name + ' · ' + label + ' · ' + value}
    aria-pressed={phase?.index === i && phase.suggested === suggested}
    disabled={suggested && !outcome(i)?.alternative}
    onclick={() => load(i, suggested)}
  >
    <span class="track">
      {#if ms != null}<span style:width={(100 * ms) / maximum + '%'}></span>{/if}
    </span>
    <span class:unavailable={ms == null}>{value}</span>
  </button>
{/snippet}

{#snippet sequence(i: number, suggested: boolean, moves: string[], ms: number | null)}
  {@const selected = phase?.index === i && phase.suggested === suggested}
  {@const label = suggested ? 'Suggested' : 'Yours'}
  <div class="sequence" class:suggested class:selected>
    <div class="sequence-head">
      <button
        class="route"
        aria-label={(selected && running ? 'Pause ' : 'Play ') + label + ' · ' + rows[i].name}
        onclick={() => (selected ? toggle() : load(i, suggested, 0, true))}
      >
        {#if selected && running}<Pause size={13} fill="currentColor" />{:else}<Play
            size={13}
            fill="currentColor"
          />{/if}
        {label}
      </button>
      <span>
        {moves.length}
        {moves.length === 1 ? 'move' : 'moves'} · {ms === null
          ? 'No estimate'
          : (suggested ? 'Est. ' : '') + seconds(ms)}
      </span>
    </div>
    <div class="sequence-moves">
      {#each moves as token, j}
        {@const m = viewTurn(token, rows[i].view ?? physicalView)}
        <button
          aria-label={label + ' move ' + (j + 1) + ' ' + m}
          aria-pressed={selected && cursor === j + 1}
          onclick={() => load(i, suggested, j + 1)}
        >
          {m}
        </button>
      {/each}
    </div>
  </div>
{/snippet}

<div class="breakdown">
  {#if rows.some((row) => row.count)}
    <section class="chart" aria-label="Time by phase">
      <div class="legend">
        <h3>Phase times</h3>
        <span>Actual</span><span class="suggested">Potential</span>
      </div>
      {#each rows as row, i}
        {#if row.count}
          <div class="group" class:chosen={phase?.index === i}>
            <button class="chart-name" onclick={() => load(i)}>{row.name}</button>
            <div>
              {@render bar(i, false, row.ms)}
              {@render bar(i, true, outcome(i)?.estimate)}
            </div>
          </div>
        {/if}
      {/each}
    </section>
  {/if}
  <div class="section-heading">
    <h3>Moves by phase</h3>
    {#if phase}<button class="link" onclick={() => select(null)}>Show full solve</button>{/if}
  </div>
  <div class="list" bind:this={list}>
    {#each rows as row, i}
      {@const summary = splitSummary(row)}
      {@const open = phase?.index === i}
      {@const result = outcome(i)}
      {@const request = requests[i]}
      {@const begin = row.end - row.count}
      <div class="phase" class:open>
        <div class="heading">
          <button
            class="expand"
            aria-expanded={open}
            disabled={!row.count}
            onclick={() => (open ? select(null, begin) : load(i))}
          >
            <ChevronDown size={16} /><b>{summary.name}</b>
            {#if row.count}
              <span>
                {row.count}
                {row.count === 1 ? 'turn' : 'turns'}{row.ms ? ' · ' + summary.tps + ' TPS' : ''}
              </span>
              <strong>{seconds(row.ms)}</strong>
            {:else}
              <span>{summary.status}</span>
            {/if}
          </button>
          {#if row.count}
            <button
              class="jump"
              title={'Go to turn ' + row.end}
              aria-label={'End of ' + row.name}
              onclick={() => select(null, row.end)}
            >
              <SkipForward size={15} />
            </button>
          {/if}
        </div>
        {#if row.view && row.count}
          <div class="grip">Rotated view · {viewLabel(row.view)}</div>
        {/if}
        {#if open && phase}
          {@render sequence(i, false, phase.suggested ? (result?.original ?? []) : phase.moves, row.ms)}
          {#if result?.alternative}
            {@const diff = result.original.length - result.alternative.length}
            {@render sequence(i, true, result.alternative, result.estimate)}
            <div class="summary">
              <b>
                {diff === 0
                  ? 'Same move count'
                  : Math.abs(diff) +
                    (diff > 0 ? ' fewer' : ' more') +
                    (Math.abs(diff) === 1 ? ' move' : ' moves')}
              </b>
              {#if result.estimate !== null}
                {@const saving = row.ms - result.estimate}
                · {saving === 0
                  ? 'Same estimated time'
                  : 'Est. ' +
                    seconds(Math.abs(saving)) +
                    (saving > 0 ? ' saved' : ' slower') +
                    ' (' +
                    Math.round((100 * Math.abs(saving)) / row.ms) +
                    '%)'}
              {/if}
            </div>
          {:else}
            <div class="message" role="status">
              {#if result?.status === 'limit'}
                Search limit reached. No solution in {result.depth} moves or fewer.
              {:else if result?.status === 'unreachable'}
                This target can’t be reached with the allowed moves.
              {:else if typeof results[i] === 'number'}
                Searching allowed moves… Checked through {results[i]} moves.
              {:else}
                {status(i)}
              {/if}
            </div>
          {/if}
          {#if result?.outside.length}<div class="outside">
              Outside this stage’s move set · {result.outside
                .map((t) => viewTurn(t, row.view ?? physicalView))
                .join(' ')}
            </div>{/if}
          <details>
            <summary>How this phase is compared</summary>
            Allowed · {(request.goal.allowed ?? allMoves) === allMoves
              ? 'All face turns'
              : allowedMoves(request.goal)
                  .map((t) => viewTurn(t, row.view ?? physicalView))
                  .join(' ')}. Half turns count once. The shortest route starts from your recorded
            position and only needs to meet this target.
            {#if result?.estimate != null}
              Potential time uses {result.samples} recorded turn intervals, scaled to this phase. Savings from
              separate phases may not add up.
            {:else if result?.alternative}
              There isn’t enough timing data for an estimate.
            {/if}
          </details>
        {:else if row.count}
          <div class="recording">
            {#each request.actual as t, j}
              <button
                class:current={!phase && cursor === begin + j + 1}
                title={'Go to move ' + (begin + j + 1)}
                onclick={() => select(null, begin + j + 1)}
              >
                {viewTurn(t.token, row.view ?? physicalView)}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .breakdown {
    --actual: var(--mint);
    --potential: #b9a1ff;
    --accent: var(--actual);
    font-variant-numeric: tabular-nums;
  }
  .suggested {
    --accent: var(--potential);
  }
  .chart,
  .list {
    border: 1px solid var(--line);
    border-radius: 14px;
    background: #111925;
  }
  .chart {
    padding: 13px 12px 9px;
  }
  .legend,
  .section-heading,
  .heading,
  .sequence-head {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h3 {
    font-size: 14px;
    margin-right: auto;
  }
  .legend {
    margin: 0 5px 8px;
  }
  .legend span {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #c6d0df;
  }
  .legend span::before {
    content: '';
    width: 9px;
    height: 9px;
    border-radius: 3px;
    background: var(--accent);
  }
  .group {
    display: grid;
    grid-template-columns: minmax(0, 23%) minmax(0, 1fr);
    gap: 10px;
    padding: 3px 6px;
    border-radius: 8px;
  }
  .group + .group {
    border-top: 1px solid #ffffff0d;
  }
  .group.chosen {
    background: #ffffff07;
  }
  .chart-name {
    font-size: 12px;
    text-align: left;
    justify-content: flex-start;
    overflow-wrap: anywhere;
    color: #dce4ef;
  }
  .barline {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 82px;
    gap: 6px;
    min-height: 22px;
    width: 100%;
    border-radius: 5px;
    font-size: 12px;
    text-align: right;
    color: var(--accent);
  }
  .barline:hover:not(:disabled),
  .barline[aria-pressed='true'] {
    background: color-mix(in srgb, var(--accent) 9%, transparent);
  }
  .track,
  .track span {
    height: 9px;
    border-radius: 3px;
    display: block;
  }
  .track {
    background: #242e40;
  }
  .track span {
    background: var(--accent);
  }
  .barline[aria-pressed='true'] .track span {
    box-shadow: 0 0 0 1px white;
  }
  .barline:disabled,
  .expand:disabled {
    opacity: 1;
  }
  .unavailable {
    font-size: 11px;
    color: var(--muted);
  }
  .section-heading {
    margin: 19px 1px 10px;
  }
  .section-heading button {
    color: var(--mint);
  }
  .phase + .phase {
    border-top: 1px solid var(--line);
  }
  .phase {
    padding: 3px 10px;
  }
  .phase.open {
    background: #192333;
    box-shadow: inset 3px 0 0 var(--mint);
  }
  .phase:first-child {
    border-radius: 13px 13px 0 0;
  }
  .phase:last-child {
    border-bottom-left-radius: 13px;
    border-bottom-right-radius: 13px;
  }
  .heading {
    gap: 3px;
  }
  .expand {
    flex: 1;
    min-width: 0;
    min-height: 36px;
    gap: 8px;
    font-size: 13px;
    text-align: left;
    padding: 4px 3px;
  }
  .expand b {
    margin-right: auto;
    overflow-wrap: anywhere;
  }
  .expand span,
  .sequence-head span {
    font-size: 12px;
    color: #acbacf;
    font-weight: 450;
  }
  .expand span,
  .expand strong {
    white-space: nowrap;
  }
  .expand strong {
    font-size: 12px;
    color: var(--mint);
  }
  .expand :global(svg) {
    color: var(--muted);
    transform: rotate(-90deg);
  }
  .expand:disabled :global(svg) {
    visibility: hidden;
  }
  .open .expand :global(svg) {
    color: var(--mint);
    transform: none;
  }
  .jump {
    width: 30px;
    height: 30px;
    color: var(--muted);
  }
  .recording,
  .sequence-moves {
    display: flex;
    gap: 3px;
    flex-wrap: wrap;
  }
  .grip {
    margin: 0 4px 8px;
    font-size: 12px;
    color: var(--muted);
  }
  .recording {
    margin: 0 0 8px 24px;
  }
  .recording button,
  .sequence-moves button {
    font:
      600 13px 'Space Grotesk Variable',
      sans-serif;
    border-radius: 5px;
    color: #d8e1ef;
    background: #232d3f;
    min-width: 25px;
    min-height: 25px;
    padding: 0 5px;
  }
  .recording button:hover,
  .sequence-moves button:hover,
  .recording .current,
  .sequence-moves button[aria-pressed='true'] {
    color: #101723;
    background: var(--accent);
  }
  .sequence {
    margin: 5px 0;
    padding: 7px 10px 10px;
    border-radius: 9px;
    background: #111925;
    border: 1px solid transparent;
  }
  .sequence.selected {
    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .sequence-head {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 6px;
  }
  .route {
    font-size: 13px;
    color: var(--accent);
    min-height: 26px;
    gap: 6px;
  }
  .sequence-moves button {
    min-width: 29px;
    min-height: 30px;
    font-size: 14px;
  }
  .summary,
  .message,
  .outside,
  details {
    margin: 10px 4px;
    font-size: 12px;
    line-height: 1.55;
    color: #c6d1e3;
  }
  .summary b {
    color: var(--mint);
  }
  .outside {
    color: #f6c080;
  }
  details {
    color: #aab8ce;
  }
  summary {
    cursor: pointer;
  }
  @media (max-width: 950px) {
    .chart {
      padding: 10px 7px 6px;
    }
    .group {
      gap: 6px;
    }
    .legend {
      gap: 9px;
    }
    .phase {
      padding: 3px 6px;
    }
    .expand {
      gap: 5px;
    }
    .recording {
      margin-left: 4px;
    }
    .barline {
      grid-template-columns: minmax(0, 1fr) 76px;
      min-height: 26px;
    }
    .expand span,
    .expand strong {
      font-size: 11px;
    }
  }
  @media (max-width: 760px) and (min-height: 561px) {
    .phase,
    .breakdown :global(button) {
      scroll-margin-top: calc(26dvh + 164px);
    }
  }
</style>
