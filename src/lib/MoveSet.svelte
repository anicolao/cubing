<script lang="ts">
  import { moveNames, allMoves, allowedMoves, type Stage } from './method.ts'
  let { goal, editing, change }: { goal: Stage; editing: boolean; change: (bits: string) => void } =
    $props()
  let bits = $derived(goal.allowed ?? allMoves)
  function flip(i: number) {
    change(bits.slice(0, i) + (bits[i] === '1' ? '0' : '1') + bits.slice(i + 1))
  }
</script>

{#if editing}
  <fieldset>
    <legend>Allowed moves into this stage</legend>
    <div class="presets">
      {#each ['All moves', 'R U', 'L U', 'R U F', 'None'] as label}
        <button
          onclick={() =>
            change(
              moveNames.map((t) => (label === 'All moves' || label.includes(t[0]) ? '1' : '0')).join('')
            )}
        >
          {label}
        </button>
      {/each}
    </div>
    <div class="choices">
      {#each moveNames as token, i}
        <button aria-label={'Allow ' + token} aria-pressed={bits[i] === '1'} onclick={() => flip(i)}>
          {token}
        </button>
      {/each}
    </div>
    <small>In your recorded grip. Each half turn counts as one move.</small>
  </fieldset>
{:else}
  <p>Allowed moves · {bits === allMoves ? 'All face turns' : allowedMoves(goal).join(' ')}</p>
{/if}

<style>
  fieldset {
    border: 1px solid var(--line);
    border-radius: 12px;
    min-width: 0;
    margin: 16px 0 0;
    padding: 10px 12px;
  }
  legend {
    font-weight: 600;
    font-size: 13px;
    padding: 0 4px;
  }
  .presets {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin: 0 0 9px;
  }
  .presets button {
    padding: 5px 10px;
    font-size: 12px;
    background: #283246;
  }
  .choices {
    display: grid;
    grid-template-rows: repeat(3, 1fr);
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 4px;
  }
  .choices button {
    height: 30px;
    border-radius: 6px;
    background: #0c131f;
    color: var(--muted);
    border: 1px solid transparent;
  }
  .choices button[aria-pressed='true'] {
    color: var(--mint);
    background: #19312f;
    border-color: #286450;
  }
  small,
  p {
    color: var(--muted);
    display: block;
    margin-top: 8px;
    font-size: 12px;
  }
</style>
