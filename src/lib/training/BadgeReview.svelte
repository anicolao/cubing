<script lang="ts">
  import { assess, type Progress } from '../badges.ts'
  import type { Stats } from '../spaced.ts'
  let {
    progress,
    goal,
    stats,
    report = false
  }: { progress: Progress; goal: number; stats: Stats; report?: boolean } = $props()
  const { seen, days, delayed, missed, gaps, ready } = $derived(assess(progress, goal, stats))
</script>

<div class="evidence">
  {#if !report}<strong>
      {progress.count >= goal ? 'Badge earned' : 'Perfect rounds'} · {progress.count} / {goal}
    </strong>{/if}
  <p>
    Last {Math.min(goal, progress.count)} perfect {Math.min(goal, progress.count) === 1
      ? 'round'
      : 'rounds'} · {seen} of {stats.cards.length} cases across {days}
    {days === 1 ? 'day' : 'days'}. {delayed} seen again at least a day later.
  </p>
  {#if missed}
    <p>
      Last attempt missed on {missed}
      {missed === 1 ? 'case' : 'cases'}. Revisit these before raising your goals.
    </p>
  {:else if gaps}
    <p>Try the remaining {gaps} {gaps === 1 ? 'case' : 'cases'} before raising your goals.</p>
  {:else if delayed < seen}
    <p>Come back another day to check retention.</p>
  {:else if ready}
    <p>Full coverage with delayed recall. Review your goals for a harder challenge.</p>
  {/if}
</div>

<style>
  .evidence {
    padding: 12px;
    border-radius: 10px;
    margin: 10px 0;
    background: #101620;
    font-size: 13px;
    line-height: 1.5;
  }
  strong {
    color: var(--mint);
  }
  p {
    margin: 5px 0 0;
    color: #c2cbda;
  }
</style>
