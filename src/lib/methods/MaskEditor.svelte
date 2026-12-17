<script lang="ts">
  import { names, presets, validFocus } from '../focus.ts'
  import { facelets, partial, slots } from '../facelets.ts'
  import { faces } from '../cube.ts'
  import TargetNet from './TargetNet.svelte'
  let { mask, change, reset }: { mask: string; change: (s: string) => void; reset: () => void } =
    $props()
  const bits = $derived(facelets(mask))
  const count = $derived(bits.split('1').length - 1)
  let unit = $state<'cubie' | 'facelet'>()
  const pieces = $derived((unit ?? (partial(bits) ? 'facelet' : 'cubie')) === 'cubie')
  const shown = $derived(
    slots.flatMap((slot, i) => {
      const selected = slot.filter((j) => bits[j] === '1')
      if (!selected.length) return []
      return [
        names[i] +
          (selected.length === slot.length
            ? ''
            : ' (' + selected.map((j) => faces[Math.floor(j / 9)]).join('') + ')')
      ]
    })
  )
</script>

<details>
  <summary>Edit mask <span>{count} of 48 facelets in focus</span></summary>
  <div class="panel">
    <TargetNet bind:mask={() => mask, change} {pieces} editing last={false} />
    <div>
      <div class="toggle" role="group" aria-label="Select by">
        <button class:active={pieces} aria-pressed={pieces} onclick={() => (unit = 'cubie')}>
          Cubies
        </button>
        <button class:active={!pieces} aria-pressed={!pieces} onclick={() => (unit = 'facelet')}>
          Facelets
        </button>
      </div>
      <p>
        Pick {pieces ? 'whole pieces' : 'individual stickers'} in their solved positions. The colours you select
        stay fixed in scrambled practice. Centres stay visible.
      </p>
      <select
        aria-label="Mask preset"
        value=""
        onchange={(e) => {
          change(e.currentTarget.value)
          unit = undefined
          e.currentTarget.value = ''
        }}
      >
        <option disabled value="">Choose a preset…</option>
        {#each Object.entries(presets) as [name, bits]}<option value={bits}>{name}</option>{/each}
      </select>
      <button class="link" onclick={() => change('0'.repeat(54))}>Clear</button>
      <button
        class="link"
        onclick={() => {
          unit = undefined
          reset()
        }}
      >
        Reset mask
      </button>
      <p class:invalid={!validFocus(mask)}>
        {shown.length ? shown.join(' · ') : 'Select at least one facelet.'}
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
