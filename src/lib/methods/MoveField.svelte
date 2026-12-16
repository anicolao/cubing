<script lang="ts">
  import { tokens } from '../book.ts'
  let {
    label,
    moves,
    change,
    readonly = false
  }: { label: string; moves: string[]; change: (moves: string[]) => void; readonly?: boolean } = $props()
  // Keep trailing spaces and the caret while the author is typing.
  let raw = $state('')
  const value = $derived(tokens(raw).join(' ') === moves.join(' ') ? raw : moves.join(' '))
</script>

<label>
  {label}
  <input
    {readonly}
    {value}
    maxlength="600"
    placeholder="R U R′"
    spellcheck="false"
    autocapitalize="characters"
    oninput={(e) => {
      raw = e.currentTarget.value
      change(tokens(raw))
    }}
  />
</label>

<style>
  label {
    display: block;
    flex: 1;
    min-width: 140px;
    color: var(--muted);
    font-size: 12px;
  }
  input {
    margin-top: 5px;
    font: 500 15px var(--display);
    color: var(--text);
    padding: 9px 11px;
    background: #0e141e;
    border: 1px solid #364158;
    border-radius: 8px;
  }
</style>
