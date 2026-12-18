<script lang="ts">
  import { Plus, ArrowUp, ArrowDown, Trash2, Check, ChevronLeft } from '@lucide/svelte'
  import {
    newChapter,
    newStep,
    solution,
    startingMoves,
    lessonFocus,
    tokens,
    type Book,
    type Step,
    type Chapter
  } from '../book.ts'
  import { defaultBadgeGoal } from '../grading.ts'
  import { validate } from '../validateBook.ts'
  import { readMethod, full, maxStages, presets, type Stage } from '../method.ts'
  import { uid } from '../ids.ts'
  import type { Cloud } from '../account/cloud.svelte.ts'
  import LessonMoves from './LessonMoves.svelte'
  import AlgorithmLibrary from './AlgorithmLibrary.svelte'
  import type { Algorithm } from '../algorithms.ts'
  import TargetNet from './TargetNet.svelte'
  import MoveSet from './MoveSet.svelte'
  let {
    book = $bindable(),
    cloud,
    save,
    cancel
  }: { book: Book; cloud: Cloud; save: (b: Book, copy?: boolean) => void; cancel: () => void } = $props()
  let tab = $state('Lessons'),
    chapterIndex = $state(0),
    lessonIndex = $state(0),
    stageIndex = $state(0),
    setIndex = $state(0)
  let moves = $state<LessonMoves>()
  let picker = $state<AlgorithmLibrary>()
  let choosing = $state<{ index: number; save?: boolean; add?: Step }>()
  function choose(a: Algorithm, override?: string) {
    if (!choosing) return
    const { add: lesson, index } = choosing
    const s = lesson ?? step
    if (!index && s.route) {
      s.setup = startingMoves(s)
      delete s.route
    }
    solution(s, index, tokens(a.notation), a)
    if (override) s.focus = override
    if (s.title === 'New lesson' && !index) s.title = a.title
    if (lesson) {
      add(lesson)
      tab = 'Lessons'
    } else moves?.show(index)
    choosing = undefined
  }
  let recording = $state(false),
    reuse = $state(false),
    sourceIndex = $state(0)
  const chapter = $derived(book.chapters[chapterIndex])
  const step = $derived(chapter.steps[lessonIndex])
  const stages = $derived(book.method.stages)
  const last = $derived(stageIndex === stages.length - 1)
  const stage = $derived(stages[stageIndex])
  const all = $derived(book.chapters.flatMap((c) => c.steps))
  const deck = $derived(book.sets[setIndex])
  const sources = $derived(cloud.books.available)
  const source = $derived(sources[sourceIndex] ?? sources[0])
  const library = $derived([
    ...cloud.methods.builtins,
    ...cloud.methods.drafts,
    ...cloud.methods.published
  ])
  const problem = $derived.by(() => {
    try {
      validate(book)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  })
  function select(c: number, i = 0) {
    recording = false
    chapterIndex = c
    lessonIndex = i
  }
  export function record(token: string) {
    if (choosing) picker?.record(token)
    else moves?.record(token)
  }
  function moveItem(list: (Chapter | Step | Stage)[], from: number, to: number) {
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
  }
  function add(s = newStep()) {
    chapter.steps.push(s)
    select(chapterIndex, chapter.steps.length - 1)
    reuse = false
  }
  function importLesson(s: Step) {
    const copy = JSON.parse(JSON.stringify(s)) as Step
    copy.id = uid()
    delete copy.requires
    delete copy.review
    if (copy.stage !== undefined) {
      const target = source.method.stages[copy.stage!]
      copy.stage = stages.findIndex(
        (m) => m.mask === target.mask && m.test === target.test && m.auf === target.auf
      )
    }
    const credit = source.title + ' · ' + source.id + '@' + source.version + ' ' + (source.credits ?? '')
    if (!book.credits?.includes(credit)) book.credits = [book.credits, credit].filter(Boolean).join('\n')
    add(copy)
  }
  function remove(ids: string[]) {
    for (const s of all) if (ids.includes(s.requires ?? '')) delete s.requires
    for (const set of book.sets) set.cards = set.cards.filter((id) => !ids.includes(id))
    for (const t of book.triggers) t.steps = t.steps.filter((s) => !ids.includes(s.ref ?? ''))
  }
  function editStage(to: number) {
    const old = [...stages]
    if (to === -1) stages.splice(stageIndex, 1)
    else if (to === -2)
      stages.splice(stages.length - 1, 0, { name: 'New stage', mask: full, auf: false })
    else moveItem(stages, stageIndex, to)
    for (const s of all) if (s.stage !== undefined) s.stage = stages.indexOf(old[s.stage!])
    stageIndex = to === -2 ? stages.length - 2 : to === -1 ? 0 : to
  }
  function snapshot() {
    const result = $state.snapshot(book)
    if (
      !library.some((m) => JSON.stringify(m) === JSON.stringify(result.method)) ||
      result.method.id.startsWith('draft-')
    )
      result.method.id = 'course-' + uid()
    return result
  }
</script>

{#if choosing}
  {@const { index, save: extract, add: lesson } = choosing}
  <AlgorithmLibrary
    bind:this={picker}
    {cloud}
    close={() => (choosing = undefined)}
    pick={choose}
    initial={extract
      ? {
          ...(step.focus || step.goal === 'edges' || step.goal === 'corners'
            ? { focus: lessonFocus(step, book.method, index) }
            : {}),
          title: step.title,
          category: chapter.title.slice(0, 48),
          notation: (index ? step.alternatives![index - 1] : step.moves).join(' '),
          credit: book.credits?.slice(0, 240) ?? ''
        }
      : undefined}
    target={extract
      ? undefined
      : {
          step: lesson ?? step,
          method: book.method,
          index,
          label: lesson
            ? 'Add lesson to ' + chapter.title
            : index
              ? 'Use as alternative ' + index
              : 'Use algorithm'
        }}
  />
{/if}
<div class="editor" class:concealed={!!choosing}>
  <div class="barline">
    <button onclick={cancel}><ChevronLeft size={16} />Cancel</button>
    <input aria-label="Course title" maxlength="60" bind:value={book.title} />
    <button
      class="primary"
      data-owner
      disabled={!!problem || recording}
      onclick={() => save(snapshot())}
    >
      <Check size={16} />Save draft
    </button>
  </div>
  <div class="barline tabs">
    {#each ['Lessons', 'Method', 'Review sets', 'Credits'] as name}
      <button
        class:active={name === tab}
        onclick={() => {
          tab = name
          recording = false
        }}
      >
        {name}
      </button>
    {/each}
  </div>
  {#if tab === 'Lessons'}
    <div class="columns">
      <div class="rail">
        {#each book.chapters as c, i}
          <button class="chapter" style:color={c.color} onclick={() => select(i)}>
            {i + 1} · {c.title || 'Untitled'}
          </button>
          {#if chapterIndex === i}
            {#each c.steps as s, j}
              <button class:active={lessonIndex === j} onclick={() => select(i, j)}>
                {j + 1}. {s.title || 'Untitled'}
              </button>
            {/each}
            <button class="link" onclick={() => add()}><Plus size={14} />Add lesson</button>
            <button
              class="link"
              disabled={recording}
              onclick={() => (choosing = { index: 0, add: newStep() })}
            >
              Add from library
            </button>
            <button class="link" onclick={() => (reuse = !reuse)}>Reuse a lesson</button>
          {/if}
        {/each}
        <button
          class="link"
          onclick={() => {
            book.chapters.push(newChapter())
            select(book.chapters.length - 1)
          }}
        >
          <Plus size={14} />Add chapter
        </button>
      </div>
      <div class="detail">
        {#if reuse}
          <label>
            Source course<select bind:value={sourceIndex}>
              {#each sources as b, i}<option value={i}>{b.title}</option>{/each}
            </select>
          </label>
          <label>
            Copy lesson and algorithm<select
              onchange={(e) => {
                const s = source.chapters
                  .flatMap((c) => c.steps)
                  .find((s) => s.id === e.currentTarget.value)
                if (s) importLesson(s)
              }}
            >
              <option value="">Choose a lesson…</option>
              {#each source.chapters as c}<optgroup label={c.title}>
                  {#each c.steps as s}<option value={s.id}>{s.title}</option>{/each}
                </optgroup>{/each}
            </select>
          </label>
        {/if}
        <div class="barline">
          <label>Chapter title<input maxlength="60" bind:value={chapter.title} /></label>
          <input type="color" aria-label="Chapter colour" bind:value={chapter.color} />
          {#each [-1, 1] as by}
            <button
              title={'Move chapter ' + (by < 0 ? 'up' : 'down')}
              disabled={!book.chapters[chapterIndex + by]}
              onclick={() => {
                moveItem(book.chapters, chapterIndex, chapterIndex + by)
                select(chapterIndex + by)
              }}
            >
              {#if by < 0}<ArrowUp size={15} />{:else}<ArrowDown size={15} />{/if}
            </button>
          {/each}
          <button
            title="Remove chapter"
            disabled={book.chapters.length === 1}
            onclick={() => {
              remove(chapter.steps.map((s) => s.id))
              book.chapters.splice(chapterIndex, 1)
              select(0)
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
        <div class="barline">
          <label>Lesson title<input maxlength="120" bind:value={step.title} /></label>
          {#each [-1, 1] as by}
            <button
              title={'Move lesson ' + (by < 0 ? 'up' : 'down')}
              disabled={!chapter.steps[lessonIndex + by]}
              onclick={() => {
                moveItem(chapter.steps, lessonIndex, lessonIndex + by)
                select(chapterIndex, lessonIndex + by)
              }}
            >
              {#if by < 0}<ArrowUp size={15} />{:else}<ArrowDown size={15} />{/if}
            </button>
          {/each}
          <button
            title="Remove lesson"
            disabled={chapter.steps.length === 1}
            onclick={() => {
              remove([step.id])
              chapter.steps.splice(lessonIndex, 1)
              select(chapterIndex)
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
        {#key step.id}
          <LessonMoves
            bind:this={moves}
            bind:step={chapter.steps[lessonIndex]}
            method={book.method}
            bind:recording
            browse={(index, save) => (choosing = { index, save })}
          />
        {/key}
        <label>Coaching<textarea rows="2" maxlength="2000" bind:value={step.tip}></textarea></label>
        {#if step.guide}<label>Lesson guide<input bind:value={step.guide} /></label>{/if}
        <label>
          Chapter guide<textarea rows="2" maxlength="2000" bind:value={chapter.guide}></textarea>
        </label>
        <div class="barline">
          <label>
            Completion<select
              value={step.grade ?? 'solve'}
              onchange={(e) => (step.grade = e.currentTarget.value as Step['grade'])}
            >
              <option value="solve">Reach the goal</option><option value="follow">
                Guided practice
              </option>
              <option value="exact">Exact algorithm</option><option value="unaided">
                Without hints
              </option>
            </select>
          </label>
          <label>
            Successes<input
              type="number"
              min="1"
              max="100"
              value={step.count ?? 1}
              onchange={(e) => (step.count = e.currentTarget.valueAsNumber)}
            />
          </label>
        </div>
        <label>
          Prerequisite<select bind:value={step.requires}>
            <option value="">None</option>{#each all.slice(0, all.indexOf(step)) as s}<option
                value={s.id}
              >
                {s.title}
              </option>{/each}
          </select>
        </label>
        {#if book.sets.length}
          <label>
            Suggested review set<select bind:value={step.review}>
              <option value="">First set containing this lesson</option>
              {#each book.sets as s}<option value={s.id}>{s.name}</option>{/each}
            </select>
          </label>
        {/if}
        <label class="check">
          <input type="checkbox" bind:checked={step.optional} /> Optional lesson
        </label>
      </div>
    </div>
  {:else if tab === 'Method'}
    <label>
      Use a method snapshot<select
        onchange={(e) => {
          const m = library.find((m) => m.id === e.currentTarget.value)
          if (m) {
            book.method = readMethod(m)
            stageIndex = 0
            for (const s of all) if (s.stage !== undefined) s.stage = -1
          }
          e.currentTarget.value = ''
        }}
      >
        <option value="">Choose a method and remap stage goals…</option>
        {#each library as m}<option value={m.id}>{m.name}</option>{/each}
      </select>
    </label>
    <label>Method name<input maxlength="48" bind:value={book.method.name} /></label>
    <div class="columns">
      <div class="rail">
        {#each stages as s, i}<button class:active={stageIndex === i} onclick={() => (stageIndex = i)}>
            {i + 1}. {s.name}
          </button>{/each}
        <button class="link" disabled={stages.length >= maxStages} onclick={() => editStage(-2)}>
          + Add stage
        </button>
      </div>
      <div class="detail">
        <div class="barline">
          <label>Stage name<input maxlength="32" bind:value={stage.name} /></label>
          {#if !last}
            <button
              title="Move stage up"
              disabled={!stageIndex}
              onclick={() => editStage(stageIndex - 1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              title="Move stage down"
              disabled={stageIndex === stages.length - 2}
              onclick={() => editStage(stageIndex + 1)}
            >
              <ArrowDown size={15} />
            </button>
            <button title="Remove stage" onclick={() => editStage(-1)}><Trash2 size={15} /></button>
          {/if}
        </div>
        {#if !last}
          <label>
            Target preset<select
              onchange={(e) => {
                const p = presets[Number(e.currentTarget.value)]
                if (p) {
                  stage.mask = p.mask
                  stage.auf = p.auf
                  stage.test = p.test
                }
                e.currentTarget.value = ''
              }}
            >
              <option value="">Apply a target…</option>{#each presets as p, i}<option value={i}>
                  {p.name}
                </option>{/each}
            </select>
          </label>
        {/if}
        <TargetNet bind:mask={stage.mask} editing={true} {last} />
        {#if !last}
          <label>
            Additional test<select bind:value={stage.test}>
              <option value={undefined}>None</option><option value="edges">
                Orient all edges
              </option><option value="corners">Place all corners, ignore twists</option>
            </select>
          </label>
          <label class="check">
            <input type="checkbox" bind:checked={stage.auf} />Allow a U adjustment
          </label>
        {/if}
        <label>
          Chapter for new lesson<select bind:value={chapterIndex} onchange={() => (lessonIndex = 0)}>
            {#each book.chapters as c, i}<option value={i}>{c.title}</option>{/each}
          </select>
        </label>
        <button
          class="outline"
          onclick={() =>
            (choosing = { index: 0, add: { ...newStep(), goal: 'stage', stage: stageIndex } })}
        >
          Add algorithm to this stage
        </button>
        <MoveSet goal={stage} editing={true} change={(bits) => (stage.allowed = bits)} />
      </div>
    </div>
  {:else if tab === 'Review sets'}
    <div class="columns">
      <div class="rail">
        {#each book.sets as s, i}<button class:active={setIndex === i} onclick={() => (setIndex = i)}>
            {s.name}
          </button>{/each}
        <button
          class="link"
          onclick={() => {
            book.sets.push({
              id: uid(),
              name: 'New set',
              color: chapter.color,
              cards: chapter.steps.map((s) => s.id)
            })
            setIndex = book.sets.length - 1
          }}
        >
          + Add review set
        </button>
      </div>
      <div class="detail">
        {#if deck}
          <div class="barline">
            <label>Set name<input bind:value={deck.name} /></label>
            <button
              title="Remove set"
              onclick={() => {
                for (const l of all) if (l.review === deck.id) delete l.review
                book.sets.splice(setIndex, 1)
                setIndex = 0
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <div class="barline">
            <label>
              Problems<input
                type="number"
                min="1"
                max="100"
                value={deck.size ?? 20}
                onchange={(e) => (deck.size = e.currentTarget.valueAsNumber)}
              />
            </label>
            <label>
              Countdown (s)<input
                type="number"
                min="1"
                max="10"
                value={deck.countdown ?? 3}
                onchange={(e) => (deck.countdown = e.currentTarget.valueAsNumber)}
              />
            </label>
            <label>
              Perfect sessions per badge<input
                type="number"
                min="1"
                max="100"
                value={deck.badgeGoal ?? defaultBadgeGoal}
                onchange={(e) => (deck.badgeGoal = e.currentTarget.valueAsNumber)}
              />
            </label>
          </div>
          {#each [...book.chapters, { title: 'Triggers', steps: book.triggers
                .map((t) => t.steps[0].step)
                .filter((s) => !!s) }] as c}
            {#if c.steps.length}<h3>{c.title}</h3>{/if}
            {#each c.steps as s}<label class="check">
                <input
                  type="checkbox"
                  checked={deck.cards.includes(s.id)}
                  onchange={(e) =>
                    (deck.cards = e.currentTarget.checked
                      ? [...deck.cards, s.id]
                      : deck.cards.filter((id) => id !== s.id))}
                />{s.title}
              </label>{/each}
          {/each}
        {:else}<p>Add a set to schedule recognition and execution drills for this course.</p>{/if}
      </div>
    </div>
  {:else}
    {#if book.origin}<p>Copied from {book.origin}</p>{/if}
    <label>
      Sources and credits<textarea rows="6" maxlength="2000" bind:value={book.credits}></textarea>
    </label>
  {/if}
  {#if problem}<p class="warning" role="alert">{problem}</p>{:else}
    <div class="barline bottom">
      <small>All lessons verified</small><button data-owner onclick={() => save(snapshot(), true)}>
        Save as copy
      </button><button class="primary" data-owner disabled={recording} onclick={() => save(snapshot())}>
        Save changes
      </button>
    </div>
  {/if}
</div>

<style>
  .concealed {
    display: none;
  }
  .editor {
    margin-top: 20px;
    overflow-wrap: anywhere;
  }
  .editor button {
    padding: 9px;
    margin: 0;
    width: auto;
    font-size: 13px;
  }
  .barline,
  .columns {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .columns {
    display: grid;
    grid-template-columns: minmax(160px, 24%) minmax(0, 1fr);
    align-items: start;
    gap: 20px;
  }
  .tabs {
    margin: 14px 0;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .rail {
    max-height: 54vh;
    overflow: auto;
    display: grid;
    align-content: start;
    gap: 3px;
  }
  .rail button {
    justify-content: start;
    text-align: left;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .chapter {
    font-weight: 700;
    background: #101721;
  }
  .detail {
    display: grid;
    grid-template-columns: 100%;
    gap: 11px;
    padding-bottom: 8px;
  }
  label,
  small {
    color: var(--muted);
    font-size: 12px;
    min-width: 0;
  }
  .barline label,
  .barline input {
    flex: 1;
  }
  input,
  select,
  textarea {
    display: block;
    margin-top: 5px;
    min-width: 0;
    width: 100%;
    font:
      400 14px Inter,
      sans-serif;
    color: var(--text);
    padding: 9px 11px;
    background: #0e141e;
    border: 1px solid #364158;
    border-radius: 8px;
  }
  input[type='color'] {
    max-width: 39px;
    height: 38px;
    padding: 3px;
  }
  label.check {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  input[type='checkbox'] {
    width: auto;
    accent-color: var(--mint);
    margin: 0;
  }
  textarea {
    resize: vertical;
  }
  .bottom {
    justify-content: flex-end;
    margin-top: 16px;
  }
  .bottom small {
    color: var(--mint);
    margin-right: auto;
  }
  @media (max-width: 640px) {
    .columns {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }
    .rail {
      max-height: 155px;
    }

    .tabs {
      gap: 0;
    }
    .barline label {
      flex-basis: 130px;
    }
    .barline > input {
      flex-basis: 100%;
    }
  }
</style>
