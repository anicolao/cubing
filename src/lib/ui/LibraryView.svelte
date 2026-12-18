<script lang="ts">
  import { LayoutGrid, List } from '@lucide/svelte'
  let {
    view = $bindable(),
    disabled = false
  }: { view: 'list' | 'grid' | 'detail'; disabled?: boolean } = $props()
</script>

<div class="views" role="group" aria-label="Library view">
  <button
    aria-label="List"
    class:active={view === 'list'}
    aria-pressed={view === 'list'}
    {disabled}
    onclick={() => (view = 'list')}
  >
    <List size={15} /><span>List</span>
  </button>
  <button
    aria-label="Grid"
    class:active={view === 'grid'}
    aria-pressed={view === 'grid'}
    {disabled}
    onclick={() => (view = 'grid')}
  >
    <LayoutGrid size={15} /><span>Grid</span>
  </button>
</div>

<style>
  .views {
    display: flex;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--line);
    background: #0e141e;
    border-radius: 10px;
  }
  .views button {
    gap: 6px;
    font-size: 13px;
    border-radius: 7px;
    padding: 8px 10px;
  }
  .views button:not(.active) {
    color: var(--muted);
  }
  @media (max-width: 750px) {
    .views span {
      display: none;
    }
    .views button {
      padding: 8px;
    }
  }
</style>
