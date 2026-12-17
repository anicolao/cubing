<script lang="ts">
  import { canShuffle, type DisplayMode } from '../focus.ts'
  let {
    mode = $bindable(),
    mask,
    constraints,
    shuffle,
    disabled = false
  }: {
    mode: DisplayMode
    mask?: string
    constraints?: string
    shuffle?: () => void
    disabled?: boolean
  } = $props()
</script>

<div class="display-options">
  <label>
    {mask?.length === 54 ? 'Other stickers' : 'Other cubies'}
    <select {disabled} bind:value={mode}>
      <option value="masked">Masked</option>
      <option value="scrambled">Scrambled</option>
      <option value="original">Original</option>
    </select>
  </label>
  {#if mode === 'scrambled'}
    {#if mask && !canShuffle(constraints ?? mask)}
      <small>The selected colours and goal leave no other legal arrangement.</small>
    {:else if shuffle}
      <button class="link" {disabled} onclick={shuffle}>Reshuffle</button>
    {/if}
  {/if}
</div>

<style>
  .display-options,
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  label,
  small {
    font-size: 12px;
    color: var(--muted);
  }
  select {
    padding: 7px 9px;
    color: var(--text);
    font: inherit;
    background: #101824;
    border: 1px solid #38465b;
    border-radius: 8px;
  }
  button {
    padding: 6px;
  }
</style>
