<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { BookOpen, Radio, Trash2, Check } from '@lucide/svelte'
  import MaskEditor from './MaskEditor.svelte'
  import PracticeDisplay from '../ui/PracticeDisplay.svelte'
  import { appearance, type DisplayMode } from '../focus.ts'
  import {
    maxAlternatives,
    offersYPrime,
    adjustedMoves,
    adjustments,
    lessonConstraints,
    lessonClips,
    lessonFocus,
    checkStep,
    goals,
    startingMoves,
    solution,
    type Step
  } from '../book.ts'
  import { faces, inverse, moveNames } from '../cube.ts'
  import { recordTurn } from '../algorithms.ts'
  import type { Method } from '../method.ts'
  import SequencePreview from './SequencePreview.svelte'
  import MoveField from './MoveField.svelte'
  let {
    step = $bindable(),
    method,
    recording = $bindable(),
    browse
  }: {
    step: Step
    method: Method
    recording: boolean
    browse: (index: number, save?: boolean) => void
  } = $props()
  let index = $state(0)
  let mode = $state<DisplayMode>('masked'),
    draw = $state(0)
  const clips = $derived(lessonClips(step, index))
  const mask = $derived(lessonFocus(step, method, index, clips))
  const constraints = $derived(lessonConstraints(step, method, mask))
  const display = $derived.by(() => {
    draw
    return appearance(mask, mode, clips, constraints)
  })
  let preview = $state<SequencePreview>()
  let capturingSetup = $state(false)
  let rotation = $state('')
  const previewTurn = $derived(recording ? '' : rotation)
  const answer = $derived(index ? step.alternatives![index - 1] : step.moves)
  const setup = $derived(startingMoves(step))
  const source = $derived(step.sources?.[index])
  const goal = $derived(
    step.stage !== undefined
      ? method.stages[step.stage]?.name
      : step.goal === 'stage'
        ? ''
        : step.goal === 'mask'
          ? 'Selected facelets'
          : goals[step.goal]
  )
  const problem = $derived.by(() => {
    if (!step.moves.length) return 'Enter the primary solution or pick an algorithm.'
    if (!setup.length) return 'Enter a scramble or generate one from the solution.'
    if (!answer.length) return 'Enter a solution or pick an algorithm.'
    try {
      checkStep(step, method)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  })
  function custom(moves: string[]) {
    step.setup = [...moves]
    delete step.route
    delete step.finish
  }
  function auto() {
    delete step.route
    delete step.setup
    delete step.finish
  }
  function update(moves: string[]) {
    if (step.route && !index) custom(setup)
    solution(step, index, moves)
  }
  function toggle(first: boolean) {
    if (!recording) {
      rotation = ''
      capturingSetup = first
      if (first) custom([])
      else update([])
    }
    recording = !recording
  }
  export function record(token: string) {
    if (!recording) return preview?.turn(token)
    if (capturingSetup) custom(recordTurn(setup, token))
    else update(recordTurn(answer, token))
  }
  export function show(n: number) {
    index = n
  }
</script>

<div class="line">
  <label>
    Goal<select
      value={step.stage !== undefined ? String(step.stage) : step.goal}
      onchange={(e) => {
        const v = e.currentTarget.value
        if (v !== 'pair') delete step.optimalMoves
        if (v === 'mask' || v in goals) {
          if (v === 'mask') step.focus = mask
          step.goal = v as Step['goal']
          delete step.stage
        } else {
          step.goal = 'stage'
          step.stage = Number(v)
        }
      }}
    >
      {#if step.stage === -1}<option disabled value="-1">Select a new goal…</option>{/if}
      <optgroup label={method.name}>
        {#each method.stages as s, i}<option value={String(i)}>{s.name}</option>{/each}
      </optgroup>
      <optgroup label="Practice targets">
        <option value="mask">Selected facelets</option>
        {#each Object.entries(goals) as [key, title]}<option value={key}>{title}</option>{/each}
      </optgroup>
    </select>
  </label>
  <small class="hint">
    {#if step.goal === 'mask'}
      Solve the colours selected in Edit mask on the final turn.
      {#if ['F2L', 'OLL'].includes(step.sources?.[0]?.category ?? '')}Keep the first two layers solved
        too.{/if}
    {:else}
      The mask guides recognition. The goal checks the full target on the final turn.
    {/if}
  </small>
</div>

<div class="line">
  <b>1 · Scramble</b>
  {#if step.route || step.finish}
    <button class="link" disabled={recording} onclick={() => custom(setup)}>Edit scramble</button>
  {/if}
  {#if step.setup || step.finish || step.route}
    <button class="link" disabled={recording} onclick={auto}>Generate from solution</button>
  {:else}
    <button class="link" disabled={recording} onclick={() => custom(setup)}>Custom scramble</button>
  {/if}
  {#if !recording || capturingSetup}
    <button class="link" onclick={() => toggle(true)}>
      <Radio size={14} />{recording ? 'Stop recording' : 'Record scramble'}
    </button>
  {/if}
</div>
{#if step.route}
  <small>
    Worked example · Scramble <strong>{step.route.scramble}</strong> then solve the cross with
    <strong>{step.route.cross}</strong>. Editing these moves converts the {step.route.clips.length} clips to
    one sequence.
  </small>
{:else if step.finish}
  <small>
    From solved, apply <strong>{step.finish.join(' ')}</strong> to mix the other pieces while keeping the goal
    intact. Then undo the primary solution.
  </small>
{:else if step.setup}
  <MoveField label="Scramble from solved" moves={setup} change={custom} readonly={recording} />
  <small>
    This scramble stays fixed when you change the solution. Start with {facing().hold}.
  </small>
{:else}
  <small>
    Automatic · Start solved and undo the primary solution, last move first.
    {#if step.title === 'New lesson' && step.moves.join(' ') === "R U R'" && !source}
      Replace the example R U R′ below to build your case.
    {:else}Changing the solution updates the scramble.{/if}
  </small>
{/if}

<div class="line">
  <label>
    Free face
    <select
      disabled={recording}
      value={step.freeFace ?? ''}
      onchange={(e) => {
        rotation = ''
        const face = e.currentTarget.value
        if (face !== 'U') {
          delete step.flexibleInsert
          delete step.optimalMoves
        }
        if (face) step.freeFace = face
        else delete step.freeFace
      }}
    >
      <option value="">None</option>
      {#each [...faces] as face}<option value={face}>{face}</option>{/each}
    </select>
  </label>
  {#if step.freeFace}
    <label>
      Preview adjustment
      <select disabled={recording} bind:value={rotation}>
        {#each adjustments(step.freeFace) as turn}
          <option value={turn}>{turn || 'As written'}</option>
        {/each}
      </select>
    </label>
  {/if}
  <small>
    Timed and spaced drills can turn this face after setup. Learn and Practice use the written setup.
  </small>
  {#if step.freeFace === 'U' && step.goal === 'pair'}
    <label>
      <input type="checkbox" bind:checked={step.flexibleInsert} />
      In Spaced, allow {step.optimalMoves ? 'U, U′ or U2' : 'any U turns'} that solve the final insert
    </label>
    <label>
      <input
        type="checkbox"
        checked={offersYPrime(step)}
        onchange={(e) => (step.showYPrime = e.currentTarget.checked)}
      />
      Offer a y′ demonstration for F/U solutions
    </label>
  {/if}
</div>

<div class="line">
  <b>2 · Solution</b>
  {#if step.alternatives?.length}
    <select aria-label="Preview solution" disabled={recording} bind:value={index}>
      <option value={0}>Primary</option>
      {#each step.alternatives as _, i}<option value={i + 1}>Alternative {i + 1}</option>{/each}
    </select>
  {/if}
  <button class="link" disabled={recording} onclick={() => browse(index)}>
    <BookOpen size={15} />Choose algorithm
  </button>
  {#if (step.alternatives?.length ?? 0) < maxAlternatives}
    <button
      class="link"
      disabled={recording}
      onclick={() => {
        step.alternatives = [...(step.alternatives ?? []), []]
        index = step.alternatives.length
      }}
    >
      + Alternative solution
    </button>
  {/if}
</div>
<div class="line">
  <MoveField
    label={index ? 'Alternative ' + index : 'Algorithm'}
    moves={answer}
    change={update}
    readonly={recording}
  />
  {#if index}
    <button
      title="Remove alternative"
      disabled={recording}
      onclick={() => {
        step.alternatives!.splice(index - 1, 1)
        step.sources?.splice(index, 1)
        index = 0
      }}
    >
      <Trash2 size={15} />
    </button>
  {/if}
  {#if !recording || !capturingSetup}
    <button class="link" onclick={() => toggle(false)}>
      <Radio size={14} />{recording ? 'Stop recording' : 'Record from cube'}
    </button>
  {/if}
</div>
<div class="line">
  {#if source}<small>
      {source.title} · {source.category}
      {source.credit ? ' · ' + source.credit : ''}
    </small>
  {:else}<button class="link" disabled={recording || !answer.length} onclick={() => browse(index, true)}>
      Save to algorithm library
    </button>{/if}
  {#if step.setup}
    <button
      class="link"
      disabled={recording || !setup.length || !setup.every((m) => moveNames.includes(m))}
      onclick={() => update(inverse(setup))}
    >
      Use inverse scramble
    </button>
  {/if}
</div>

{#if step.goal === 'pair' && step.freeFace === 'U'}
  <details>
    <summary>Spaced move limit</summary>
    <label>
      Shortest solution after free U alignment
      <input
        type="number"
        min="1"
        max="200"
        placeholder="No limit"
        value={step.optimalMoves ?? ''}
        onchange={(e) => {
          if (e.currentTarget.value) step.optimalMoves = e.currentTarget.valueAsNumber
          else delete step.optimalMoves
        }}
      />
    </label>
    <p><small>Allow two extra moves, or three for R/U only. Clear the field to remove the limit.</small></p>
  </details>
{/if}

<div class="line">
  {#if clips.length}<small>
      The mask follows each insert. A custom mask covers the entire route.
    </small>{/if}
  <PracticeDisplay {mask} {constraints} bind:mode shuffle={() => draw++} />
</div>
<MaskEditor
  {mask}
  change={(value) => {
    step.focus = value
    if (mode === 'original') mode = 'masked'
  }}
  reset={() => delete step.focus}
/>
<SequencePreview
  bind:this={preview}
  capture={recording ? (capturingSetup ? 'setup' : 'answer') : undefined}
  setup={recording && !capturingSetup && !index && !step.setup && !step.finish
    ? []
    : previewTurn
      ? [...setup, previewTurn]
      : setup}
  answer={adjustedMoves(answer, previewTurn)}
  appearance={display}
>
  <div class="feedback" class:issue={!!problem} role="status">
    {#if problem}{problem}
      {#if step.goal === 'solve' && step.stage === undefined && problem.includes('does not reach')}For a
        partial solve, change the goal above.{/if}
    {:else}<Check size={15} /> Reaches {goal} on the last turn{/if}
  </div>
</SequencePreview>

<style>
  .line {
    display: flex;
    align-items: center;
    gap: 6px 12px;
    flex-wrap: wrap;
  }
  .line b {
    font: 600 16px var(--display);
    margin-right: auto;
  }
  button {
    padding: 5px;
    font-size: 12px;
  }
  label,
  small {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.55;
  }
  label,
  .hint {
    flex: 1;
    min-width: 144px;
  }
  label select {
    display: block;
    width: 100%;
    margin-top: 4px;
  }
  strong {
    color: var(--text);
  }
  summary {
    font-size: 13px;
    cursor: pointer;
    color: var(--mint);
  }
  select {
    max-width: 100%;
    background: #0e141e;
    padding: 9px;
    color: var(--text);
    border: 1px solid #364158;
    border-radius: 8px;
    font-size: 14px;
  }
  .feedback {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--mint);
    font-size: 13px;
    line-height: 1.5;
  }
  .issue {
    color: #ffac93;
  }
</style>
