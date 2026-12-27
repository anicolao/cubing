<script lang="ts">
  import { rollingAverage } from '../session.ts'

  let {
    times,
    history = false,
    shortcut = false
  }: {
    times: number[]
    history?: boolean
    shortcut?: boolean
  } = $props()
</script>

<section class="averages" class:history aria-label="Physical solve averages">
  {#if history || shortcut}
    <div class="heading">
      {#if history}<b>Physical solves</b>{/if}
      {#if shortcut}<span><b>U U′</b> · Next scramble</span>{/if}
    </div>
  {/if}
  <dl>
    {#each [5, 12, 100] as const as n}
      {@const average = rollingAverage(times, n)}
      {@const trim = n === 100 ? 'five fastest and five slowest' : 'fastest and slowest'}
      <div title={`Last ${n} physical solves without the ${trim}`}>
        <dt>Ao{n}</dt>
        <dd>{average ? average + ' s' : '—'}</dd>
      </div>
    {/each}
  </dl>
</section>

<style>
  .averages {
    margin-top: 12px;
    padding: 12px 0;
    border-block: 1px solid var(--line);
  }
  .history {
    margin: 0;
    padding: 18px clamp(12px, 3vw, 28px);
    border-top: none;
  }
  .heading {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: space-between;
    font-size: 13px;
    margin-bottom: 12px;
  }
  .heading span,
  dt {
    color: var(--muted);
  }
  .heading span b {
    color: var(--mint);
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    margin: 0;
    text-align: center;
  }
  dl div + div {
    border-left: 1px solid var(--line);
  }
  dt {
    font-size: 12px;
  }
  dd {
    margin: 3px 0 0;
    font: 600 clamp(15px, 2.1vw, 20px) var(--display);
    font-variant-numeric: tabular-nums;
  }
</style>
