<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { faces, colors, faceNames } from '../cube.ts'
  import { slots, names } from '../focus.ts'
  import { toggleBit } from '../method.ts'
  let {
    mask = $bindable(),
    editing,
    last,
    pieces = false
  }: { mask: string; editing: boolean; last: boolean; pieces?: boolean } = $props()
  const positions = [
    [2, 1],
    [3, 2],
    [2, 2],
    [2, 3],
    [1, 2],
    [4, 2]
  ]
</script>

<div class="net" class:editing aria-label={pieces ? 'Visible cubies' : 'Target stickers'}>
  {#each [...faces] as f, face}
    <div class="face" style:grid-column={positions[face][0]} style:grid-row={positions[face][1]}>
      {#each Array(9) as _, j}
        {@const i = face * 9 + j}
        {@const bit = pieces ? slots.findIndex((s) => s.includes(i)) : i}
        {@const on = mask[bit] === '1'}
        <button
          class:center={j === 4}
          disabled={!editing || last || j === 4}
          aria-label={pieces && j !== 4
            ? names[bit] + ' cubie on ' + faceNames[face]
            : faceNames[face] + ' sticker ' + (j + 1)}
          aria-pressed={on}
          style:background={on || j === 4 ? colors[facing().palette[face]] : '#293447'}
          onclick={() => (mask = toggleBit(mask, bit))}
        >
          {j === 4 ? f : ''}
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .net {
    margin: 18px auto 8px;
    width: min(100%, 326px);
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }
  .net.editing {
    width: min(100%, 258px);
  }
  .face {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 3px;
  }
  .face button {
    border-radius: 4px;
    aspect-ratio: 1;
    opacity: 1;
    min-width: 0;
  }
  .face button:enabled:hover {
    outline: 2px solid white;
  }
  .center {
    color: #10141e;
    font-size: 11px;
  }
  @media (max-width: 660px) {
    .face {
      gap: 2px;
    }
  }
</style>
