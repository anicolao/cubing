<script lang="ts">
  import { Play } from '@lucide/svelte'
  import { orientation } from '../ui/orientation.ts'
  import type { Playback } from '../ui/playback.svelte.ts'
  import type { Course } from './course.svelte.ts'
  import { yPrime, yPrimeTitle } from '../grip.ts'
  import { moveGroups } from './moveGroups.ts'

  const facing = orientation()
  let {
    course,
    moves,
    player,
    progress,
    rotated = course.lesson.rotated,
    activate
  }: {
    course: Course
    moves: string[]
    player?: Playback
    progress?: number
    rotated?: boolean
    activate?: () => void
  } = $props()
  const groups = $derived.by(() => {
    const parts = moveGroups(course.source, course.lesson, moves, course.trigger, course.triggers)
    if (!rotated) return parts
    return parts.map((part) => ({
      ...part,
      moves: part.moves.map(yPrime.relative),
      name: part.name && yPrimeTitle(part.name)
    }))
  })
  const cursor = $derived(activate ? undefined : player?.state.cursor)
</script>

<div class="sequence" class:grouped={groups.some((group) => group.name || group.free)}>
  {#each groups as group}
    {@const { at, name, focused, free } = group}
    {@const end = at + group.moves.length}
    {@const title = name && facing().cue(name)}
    <div
      class:tray={!!name}
      class:adjustment={free}
      class:focused
      class:front={group.moves[0][0] === 'F'}
      role={title ? 'group' : undefined}
      aria-label={title}
    >
      <div class="tokens">
        {#each group.moves as move, j}
          {@const i = at + j}
          {#if player}
            <button
              class:highlight={focused}
              class:current={cursor === i + 1}
              title={'Go to move ' + (i + 1)}
              onclick={() => {
                activate?.()
                player?.step(i + 1)
              }}
            >
              {move}
            </button>
          {:else}
            <span
              class:highlight={focused}
              class:matched={progress !== undefined && i < progress}
              class:current={i === progress}
              aria-current={i === progress ? 'step' : undefined}
            >
              {move}
            </span>
          {/if}
        {/each}
      </div>
      {#if title}
        {#if player}
          <button
            class="caption"
            title={'Play ' + title + ' · ' + group.moves.join(' ')}
            aria-label={(focused ? 'Play trigger' : 'Play ' + title) + ' · ' + (at + 1) + '–' + end}
            onclick={() => {
              activate?.()
              player?.clip(at, group.moves.length)
            }}
          >
            <Play size={11} fill="currentColor" />{title}
          </button>
        {:else}
          <strong class="caption">{title}</strong>
        {/if}
      {:else if free}
        Free
      {/if}
    </div>
  {/each}
</div>

<style>
  .sequence {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 6px;
    margin-top: 13px;
    align-items: flex-start;
    container-type: inline-size;
  }
  .sequence > div {
    max-width: 100%;
    min-width: 0;
  }
  .grouped > div {
    padding-top: 4px;
  }
  .sequence .tokens {
    margin: 0;
  }
  .grouped .tokens {
    gap: 3px;
  }
  .grouped .tokens > :is(button, span) {
    min-width: 34px;
    height: 36px;
    font-size: 15px;
  }
  @container (max-width: 330px) {
    .grouped .tokens > :is(button, span) {
      min-width: 32px;
    }
  }
  .adjustment {
    display: flex;
    align-items: center;
    flex-direction: column;
    color: #ffc178;
    font: 600 12px/26px var(--display);
  }
  .tray {
    --tray: #94ecd4;
    background: var(--tray);
    padding: 4px 4px 0;
    border-radius: 13px;
    color: #102233;
    box-shadow:
      inset 0 1px 0 #ffffff61,
      0 2px 5px #060a1029;
  }
  .tray.front,
  .tray.focused {
    --tray: #c5b1ff;
  }
  .tray .tokens > :is(button, span) {
    background: #192334;
    color: #f7fbff;
    border: 1px solid #101827;
    border-radius: 8px;
  }
  .tray .tokens button:hover {
    background: #364760;
  }
  .tray .tokens > .matched {
    background: #24433e;
    color: #97ffdf;
  }
  .tray .tokens > .current {
    color: #101a2c;
    background: white;
    border-color: #162037;
    box-shadow: inset 0 -3px 0 #17233540;
  }
  .caption {
    width: 0;
    min-width: 100%;
    min-height: 26px;
    padding: 3px 1px 4px;
    gap: 5px;
    border-radius: 6px;
    font: 700 13px/1.2 var(--display);
    letter-spacing: -0.01em;
    text-align: center;
    overflow-wrap: anywhere;
    display: flex;
    align-items: center;
    justify-content: center;
    color: inherit;
  }
  button.caption:hover {
    background: #16213617;
    color: #0a1320;
  }
  .tray button:focus-visible {
    outline: 2px solid white;
    outline-offset: 1px;
    box-shadow: 0 0 0 3px #0d1b28;
  }
</style>
