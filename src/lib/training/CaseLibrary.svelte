<script lang="ts">
  import { Check, ChevronRight } from '@lucide/svelte'
  import { findAlgorithms } from '../algorithms.ts'
  import { demoNotation, yPrime, yPrimeTitle } from '../grip.ts'
  import { demonstrations, lessonFocus, offersYPrime, startingMoves } from '../book.ts'
  import LibraryGrid from '../ui/LibraryGrid.svelte'
  import LibraryView from '../ui/LibraryView.svelte'
  import { orientation } from '../ui/orientation.ts'
  import type { Course } from './course.svelte.ts'

  let {
    course,
    completed,
    open
  }: { course: Course; completed: Set<string>; open: (id: string) => void } = $props()
  const facing = orientation()
  const { courses, stages, book } = $derived(course.content)
  const selected = $derived(courses[course.stage][course.index].id)
  let query = $state(''),
    chapter = $state('')
  let view = $state<'list' | 'grid'>('grid')
  // A case is a particular starting position. Keep distinct lessons even when
  // they share a solution, and preview the learner's preferred demonstration.
  const items = $derived(
    courses.flatMap((cases, i) =>
      cases.map((lesson) => ({
        id: lesson.id,
        title: lesson.rotated ? yPrimeTitle(lesson.title) : lesson.title,
        category: stages[i].title,
        notation: demoNotation(lesson),
        group: lesson.group,
        alternatives: offersYPrime(lesson)
          ? demonstrations(lesson).map((demo) => demoNotation(demo).split(' '))
          : lesson.alternatives,
        chapter: stages[i].id,
        lesson
      }))
    )
  )
  const hits = $derived(
    findAlgorithms(chapter ? items.filter((a) => a.chapter === chapter) : items, query, '', facing().cue)
  )
</script>

<div class="algorithms paged">
  <div class="filters">
    <input
      aria-label="Find a case"
      type="search"
      placeholder="Search cases or moves"
      bind:value={query}
    />
    <select aria-label="Case chapter" bind:value={chapter}>
      <option value="">All chapters</option>
      {#each stages as stage}<option value={stage.id}>{facing().cue(stage.title)}</option>{/each}
    </select>
    <LibraryView bind:view />
  </div>
  {#if !hits.length}
    <p role="status">No matching cases in {book.title}. Try another name, move sequence or chapter.</p>
  {:else if view === 'grid'}
    <LibraryGrid
      items={hits}
      {selected}
      {completed}
      {open}
      masked
      preview={({ lesson }) => ({
        setup: startingMoves(lesson),
        view: lesson.rotated ? yPrime.view : undefined,
        answer: lesson.rotated ? lesson.moves.map(yPrime.relative) : lesson.moves,
        mask: lessonFocus(lesson, book.method)
      })}
    />
  {:else}
    <div class="cases">
      {#each hits as item (item.id)}
        <button
          class="row"
          aria-pressed={selected === item.id}
          aria-label={facing().cue(item.title)}
          onclick={() => open(item.id)}
        >
          <span><small>{facing().cue(item.category)}</small><b>{facing().cue(item.title)}</b></span>
          <span class="moves-line">{item.notation}</span>
          {#if completed.has(item.id)}<Check size={16} color="var(--mint)" />{:else}<ChevronRight
              size={16}
            />{/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .algorithms {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    gap: 14px;
    margin-top: 14px;
  }
  .filters {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
  }
  input,
  select {
    border: 1px solid var(--line);
    background: #0e141e;
    padding: 10px;
    color: var(--text);
    border-radius: 8px;
    font-size: 14px;
    min-width: 0;
  }
  input {
    flex: 1;
  }
  select {
    max-width: 40%;
  }
  .cases {
    overflow: auto;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) 20px;
    gap: 12px;
    text-align: left;
    padding-inline: 10px;
  }
  .row[aria-pressed='true'] {
    background: #19312f;
  }
  small,
  b {
    display: block;
    overflow-wrap: anywhere;
  }
  small {
    color: var(--mint);
    margin-bottom: 3px;
  }
  .moves-line {
    color: var(--muted);
    font: 500 14px var(--display);
  }
  @media (max-width: 650px) {
    input {
      flex-basis: 100%;
    }
    select {
      flex: 1;
      max-width: none;
    }
    .row {
      grid-template-columns: 1fr 18px;
      gap: 4px;
    }
    .moves-line {
      grid-row: 2;
    }
  }
  @media (max-height: 560px) {
    .algorithms {
      margin-top: 0;
      gap: 5px;
    }
    .filters {
      margin-right: 34px;
    }
    input {
      flex-basis: 115px;
    }
  }
</style>
