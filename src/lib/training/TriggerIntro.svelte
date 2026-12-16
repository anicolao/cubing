<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { Check, Timer } from '@lucide/svelte'

  import { type Course } from './course.svelte.ts'
  let { course, practice }: { course: Course; practice: () => void } = $props()
  const { stages, sets } = $derived(course.content)
  const { trigger, unit, lesson, part, triggerIndex, selectTrigger, rehearsed } = $derived(course)
</script>

{#if unit}
  <div class="trigger-steps" role="group" aria-label="Trigger lesson">
    {#each trigger.steps as item, i}
      <button
        class:active={part === i}
        aria-pressed={part === i}
        onclick={() => selectTrigger(triggerIndex, i)}
      >
        {#if rehearsed.includes(item)}<Check size={14} />{/if}
        {item.label}
      </button>
    {/each}
  </div>
  <div class="casebar">
    <div class="eyebrow">
      {unit.source
        ? stages[unit.source.stage].title + ' · ' + trigger.title
        : unit.offsets.length
          ? 'Bonus algorithm · ' + trigger.title
          : 'Used in ' +
            trigger.cases +
            ' of ' +
            sets.slice(0, 4).flatMap((s) => s.cards).length +
            ' cases'}
    </div>
    {#if unit.source}
      <button class="link" onclick={practice}>
        <Timer size={15} /> Train this case
      </button>
    {/if}
  </div>
  <h2>{facing().cue(lesson.title)}</h2>
  <p>{facing().cue(lesson.tip)}</p>
{/if}
