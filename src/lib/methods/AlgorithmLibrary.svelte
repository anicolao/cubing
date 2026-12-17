<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { tick, untrack } from 'svelte'
  import { ChevronLeft, Plus, Radio, Copy, Globe, Check, LayoutGrid, List } from '@lucide/svelte'
  import {
    appearance,
    algorithmMask,
    isF2L,
    suggestedFocus,
    validFocus,
    recognitionFocus,
    everything,
    type DisplayMode
  } from '../focus.ts'
  import MaskEditor from './MaskEditor.svelte'
  import PracticeDisplay from '../ui/PracticeDisplay.svelte'
  import AlgorithmGrid from './AlgorithmGrid.svelte'
  import AlgorithmPractice from './AlgorithmPractice.svelte'
  import { inverse } from '../cube.ts'
  import { groupAlgorithms, findAlgorithms, recordTurn, type Algorithm } from '../algorithms.ts'
  import {
    tokens,
    checkStep,
    startingMoves,
    goals,
    lessonConstraints,
    lessonFocus,
    type Step
  } from '../book.ts'
  import type { Method } from '../method.ts'
  import type { Cloud } from '../account/cloud.svelte.ts'
  import MoveField from './MoveField.svelte'
  import SequencePreview from './SequencePreview.svelte'
  type Target = { step: Step; method: Method; index: number; label: string }
  let {
    cloud,
    close,
    pick,
    target,
    initial,
    startInGrid = false
  }: {
    startInGrid?: boolean
    cloud: Cloud
    close: () => void
    pick?: (a: Algorithm, override?: string) => void
    target?: Target
    initial?: Omit<Algorithm, 'id'>
  } = $props()
  const library = $derived(cloud.algorithms)
  let query = $state(''),
    category = $state(''),
    scope = $state('All'),
    selected = $state(''),
    message = $state(''),
    error = $state(''),
    confirm = $state(''),
    recording = $state(false)
  let draft = $state(untrack(() => initial))
  const rows = $derived.by(() => {
    if (scope === 'Mine') return library.mine
    if (scope === 'Community') return library.community
    if (scope === 'System') return library.system
    const mine = new Set(library.mine.map((a) => a.id))
    return [...library.mine, ...library.system, ...library.community.filter((a) => !mine.has(a.id))]
  })
  const categories = $derived([...new Set(rows.map((a) => a.category))].sort())
  let onlyFits = $state(false)
  const goal = $derived(
    target?.step.stage !== undefined
      ? target.method.stages[target.step.stage]?.name
      : target && target.step.goal !== 'stage'
        ? target.step.goal === 'mask'
          ? 'Selected facelets'
          : goals[target.step.goal]
        : ''
  )
  function trial(moves: string[], source?: Algorithm) {
    if (!target) return
    const s = target.step
    // Alternatives always rehearse from the primary solution's starting position.
    return {
      ...s,
      ...(target.index && s.goal === 'mask' ? { focus: lessonFocus(s, target.method) } : {}),
      ...(source && !target.index ? { sources: [source], focus: overrides[source.id] ?? s.focus } : {}),
      moves,
      setup: target.index ? startingMoves(s) : s.setup,
      alternatives: []
    }
  }
  function problem(s?: Step) {
    if (!s || !target) return ''
    if (!s.moves.length) return 'Enter an algorithm.'
    try {
      checkStep(s, target.method)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  }
  const fits = $derived.by(
    () =>
      new Set(target ? rows.filter((a) => !problem(trial(tokens(a.notation), a))).map((a) => a.id) : [])
  )
  const matches = $derived.by(() => {
    const matching = findAlgorithms(rows, query, category, facing().cue)
    if (!target) return matching
    const compatible = matching.filter((a) => fits.has(a.id))
    return onlyFits ? compatible : [...compatible, ...matching.filter((a) => !fits.has(a.id))]
  })
  const hits = $derived(
    groupAlgorithms(matches).map((group) => {
      const stage = goal === 'First two layers' ? 'F2L' : goal
      return (
        group.find((a) => a.id === selected) ??
        group.find((a) => stage && (a.title === stage || a.category === stage)) ??
        group[0]
      )
    })
  )
  const current = $derived(matches.find((a) => a.id === selected) ?? hits[0])
  const aliases = $derived(matches.filter((a) => a.notation === current?.notation))
  let mode = $state<DisplayMode>('masked')
  let overrides = $state<Record<string, string>>({})
  let practising = $state(false),
    draw = $state(0)
  let explorer = $state<SequencePreview>()
  let drill = $state<AlgorithmPractice>()
  function retry() {
    draw++
  }
  let view = $state<'list' | 'grid' | 'detail'>(untrack(() => (startInGrid ? 'grid' : 'list')))
  let root: HTMLDivElement
  function select(id: string) {
    selected = id
    confirm = message = error = ''
  }
  async function openCard(id: string) {
    const dialog = root.closest('dialog')
    select(id)
    view = 'detail'
    await tick()
    dialog?.scrollTo(0, 0)
    root.querySelector<HTMLButtonElement>('.back-grid')?.focus({ preventScroll: true })
  }
  async function backToGrid() {
    practising = false
    view = 'grid'
    await tick()
    root.querySelector<HTMLButtonElement>('.cards [aria-pressed=true]')?.focus({ preventScroll: true })
  }
  function preview(a: Omit<Algorithm, 'id'> & { id?: string }) {
    const answer = tokens(a.notation)
    const candidate = trial(answer, a.id ? (a as Algorithm) : undefined)
    const setup = candidate ? startingMoves(candidate) : inverse(answer)
    const custom = a.id ? overrides[a.id] : a.focus
    const category =
      target && target.step.goal !== 'solve' && target.step.goal !== 'mask'
        ? target.step.goal
        : a.category
    const mask =
      custom ??
      target?.step.focus ??
      (a.id?.startsWith('sys-') ? undefined : a.focus) ??
      suggestedFocus(answer, category, {
        setup,
        source: a,
        title: a.title,
        method: target?.method,
        stage: target?.step.stage
      })
    return { answer, candidate, setup, mask }
  }
  const item = $derived(draft ?? current)
  const { answer, candidate, setup, mask } = $derived(
    item ? preview(item) : { answer: [], candidate: undefined, setup: [], mask: everything }
  )
  const f2l = $derived(
    !!item &&
      isF2L(
        item.category,
        target?.step.stage === undefined ? undefined : target.method.stages[target.step.stage],
        item.title
      )
  )
  const constraints = $derived(
    target && candidate
      ? lessonConstraints(candidate, target.method, mask)
      : algorithmMask(mask, item?.category, item?.title)
  )
  const display = $derived.by(() => {
    draw
    return appearance(mask, mode, [], constraints)
  })
  function setMask(value?: string) {
    if (mode === 'original') mode = 'masked'
    if (draft) {
      if (value) draft.focus = value
      else delete draft.focus
    } else if (value) overrides[current.id] = value
    else delete overrides[current.id]
  }
  function saveMask() {
    try {
      const { title, category: group, credit, notation } = current
      const saved = library.save({ title, category: group, credit, notation, focus: mask })
      delete overrides[current.id]
      scope = 'Mine'
      category = query = error = ''
      selected = saved.id
      message = 'Mask saved to your library'
    } catch (e) {
      error = (e as Error).message
    }
  }
  const feedback = $derived(problem(candidate))
  function edit(copy?: Algorithm) {
    error = message = confirm = ''
    const group = copy && recognitionFocus(copy.category, undefined, copy)
    const preserve =
      copy &&
      (overrides[copy.id] ||
        (!copy.id.startsWith('sys-') && copy.focus) ||
        (group && group !== everything))
    draft = {
      title: copy?.title ?? '',
      category: copy?.category ?? (category || 'Personal'),
      notation: copy?.notation ?? '',
      credit: copy?.credit ?? '',
      ...(preserve ? { focus: mask } : {})
    }
  }
  function save() {
    if (!draft) return
    try {
      const a = library.save({
        ...draft,
        title: draft.title.trim(),
        category: draft.category.trim()
      })
      draft = undefined
      onlyFits = false
      selected = a.id
      if (view === 'grid') view = 'detail'
      scope = 'Mine'
      category = query = error = ''
      message = cloud.owner ? 'Saved privately' : 'Saved on this device'
      if (initial) pick?.(a)
    } catch (e) {
      error = (e as Error).message
    }
  }
  async function publish(a: Algorithm) {
    confirm = error = message = ''
    try {
      await library.publish(a)
      message = 'Published ' + a.title
    } catch (e) {
      error = (e as Error).message
    }
  }
  export function record(token: string) {
    if (practising) drill?.turn(token)
    else if (recording && draft) draft.notation = recordTurn(answer, token).join(' ')
    else explorer?.turn(token)
  }
</script>

<div class="algorithms" class:paged={view === 'grid' && !draft} bind:this={root}>
  <div class="line">
    {#if view === 'detail' && !draft}
      <button class="back-grid" onclick={backToGrid}><ChevronLeft size={16} />Back to grid</button>
    {:else}
      <button onclick={close}>
        <ChevronLeft size={16} />{target || initial ? 'Back to editor' : 'Back to courses'}
      </button>
    {/if}
    <h3>Algorithm library</h3>
    {#if !draft && !practising}<button class="outline" onclick={() => edit()}>
        <Plus size={15} />New algorithm
      </button>{/if}
  </div>
  {#if target}<small>
      {facing().cue(target.step.title)} · Goal {goal} · {target.index ||
      target.step.setup ||
      target.step.route
        ? 'Keep this lesson’s scramble'
        : 'Rebuild the scramble from each solution'}
    </small>{/if}
  {#if library.message}<p role="alert">{library.message}</p>{/if}
  {#if !draft && view !== 'detail'}
    <div class="line filters">
      <input
        disabled={practising}
        type="search"
        aria-label="Find an algorithm"
        placeholder="Search names or moves"
        bind:value={query}
      />
      <select disabled={practising} aria-label="Algorithm category" bind:value={category}>
        <option value="">All categories</option>
        {#each categories as c}<option>{c}</option>{/each}
      </select>
      <select
        disabled={practising}
        aria-label="Algorithm source"
        bind:value={scope}
        onchange={() => (category = '')}
      >
        {#each ['All', 'Mine', 'System', 'Community'] as name}<option>{name}</option>{/each}
      </select>
      {#if target}<button
          disabled={practising}
          class:active={onlyFits}
          aria-pressed={onlyFits}
          onclick={() => (onlyFits = !onlyFits)}
        >
          Fits goal only
        </button>{/if}
      <div class="views" role="group" aria-label="Library view">
        <button
          aria-label="List"
          class:active={view === 'list'}
          aria-pressed={view === 'list'}
          disabled={practising}
          onclick={() => (view = 'list')}
        >
          <List size={15} /><span>List</span>
        </button>
        <button
          aria-label="Grid"
          class:active={view === 'grid'}
          aria-pressed={view === 'grid'}
          disabled={practising}
          onclick={() => (view = 'grid')}
        >
          <LayoutGrid size={15} /><span>Grid</span>
        </button>
      </div>
    </div>
  {/if}
  {#if view === 'grid' && !draft && hits.length}
    <AlgorithmGrid
      items={hits}
      {selected}
      {preview}
      fits={target ? fits : undefined}
      open={openCard}
      masked={mode !== 'original'}
    />
  {:else}
    <div class="layout" class:editing={!!draft || view !== 'list'}>
      {#if !draft && view !== 'detail'}
        <div class="result">
          <small>{hits.length} {hits.length === 1 ? 'algorithm' : 'algorithms'}</small>
          <div class="list">
            {#each hits as a (a.id)}
              <button
                class:active={a.notation === current?.notation}
                disabled={practising}
                aria-pressed={a.notation === current?.notation}
                onclick={() => select(a.id)}
              >
                <b>
                  {facing().cue(a.title)}
                  {#if target && fits.has(a.id)}<Check size={13} color="var(--mint)" />{/if}
                </b>
                <small>{a.category} · {tokens(a.notation).length} moves</small>
              </button>
            {:else}<p>
                {scope === 'Community' && !cloud.owner
                  ? 'Sign in to explore community algorithms.'
                  : onlyFits
                    ? 'No matches. Turn off “Fits goal only” to explore other solutions.'
                    : 'No matches. Try another category or create an algorithm.'}
              </p>{/each}
          </div>
        </div>
      {/if}
      {#if item}
        <div class="detail">
          {#if draft}
            <div class="line">
              <label>Algorithm name<input maxlength="120" bind:value={draft.title} /></label>
              <label>Category<input maxlength="48" bind:value={draft.category} /></label>
            </div>
            <label>Source or credits<input maxlength="240" bind:value={draft.credit} /></label>
            <div class="line">
              <MoveField
                label="Algorithm"
                moves={answer}
                readonly={recording}
                change={(m) => (draft!.notation = m.join(' '))}
              />
              <button
                class="link"
                onclick={() => {
                  if (!recording) draft!.notation = ''
                  recording = !recording
                }}
              >
                <Radio size={15} />{recording ? 'Stop recording' : 'Record from cube'}
              </button>
            </div>
            <small>Save the moves on their own. Each lesson supplies its own scramble and goal.</small>
          {:else}
            <div>
              <strong>{facing().cue(item.title)}</strong>
              <small>
                {item.category} · {answer.length} moves {item.credit ? ' · ' + item.credit : ''}
              </small>
            </div>
          {/if}
          {#if !draft && aliases.length > 1}
            <label>
              Same moves · {aliases.length} uses
              <select
                aria-label="Algorithm use"
                disabled={practising}
                value={current.id}
                onchange={(e) => {
                  selected = e.currentTarget.value
                  message = error = confirm = ''
                }}
              >
                {#each aliases as a, i}<option value={a.id}>
                    {facing().cue(a.title)} · {a.category}{library.mine.includes(a)
                      ? ' · Mine ' + (i + 1)
                      : ''}
                  </option>{/each}
              </select>
            </label>
          {/if}
          <PracticeDisplay bind:mode {mask} {constraints} shuffle={retry} />
          {#if practising}
            <AlgorithmPractice
              bind:this={drill}
              {f2l}
              {constraints}
              {setup}
              {answer}
              appearance={display}
              {retry}
              close={() => (practising = false)}
            />
          {:else}
            <MaskEditor {mask} change={setMask} reset={() => setMask()} />
            <SequencePreview
              bind:this={explorer}
              capture={recording ? 'answer' : undefined}
              setup={recording ? [] : setup}
              {answer}
              appearance={display}
            >
              {#if target}<small class:issue={!!feedback}>{feedback || 'Fits this lesson'}</small>
              {:else}<small>
                  {mode === 'scrambled'
                    ? 'Apply the setup to the mixed background.'
                    : 'From solved, reverse the solution to set up the case.'}
                </small>{/if}
            </SequencePreview>
            <div class="line">
              {#if draft}
                <button
                  class="primary"
                  data-owner
                  disabled={recording || !answer.length || !validFocus(mask)}
                  onclick={save}
                >
                  <Check size={15} />Save algorithm
                </button>
                <button
                  onclick={() => {
                    recording = false
                    error = ''
                    if (initial) close()
                    else draft = undefined
                  }}
                >
                  Cancel
                </button>
              {:else}
                {#if pick}
                  <button
                    class="primary"
                    disabled={!validFocus(mask)}
                    onclick={() => pick(current, overrides[current.id])}
                  >
                    {target?.label ?? 'Use algorithm'}
                  </button>
                {/if}
                {#if !target}
                  <button
                    class="primary"
                    disabled={!validFocus(mask)}
                    onclick={() => {
                      selected = current.id
                      message = ''
                      practising = true
                      retry()
                    }}
                  >
                    Practice algorithm
                  </button>
                {/if}
                {#if overrides[current.id] !== undefined}
                  <button class="outline" data-owner disabled={!validFocus(mask)} onclick={saveMask}>
                    Save mask
                  </button>
                {/if}
                <button onclick={() => edit(current)}><Copy size={15} />Edit a copy</button>
                {#if cloud.owner && library.mine.includes(current) && !library.community.some((a) => a.id === current.id)}
                  <button data-owner onclick={() => (confirm = current.id)}>
                    <Globe size={15} />Publish
                  </button>
                {/if}
              {/if}
            </div>
            {#if !draft && confirm === current.id}
              <div class="line">
                <small>
                  Share this edition permanently with all signed-in solvers? Check credits and reuse
                  rights first.
                </small>
                <button class="outline" onclick={() => (confirm = '')}>Cancel</button>
                <button class="primary" data-owner onclick={() => publish(current)}>
                  Publish algorithm
                </button>
              </div>
            {/if}
          {/if}
          {#if message}<small role="status">{message}</small>{/if}
          {#if error}<small class="issue" role="alert">{error}</small>{/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .algorithms,
  .detail {
    display: grid;
    gap: 14px;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
  }
  .algorithms {
    margin-top: 15px;
  }
  .algorithms.paged {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    gap: 8px;
    margin-top: 8px;
  }
  .paged > .line {
    flex: none;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(180px, 27%) minmax(0, 1fr);
    gap: 18px;
  }
  .layout.editing {
    grid-template-columns: minmax(0, 1fr);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .line label,
  .filters input {
    flex: 1;
    min-width: 145px;
  }
  label select {
    width: 100%;
    margin-top: 4px;
  }
  .views {
    display: flex;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--line);
    background: #0e141e;
    border-radius: 10px;
  }
  .views button {
    gap: 6px;
    border-radius: 7px;
    padding: 8px 10px;
  }
  .views button:not(.active) {
    color: var(--muted);
  }
  .filters select {
    max-width: 100%;
  }
  h3 {
    margin: 0 auto 0 0;
  }
  strong {
    display: block;
    font: 600 22px var(--display);
    margin-bottom: 6px;
  }
  button {
    padding: 9px 10px;
    font-size: 13px;
  }
  .line button {
    width: auto;
    margin: 0;
  }
  .list {
    max-height: 48vh;
    overflow: auto;
    margin-top: 6px;
    scrollbar-width: thin;
  }
  .list button {
    display: grid;
    justify-content: start;
    gap: 4px;
    width: 100%;
    text-align: left;
  }
  .list button:hover {
    background: #263248;
  }
  .list .active small,
  [role='status'] {
    color: var(--mint);
  }
  small,
  label {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.5;
  }
  .issue,
  [role='alert'] {
    color: #ffac93;
  }
  input,
  select {
    border: 1px solid var(--line);
    background: #0e141e;
    padding: 10px;
    color: var(--text);
    border-radius: 8px;
    margin: 0;
    font-size: 14px;
  }
  label input {
    margin-top: 4px;
  }
  @media (max-width: 750px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .list {
      max-height: 145px;
    }
    .filters input {
      flex-basis: 100%;
    }
    .filters select:first-of-type {
      flex-grow: 1.24;
    }
    .filters select {
      padding-inline: 6px;
      min-width: 0;
      flex: 1;
    }
    .views span {
      display: none;
    }
    .views button {
      padding: 8px;
    }
    .filters > button {
      order: 1;
    }
    .algorithms {
      gap: 10px;
    }
    .line:first-child > button:first-child {
      padding-left: 0;
    }
    .line:first-child h3 {
      order: -1;
      flex-basis: 100%;
    }
    .line:first-child > button.outline {
      margin-left: auto;
    }
  }
  @media (max-width: 350px) {
    .paged .line:first-child button {
      font-size: 12px;
      gap: 4px;
      padding-inline: 4px;
    }
  }
  @media (max-height: 560px) {
    .algorithms.paged {
      margin-top: 0;
      gap: 5px;
    }
    .paged .line:first-child {
      margin-right: 34px;
    }
    .paged .line:first-child h3 {
      display: none;
    }
    .paged .line:first-child .outline {
      margin-left: auto;
    }
    .paged .filters input {
      flex-basis: 135px;
    }
    .paged > small {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: none;
    }
  }
</style>
