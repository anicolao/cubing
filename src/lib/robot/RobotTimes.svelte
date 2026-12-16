<script lang="ts">
  import { duration, rollingAverage, type Attempt } from '../session.ts'
  let { times, review }: { times: Attempt[]; review: (a: Attempt) => void } = $props()
  const latest = $derived(times.at(-1))
</script>

<section class="session-results session-panel" aria-label="Session times">
  <div class="numbers">
    <div><span>Solves</span><strong>{times.length}</strong></div>
    <div><span>Last</span><strong>{latest ? duration(latest) + ' s' : '—'}</strong></div>
    {#each [5, 12] as n}
      {@const average = rollingAverage(times, n as 5 | 12)}
      <div title={'Last ' + (n === 5 ? 'five' : 'twelve') + ' solves without the fastest and slowest'}>
        <span>Ao{n}</span><strong>{average ? average + ' s' : '—'}</strong>
      </div>
    {/each}
  </div>
  {#if latest}
    <div class="times">
      {#each times.slice(-12).reverse() as attempt, i (attempt.id)}
        <button class="outline" onclick={() => review(attempt)} title="Review solve and splits">
          <span>#{times.length - i} · {attempt.title.split(' · ').at(-1)}</span>
          <b>{duration(attempt)} s · {attempt.turns.length} turns</b>
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  .times span,
  .numbers span {
    color: var(--muted);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .numbers {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    font-variant-numeric: tabular-nums;
  }
  .numbers div { display: grid; gap: 4px; text-align: center; }
  .numbers div + div { border-left: 1px solid var(--line); }
  .numbers strong { font: 600 clamp(16px, 2.5vw, 25px) var(--display); }
  .times {
    display: flex;
    overflow: auto;
    gap: 8px;
    margin-top: 16px;
    padding: 4px;
  }
  .times button {
    display: grid;
    text-align: left;
    flex: none;
    gap: 5px;
  }
  .times b { color: var(--mint); }
</style>
