<script lang="ts">
  import { fresh, sequenceId, maxNumber, type Sequence } from './sequence.ts'
  import { untrack } from 'svelte'
  let { current, start }: { current: Sequence; start: (s: Sequence) => void } = $props()
  let seed = $state(untrack(() => current.seed)),
    number = $state(untrack(() => current.number))
  let error = $state(''),
    copied = $state(false)
  function use() {
    const selection = { seed: seed.trim().toLowerCase(), number }
    try {
      sequenceId(selection)
      start(selection)
    } catch (e) {
      error = String(e)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(seed.trim().toLowerCase())
      copied = true
    } catch {
      error = 'Select the seed above to copy it.'
    }
  }
</script>

<p>
  Share the seed and starting number. Everyone gets the same positions in order, with or without a robot.
</p>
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
      bind:value={seed}
      oninput={() => (copied = false)}
    />
  </label>
  <div class="casebar">
    <button type="button" class="link" onclick={copy}>{copied ? 'Copied' : 'Copy seed'}</button>
    <button
      type="button"
      class="link"
      onclick={() => {
        seed = fresh().seed
        number = 1
        copied = false
      }}
    >
      Random seed
    </button>
  </div>
  <label>
    Start at scramble<input type="number" min="1" max={maxNumber} required bind:value={number} />
  </label>
  {#if error}<p class="warning">{error}</p>{/if}
  <button class="primary">Start sequence</button>
</form>
<p>
  Start with a solved cube. Find a recorded solve in History to compare times or replay the sequence.
</p>

<style>
  label {
    display: block;
    margin-top: 16px;
  }
  form input {
    font-family: monospace;
  }
</style>
