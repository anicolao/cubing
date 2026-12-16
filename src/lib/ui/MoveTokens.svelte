<script lang="ts">
  let { moves, current, label }: { moves: string[]; current?: number; label?: string } = $props()
</script>

<div class="tokens" aria-label={label}>
  {#each moves as token, i}<span class:current={i === current}>{token}</span>{/each}
</div>
