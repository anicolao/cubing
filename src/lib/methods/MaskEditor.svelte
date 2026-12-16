<script lang="ts">
  import { names, presets, validFocus } from '../focus.ts'
  import TargetNet from './TargetNet.svelte'
  let { mask, change, reset }: { mask: string; change: (s: string) => void; reset: () => void } =
    $props()
  const shown = $derived(names.filter((_, i) => mask[i] === '1'))
</script>

<details>
  <summary>Edit cubie mask <span>{shown.length} of 20 in focus</span></summary>
  <div class="panel">
    <TargetNet bind:mask={() => mask, change} pieces editing last={false} />
    <div>
      <b>Pieces to keep</b>
      <p>
        Pick any sticker to toggle the whole cubie. The net shows each piece in its solved position.
        Centres always stay visible.
      </p>
      <select
        aria-label="Cubie preset"
        value=""
        onchange={(e) => {
          change(e.currentTarget.value)
          e.currentTarget.value = ''
        }}
      >
        <option disabled value="">Choose a preset…</option>
        {#each Object.entries(presets) as [name, bits]}<option value={bits}>{name}</option>{/each}
      </select>
      <button class="link" onclick={reset}>Reset mask</button>
      <p class:invalid={!validFocus(mask)}>
        {shown.length ? shown.join(' · ') : 'Select at least one cubie.'}
      </p>
    </div>
  </div>
</details>

<style>
  details {
    margin: 0;
    min-width: 0;
  }
  summary {
    color: var(--mint);
    cursor: pointer;
    font-weight: 600;
    font-size: 13px;
  }
  span {
    margin-left: 6px;
    color: var(--muted);
    font-weight: 400;
    font-size: 12px;
  }
  .panel {
    margin-top: 9px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    align-items: center;
    padding: 8px 14px;
    background: #101722;
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  p {
    font-size: 12px;
    line-height: 1.5;
    margin: 7px 0;
  }
  .invalid {
    color: #ffac93;
  }
  select {
    padding: 8px;
    background: #182230;
    color: var(--text);
    border-radius: 6px;
    max-width: 100%;
    border: 1px solid var(--line);
  }
  button {
    padding: 7px;
  }
  @media (max-width: 650px) {
    .panel {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
