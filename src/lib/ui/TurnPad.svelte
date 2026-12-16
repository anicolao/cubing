<script lang="ts">
  import { faces } from '../cube.ts'

  interface Props {
    turn: (token: string, time: number) => void
    disabled?: boolean
    rows?: boolean
  }
  let { turn, disabled = false, rows = false }: Props = $props()
</script>

{#snippet key(token: string)}
  <button {disabled} onclick={() => turn(token, performance.now())}>{token}</button>
{/snippet}

{#if rows}
  <div class="keys">
    {#each ['', "'"] as suffix}
      {#each faces as face}{@render key(face + suffix)}{/each}
    {/each}
  </div>
{:else}
  <div class="entry">
    {#each faces as face}
      <div>{@render key(face)}{@render key(face + "'")}</div>
    {/each}
  </div>
{/if}

<style>
  .keys {
    display: grid;
    margin: 10px auto 0;
    max-width: 380px;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }
  .keys button { background: #232e41; border: 1px solid #344056; height: 36px; }
  .keys button:hover { background: #374764; }
</style>
