<script lang="ts">
  import type { Cloud, ResultRow } from './cloud.svelte.ts'
  import { parseId, following, maxNumber, type Sequence } from './sequence.ts'
  import { duration, type Attempt } from './session.ts'
  let {
    cloud,
    records,
    attempt,
    robot,
    start
  }: {
    cloud: Cloud
    records: Attempt[]
    attempt: Attempt
    robot: boolean
    start: (s: Sequence) => void
  } = $props()
  const seq = $derived(parseId(attempt.sequence!))
  const mine = $derived(attempt.turns.at(-1)!.time - attempt.turns[0].time)
  const local = $derived(
    records.filter(
      (r) =>
        r.sequence === attempt.sequence && r.id !== attempt.id && r.start.join() === attempt.start.join()
    )
  )
  let shared = $state.raw<ResultRow[]>([])
  const matching = $derived(shared.filter((r) => r.start === attempt.start.join('')))
  const published = $derived(matching.find((r) => r.user === cloud.owner))
  let error = $state(''),
    busy = $state(false),
    alias = $state(''),
    copied = $state(false)
  $effect(() => {
    const owner = cloud.owner
    if (!owner) return
    alias = localStorage.getItem('alias:' + owner) ?? ''
    return cloud.watchResults(
      attempt.sequence!,
      (rows) => (shared = rows),
      (message) => (error = message)
    )
  })
  async function publish(name: string | null) {
    error = ''
    busy = true
    try {
      await cloud.shareResult(attempt, name)
      if (name) localStorage.setItem('alias:' + cloud.owner, name)
    } catch (e) {
      error = String(e)
    } finally {
      busy = false
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(seq.seed)
      copied = true
    } catch {
      error = 'Select the seed to copy it.'
    }
  }
</script>

<div class="casebar">
  <strong>Scramble #{seq.number}</strong><button class="link" onclick={copy}>
    {copied ? 'Copied' : 'Copy seed'}
  </button>
</div>
<code>{seq.seed}</code>
<table aria-label="Times on this scramble">
  <thead><tr><th>Solver</th><th>Time</th><th>Turns</th><th>vs you</th></tr></thead>
  <tbody>
    <tr class="you">
      <td>You</td><td>{duration(attempt)} s</td><td>{attempt.turns.length}</td><td>—</td>
    </tr>
    {#each local as other}
      {@const diff = other.turns.at(-1)!.time - other.turns[0].time - mine}
      <tr>
        <td>Other try</td><td>{duration(other)} s</td><td>{other.turns.length}</td><td>
          {diff > 0 ? '+' : ''}{(diff / 1000).toFixed(2)} s
        </td>
      </tr>
    {/each}
    {#each matching as row}
      <tr>
        <td>{row.alias}{row.user === cloud.owner ? ' (you)' : ''}</td><td>
          {(row.ms / 1000).toFixed(2)} s
        </td><td>{row.turns}</td><td>
          {row.ms > mine ? '+' : ''}{((row.ms - mine) / 1000).toFixed(2)} s
        </td>
      </tr>
    {/each}
  </tbody>
</table>
{#if cloud.owner}
  <p>
    Share one result per scramble with signed-in solvers who know the seed. They can see your alias, time
    and turn count. Your replay stays private.
  </p>
  <form
    onsubmit={(e) => {
      e.preventDefault()
      publish(alias.trim())
    }}
  >
    <label>Solver alias<input required maxlength="24" bind:value={alias} /></label>
    <button class="primary" disabled={busy}>
      {published ? 'Replace shared result' : 'Share result'}
    </button>
    {#if published}<button class="outline" type="button" disabled={busy} onclick={() => publish(null)}>
        Unshare result
      </button>{/if}
  </form>
{:else}
  <p>Sign in with Google to share your time and see other solvers’ results for this scramble.</p>
{/if}
{#if error}<p class="warning">{error}</p>{/if}
{#if !robot}
  <button class="outline" onclick={() => start(seq)}>Try this scramble again</button>
  {#if seq.number < maxNumber}<button class="outline" onclick={() => start(following(seq))}>
      Continue at #{seq.number + 1}
    </button>{/if}
{/if}

<style>
  .casebar {
    margin-top: 20px;
  }
  code {
    display: block;
    color: var(--muted);
    overflow-wrap: anywhere;
    user-select: text;
    margin: 6px 0 14px;
  }
  table {
    width: 100%;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    border-collapse: collapse;
  }
  th,
  td {
    padding: 9px 2px;
    text-align: right;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  th {
    color: var(--muted);
    font-weight: 500;
  }
  th:first-child,
  td:first-child {
    max-width: 110px;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .you {
    color: var(--mint);
    font-weight: 650;
  }
</style>
