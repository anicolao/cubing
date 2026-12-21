<script lang="ts">
  import { coverage, type Progress } from '../badges.ts'
  import type { Stats } from '../spaced.ts'
  let { progress, goal, stats }: { progress: Progress; goal: number; stats: Stats } = $props()
  const evidence = $derived(coverage(progress, goal))
  const gaps = $derived(stats.cards.length - evidence.seen)
  const missed = $derived(stats.cards.filter((c) => c.practice[progress.variant]?.at(-1)?.failed).length)
</script>

<div class="evidence">
  <strong>
    {progress.count >= goal ? 'Badge earned' : 'Perfect rounds'} · {progress.count} / {goal}
  </strong>
  <p>
    Last {Math.min(goal, progress.count)} perfect {Math.min(goal, progress.count) === 1
      ? 'round'
      : 'rounds'} · {evidence.seen} of {stats.cards.length} cases across {evidence.days}
    {evidence.days === 1 ? 'day' : 'days'}. {evidence.delayed} seen again at least a day later.
  </p>
  {#if missed}
    <p>
      Last attempt missed on {missed}
      {missed === 1 ? 'case' : 'cases'}. Revisit these before raising your goals.
    </p>
  {:else if gaps}
    <p>Try the remaining {gaps} {gaps === 1 ? 'case' : 'cases'} before raising your goals.</p>
  {:else if evidence.delayed < evidence.seen}
    <p>Come back another day to check retention.</p>
  {:else if progress.count >= goal}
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
