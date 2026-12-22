<script lang="ts">
  import { yPrimeTitle } from '../grip.ts'
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { Check } from '@lucide/svelte'
  import Badge from '../ui/Badge.svelte'

  import type { Course } from './course.svelte.ts'
  let { course, completed }: { course: Course; completed: Set<string> } = $props()
  const { courses, stages } = $derived(course.content)
  const f2lGroups = $derived(course.groups)
  const { triggers, trigger, triggerIndex, stage, choose, selectTrigger, rehearsed } = $derived(course)
</script>

{#if trigger}
  <div class="stages trigger-picker">
    {#each triggers as item, n}
      <button
        aria-label={facing().cue(item.title)}
        aria-pressed={n === triggerIndex}
        onclick={() => selectTrigger(n)}
      >
        <span>
          <small>{String(n + 1).padStart(2, '0')} · {item.moves.join(' ')}</small><b>
            {facing().cue(item.title)}
          </b>
        </span>
        {#if item.steps.every((s) => rehearsed.includes(s))}
          <Check size={17} />
        {/if}
      </button>
    {/each}
  </div>
  <select
    class="trigger-select"
    aria-label="Choose a trigger"
    value={triggerIndex}
    onchange={(e) => selectTrigger(Number(e.currentTarget.value))}
  >
    {#each triggers as item, n}
      <option value={n}>
        {String(n + 1).padStart(2, '0')} · {facing().cue(item.title)} · {item.moves.join(' ')}
      </option>
    {/each}
  </select>
{:else}
  <div class="stages" class:six={stages.length === 6}>
    {#each stages as item, s}
      <button style:--accent={item.color} aria-pressed={stage === s} onclick={() => choose(s)}>
        <Badge
          stage={courses[s][0].stage ?? s}
          target={course.content.book.method.id === 'cfop' ? undefined : courses[s][0].target}
        /><span>
          <small>STAGE {String(s + 1).padStart(2, '0')}</small><b>{facing().cue(item.title)}</b>
        </span>
        {#if courses[s].every((c) => completed.has(c.id))}
          <span title="All cases practised"><Check size={17} /></span>
        {/if}
      </button>
    {/each}
  </div>
  {#if f2lGroups.length > 1}
    <div class="pairs" class:compact={f2lGroups.length !== 4}>
      {#if f2lGroups.length <= 4}
        {#each f2lGroups as group}
          {@const first = courses[stage].indexOf(group.cases[0])}
          <button aria-pressed={course.pairGroup === group} onclick={() => choose(stage, first)}>
            {group.name} <span>{group.cases.length}</span>
          </button>
        {/each}
      {/if}
      <select
        class="full-select"
        aria-label={stages[stage].title + ' lesson'}
        value={course.index}
        onchange={(e) => {
          choose(stage, Number(e.currentTarget.value))
          e.currentTarget.blur()
        }}
      >
        {#each f2lGroups as group}
          <optgroup label={group.name}>
            {#each group.cases as item}
              <option value={courses[stage].indexOf(item)}>
                {completed.has(item.id) ? '✓ ' : ''}{facing().cue(item.rotated ? yPrimeTitle(item.title) : item.title)}
              </option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </div>
  {/if}
{/if}

<style>
  @media (min-width: 761px) {
    .stages.six {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .stages.six button {
      padding: 10px 16px;
    }
  }
  .pairs {
    display: grid;
    grid-template-columns: repeat(4, auto) minmax(0, 1fr);
    gap: 6px;
    margin: -8px 0 18px;
    font-size: 14px;
  }
  .pairs.compact {
    grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  }
  .pairs.compact select {
    grid-column: 1 / -1;
  }
  .pairs button {
    padding: 10px 14px;
    gap: 8px;
    color: var(--muted);
    background: #151e2d;
  }
  .pairs button[aria-pressed='true'],
  .pairs button:hover {
    background: #392f53;
    color: #dfd4ff;
  }
  .pairs span {
    font-size: 12px;
    opacity: 0.85;
  }
  @media (max-width: 880px) {
    .pairs {
      grid-template-columns: 1fr 1fr;
      margin-top: 0;
    }
    .pairs select {
      grid-column: 1/-1;
      min-width: 0;
    }
  }
</style>
