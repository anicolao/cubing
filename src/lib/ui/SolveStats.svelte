<script lang="ts">
  let { time, count }: { time: string; count: number } = $props()
</script>

<div class="stats">
  <span>{time} s</span><small>{count} {count === 1 ? 'turn' : 'turns'}</small>
</div>
