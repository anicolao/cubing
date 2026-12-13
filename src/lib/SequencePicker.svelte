<script lang="ts">
  import { defaultSeed, fresh, sequenceId, maxNumber, resume, type Sequence } from './sequence.ts'
  import { untrack } from 'svelte'
  let {
    current,
    positions,
    robot,
    running,
    start
  }: {
    current: Sequence
    positions: Map<string, number>
    robot: boolean
    running: boolean
    start: (s: Sequence) => void
  } = $props()
  let seed = $state(untrack(() => current.seed))
  let override = $state<number>()
  const name = $derived(seed.trim().toLowerCase())
  const number = $derived(override ?? resume(positions, name).number)
  const saved = $derived(
    [...new Set([defaultSeed, ...positions.keys()])].map((seed) => resume(positions, seed))
  )
  let error = $state(''),
    copied = $state(false)
  function use() {
    const selection = { seed: name, number }
    try {
      sequenceId(selection)
      start(selection)
    } catch (e) {
      error = String(e)
    }
  }
  function edit(value: string) {
    seed = value
    override = undefined
    copied = false
    error = ''
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(name)
      copied = true
    } catch {
      error = 'Select the seed above to copy it.'
    }
  }
</script>

{#if robot}
  <p>Changes apply to the next unplanned scramble. Cubes already in progress keep their positions.</p>
{:else if running}
  <p class="warning">Switching ends the current attempt. Start with a solved cube.</p>
{:else}
  <p>Resume a sequence or enter a seed to share the same scrambles with friends.</p>
{/if}
<div class="saved" role="group" aria-label="Saved sequences">
  {#each saved as seq}
    <button
      class:chosen={seq.seed === current.seed}
      aria-label={'Resume ' + seq.seed + ' at #' + seq.number}
      onclick={() => start(seq)}
    >
      <span>{seq.seed}</span><strong>#{seq.number} →</strong>
    </button>
  {/each}
</div>
<form
  onsubmit={(event) => {
    event.preventDefault()
    use()
  }}
>
  <label>
    Sequence seed<input
      required
      maxlength="40"
      autocapitalize="off"
      spellcheck="false"
      value={seed}
      oninput={(e) => edit(e.currentTarget.value)}
    />
  </label>
  <div class="casebar">
    <button type="button" class="link" onclick={copy}>{copied ? 'Copied' : 'Copy seed'}</button>
    <button type="button" class="link" onclick={() => edit(fresh().seed)}>Random seed</button>
  </div>
  <label>
    Start at scramble<input
      type="number"
      min="1"
      max={maxNumber}
      required
      value={number}
      oninput={(e) => (override = e.currentTarget.valueAsNumber)}
    />
  </label>
  {#if error}<p class="warning">{error}</p>{/if}
  <button class="primary">Start sequence</button>
</form>

<style>
  .saved {
    display: grid;
    gap: 5px;
    max-height: min(24vh, 180px);
    overflow: auto;
  }
  .saved button {
    justify-content: space-between;
    padding: 10px 12px;
    border: 1px solid var(--line);
    text-align: left;
    font-variant-numeric: tabular-nums;
  }
  .saved span {
    overflow-wrap: anywhere;
  }
  .saved strong {
    color: var(--mint);
    white-space: nowrap;
  }
  .saved .chosen {
    background: #163731;
    border-color: #328e79;
  }
  label {
    display: block;
    margin-top: 16px;
  }
  form input {
    font-family: monospace;
  }
</style>
