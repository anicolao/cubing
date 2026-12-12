<script lang="ts">
  let { stage }: { stage: number } = $props()
</script>

<svg width="52" height="54" viewBox="-31 -32 62 64" aria-hidden="true">
  {#each ['matrix(1 .5 -1 .5 0 -29)', 'matrix(1 .5 0 1 -27 -13)', 'matrix(1 -.5 0 1 1 .5)'] as transform, face}
    <g {transform} opacity={[1, 0.8, 0.6][face]}>
      {#each Array(9) as _, i}
        {@const lit =
          stage === 0
            ? face === 0
              ? i % 2 === 1 || i === 4
              : i === 1
            : stage === 1
              ? face !== 0 && i > 2
              : stage === 2
                ? face === 0
                : face !== 0 && i < 3}
        <rect
          x={(i % 3) * 9}
          y={Math.floor(i / 3) * 9}
          width="7.6"
          height="7.6"
          rx="1.2"
          fill={lit ? 'currentColor' : '#50596b'}
        />
      {/each}
    </g>
  {/each}
</svg>
