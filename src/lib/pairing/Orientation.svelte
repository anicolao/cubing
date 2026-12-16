<script lang="ts">
  import { faces, colors, faceColours } from '../cube.ts'
  import { fronts, grip } from '../grip.ts'
  let { code, set, locked }: { code: string; set: (code: string) => void; locked: boolean } = $props()
  const selected = $derived(grip(code))
  function choose(up: string, front: string) {
    const available = fronts(up)
    set(up + (available.includes(front) ? front : available[0]))
  }
</script>

<fieldset disabled={locked}>
  <legend>Cube orientation</legend>
  {#each ['Up (U)', 'Front (F)'] as label, i}
    <label>
      {label}
      <span>
        <i style:background={colors[selected.palette[i * 2]]}></i>
        <select
          aria-label={label}
          value={code[i]}
          onchange={(e) =>
            i ? choose(code[0], e.currentTarget.value) : choose(e.currentTarget.value, code[1])}
        >
          {#each i ? fronts(code[0]) : [...faces] as face}
            <option value={face}>{faceColours[faces.indexOf(face)]}</option>
          {/each}
        </select>
      </span>
    </label>
  {/each}
  <small>
    {locked
      ? 'Finish or reset the current attempt to change your grip.'
      : 'Right · ' + selected.name(1) + ' Bottom · ' + selected.name(3)}
  </small>
</fieldset>

<style>
  fieldset {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    min-width: 0;
    margin: 16px 0 0;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  legend {
    font-weight: 650;
    padding: 0 6px;
  }
  label,
  small {
    font-size: 13px;
    color: var(--muted);
  }
  small {
    grid-column: 1/-1;
  }
  span {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
  }
  i {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    flex: none;
  }
  select {
    min-width: 0;
    width: 100%;
    padding: 7px;
    background: #141e2b;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: var(--text);
    font: inherit;
  }
</style>
