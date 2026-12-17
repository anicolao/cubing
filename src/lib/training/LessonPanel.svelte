<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { Lightbulb, Play, ArrowRight } from '@lucide/svelte'
  import type { Playback } from '../ui/playback.svelte.ts'
  import type { Snippet } from 'svelte'
  import type { Course, Navigate } from './course.svelte.ts'
  import { freeOpening, pairCheckpoints } from '../book.ts'
  interface Props {
    course: Course
    reviewing: boolean
    progress: number
    player: Playback
    go: Navigate
    notation: Snippet
  }
  let { course, reviewing, progress, player, go, notation }: Props = $props()
  const { unit, trigger, stage, part, triggerIndex, advance } = $derived(course)
  const { triggers, stages } = $derived(course.content)
  const cursor = $derived(player.state.cursor)
  const route = $derived(course.lesson.route)
  const moves = $derived(course.lesson.moves)
  const free = $derived(freeOpening(course.lesson))
  const checkpoints = $derived(pairCheckpoints(course.lesson, course.content.courses))
  const count = $derived(moves.length - free)
  const done = $derived(Math.max(0, progress - free))
  function inTrigger(i: number) {
    return unit?.offsets.some((at) => i >= at && i < at + trigger.moves.length)
  }
</script>

<div class="moves" class:review-moves={reviewing}>
  <div class="casebar">
    <h3>{reviewing ? 'Practice sequence' : 'Move sequence'}</h3>
    {#if reviewing}<span>{done} / {count} moves</span>{:else}{@render notation()}{/if}
  </div>
  {#if reviewing}<progress aria-label="Moves completed" max={count} value={done}></progress>{/if}
  {#if route}
    {#key course.lesson}<details>
        <summary>Starting scramble and cross</summary>
        <b>Scramble</b>
        {route.scramble}<br />
        <b>Cross</b>
        {route.cross}
      </details>{/key}
    {#each route.clips as clip, n}
      {@const label = clip.added ? 'Trainer finish' : 'Block ' + (n + 1)}
      <div class="block">
        {#if reviewing}
          <strong>{label}</strong>
        {:else}
          <button
            class="link"
            aria-label={'Play block ' + (n + 1)}
            onclick={() => player.clip(clip.at, clip.length)}
          >
            <Play size={13} />{label}
          </button>
        {/if}
        <div class="tokens">
          {#each moves.slice(clip.at, clip.at + clip.length) as m, j}
            {@render lessonToken(m, clip.at + j, false)}
          {/each}
        </div>
      </div>
    {/each}
  {:else}
    <div class="tokens">
      {#each moves as m, i}
        {#if i < free}
          <div class="trigger-run adjustment">{@render lessonToken(m, i, false)} Free</div>
        {:else if unit?.offsets.includes(i)}
          <div class="trigger-run" role="group" aria-label={trigger.title}>
            {#each trigger.moves as turn, j}
              {@render lessonToken(turn, i + j, true)}
            {/each}
          </div>
        {:else if !inTrigger(i)}
          {@render lessonToken(m, i, false)}
        {/if}
      {/each}
    </div>
  {/if}
  {#if !reviewing && unit?.offsets.length}
    <div class="trigger-clips">
      {#each unit.offsets as at}
        <button onclick={() => player.clip(at, trigger.moves.length)}>
          <Play size={13} /> Play trigger · {at + 1}–{at + trigger.moves.length}
        </button>
      {/each}
    </div>
  {/if}
  {#if !reviewing && course.lesson.freeFace && course.lesson.goal === 'pair'}
    <small class="count">{count} counted moves · Opening {course.lesson.freeFace} turns are free.</small>
    {#each checkpoints as point}
      <button
        class="link checkpoint"
        aria-pressed={cursor === point.at}
        onclick={() => player.step(point.at)}
      >
        <ArrowRight size={14} />After {point.at - free} · {facing().cue(point.lesson.title)}
      </button>
    {/each}
  {/if}
</div>
<div class="note">
  <Lightbulb size={18} />
  <div>
    {#if route}
      Start with the cross already solved.
      {#if route.clips.some((clip) => clip.added)}Fridrich leaves the last pairs open. The trainer adds a
        possible finish.{/if}
      {#if reviewing}
        {#if moves.includes('D2')}Play the written D2 as two bottom turns. Choose <b>Reset to start</b> to
          try again.
        {:else}D2 restarts.{/if}
      {:else}Play a block to study just those moves.{/if}
    {:else if !reviewing}
      {facing().cue(unit?.cue ?? course.lesson.guide ?? stages[stage].guide)}
    {:else if unit}{facing().cue(unit.cue)} Hold {facing().hold}. D2 restarts.
    {:else}Follow the highlighted move with {facing().hold}. Turn the bottom twice in the same direction
      (D2) to restart at any time.
    {/if}
  </div>
</div>
<div class="actions">
  {#if reviewing}
    <button class="outline" onclick={() => go('Learn')}><Play size={15} /> Learn this case</button>
  {:else}
    <button class={unit ? 'primary' : 'outline'} onclick={() => go('Practice')}>
      Practice with guidance
    </button>
  {/if}
  {#if trigger}
    <button class={reviewing ? 'primary' : 'outline'} onclick={() => advance(1)}>
      {trigger.steps[part + 1]
        ? 'Next example'
        : triggerIndex === triggers.length - 1
          ? 'First trigger'
          : 'Next trigger'}
      <ArrowRight size={16} />
    </button>
  {:else}
    <button class="primary" onclick={() => go('Train')}>Train this case</button>
  {/if}
</div>
{#snippet lessonToken(m: string, i: number, highlight: boolean)}
  {#if reviewing}
    <span
      class:highlight
      class:matched={i < progress}
      class:current={i === progress}
      aria-current={i === progress ? 'step' : undefined}
    >
      {m}
    </span>
  {:else}
    <button
      class:highlight
      class:current={cursor === i + 1}
      title={'Go to move ' + (i + 1)}
      onclick={() => player.step(i + 1)}
    >
      {m}
    </button>
  {/if}
{/snippet}

<style>
  .adjustment {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-right: 10px;
    border-right: 1px solid var(--line);
    font-size: 13px;
    color: #ffc178;
  }
  .count {
    display: block;
    margin-top: 8px;
    color: var(--muted);
  }
  .checkpoint {
    margin-top: 6px;
    text-align: left;
    color: var(--mint);
  }
  .checkpoint[aria-pressed='true'] {
    text-decoration: underline;
  }
  details,
  .block {
    margin-top: 12px;
    font-size: 13px;
    color: var(--muted);
  }
  details {
    line-height: 1.7;
  }
  summary {
    cursor: pointer;
  }
  .block .tokens {
    margin-top: 5px;
    gap: 4px;
  }
  .block .tokens > :is(span, button) {
    min-width: 32px;
    height: 32px;
    padding: 0 6px;
    font-size: 14px;
  }
  .block .link {
    color: #c9baff;
  }
</style>
