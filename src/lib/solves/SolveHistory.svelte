<script lang="ts">
  import { ChevronRight, ArrowRight, History } from '@lucide/svelte'
  import { grip } from '../grip.ts'
  import { parseId } from '../sequence.ts'
  import { duration, type Attempt } from '../session.ts'
  import PhysicalAverages from './PhysicalAverages.svelte'
  import Badge from '../ui/Badge.svelte'
  interface Props {
    records: HistoryState
    showReplay: (a: Attempt) => void
    start: () => void
    robotOpen: boolean
  }
  let { records, showReplay, start, robotOpen }: Props = $props()
  import { listAttempts, type HistoryState } from '../platform/history.ts'
  let showPartial = $state(false)
  let rows = $state.raw<Attempt[]>([])
  let after: number | undefined
  let loading = $state(false),
    error = $state('')
  let request = 0
  const total = $derived(showPartial ? records.partial : records.finished)
  async function more(reset = false) {
    const id = ++request
    loading = true
    error = ''
    if (reset) {
      rows = []
      after = undefined
    }
    try {
      const page = await listAttempts(records.owner, showPartial ? 'partial' : 'finished', 50, after)
      if (request === id) {
        rows = [...rows, ...page.items]
        after = page.after
      }
    } catch (e) {
      if (request === id) error = String(e)
    } finally {
      if (request === id) loading = false
    }
  }
  $effect(() => {
    void more(true)
  })
</script>

<section class="records">
  <PhysicalAverages times={records.physicalTimes} history shortcut={!robotOpen} />
  {#if records.partial}
    <button
      class="outline"
      aria-pressed={showPartial}
      onclick={() => {
        showPartial = !showPartial
      }}
    >
      {showPartial ? 'Completed solves' : 'Interrupted attempts · ' + records.partial}
    </button>
  {/if}
  {#each rows as a}
    {@const seq = a.sequence && parseId(a.sequence)}
    <button class="record" onclick={() => showReplay(a)}>
      <Badge stage={a.stage} /><span>
        <b>{a.grip ? grip(a.grip).cue(a.title) : a.title}</b><small>
          {seq
            ? seq.seed + ' · #' + seq.number
            : a.physical
              ? 'Physical solve'
              : (a.learning?.chapter ?? 'Practice') + ' · Virtual'}{a.method
            ? ' · ' + a.method.name
            : ''}
        </small>
      </span><span>{a.turns.length} turns</span><strong>
        {a.interrupted ? 'Partial' : duration(a) + ' s'}
      </strong><ChevronRight />
    </button>
  {:else}{#if !loading && !error}<div class="empty">
        <History size={40} />
        <h2>No solves yet</h2>
        <p>Finish a drill or a physical solve to replay it here.</p>
        <button class="primary" onclick={start}>
          {robotOpen ? 'Return to robot' : 'Start practice'}
          <ArrowRight size={18} />
        </button>
      </div>{/if}{/each}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if total > rows.length}
    <button class="outline" disabled={loading} onclick={() => more()}>Show older attempts</button>
  {/if}
</section>
