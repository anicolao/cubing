<script lang="ts">
  import { newTask } from '../task.ts'
  import CopySeed from '../ui/CopySeed.svelte'
  import type { Profile, ResultRow } from '../account/profile.svelte.ts'
  import { parseId, following, maxNumber, type Sequence } from '../sequence.ts'
  import { elapsedMs, seconds, type Attempt } from '../session.ts'
  interface Props {
    cloud: Profile
    records: HistoryState
    attempt: Attempt
    robot: boolean
    start: (s: Sequence) => void
  }
  let { cloud, records, attempt, robot, start }: Props = $props()
  const seq = $derived(parseId(attempt.sequence!))
  const mine = $derived(elapsedMs(attempt))
  import { listAttempts, type HistoryState } from '../platform/history.ts'
  let tries = $state.raw<Attempt[]>([])
  $effect(() => {
    let current = true
    listAttempts(records.owner, 'sequence', 0, undefined, attempt.sequence)
      .then((page) => {
        if (current) tries = page.items
      })
      .catch((e) => (task.error = String(e)))
    return () => {
      current = false
    }
  })
  const local = $derived(
    tries.filter(
      (r) =>
        !r.interrupted &&
        r.sequence === attempt.sequence &&
        r.id !== attempt.id &&
        r.start.join() === attempt.start.join()
    )
  )
  let shared = $state.raw<ResultRow[]>([])
  const matching = $derived(shared.filter((r) => r.start === attempt.start.join('')))
  const published = $derived(matching.find((r) => r.user === cloud.owner))
  const task = $state(newTask())
  let alias = $state('')
  $effect(() => {
    const owner = cloud.owner
    if (!owner) return
    alias = localStorage.getItem('alias:' + owner) ?? ''
    return cloud.watchResults(
      attempt.sequence!,
      (rows) => (shared = rows),
      (message) => (task.error = message)
    )
  })
  function publish(name: string | null) {
    return task.work(
      'Publishing…',
      async () => {
        await cloud.shareResult(attempt, name)
        if (name) localStorage.setItem('alias:' + cloud.owner, name)
      },
      String
    )
  }
</script>

{#snippet resultRow(name: string, ms: number, turns: number)}
  {@const diff = ms - mine}
  <tr>
    <td>{name}</td><td>{seconds(ms)}</td><td>{turns}</td>
    <td>{diff > 0 ? '+' : ''}{seconds(diff)}</td>
  </tr>
{/snippet}

<div class="casebar">
  <strong>Scramble #{seq.number}</strong>
  <CopySeed seed={seq.seed} bind:error={task.error} failure="Select the seed to copy it." />
</div>
<code>{seq.seed}</code>
<table aria-label="Times on this scramble">
  <thead><tr><th>Solver</th><th>Time</th><th>Turns</th><th>vs you</th></tr></thead>
  <tbody>
    <tr class="you">
      <td>You</td><td>{seconds(mine)}</td><td>{attempt.turns.length}</td><td>—</td>
    </tr>
    {#each local as other}
      {@render resultRow('Other try', elapsedMs(other), other.turns.length)}
    {/each}
    {#each matching as row}
      {@render resultRow(row.alias + (row.user === cloud.owner ? ' (you)' : ''), row.ms, row.turns)}
    {/each}
  </tbody>
</table>
{#if cloud.owner}
  <p>
    Share one result per scramble with signed-in solvers who know the seed. They can see your alias, time
    and turn count. Your replay stays private.
  </p>
  <form
    data-owner
    onsubmit={(e) => {
      e.preventDefault()
      publish(alias.trim())
    }}
  >
    <label>Solver alias<input required maxlength="24" bind:value={alias} /></label>
    <button data-owner class="primary" disabled={!!task.busy}>
      {published ? 'Replace shared result' : 'Share result'}
    </button>
    {#if published}<button
        class="outline"
        type="button"
        disabled={!!task.busy}
        data-owner
        onclick={() => publish(null)}
      >
        Unshare result
      </button>{/if}
  </form>
{:else}
  <p>Sign in with Google to share your time and see other solvers’ results for this scramble.</p>
{/if}
{#if task.error}<p class="warning">{task.error}</p>{/if}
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
