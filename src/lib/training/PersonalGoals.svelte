<script lang="ts">
  import { uid } from '../ids.ts'
  import { grades, variants, type Challenge, type Variant } from '../grading.ts'
  import { assess, estimate, type plan, type Progress } from '../badges.ts'
  import type { Stats } from '../spaced.ts'

  let {
    settings,
    variant,
    stats,
    save
  }: {
    settings: ReturnType<typeof plan>
    variant: Variant
    stats: Stats
    save: (target: Challenge) => void
  } = $props()

  const current = $derived(settings.challenge)
  const suggested = $derived(settings.suggestion)
  const history = $derived(
    [...stats.badges.values()].filter((p) => p.variant === variant && p.mode !== 'correctness')
  )
  const prior = $derived(history.filter((p) => p.challenge?.id !== current?.id))
  const active = $derived(history.filter((p) => current && p.challenge?.id === current.id))
  function next(list: Progress[]) {
    const rounds = list.flatMap((p) => p.rounds).sort((a, b) => a.at - b.at)
    return estimate(rounds)
  }
  const recent = $derived(next(active.filter((p) => assess(p, settings.goal, stats).ready)))
  let editing = $state(false)
  let ms = $state<number>()
  let tps = $state<number>()
  let confirm = $state(false)
  function edit() {
    ms = current?.ms ?? suggested.ms
    tps = current?.tps ?? suggested.tps
    confirm = false
    editing = true
  }
  const valid = $derived(
    (ms !== undefined || tps !== undefined) &&
      (ms === undefined ? !current?.ms : Number.isInteger(ms) && ms > 0) &&
      (tps === undefined ? !current?.tps : Number.isFinite(tps) && tps > 0) &&
      (!current || ms !== current.ms || tps !== current.tps)
  )
  function submit() {
    if (!valid) return
    if (current && !confirm) {
      confirm = true
      return
    }
    save({ id: uid(), ms, tps })
    editing = false
  }
</script>

<section class="goals">
  <strong>{variants[variant]} · Personal goals</strong>
  {#if current}
    <p>{current.ms ?? '—'} ms recognition · {current.tps ?? '—'} TPS</p>
    {#if recent.count}
      {#if current.ms && recent.ms && recent.ms < current.ms}
        <p>Your recent perfect rounds suggest trying {recent.ms} ms.</p>
      {/if}
      {#if current.tps && recent.tps && recent.tps > current.tps}
        <p>Your recent perfect rounds suggest trying {recent.tps} TPS.</p>
      {/if}
    {/if}
  {:else if suggested.count}
    <p>Suggested · {suggested.ms} ms recognition · {suggested.tps ?? '—'} TPS</p>
    <small>
      Based on {suggested.count} perfect Correctness {suggested.count === 1 ? 'round' : 'rounds'} covering
      {suggested.cases} of {stats.cards.length} cases. {suggested.timed < suggested.count
        ? 'Only rounds with measurable turns inform TPS.'
        : ''}
    </small>
  {:else}
    <p>Finish a perfect Correctness round to see starting goals for recognition and TPS.</p>
  {/if}
  {#if !settings.unlocked}
    <small>Earn Correctness for this sticker choice to unlock timed badges.</small>
  {:else if !editing}
    <button class="outline" onclick={edit}>{current ? 'Change goals' : 'Review goals'}</button>
  {:else}
    <div class="fields">
      <label>
        Recognition (ms)<input
          type="number"
          min="1"
          step="1"
          bind:value={ms}
          oninput={() => (confirm = false)}
        />
      </label>
      <label>
        Execution (TPS)<input
          type="number"
          min="0.01"
          step="any"
          bind:value={tps}
          oninput={() => (confirm = false)}
        />
      </label>
    </div>
    {#if !suggested.tps && !current?.tps}<small>
        No measurable TPS yet. Leave it blank to train recognition alone.
      </small>{/if}
    {#if confirm}
      <p>
        Restart Recognition, Execution and Combined for {variants[variant]}? Correctness, past awards and
        learning history stay intact.
      </p>
    {/if}
    <div class="actions">
      <button class="outline" disabled={!valid} onclick={submit}>
        {confirm ? 'Confirm restart' : current ? 'Review changes' : 'Accept goals'}
      </button>
      <button onclick={() => (editing = false)}>Cancel</button>
    </div>
  {/if}
  {#if prior.length}
    <details>
      <summary>Previous challenges</summary>
      {#each prior as p}
        <p>
          {grades[p.mode]} · {p.challenge
            ? [p.challenge.ms && p.challenge.ms + ' ms', p.challenge.tps && p.challenge.tps + ' TPS']
                .filter(Boolean)
                .join(' · ')
            : 'Earlier grading'} · {p.count} / {p.goal ?? settings.goal}{p.count >=
          (p.goal ?? settings.goal)
            ? ' · Earned'
            : ''}
        </p>
      {/each}
    </details>
  {/if}
</section>

<style>
  .goals {
    margin: 12px 0;
    padding: 14px;
    border-radius: 12px;
    background: #101620;
    display: grid;
    gap: 9px;
    font-size: 13px;
  }
  p,
  small {
    margin: 0;
    color: #c2cbda;
    line-height: 1.5;
  }
  small {
    font-size: 12px;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  label {
    display: grid;
    gap: 6px;
  }
  input {
    min-width: 0;
    width: 100%;
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px;
    background: var(--panel);
    color: var(--text);
  }
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  button {
    font-size: 13px;
    min-height: 34px;
  }
  summary {
    cursor: pointer;
    color: var(--muted);
  }
</style>
